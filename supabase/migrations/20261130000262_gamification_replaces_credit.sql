-- 20261130000262_gamification_replaces_credit.sql
-- SUBSTITUIÇÃO (decisão do dono, 10/12/2026): a gamificação de níveis passa a ser o único caminho de ganho.
-- - grant_promo_earning (chamada por todos os gatilhos de ação) agora credita a missão correspondente na gamificação;
--   regra sem correspondência (ex.: avaliação de 5 estrelas) fica aposentada.
-- - Comissão de indicação (venda de plano) vira a venda de plano da gamificação: R$ 50 retidos no nível do indicador,
--   com o valor do nível indo ao orçamento e o resto à reserva. A carteira deixa de receber novas comissões.
-- - Pool de R$ 20 (referral_pool) e a liberação por ação do indicado saem; a reserva da gamificação substitui.
-- - Saldos já existentes (carteira, créditos promocionais, pool antigo) NÃO são mexidos: continuam e saem como antes.
-- - Novas missões: primeira compra (nível 1, R$ 5) e avaliar corrida (níveis 2 a 7, mesmo valor de avaliar loja/serviço).
-- Rollback: supabase/rollbacks/gamification_replaces_credit_rollback.sql
BEGIN;

INSERT INTO public.gamification_missions (level, code, label, kind, value_cents, xp)
VALUES (1, 'primeira_compra', 'Primeira compra no iUser', 'money', 500, 50)
ON CONFLICT (level, code) DO NOTHING;

INSERT INTO public.gamification_missions (level, code, label, kind, value_cents, xp)
SELECT level, 'avaliar_corrida', 'Avaliar corrida', kind, value_cents, xp
  FROM public.gamification_missions
 WHERE code = 'avaliar_loja_servico'
ON CONFLICT (level, code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.gamification_rule_map (
    rule_code text PRIMARY KEY,
    mission_code text NOT NULL
);
INSERT INTO public.gamification_rule_map (rule_code, mission_code) VALUES
    ('curtir_flash', 'curtida'),
    ('comentar_flash', 'comentario'),
    ('seguir_pessoa', 'seguir_loja'),
    ('avaliar_compra', 'avaliar_loja_servico'),
    ('corrida_concluida', 'pedir_motorista'),
    ('cadastro_loja', 'cadastro_loja'),
    ('cadastro_motorista', 'cadastro_veiculo'),
    ('primeira_compra', 'primeira_compra')
ON CONFLICT (rule_code) DO NOTHING;
ALTER TABLE public.gamification_rule_map ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gamification_rule_map FROM PUBLIC, anon, authenticated;

-- Pool antigo (R$ 20 bloqueados por indicado) sai: a reserva da gamificação substitui
DROP TRIGGER IF EXISTS commissions_referral_pool ON public.commissions;
DROP TRIGGER IF EXISTS promo_credit_release_pool ON public.promo_credit_ledger;

-- Único ponto de crédito por ação: agora cai na gamificação
CREATE OR REPLACE FUNCTION public.grant_promo_earning(p_profile uuid, p_rule text, p_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_mission text;
    v_res jsonb;
BEGIN
    IF p_profile IS NULL OR p_ref IS NULL OR p_ref = '' THEN
        RAISE EXCEPTION 'Ganho sem pessoa ou sem referência' USING ERRCODE = '22023';
    END IF;
    IF NOT COALESCE((SELECT enabled FROM public.credit_settings WHERE id = 1), true) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'paused');
    END IF;
    SELECT mission_code INTO v_mission FROM public.gamification_rule_map WHERE rule_code = p_rule;
    -- Avaliação de corrida (mesma regra "avaliar_compra", ref "corrida:...") tem missão própria
    IF p_rule = 'avaliar_compra' AND left(p_ref, 7) = 'corrida:' THEN
        v_mission := 'avaliar_corrida';
    END IF;
    IF v_mission IS NULL THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'retired');
    END IF;
    v_res := public.gamification_award(p_profile, v_mission, p_rule || ':' || p_ref);
    RETURN v_res || jsonb_build_object('granted', COALESCE((v_res ->> 'ok')::boolean, false));
END
$$;

-- Comissão de indicação = venda de plano na gamificação (R$ 50 retidos). Sem crédito novo na carteira.
CREATE OR REPLACE FUNCTION public.record_referral_commission(p_paying_user uuid, p_plan_type text, p_base_cents bigint, p_payment_id text, p_subscription_id uuid DEFAULT NULL::uuid, p_plan_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_upline uuid;
    v_eff jsonb;
    v_rate integer;
    v_amount bigint := 0;
    v_commission_id uuid;
    v_level_name text;
    v_fund bigint;
    v_venda jsonb;
BEGIN
    IF p_base_cents IS NULL OR p_base_cents <= 0 THEN
        RETURN jsonb_build_object('credited', false, 'reason', 'valor inválido');
    END IF;

    SELECT upline_id INTO v_upline FROM public.profiles WHERE id = p_paying_user;
    IF v_upline IS NOT NULL THEN
        v_eff := public.get_effective_commission(v_upline, p_plan_type);
        v_rate := (v_eff ->> 'commission_rate_bp')::integer;
        v_amount := public.commission_cents(p_base_cents, v_rate);
        v_level_name := v_eff ->> 'level';
    END IF;

    v_fund := public._fund_from_plan_revenue(p_paying_user, p_plan_type, p_base_cents, v_amount, p_payment_id);

    IF v_upline IS NULL THEN
        RETURN jsonb_build_object('credited', false, 'reason', 'sem indicador', 'fund_cents', v_fund);
    END IF;

    INSERT INTO public.commissions (
        user_id, source_user_id, transaction_id, subscription_id, plan_id, plan_type,
        base_amount_cents, commission_rate_bp, commission_amount_cents, level_id, level_name_snapshot,
        is_custom_commission, commission_source, status
    ) VALUES (
        v_upline, p_paying_user, p_payment_id, p_subscription_id, p_plan_id, p_plan_type,
        p_base_cents, v_rate, v_amount, (v_eff ->> 'level_id')::uuid, v_level_name,
        (v_eff ->> 'is_custom')::boolean, v_eff ->> 'commission_source', 'credited'
    ) ON CONFLICT (transaction_id, user_id, plan_type) DO NOTHING
    RETURNING id INTO v_commission_id;

    IF v_commission_id IS NULL THEN
        RETURN jsonb_build_object('credited', false, 'reason', 'já registrada', 'fund_cents', v_fund);
    END IF;

    -- A venda de plano entra na gamificação (R$ 50 retidos: valor do nível no orçamento, resto na reserva)
    v_venda := public.gamification_award(
        v_upline,
        CASE WHEN p_plan_type = 'prepaid' THEN 'plan_pre_pago' ELSE 'plan_pos_pago' END,
        'comm:' || v_commission_id::text);

    RETURN jsonb_build_object('credited', COALESCE((v_venda ->> 'ok')::boolean, false), 'commission_id', v_commission_id,
                              'upline_id', v_upline, 'rate_bp', v_rate, 'amount_cents', v_amount, 'level', v_level_name,
                              'source', v_eff ->> 'commission_source', 'fund_cents', v_fund,
                              'gamification', v_venda);
END
$$;

COMMIT;
