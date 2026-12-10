-- 20261130000254_credit_cashout_per_milestone.sql
-- Decisão do dono (10/12/2026): o primeiro marco (R$ 100) já libera saque e cada marco libera o seu.
-- O saque passa a levar só os marcos de R$ 100 já atingidos (múltiplos de R$ 100); o resto fica no saldo.
-- Rollback: supabase/rollbacks/credit_cashout_per_milestone_rollback.sql
UPDATE public.credit_settings SET cashout_min_cents = 10000, updated_at = now() WHERE id = 1;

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
    v_amount bigint;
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
    v_min := (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1);
    v_bal := public._promo_balance(v_uid);
    IF v_bal < v_min THEN
        RAISE EXCEPTION 'O saque libera a partir de R$ %', (v_min / 100)::text USING ERRCODE = '22023';
    END IF;
    -- Saca só os marcos atingidos: o que passa do último marco de R$ 100 continua no saldo.
    v_amount := (v_bal / v_min) * v_min;

    INSERT INTO public.promo_cashouts (id, profile_id, amount_cents, pix_key, pix_key_type)
    VALUES (v_id, v_uid, v_amount, btrim(p_pix_key), p_pix_type);
    INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
    VALUES (v_uid, -v_amount, 'Saque por Pix', 'cashout:' || v_id::text);

    RETURN jsonb_build_object('cashout_id', v_id, 'amount_cents', v_amount, 'status', 'pending');
END
$$;
REVOKE ALL ON FUNCTION public.request_promo_cashout(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_promo_cashout(text, text) TO authenticated;
