-- Rollback de 20261130000258_missions_cycles.sql. Gerado a partir das definições das migrações anteriores (não de memória).
-- Reverter em ordem: 263 -> 262 -> 261 -> 259 -> 258.
BEGIN;
CREATE OR REPLACE FUNCTION public.request_promo_cashout(p_pix_key text, p_pix_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_step integer;
    v_promo bigint;
    v_comm bigint;
    v_done integer;
    v_n integer := 0;
    v_amount bigint;
    v_from_promo bigint;
    v_from_comm bigint;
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

    v_step := (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1);
    v_promo := public._promo_balance(v_uid);
    v_comm := ROUND(COALESCE((SELECT SUM(amount) FROM public.wallet_transactions WHERE user_id = v_uid), 0) * 100)::bigint;
    v_done := (SELECT COUNT(DISTINCT invitee_id) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'released');
    v_own := EXISTS (SELECT 1 FROM public.promo_credit_ledger l JOIN public.credit_earning_rules r ON r.code = split_part(l.ref, ':', 2) WHERE l.profile_id = v_uid AND r.gate AND l.ref LIKE 'earn:%') OR EXISTS (SELECT 1 FROM public.promo_credit_pending p WHERE p.profile_id = v_uid AND p.status = 'pending' AND p.rule_code IN (SELECT code FROM public.credit_earning_rules WHERE gate));

    -- Maior marco que o saldo cobre E cujas pessoas trazidas já cumpriram a meta.
    FOR k IN 1..60 LOOP
        EXIT WHEN k * v_step > v_promo + v_comm OR public._milestone_required(k) > v_done OR (k = 1 AND NOT v_own);
        v_n := k;
    END LOOP;
    IF v_n = 0 THEN
        RAISE EXCEPTION 'O primeiro saque libera em R$ % com as missões do primeiro marco feitas', (v_step / 100)::text USING ERRCODE = '22023';
    END IF;

    v_amount := v_n * v_step;
    v_from_promo := LEAST(v_promo, v_amount);
    v_from_comm := v_amount - v_from_promo;

    INSERT INTO public.promo_cashouts (id, profile_id, amount_cents, pix_key, pix_key_type, from_promo_cents, from_comm_cents)
    VALUES (v_id, v_uid, v_amount, btrim(p_pix_key), p_pix_type, v_from_promo, v_from_comm);
    IF v_from_promo > 0 THEN
        INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
        VALUES (v_uid, -v_from_promo, 'Saque por Pix (crédito)', 'cashout:' || v_id::text);
    END IF;
    IF v_from_comm > 0 THEN
        INSERT INTO public.wallet_transactions (user_id, type, amount, description)
        VALUES (v_uid, 'withdrawal_debit', -(v_from_comm / 100.0), 'Saque por Pix (marco) ' || v_id::text);
    END IF;

    RETURN jsonb_build_object('cashout_id', v_id, 'amount_cents', v_amount, 'from_promo_cents', v_from_promo, 'from_comm_cents', v_from_comm, 'status', 'pending');
END
$$;;

CREATE OR REPLACE FUNCTION public.get_my_milestones()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_step integer := (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1);
    v_promo bigint;
    v_comm bigint;
    v_done integer;
    v_own boolean;
    v_marcos jsonb := '[]'::jsonb;
    k integer;
BEGIN
    IF v_uid IS NULL THEN RETURN NULL; END IF;
    v_promo := public._promo_balance(v_uid);
    v_comm := ROUND(COALESCE((SELECT SUM(amount) FROM public.wallet_transactions WHERE user_id = v_uid), 0) * 100)::bigint;
    v_done := (SELECT COUNT(DISTINCT invitee_id) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'released');
    v_own := EXISTS (SELECT 1 FROM public.promo_credit_ledger l JOIN public.credit_earning_rules r ON r.code = split_part(l.ref, ':', 2) WHERE l.profile_id = v_uid AND r.gate AND l.ref LIKE 'earn:%') OR EXISTS (SELECT 1 FROM public.promo_credit_pending p WHERE p.profile_id = v_uid AND p.status = 'pending' AND p.rule_code IN (SELECT code FROM public.credit_earning_rules WHERE gate));
    FOR k IN 1..3 LOOP
        v_marcos := v_marcos || jsonb_build_object(
            'n', k,
            'amount_cents', k * v_step,
            'required_invitees', public._milestone_required(k),
            'money_ok', (v_promo + v_comm) >= k * v_step,
            'people_ok', v_done >= public._milestone_required(k),
            'own_ok', (k <> 1 OR v_own),
            'done', (v_promo + v_comm) >= k * v_step AND v_done >= public._milestone_required(k) AND (k <> 1 OR v_own));
    END LOOP;
    RETURN jsonb_build_object(
        'promo_cents', v_promo,
        'commission_cents', v_comm,
        'total_cents', v_promo + v_comm,
        'invitees_done', v_done,
        'step_cents', v_step,
        'pool_per_plan_cents', (SELECT referral_pool_cents FROM public.credit_settings WHERE id = 1),
        'saques_feitos', (SELECT COUNT(*) FROM public.promo_cashouts WHERE profile_id = v_uid AND status IN ('pending', 'paid')),
        'marcos', v_marcos,
        'pending_pool_cents', COALESCE((SELECT SUM(amount_cents) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'locked'), 0));
END
$$;;

DROP FUNCTION IF EXISTS public._missions_earned(uuid);
DROP FUNCTION IF EXISTS public._cycles_completed(bigint);
DROP FUNCTION IF EXISTS public._cycle_bound(integer);
DROP FUNCTION IF EXISTS public._cycle_amount(integer);
ALTER TABLE public.promo_cashouts DROP COLUMN IF EXISTS cycle_n;
COMMIT;
