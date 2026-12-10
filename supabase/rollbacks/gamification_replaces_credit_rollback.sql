-- Rollback de 20261130000262: volta a função de crédito, a comissão na carteira e os gatilhos de pool (definições salvas antes da troca).
BEGIN;
CREATE OR REPLACE FUNCTION public.grant_promo_earning(p_profile uuid, p_rule text, p_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    r        public.credit_earning_rules;
    v_prefix text;
    v_ref    text;
    v_month  text := to_char(now() AT TIME ZONE 'America/Porto_Velho', 'YYYY-MM');
    v_mes_ini timestamptz := date_trunc('month', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    v_dia_ini timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    v_cap    integer;
    v_daily_cap integer;
    v_rec_month bigint;
    v_earned_day bigint;
    v_count_day bigint;
    v_count_month bigint;
    v_amount integer;
BEGIN
    IF p_profile IS NULL OR p_ref IS NULL OR p_ref = '' THEN
        RAISE EXCEPTION 'Ganho sem pessoa ou sem referência' USING ERRCODE = '22023';
    END IF;
    IF NOT COALESCE((SELECT enabled FROM public.credit_settings WHERE id = 1), true) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'paused');
    END IF;
    SELECT * INTO r FROM public.credit_earning_rules WHERE code = p_rule AND is_active;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'rule_off');
    END IF;

    v_prefix := 'earn:' || r.code || ':' || p_profile::text || ':';
    v_ref := v_prefix || p_ref;

    -- PORTÃO FECHADO: a ação NÃO é lançada, mas fica PENDENTE (a pessoa vê em "A liberar" e recebe quando o programa abrir).
    -- Sem os limites de dia e mês: eles são conferidos na hora da liberação. Não repete: uma linha por referência.
    IF NOT COALESCE((public._credit_gate() ->> 'open')::boolean, false) THEN
        IF EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE ref = v_ref)
           OR EXISTS (SELECT 1 FROM public.promo_credit_pending WHERE ref = v_ref) THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'duplicate');
        END IF;
        IF r.once_per_profile AND (
            EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix)
            OR EXISTS (SELECT 1 FROM public.promo_credit_pending WHERE profile_id = p_profile AND rule_code = r.code AND status = 'pending')
        ) THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'already_granted');
        END IF;
        INSERT INTO public.promo_credit_pending (profile_id, rule_code, source_ref, ref, amount_cents, label)
        VALUES (p_profile, r.code, p_ref, v_ref, r.amount_cents, r.label)
        ON CONFLICT (ref) DO NOTHING;
        RETURN jsonb_build_object('granted', false, 'reason', 'pending', 'amount_cents', r.amount_cents);
    END IF;

    IF EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE ref = v_ref) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'duplicate');
    END IF;
    IF r.once_per_profile AND EXISTS (
        SELECT 1 FROM public.promo_credit_ledger
         WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix
    ) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'already_granted');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('credit_budget', 0));

    -- LIMITE POR REGRA (dia e mês)
    IF r.daily_limit IS NOT NULL THEN
        SELECT count(*) INTO v_count_day FROM public.promo_credit_ledger
         WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix AND amount_cents > 0 AND created_at >= v_dia_ini;
        IF v_count_day >= r.daily_limit THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'rule_daily_limit');
        END IF;
    END IF;
    IF r.monthly_limit IS NOT NULL THEN
        SELECT count(*) INTO v_count_month FROM public.promo_credit_ledger
         WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix AND amount_cents > 0 AND created_at >= v_mes_ini;
        IF v_count_month >= r.monthly_limit THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'rule_monthly_limit');
        END IF;
    END IF;

    SELECT monthly_cap_cents, daily_cap_cents INTO v_cap, v_daily_cap FROM public.credit_settings WHERE id = 1;

    -- TETO DIÁRIO: soma todos os ganhos de ação do dia
    SELECT COALESCE(SUM(amount_cents), 0) INTO v_earned_day
      FROM public.promo_credit_ledger
     WHERE profile_id = p_profile AND amount_cents > 0 AND left(ref, 5) = 'earn:' AND created_at >= v_dia_ini;
    IF v_earned_day >= v_daily_cap THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'daily_cap');
    END IF;
    v_amount := LEAST(r.amount_cents, v_daily_cap - v_earned_day::integer);

    -- TETO MENSAL: só as regras RECORRENTES (missões repetíveis). Saldo direto (cadastros, marcos) não entra.
    IF r.recurring THEN
        SELECT COALESCE(SUM(l.amount_cents), 0) INTO v_rec_month
          FROM public.promo_credit_ledger l
         WHERE l.profile_id = p_profile AND l.amount_cents > 0 AND left(l.ref, 5) = 'earn:' AND l.created_at >= v_mes_ini
           AND split_part(l.ref, ':', 2) IN (SELECT code FROM public.credit_earning_rules WHERE recurring);
        IF v_rec_month >= v_cap THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'monthly_cap');
        END IF;
        v_amount := LEAST(v_amount, v_cap - v_rec_month::integer);
    END IF;

    IF public._budget_available() < v_amount THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'budget_empty');
    END IF;

    INSERT INTO public.reward_budget_entries (period, kind, amount_cents, ref, note)
    VALUES (v_month, 'debit', v_amount, 'earn-budget:' || v_ref, 'crédito: ' || r.code);
    INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
    VALUES (p_profile, v_amount, 'Ganho: ' || r.label, v_ref);

    RETURN jsonb_build_object('granted', true, 'amount_cents', v_amount,
        'reason', CASE WHEN v_amount < r.amount_cents THEN 'partial_cap' ELSE 'granted' END);
