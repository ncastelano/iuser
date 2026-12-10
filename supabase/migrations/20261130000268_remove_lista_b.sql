-- Remove a Lista B (crédito promocional de indicações, marcos, fundo, teto diário e mensal).
-- Fonte da verdade a partir daqui: a Lista A (gamificação por nível, migração 260 + ajustes 262-267).
-- Ordem: 1) reescreve gamification_award sem teto diário; 2) reescreve record_referral_commission sem fundo;
-- 3) acerta os pendentes pela Lista A; 4-6) remove funções, jobs e tabelas da Lista B; 7) redeem_reward recusa.
-- Rollback: supabase/rollbacks/remove_lista_b_rollback.sql (recria as tabelas vazias e restaura as funções de antes).

-- 1. Teto diário sai de gamification_award
CREATE OR REPLACE FUNCTION public.gamification_award(p_profile uuid, p_code text, p_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_level integer;
    v_m public.gamification_missions%ROWTYPE;
    v_sale integer;
    v_budget integer;
    v_room bigint;
    v_take bigint;
    v_remaining bigint;
    v_lvl integer;
    v_first boolean := true;
    v_lost bigint := 0;
    v_xp integer := 0;
    v_money bigint := 0;
    v_dia timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    v_dia_missao bigint;
BEGIN
    IF p_profile IS NULL OR p_code IS NULL OR p_ref IS NULL OR btrim(p_ref) = '' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
    END IF;
    IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND ref = p_ref) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'duplicate_ref');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('gamification:' || p_profile::text, 0));
    v_level := public._gam_current_level(p_profile);

    SELECT * INTO v_m FROM public.gamification_missions WHERE level = v_level AND code = p_code AND is_active;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'not_in_level', 'level', v_level);
    END IF;

    IF v_m.kind = 'plan' THEN
        SELECT sale_cents INTO v_sale FROM public.gamification_levels WHERE level = v_level;
        v_remaining := v_m.value_cents;
        v_lvl := v_level;
        WHILE v_remaining > 0 AND v_lvl <= 7 LOOP
            SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_lvl;
            v_room := GREATEST(v_budget - public._gam_money(p_profile, v_lvl), 0);
            v_take := LEAST(v_remaining, v_room);
            IF v_take > 0 OR v_first THEN
                INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, reserve_cents, xp, ref)
                VALUES (p_profile, v_lvl, p_code, 'plan', v_take,
                        CASE WHEN v_first THEN GREATEST(v_sale - v_m.value_cents, 0) ELSE 0 END,
                        CASE WHEN v_first THEN v_m.xp ELSE 0 END, p_ref);
                IF v_first THEN v_xp := v_m.xp; END IF;
                v_money := v_money + v_take;
                v_first := false;
            END IF;
            v_remaining := v_remaining - v_take;
            v_lvl := v_lvl + 1;
        END LOOP;
        v_lost := v_remaining;
        PERFORM public._gam_carry(p_profile, v_level);
    ELSE
        IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN
            RETURN jsonb_build_object('ok', false, 'reason', 'already_done_in_level', 'level', v_level);
        END IF;
        IF v_m.daily_limit IS NOT NULL THEN
            SELECT COUNT(*) INTO v_dia_missao FROM public.gamification_ledger
             WHERE profile_id = p_profile AND code = p_code AND created_at >= v_dia;
            IF v_dia_missao >= v_m.daily_limit THEN
                RETURN jsonb_build_object('ok', false, 'reason', 'daily_limit', 'level', v_level);
            END IF;
        END IF;
        SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_level;
        v_room := GREATEST(v_budget - public._gam_money(p_profile, v_level), 0);
        v_take := LEAST(v_m.value_cents, v_room);
        INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, reserve_cents, xp, ref)
        VALUES (p_profile, v_level, p_code, v_m.kind, v_take,
                -v_take, v_m.xp, p_ref);
        v_xp := v_m.xp;
        v_money := v_take;
        v_lost := v_m.value_cents - v_take;
        PERFORM public._gam_carry(p_profile, v_level);
    END IF;

    RETURN jsonb_build_object('ok', true, 'level', v_level, 'code', p_code, 'money_cents', v_money,
                              'xp', v_xp, 'lost_cents', v_lost);
END
$function$;

