-- Rollback de 20261215000700_withdrawal_asks_cpf.sql
-- Volta a função de 2 argumentos (como estava na 20261130000269). O CPF que
-- já foi gravado pelos saques NÃO é apagado (é dado da conta).

DROP FUNCTION IF EXISTS public.gamification_cashout(text, text, text);

CREATE OR REPLACE FUNCTION public.gamification_cashout(p_pix_key text, p_pix_type text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_levels integer[];
    v_amount integer;
    v_id uuid := gen_random_uuid();
    v_lvl integer;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para sacar' USING ERRCODE = '42501'; END IF;
    IF p_pix_key IS NULL OR btrim(p_pix_key) = '' OR p_pix_type NOT IN ('cpf', 'cnpj', 'email', 'phone', 'random') THEN
        RAISE EXCEPTION 'Informe uma chave Pix válida' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('gamification_cashout:' || v_uid::text, 0));
    IF EXISTS (SELECT 1 FROM public.gamification_cashouts WHERE profile_id = v_uid AND status = 'pending') THEN
        RAISE EXCEPTION 'Você já tem um saque aguardando pagamento' USING ERRCODE = '22023';
    END IF;

    v_levels := public._gam_cashable_levels(v_uid);
    IF v_levels IS NULL OR array_length(v_levels, 1) IS NULL THEN
        RAISE EXCEPTION 'Nenhum nível completo para sacar ainda' USING ERRCODE = '22023';
    END IF;
    SELECT SUM(budget_cents) INTO v_amount FROM public.gamification_levels WHERE level = ANY (v_levels);

    INSERT INTO public.gamification_cashouts (id, profile_id, amount_cents, levels, pix_key, pix_key_type)
    VALUES (v_id, v_uid, v_amount, v_levels, btrim(p_pix_key), p_pix_type);
    FOREACH v_lvl IN ARRAY v_levels LOOP
        INSERT INTO public.gamification_level_payouts (profile_id, level, cashout_id) VALUES (v_uid, v_lvl, v_id);
    END LOOP;

    RETURN jsonb_build_object('cashout_id', v_id, 'amount_cents', v_amount, 'levels', v_levels, 'status', 'pending');
END
$function$;

GRANT EXECUTE ON FUNCTION public.gamification_cashout(text, text) TO authenticated, service_role;
