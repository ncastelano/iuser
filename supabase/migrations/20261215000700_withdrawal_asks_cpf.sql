-- 20261215000700_withdrawal_asks_cpf.sql
--
-- O CPF/CNPJ deixa de ser pedido no cadastro. Ele passa a ser pedido na hora
-- de SACAR (saldo iUser). Quem já tem CPF/CNPJ na conta não é perguntado de
-- novo. Quem não tem, informa aqui e o número é gravado no próprio perfil,
-- com as mesmas travas de unicidade que existiam no cadastro.
--
-- Mudança de assinatura: a função de 2 argumentos vira uma de 3, com
-- p_cpf_cnpj opcional. Quem chama com 2 argumentos (app atual) continua
-- funcionando; sem CPF na conta o banco responde com a dica cpf_required.

DROP FUNCTION IF EXISTS public.gamification_cashout(text, text);

CREATE OR REPLACE FUNCTION public.gamification_cashout(p_pix_key text, p_pix_type text, p_cpf_cnpj text DEFAULT NULL)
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
    v_cpf_atual text;
    v_cpf_novo text;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para sacar' USING ERRCODE = '42501'; END IF;
    IF p_pix_key IS NULL OR btrim(p_pix_key) = '' OR p_pix_type NOT IN ('cpf', 'cnpj', 'email', 'phone', 'random') THEN
        RAISE EXCEPTION 'Informe uma chave Pix válida' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('gamification_cashout:' || v_uid::text, 0));

    -- CPF/CNPJ: pedido na hora do saque, uma vez só por conta.
    SELECT NULLIF(btrim(cpf_cnpj), '') INTO v_cpf_atual FROM public.profiles WHERE id = v_uid;
    IF v_cpf_atual IS NULL THEN
        v_cpf_novo := regexp_replace(coalesce(p_cpf_cnpj, ''), '\D', '', 'g');
        IF length(v_cpf_novo) NOT IN (11, 14) THEN
            RAISE EXCEPTION 'Informe o seu CPF (11 números) ou CNPJ (14 números) para sacar'
                USING ERRCODE = '22023', HINT = 'cpf_required';
        END IF;
        IF EXISTS (SELECT 1 FROM public.profiles WHERE cpf_cnpj = v_cpf_novo AND id <> v_uid) THEN
            RAISE EXCEPTION 'Este CPF/CNPJ já está ligado a outra conta' USING ERRCODE = '22023', HINT = 'cpf_taken';
        END IF;
        UPDATE public.profiles SET cpf_cnpj = v_cpf_novo, updated_at = now() WHERE id = v_uid;
    END IF;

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

REVOKE ALL ON FUNCTION public.gamification_cashout(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gamification_cashout(text, text, text) TO authenticated, service_role;