END
$function$

;
CREATE OR REPLACE FUNCTION public.record_referral_commission(p_paying_user uuid, p_plan_type text, p_base_cents bigint, p_payment_id text, p_subscription_id uuid DEFAULT NULL::uuid, p_plan_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_upline uuid;
    v_eff jsonb;
    v_rate integer;
    v_amount bigint := 0;
    v_commission_id uuid;
    v_wallet_id uuid;
    v_level_name text;
    v_fund bigint;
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

    -- o fundo sai da receita LÍQUIDA (pagamento − comissão), com ou sem indicador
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
        RETURN jsonb_build_object('credited', false, 'reason', 'já registrada', 'fund_cents', v_fund);   -- reentrega do mesmo evento
    END IF;

    IF v_amount > 0 THEN
        INSERT INTO public.wallet_transactions (user_id, type, amount, source_subscription_id, source_payment_id, description)
        VALUES (
            v_upline, 'commission_credit', v_amount / 100.0, p_subscription_id, p_payment_id,
            format('Comissão de indicação — %s%% (%s)', trim(trailing '.' FROM trim(trailing '0' FROM round(v_rate / 100.0, 2)::text)), v_level_name)
        ) RETURNING id INTO v_wallet_id;
        UPDATE public.commissions SET wallet_transaction_id = v_wallet_id WHERE id = v_commission_id;
    END IF;

    RETURN jsonb_build_object('credited', v_amount > 0, 'commission_id', v_commission_id, 'upline_id', v_upline,
                              'rate_bp', v_rate, 'amount_cents', v_amount, 'level', v_level_name,
                              'source', v_eff ->> 'commission_source', 'fund_cents', v_fund);
END $function$

;
CREATE TRIGGER commissions_referral_pool AFTER INSERT ON public.commissions FOR EACH ROW EXECUTE FUNCTION _referral_pool_on_commission();
CREATE TRIGGER promo_credit_release_pool AFTER INSERT ON public.promo_credit_ledger FOR EACH ROW WHEN (((new.ref ~~ 'earn:%'::text) AND (new.amount_cents > 0))) EXECUTE FUNCTION _referral_pool_on_credit();
DELETE FROM public.gamification_missions WHERE code IN ('primeira_compra', 'avaliar_corrida');
COMMIT;
