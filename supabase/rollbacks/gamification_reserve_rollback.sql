-- Rollback de 20261130000261_gamification_reserve.sql. Gerado a partir das definições das migrações anteriores (não de memória).
-- Reverter em ordem: 263 -> 262 -> 261 -> 259 -> 258.
BEGIN;
-- Os saques (262/263) dependem das funções atuais: reverta 263 e 262 antes.
DELETE FROM public.gamification_ledger WHERE kind = 'carry';
ALTER TABLE public.gamification_ledger DROP CONSTRAINT IF EXISTS gamification_ledger_kind_check;
ALTER TABLE public.gamification_ledger ADD CONSTRAINT gamification_ledger_kind_check CHECK (kind IN ('plan', 'money', 'xp'));
ALTER TABLE public.gamification_ledger DROP COLUMN IF EXISTS reserve_cents;
ALTER TABLE public.gamification_levels DROP COLUMN IF EXISTS sale_cents;
DROP FUNCTION IF EXISTS public._gam_carry(uuid, integer);
DROP FUNCTION IF EXISTS public._gam_reserve(uuid, integer);
CREATE OR REPLACE FUNCTION public.gamification_award(p_profile uuid, p_code text, p_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_level integer;
    v_m public.gamification_missions%ROWTYPE;
    v_budget integer;
    v_room bigint;
    v_take bigint;
    v_remaining bigint;
    v_lvl integer;
    v_first boolean := true;
    v_lost bigint := 0;
    v_xp integer := 0;
    v_money bigint := 0;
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
    IF v_m.kind <> 'plan' AND EXISTS (
        SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'already_done_in_level', 'level', v_level);
    END IF;

    IF v_m.kind = 'plan' THEN
        v_remaining := v_m.value_cents;
        v_lvl := v_level;
        WHILE v_remaining > 0 AND v_lvl <= 7 LOOP
            SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_lvl;
            v_room := GREATEST(v_budget - public._gam_money(p_profile, v_lvl), 0);
            v_take := LEAST(v_remaining, v_room);
            IF v_take > 0 OR v_first THEN
                INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, xp, ref)
                VALUES (p_profile, v_lvl, p_code, 'plan', v_take, CASE WHEN v_first THEN v_m.xp ELSE 0 END, p_ref);
                IF v_first THEN v_xp := v_m.xp; END IF;
                v_money := v_money + v_take;
                v_first := false;
            END IF;
            v_remaining := v_remaining - v_take;
            v_lvl := v_lvl + 1;
        END LOOP;
        v_lost := v_remaining;
    ELSE
        SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_level;
        v_room := GREATEST(v_budget - public._gam_money(p_profile, v_level), 0);
        v_take := LEAST(v_m.value_cents, v_room);
        INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, xp, ref)
        VALUES (p_profile, v_level, p_code, v_m.kind, v_take, v_m.xp, p_ref);
        v_xp := v_m.xp;
        v_money := v_take;
        v_lost := v_m.value_cents - v_take;
    END IF;

    RETURN jsonb_build_object('ok', true, 'level', v_level, 'code', p_code, 'money_cents', v_money,
                              'xp', v_xp, 'lost_cents', v_lost);
END
$$;;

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
        'level', l.level, 'multiplier', l.multiplier, 'budget_cents', l.budget_cents,
        'money_cents', public._gam_money(v_uid, l.level),
        'complete', public._gam_money(v_uid, l.level) >= l.budget_cents,
        'xp', (SELECT COALESCE(SUM(g.xp), 0) FROM public.gamification_ledger g WHERE g.profile_id = v_uid AND g.level = l.level))
        ORDER BY l.level)
      INTO v_levels FROM public.gamification_levels l;
    RETURN jsonb_build_object('current_level', public._gam_current_level(v_uid), 'xp_total', v_xp, 'levels', v_levels);
END
$$;;
COMMIT;