-- 1b. Comissão de convite sem fundo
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
    v_level_name text;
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


    IF v_upline IS NULL THEN
        RETURN jsonb_build_object('credited', false, 'reason', 'sem indicador');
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
        RETURN jsonb_build_object('credited', false, 'reason', 'já registrada');
    END IF;

    -- A venda de plano entra na gamificação (R$ 50 retidos: valor do nível no orçamento, resto na reserva)
    v_venda := public.gamification_award(
        v_upline,
        CASE WHEN p_plan_type = 'prepaid' THEN 'plan_pre_pago' ELSE 'plan_pos_pago' END,
        'comm:' || v_commission_id::text);

    RETURN jsonb_build_object('credited', COALESCE((v_venda ->> 'ok')::boolean, false), 'commission_id', v_commission_id,
                              'upline_id', v_upline, 'rate_bp', v_rate, 'amount_cents', v_amount, 'level', v_level_name,
                              'source', v_eff ->> 'commission_source',
                              'gamification', v_venda);
END
$function$;

-- 2. Acerto dos créditos pendentes pela regra da Lista A (cada um vira "released" se pago, "discarded" se não há missão)
DO $$
DECLARE
    r record;
    g jsonb;
BEGIN
    FOR r IN SELECT * FROM public.promo_credit_pending WHERE status = 'pending' ORDER BY created_at LOOP
        g := public.grant_promo_earning(r.profile_id, r.rule_code, r.source_ref);
        IF COALESCE((g ->> 'granted')::boolean, false) OR (g ->> 'reason') = 'duplicate_ref' THEN
            UPDATE public.promo_credit_pending
               SET status = 'released', settled_at = now(),
                   note = CASE WHEN COALESCE((g ->> 'granted')::boolean, false) THEN 'pago pela Lista A'
                               ELSE 'já pago pela Lista A' END
             WHERE id = r.id;
        ELSE
            UPDATE public.promo_credit_pending
               SET status = 'discarded', settled_at = now(),
                   note = 'sem missão equivalente na Lista A (' || COALESCE(g ->> 'reason', 'sem motivo') || ')'
             WHERE id = r.id;
        END IF;
    END LOOP;
END
$$;

-- 4. Remove as funções que só existiam por causa da Lista B (indicações, marcos, fundo, teto mensal, saques de crédito)
DO $$
DECLARE
    f record;
BEGIN
    FOR f IN
        SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname IN (
            '_referral_pool_on_commission', '_referral_pool_on_credit', '_credit_gate', '_credit_gate_tick',
            '_credit_release_pending', '_fund_from_plan_revenue', '_promo_balance', '_missions_earned',
            'get_my_credit_dashboard', 'get_my_milestones', 'get_my_missions', 'get_my_promo_credit',
            'request_promo_cashout', 'resolve_promo_cashout', 'admin_credit_save', 'admin_credit_save_cap',
            'admin_credit_save_fund', 'admin_credit_save_limits', 'admin_credit_save_referral_cap',
            'admin_fund_overview', 'admin_set_asaas_balance', 'get_credit_program')
    LOOP
        EXECUTE 'DROP FUNCTION ' || f.sig;
    END LOOP;
END
$$;

-- 5. Desliga os jobs da Lista B (o job de cadastros credit_earnings_tick continua: ele detecta o cadastro da Lista A)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'credit-gate-tick') THEN PERFORM cron.unschedule('credit-gate-tick'); END IF;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'credit-pending-release') THEN PERFORM cron.unschedule('credit-pending-release'); END IF;
END
$$;

-- 6. Remove as tabelas da Lista B (os pendentes já foram acertados acima)
DROP TABLE IF EXISTS public.promo_credit_pending;
DROP TABLE IF EXISTS public.promo_credit_ledger;
DROP TABLE IF EXISTS public.promo_cashouts;
DROP TABLE IF EXISTS public.credit_earning_rules;
DROP TABLE IF EXISTS public.credit_settings;
DROP TABLE IF EXISTS public.referral_pool;

-- 7. Resgate de recompensa: a carteira de crédito promocional saiu. Recusa com motivo até a regra ser redefinida.
CREATE OR REPLACE FUNCTION public.redeem_reward(p_code text)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object('ok', false, 'reason', 'redeem_disabled');
$$;
