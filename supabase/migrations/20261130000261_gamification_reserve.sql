-- 20261130000261_gamification_reserve.sql
-- Ajuste da gamificação (10/12/2026): cada venda de plano vale R$ 50 de dinheiro real. Só o valor do nível
-- (R$ 30 → R$ 50) conta no orçamento de R$ 100 do nível; o restante (R$ 50 − valor do nível) vai para a
-- RESERVA do mesmo nível. A reserva fica travada e só entra no orçamento quando a pessoa cumpre as missões de
-- dinheiro daquele nível (cada uma paga do valor dela). Reserva que sobrar com o nível completo vira uma missão
-- já paga no nível seguinte. Venda de plano pode repetir (contador); as demais missões não repetem no nível.
-- Depende de 20261130000260. Rollback: supabase/rollbacks/gamification_reserve_rollback.sql
BEGIN;

ALTER TABLE public.gamification_levels ADD COLUMN IF NOT EXISTS sale_cents integer NOT NULL DEFAULT 5000 CHECK (sale_cents > 0);
ALTER TABLE public.gamification_ledger ADD COLUMN IF NOT EXISTS reserve_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.gamification_ledger DROP CONSTRAINT IF EXISTS gamification_ledger_kind_check;
ALTER TABLE public.gamification_ledger ADD CONSTRAINT gamification_ledger_kind_check CHECK (kind IN ('plan', 'money', 'xp', 'carry'));

CREATE OR REPLACE FUNCTION public._gam_reserve(p_profile uuid, p_level integer)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT COALESCE(SUM(reserve_cents), 0)::bigint FROM public.gamification_ledger WHERE profile_id = p_profile AND level = p_level
$$;

CREATE OR REPLACE FUNCTION public._gam_carry(p_profile uuid, p_level integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_budget integer;
    v_res bigint;
BEGIN
    IF p_level >= 7 THEN RETURN; END IF;
    SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = p_level;
    IF public._gam_money(p_profile, p_level) < v_budget THEN RETURN; END IF;
    v_res := public._gam_reserve(p_profile, p_level);
    IF v_res <= 0 THEN RETURN; END IF;
    IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = p_level AND kind = 'carry') THEN RETURN; END IF;
    INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, reserve_cents, xp, ref)
    VALUES (p_profile, p_level, 'carry_saida', 'carry', 0, -v_res, 0, 'carry-out:' || p_level || ':' || p_profile::text);
    INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, reserve_cents, xp, ref)
    VALUES (p_profile, p_level + 1, 'carry_entrada', 'carry', v_res, 0, 0, 'carry-in:' || p_level || ':' || p_profile::text);
END
$$;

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
BEGIN
    IF v_uid IS NULL THEN RETURN NULL; END IF;
    SELECT COALESCE(SUM(xp), 0) INTO v_xp FROM public.gamification_ledger WHERE profile_id = v_uid;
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
                'times', (SELECT COUNT(*) FROM public.gamification_ledger g WHERE g.profile_id = v_uid AND g.level = l.level AND g.code = m.code AND g.kind IN ('plan', 'money', 'xp')),
                'done', EXISTS (SELECT 1 FROM public.gamification_ledger g WHERE g.profile_id = v_uid AND g.level = l.level AND g.code = m.code AND g.kind IN ('plan', 'money', 'xp')))
            ORDER BY m.code), '[]'::jsonb)
            FROM public.gamification_missions m WHERE m.level = l.level AND m.is_active))
        ORDER BY l.level)
      INTO v_levels FROM public.gamification_levels l;
    RETURN jsonb_build_object('current_level', public._gam_current_level(v_uid), 'xp_total', v_xp, 'levels', v_levels);
END
$$;
REVOKE ALL ON FUNCTION public.gamification_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gamification_status() TO authenticated;

COMMIT;
