-- iUser Conquistas, etapa 4 — GRADUAÇÃO PELO XP DA TRILHA RECRUTADOR (decisão do dono, 01/12/2026)
--
-- A graduação sobe pelo XP da trilha Recrutador (min_track_xp de cada nível), e não mais pelo número de indicados diretos.
--   • Cada indicado ativo que faz uma atividade real dá 200 XP (regra invite_signup). Os limites antigos viram XP assim:
--     Bronze 5 indicados = 1.000 XP · Prata 10 = 2.000 · Ouro 15 = 3.000 · Platina 18 = 3.600 · Diamante 20 = 4.000.
--   • Platina ATIVADA com 18 indicados (3.600 XP) e comissão 65% (decisão do dono).
--   • A graduação NUNCA desce (highest_level_id só sobe), como sempre foi: quem já está num nível continua nele.
--   • Quando o XP do Recrutador muda, a graduação é recalculada na hora (gatilho no livro de pontos).
--   • Ninguém sobe por causa desta migração sem ter o XP: o recálculo só confirma o que o XP já permite.
-- Rollback: supabase/rollbacks/graduacao_por_xp_rollback.sql

ALTER TABLE public.network_levels ADD COLUMN IF NOT EXISTS min_track_xp integer NOT NULL DEFAULT 0;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'network_levels_min_track_xp_check') THEN
        ALTER TABLE public.network_levels ADD CONSTRAINT network_levels_min_track_xp_check CHECK (min_track_xp >= 0);
    END IF;
END $$;

UPDATE public.network_levels SET min_track_xp = CASE lower(btrim(name))
        WHEN 'inicial' THEN 0
        WHEN 'bronze' THEN 1000
        WHEN 'prata' THEN 2000
        WHEN 'ouro' THEN 3000
        WHEN 'platina' THEN 3600
        WHEN 'diamante' THEN 4000
        ELSE min_track_xp END,
    updated_at = now();

-- Platina ligada (18 indicados = 3.600 XP).
UPDATE public.network_levels SET is_active = true, min_direct_referrals = 18, updated_at = now() WHERE lower(btrim(name)) = 'platina';

