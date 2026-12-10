-- 20261130000258_missions_cycles.sql
-- Decisão do dono (10/12/2026): as MISSÕES formam CICLOS. Ciclo 1 = R$ 100; cada ciclo seguinte vale o dobro
-- (100, 200, 400, 800, 1.600, 3.200, 6.400, 12.800 — teto de R$ 20 mil no total).
-- Ciclo completo libera o saque daquele ciclo. Excedente passa para o próximo ciclo (o total é acumulado).
-- A comissão de R$ 30 na hora continua na carteira de comissões, fora dos ciclos (saque pelo fluxo de saques da carteira).
-- Rollback: supabase/rollbacks/missions_cycles_rollback.sql
BEGIN;

ALTER TABLE public.promo_cashouts ADD COLUMN IF NOT EXISTS cycle_n integer;

-- Valor do ciclo n: 100 · 2^(n-1) reais, em centavos. Ciclos 1..8 (último = R$ 12.800).
CREATE OR REPLACE FUNCTION public._cycle_amount(p_n integer)
RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN p_n BETWEEN 1 AND 8 THEN (10000::bigint << (p_n - 1)) END
$$;

-- Total acumulado para completar até o ciclo n (soma dos ciclos 1..n): 100 · (2^n - 1) reais.
CREATE OR REPLACE FUNCTION public._cycle_bound(p_n integer)
RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN p_n BETWEEN 1 AND 8 THEN ((10000::bigint << p_n) - 10000) END
$$;

-- Quanto a pessoa já GANHOU em missões (lançamentos positivos de crédito e de pendências liberadas).
CREATE OR REPLACE FUNCTION public._missions_earned(p_uid uuid)
RETURNS bigint LANGUAGE sql STABLE AS $$
    SELECT COALESCE(SUM(amount_cents), 0)::bigint FROM public.promo_credit_ledger
     WHERE profile_id = p_uid AND amount_cents > 0 AND (ref LIKE 'earn:%' OR ref LIKE 'pool:%')
$$;

-- Quantos ciclos já estão completos com o que foi ganho.
CREATE OR REPLACE FUNCTION public._cycles_completed(p_earned bigint)
RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    k integer;
    n integer := 0;
BEGIN
    FOR k IN 1..8 LOOP
        EXIT WHEN p_earned < public._cycle_bound(k);
        n := k;
    END LOOP;
    RETURN n;
END $$;

-- Saque: paga o PRÓXIMO ciclo completo (R$ 100 · 2^(n-1)). Só missões; a comissão segue pelo saque da carteira.
CREATE OR REPLACE FUNCTION public.request_promo_cashout(p_pix_key text, p_pix_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_min integer;
    v_bal bigint;
    v_earned bigint;
    v_next integer;
    v_amount bigint;
    v_own boolean;
    v_id uuid := gen_random_uuid();
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para sacar' USING ERRCODE = '42501'; END IF;
    IF NOT COALESCE((SELECT enabled FROM public.credit_settings WHERE id = 1), true) THEN
        RAISE EXCEPTION 'Os saques estão pausados agora' USING ERRCODE = '22023';
    END IF;
    IF p_pix_key IS NULL OR btrim(p_pix_key) = '' OR p_pix_type NOT IN ('cpf', 'cnpj', 'email', 'phone', 'random') THEN
        RAISE EXCEPTION 'Informe uma chave Pix válida' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('promo_cashout:' || v_uid::text, 0));
    IF EXISTS (SELECT 1 FROM public.promo_cashouts WHERE profile_id = v_uid AND status = 'pending') THEN
        RAISE EXCEPTION 'Você já tem um saque aguardando pagamento' USING ERRCODE = '22023';
    END IF;

    -- Ação obrigatória da própria pessoa e ao menos uma pessoa trazida que cumpriu a meta
    v_own := EXISTS (SELECT 1 FROM public.promo_credit_ledger l JOIN public.credit_earning_rules r ON r.code = split_part(l.ref, ':', 2)
                      WHERE l.profile_id = v_uid AND r.gate AND l.ref LIKE 'earn:%')
          OR EXISTS (SELECT 1 FROM public.promo_credit_pending p WHERE p.profile_id = v_uid AND p.status = 'pending'
                      AND p.rule_code IN (SELECT code FROM public.credit_earning_rules WHERE gate));
    IF NOT v_own THEN
        RAISE EXCEPTION 'Faça uma das ações obrigatórias (cadastro, loja ou primeira compra) para sacar' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'released') THEN
        RAISE EXCEPTION 'Falta uma pessoa que você trouxe fazer a primeira ação' USING ERRCODE = '22023';
    END IF;

    v_next := COALESCE((SELECT COUNT(*) FROM public.promo_cashouts WHERE profile_id = v_uid AND cycle_n IS NOT NULL AND status IN ('pending', 'paid')), 0)::integer + 1;
    v_amount := public._cycle_amount(v_next);
    IF v_amount IS NULL THEN RAISE EXCEPTION 'Todos os ciclos já foram sacados' USING ERRCODE = '22023'; END IF;

    v_earned := public._missions_earned(v_uid);
    IF v_earned < public._cycle_bound(v_next) THEN
        RAISE EXCEPTION 'Este ciclo ainda não está completo: faltam R$ %', ((public._cycle_bound(v_next) - v_earned) / 100)::text USING ERRCODE = '22023';
    END IF;

    v_min := (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1);
    IF v_amount < v_min THEN
        RAISE EXCEPTION 'O saque libera a partir de R$ %', (v_min / 100)::text USING ERRCODE = '22023';
    END IF;

    v_bal := public._promo_balance(v_uid);
    IF v_bal < v_amount THEN
        RAISE EXCEPTION 'Saldo de missões insuficiente para o ciclo' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.promo_cashouts (id, profile_id, amount_cents, pix_key, pix_key_type, from_promo_cents, from_comm_cents, cycle_n)
    VALUES (v_id, v_uid, v_amount, btrim(p_pix_key), p_pix_type, v_amount, 0, v_next);
    INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
    VALUES (v_uid, -v_amount, 'Saque por Pix (ciclo ' || v_next || ')', 'cashout:' || v_id::text);

    RETURN jsonb_build_object('cashout_id', v_id, 'amount_cents', v_amount, 'cycle', v_next, 'status', 'pending');
END
$$;
REVOKE ALL ON FUNCTION public.request_promo_cashout(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_promo_cashout(text, text) TO authenticated;

-- Progresso para a tela: ciclos, quanto falta no atual, e o total do saldo.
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
    v_cur := LEAST(v_completed + 1, 8);

    FOR k IN 1..8 LOOP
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
