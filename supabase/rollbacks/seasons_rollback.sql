-- Rollback de 20261130000201_seasons.sql: volta o gatilho de totais (E6) e o preenchimento do lançamento (E2),
-- tira as temporadas, o ranking e o job diário. O XP permanente NÃO é tocado por esta etapa.

CREATE OR REPLACE FUNCTION public.profile_points_events_totals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    BEGIN PERFORM public._check_achievements(NEW.profile_id); EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.profile_points_events_fill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.kind IS DISTINCT FROM 'award' THEN
        SELECT o.track, o.counts_person INTO NEW.track, NEW.counts_person
          FROM public.profile_points_events o
         WHERE o.profile_id = NEW.profile_id AND o.action = NEW.action AND o.base_ref = NEW.base_ref AND o.kind = 'award'
         LIMIT 1;
    END IF;
    IF NEW.track IS NULL OR NEW.counts_person IS NULL THEN
        SELECT COALESCE(NEW.track, r.track), COALESCE(NEW.counts_person, r.counts_person) INTO NEW.track, NEW.counts_person
          FROM public.point_rules r WHERE r.action = NEW.action;
    END IF;
    NEW.track := COALESCE(NEW.track, 'consumidor');
    NEW.counts_person := COALESCE(NEW.counts_person, true);
    RETURN NEW;
END;
$function$

;

SELECT cron.unschedule('season-roll') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'season-roll');
DROP FUNCTION IF EXISTS public.season_roll();
DROP FUNCTION IF EXISTS public.admin_season_overview();
DROP FUNCTION IF EXISTS public.admin_season_restart(uuid);
DROP FUNCTION IF EXISTS public.admin_season_length(uuid, integer);
DROP FUNCTION IF EXISTS public.get_season_ranking(text, integer);
DROP FUNCTION IF EXISTS public.my_season_position(text);
DROP FUNCTION IF EXISTS public._season_close(uuid);
DROP FUNCTION IF EXISTS public._active_season_id();
DROP INDEX IF EXISTS public.profile_points_events_season_idx;
ALTER TABLE public.profile_points_events DROP COLUMN IF EXISTS season_id;
DROP TABLE IF EXISTS public.season_results;
DROP TABLE IF EXISTS public.season_track_points;
DROP TABLE IF EXISTS public.season_settings;
DROP TABLE IF EXISTS public.seasons;
