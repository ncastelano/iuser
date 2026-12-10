-- 20261130000259_missions_cycles_10.sql
-- Decisão do dono (10/12/2026): são 10 ciclos. Cada ciclo = o dobro do anterior, com teto de R$ 20 mil por ciclo:
-- 100, 200, 400, 800, 1.600, 3.200, 6.400, 12.800, 20.000, 20.000. Total acumulado = soma dos 10.
-- Depende de 20261130000258 (mesmas funções, só ampliadas). Rollback: supabase/rollbacks/missions_cycles_10_rollback.sql
BEGIN;

CREATE OR REPLACE FUNCTION public._cycle_amount(p_n integer)
RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN p_n BETWEEN 1 AND 10 THEN LEAST(10000::bigint << (p_n - 1), 2000000) END
$$;

CREATE OR REPLACE FUNCTION public._cycle_bound(p_n integer)
RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN p_n BETWEEN 1 AND 10
           THEN (SELECT COALESCE(SUM(public._cycle_amount(k)), 0) FROM generate_series(1, p_n) k)
    END
$$;

CREATE OR REPLACE FUNCTION public._cycles_completed(p_earned bigint)
RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    k integer;
    n integer := 0;
BEGIN
    FOR k IN 1..10 LOOP
        EXIT WHEN p_earned < public._cycle_bound(k);
        n := k;
    END LOOP;
    RETURN n;
END $$;

-- get_my_milestones: mesma função da 258, com 10 ciclos e o atual limitado a 10.
CREATE OR REPLACE FUNCTION public.get_my_milestones()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_promo bigint;
    v_comm bigint;
    v_earned bigint;
    v_done integer;
    v_completed integer;
    v_paid integer;
    v_cur integer;
    v_own boolean;
    v_marcos jsonb := '[]'::jsonb;
    k integer;
BEGIN
    IF v_uid IS NULL THEN RETURN NULL; END IF;
    v_promo := public._promo_balance(v_uid);
    v_comm := ROUND(COALESCE((SELECT SUM(amount) FROM public.wallet_transactions WHERE user_id = v_uid), 0) * 100)::bigint;
    v_earned := public._missions_earned(v_uid);
    v_completed := public._cycles_completed(v_earned);
    v_paid := COALESCE((SELECT COUNT(*) FROM public.promo_cashouts WHERE profile_id = v_uid AND cycle_n IS NOT NULL AND status IN ('pending', 'paid')), 0)::integer;
    v_done := (SELECT COUNT(DISTINCT invitee_id) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'released');
    v_own := EXISTS (SELECT 1 FROM public.promo_credit_ledger l JOIN public.credit_earning_rules r ON r.code = split_part(l.ref, ':', 2)
                      WHERE l.profile_id = v_uid AND r.gate AND l.ref LIKE 'earn:%')
          OR EXISTS (SELECT 1 FROM public.promo_credit_pending p WHERE p.profile_id = v_uid AND p.status = 'pending'
                      AND p.rule_code IN (SELECT code FROM public.credit_earning_rules WHERE gate));
    v_cur := LEAST(v_completed + 1, 10);

    FOR k IN 1..10 LOOP
        v_marcos := v_marcos || jsonb_build_object(
            'n', k,
            'amount_cents', public._cycle_amount(k),
            'bound_cents', public._cycle_bound(k),
            'required_invitees', 1,
            'own_ok', v_own,
            'money_ok', v_earned >= public._cycle_bound(k),
            'people_ok', v_done >= 1,
            'done', v_earned >= public._cycle_bound(k),
            'paid', v_paid >= k);
    END LOOP;

    RETURN jsonb_build_object(
        'total_cents', v_promo + v_comm,
        'promo_cents', v_promo,
        'commission_cents', v_comm,
        'earned_cents', v_earned,
        'completed_cycles', v_completed,
        'current_cycle', v_cur,
        'cycle_amount_cents', public._cycle_amount(v_cur),
        'cycle_fill_cents', LEAST(GREATEST(v_earned - COALESCE(public._cycle_bound(v_cur - 1), 0), 0), public._cycle_amount(v_cur)),
        'cycles_paid', v_paid,
        'invitees_done', v_done,
        'step_cents', (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1),
        'marcos', v_marcos,
        'pool_per_plan_cents', (SELECT referral_pool_cents FROM public.credit_settings WHERE id = 1),
        'saques_feitos', v_paid,
        'pending_pool_cents', COALESCE((SELECT SUM(amount_cents) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'locked'), 0));
END
$$;
REVOKE ALL ON FUNCTION public.get_my_milestones() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_milestones() TO authenticated;

COMMIT;
