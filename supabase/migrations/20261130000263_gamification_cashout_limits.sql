-- 20261130000263_gamification_cashout_limits.sql
-- Fecha o que faltava para a gamificação ir a produção:
-- 1) SAQUE POR NÍVEL: cada nível completo (R$ 100) pode ser sacado por Pix uma vez. Um pedido cobre todos os níveis
--    completos ainda não pagos. O pagamento é feito por fora (saque automatizado fica para o futuro).
-- 2) LIMITES ANTIABUSO: o total de dinheiro de ações por dia é limitado (credit_settings.daily_cap_cents, R$ 50).
--    Cada missão de dinheiro já vale uma vez por nível (regra da especificação).
--    Venda de plano não tem teto diário (é a fonte do dinheiro).
-- Depende de 20261130000262. Rollback: supabase/rollbacks/gamification_cashout_limits_rollback.sql
BEGIN;

-- Missões de dinheiro já não repetem dentro do nível (regra da especificação): esse é o limite antiabuso.
-- Limite diário por missão ficou de fora de propósito (nunca seria atingido; ver teste de 10/12/2026).
ALTER TABLE public.gamification_missions ADD COLUMN IF NOT EXISTS daily_limit integer CHECK (daily_limit IS NULL OR daily_limit > 0);

CREATE TABLE IF NOT EXISTS public.gamification_cashouts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid NOT NULL,
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    levels integer[] NOT NULL,
    pix_key text NOT NULL,
    pix_key_type text NOT NULL CHECK (pix_key_type IN ('cpf', 'cnpj', 'email', 'phone', 'random')),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.gamification_level_payouts (
    profile_id uuid NOT NULL,
    level integer NOT NULL REFERENCES public.gamification_levels(level),
    cashout_id uuid NOT NULL REFERENCES public.gamification_cashouts(id),
    PRIMARY KEY (profile_id, level)
);
ALTER TABLE public.gamification_cashouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gamification_level_payouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gamification_cashouts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.gamification_level_payouts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.gamification_award(p_profile uuid, p_code text, p_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
    v_res bigint;
    v_dia timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    v_cap integer;
    v_dia_missao bigint;
    v_dia_dinheiro bigint;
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
        SELECT daily_cap_cents INTO v_cap FROM public.credit_settings WHERE id = 1;
        SELECT COALESCE(SUM(money_cents), 0) INTO v_dia_dinheiro FROM public.gamification_ledger
         WHERE profile_id = p_profile AND kind = 'money' AND created_at >= v_dia;
        IF v_m.value_cents > 0 AND v_dia_dinheiro + v_m.value_cents > COALESCE(v_cap, 5000) THEN
            RETURN jsonb_build_object('ok', false, 'reason', 'daily_cap', 'level', v_level);
        END IF;
        v_res := public._gam_reserve(p_profile, v_level);
        IF v_m.value_cents > 0 AND v_res < v_m.value_cents THEN
            RETURN jsonb_build_object('ok', false, 'reason', 'waiting_reserve', 'level', v_level,
                                      'needed_cents', v_m.value_cents, 'available_cents', v_res);
        END IF;
        SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_level;
        v_room := GREATEST(v_budget - public._gam_money(p_profile, v_level), 0);
        v_take := LEAST(v_m.value_cents, v_room);
        INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, reserve_cents, xp, ref)
        VALUES (p_profile, v_level, p_code, v_m.kind, v_take, -v_take, v_m.xp, p_ref);
        v_xp := v_m.xp;
        v_money := v_take;
        v_lost := v_m.value_cents - v_take;
        PERFORM public._gam_carry(p_profile, v_level);
    END IF;

    RETURN jsonb_build_object('ok', true, 'level', v_level, 'code', p_code, 'money_cents', v_money,
                              'xp', v_xp, 'lost_cents', v_lost);
END
$$;
REVOKE ALL ON FUNCTION public.gamification_award(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._gam_cashable_levels(p_profile uuid)
RETURNS integer[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT COALESCE(array_agg(l.level ORDER BY l.level), ARRAY[]::integer[])
      FROM public.gamification_levels l
     WHERE public._gam_money(p_profile, l.level) >= l.budget_cents
       AND NOT EXISTS (SELECT 1 FROM public.gamification_level_payouts p WHERE p.profile_id = p_profile AND p.level = l.level)
$$;

CREATE OR REPLACE FUNCTION public.gamification_cashout(p_pix_key text, p_pix_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
    IF NOT COALESCE((SELECT enabled FROM public.credit_settings WHERE id = 1), true) THEN
        RAISE EXCEPTION 'Os saques estão pausados agora' USING ERRCODE = '22023';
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
$$;
REVOKE ALL ON FUNCTION public.gamification_cashout(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gamification_cashout(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.gamification_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_levels jsonb;
    v_xp bigint;
    v_cash integer[];
BEGIN
    IF v_uid IS NULL THEN RETURN NULL; END IF;
    SELECT COALESCE(SUM(xp), 0) INTO v_xp FROM public.gamification_ledger WHERE profile_id = v_uid;
    v_cash := public._gam_cashable_levels(v_uid);
    SELECT jsonb_agg(jsonb_build_object(
        'level', l.level,
        'multiplier', l.multiplier,
        'budget_cents', l.budget_cents,
        'money_cents', public._gam_money(v_uid, l.level),
        'reserve_cents', public._gam_reserve(v_uid, l.level),
        'complete', public._gam_money(v_uid, l.level) >= l.budget_cents,
        'xp', (SELECT COALESCE(SUM(g.xp), 0) FROM public.gamification_ledger g WHERE g.profile_id = v_uid AND g.level = l.level),
        'missions', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                'code', m.code, 'label', m.label, 'kind', m.kind, 'value_cents', m.value_cents, 'xp', m.xp,
                'daily_limit', m.daily_limit,
                'times', (SELECT COUNT(*) FROM public.gamification_ledger g WHERE g.profile_id = v_uid AND g.level = l.level AND g.code = m.code AND g.kind IN ('plan', 'money', 'xp')),
                'done', EXISTS (SELECT 1 FROM public.gamification_ledger g WHERE g.profile_id = v_uid AND g.level = l.level AND g.code = m.code AND g.kind IN ('plan', 'money', 'xp')))
            ORDER BY m.code), '[]'::jsonb)
            FROM public.gamification_missions m WHERE m.level = l.level AND m.is_active))
        ORDER BY l.level)
      INTO v_levels FROM public.gamification_levels l;
    RETURN jsonb_build_object(
        'current_level', public._gam_current_level(v_uid),
        'xp_total', v_xp,
        'cashable_cents', COALESCE((SELECT SUM(budget_cents) FROM public.gamification_levels WHERE level = ANY (v_cash)), 0),
        'pending_cashout', EXISTS (SELECT 1 FROM public.gamification_cashouts WHERE profile_id = v_uid AND status = 'pending'),
        'levels', v_levels);
END
$$;
REVOKE ALL ON FUNCTION public.gamification_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gamification_status() TO authenticated;

COMMIT;
