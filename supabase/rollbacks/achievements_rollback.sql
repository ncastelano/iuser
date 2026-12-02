-- Rollback de 20261130000198_achievements.sql: tira o catálogo de conquistas (medalhas, títulos, placas), as concessões e o título exibido,
-- e devolve profile_points_events_totals à versão da E4.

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
    RETURN NEW;
END;
$function$

;

DROP TRIGGER IF EXISTS profile_points_events_totals ON public.profile_points_events;
CREATE TRIGGER profile_points_events_totals AFTER INSERT ON public.profile_points_events
    FOR EACH ROW EXECUTE FUNCTION public.profile_points_events_totals();
DROP FUNCTION IF EXISTS public.admin_revoke_achievement(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.admin_ship_plate(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.admin_grant_achievement(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.admin_set_achievement(uuid, text, boolean);
DROP FUNCTION IF EXISTS public.admin_achievements_overview();
DROP FUNCTION IF EXISTS public.equip_title(text);
DROP FUNCTION IF EXISTS public.my_achievements();
DROP FUNCTION IF EXISTS public.get_profile_achievements(text);
DROP FUNCTION IF EXISTS public._check_achievements(uuid);
DROP TABLE IF EXISTS public.profile_title_equipped;
DROP TABLE IF EXISTS public.profile_achievements;
DROP TABLE IF EXISTS public.achievements;