-- XP do Recrutador de uma pessoa (0 se não tem).
CREATE OR REPLACE FUNCTION public._recruiter_xp(p_user uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT COALESCE((SELECT total FROM public.profile_track_points WHERE profile_id = p_user AND track = 'recrutador'), 0)::integer
$$;

-- O nível exige o XP do Recrutador (antes: indicados diretos).
CREATE OR REPLACE FUNCTION public._level_requirements_met(p_user uuid, p_level network_levels)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT public._recruiter_xp(p_user) >= p_level.min_track_xp;
$function$;

-- Cada ponto do Recrutador recalcula a graduação na hora (o resto do livro, como antes).
CREATE OR REPLACE FUNCTION public.profile_points_events_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    INSERT INTO public.profile_track_points (profile_id, track, total) VALUES (NEW.profile_id, NEW.track, NEW.points)
    ON CONFLICT (profile_id, track) DO UPDATE SET total = public.profile_track_points.total + EXCLUDED.total, updated_at = now();
    IF NEW.counts_person THEN
        INSERT INTO public.profile_points (profile_id, total) VALUES (NEW.profile_id, NEW.points)
        ON CONFLICT (profile_id) DO UPDATE SET total = public.profile_points.total + EXCLUDED.total, updated_at = now();
    END IF;
    IF NEW.track = 'recrutador' THEN
        BEGIN PERFORM public.check_and_upgrade_user_level(NEW.profile_id); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$$;

-- Recalcula a graduação de quem tem XP de Recrutador ou indicados (só sobe; nunca desce).
DO $$
DECLARE r record;
BEGIN
    FOR r IN
        SELECT DISTINCT id FROM (
            SELECT profile_id AS id FROM public.profile_track_points WHERE track = 'recrutador' AND total > 0
            UNION
            SELECT upline_id AS id FROM public.profiles WHERE upline_id IS NOT NULL
        ) x WHERE id IS NOT NULL
    LOOP
        BEGIN PERFORM public.check_and_upgrade_user_level(r.id); EXCEPTION WHEN OTHERS THEN NULL; END;
    END LOOP;
END $$;

-- "Minha graduação": o progresso até o próximo nível é pelo XP do Recrutador (e o XP aparece).
DO $$
DECLARE v text;
BEGIN
    SELECT pg_get_functiondef('public.get_my_graduation'::regproc) INTO v;
    IF position('recruiter_xp' IN v) = 0 THEN
        v := replace(v, '    v_directs := public._count_valid_directs(v_me);',
                        '    v_directs := public._count_valid_directs(v_me);' || E'\n' || '    v_xp := public._recruiter_xp(v_me);');
        v := replace(v, '    v_settings public.network_settings;', '    v_settings public.network_settings;' || E'\n' || '    v_xp integer;');
        v := replace(v, '''direct_referrals'', v_directs,', '''direct_referrals'', v_directs, ''recruiter_xp'', v_xp, ''next_min_track_xp'', v_next.min_track_xp,');
        v := replace(v, 'WHEN v_next.min_direct_referrals <= 0 THEN 100', 'WHEN v_next.min_track_xp <= 0 THEN 100');
        v := replace(v, 'ELSE LEAST(100, floor(v_directs * 100.0 / v_next.min_direct_referrals)) END', 'ELSE LEAST(100, floor(v_xp * 100.0 / v_next.min_track_xp)) END');
        IF position('recruiter_xp' IN v) = 0 OR position('v_xp * 100.0' IN v) = 0 THEN
            RAISE EXCEPTION 'não consegui ajustar get_my_graduation (texto mudou)';
        END IF;
        EXECUTE v;
    END IF;
END $$;

-- Patente da trilha Recrutador = graduação; mostra o próximo nível e quanto falta de XP.
CREATE OR REPLACE FUNCTION public.track_rank_info(p_profile uuid, p_track text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_xp integer; v_cur public.track_ranks; v_next public.track_ranks; v_lvl public.network_levels; v_nlvl public.network_levels;
BEGIN
    IF p_profile IS NULL THEN RETURN NULL; END IF;
    IF p_track = 'recrutador' THEN
        v_xp := public._recruiter_xp(p_profile);
        SELECT * INTO v_lvl FROM public.network_levels WHERE id = public._effective_level_id(p_profile);
        SELECT * INTO v_nlvl FROM public.network_levels WHERE is_active AND level_order > COALESCE(v_lvl.level_order, 0) ORDER BY level_order LIMIT 1;
        RETURN jsonb_build_object('kind', 'graduacao', 'code', lower(v_lvl.name), 'name', COALESCE(v_lvl.name, 'Inicial'),
                                  'min_xp', v_lvl.min_track_xp, 'xp', v_xp,
                                  'next_name', v_nlvl.name, 'next_min_xp', v_nlvl.min_track_xp,
                                  'xp_to_next', CASE WHEN v_nlvl.id IS NULL THEN NULL ELSE GREATEST(0, v_nlvl.min_track_xp - v_xp) END);
    END IF;
    SELECT COALESCE(total, 0) INTO v_xp FROM public.profile_track_points WHERE profile_id = p_profile AND track = p_track;
    v_xp := COALESCE(v_xp, 0);
    SELECT * INTO v_cur FROM public.track_ranks WHERE track = p_track AND min_xp <= v_xp ORDER BY min_xp DESC LIMIT 1;
    SELECT * INTO v_next FROM public.track_ranks WHERE track = p_track AND min_xp > v_xp ORDER BY min_xp ASC LIMIT 1;
    IF v_cur.code IS NULL THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('kind', 'xp', 'code', v_cur.code, 'name', v_cur.name, 'min_xp', v_cur.min_xp, 'xp', v_xp,
                              'next_name', v_next.name, 'next_min_xp', v_next.min_xp,
                              'xp_to_next', CASE WHEN v_next.min_xp IS NULL THEN NULL ELSE v_next.min_xp - v_xp END);
END $$;

REVOKE ALL ON FUNCTION public._recruiter_xp(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.track_rank_info(uuid, text) FROM PUBLIC, anon, authenticated;
