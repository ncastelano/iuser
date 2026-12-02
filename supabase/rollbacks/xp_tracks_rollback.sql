-- Rollback de 20261130000190_xp_tracks.sql: devolve as funções da etapa 1 (definições tiradas do banco), tira os lançamentos
-- das atividades novas (descontando dos pontos de pessoa o que contava como pessoa), as regras/eventos novos, os gatilhos,
-- as colunas e as tabelas das trilhas. Aplique ANTES dos rollbacks da etapa 1.

DROP TRIGGER IF EXISTS profile_points_events_totals ON public.profile_points_events;
DROP TRIGGER IF EXISTS profile_points_events_fill ON public.profile_points_events;

CREATE OR REPLACE FUNCTION public._award_points(p_profile uuid, p_action text, p_ref text, p_at timestamp with time zone DEFAULT now(), p_enforce_limit boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.point_rules; v_today int; v_total int; v_new int;
BEGIN
    IF p_profile IS NULL THEN RETURN; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_profile) THEN RETURN; END IF;
    FOR r IN SELECT * FROM public.point_rules
              WHERE event = p_action AND is_active AND points <> 0
                AND (starts_at IS NULL OR p_at >= starts_at) AND (ends_at IS NULL OR p_at <= ends_at)
              ORDER BY action LOOP
        IF p_enforce_limit THEN
            IF r.daily_limit IS NOT NULL THEN
                SELECT count(*) INTO v_today FROM public.profile_points_events
                 WHERE profile_id = p_profile AND action = r.action AND kind = 'award' AND created_at >= public._iuser_day_start();
                IF v_today >= r.daily_limit THEN CONTINUE; END IF;
            END IF;
            IF r.max_total IS NOT NULL THEN
                SELECT count(*) INTO v_total FROM public.profile_points_events WHERE profile_id = p_profile AND action = r.action AND kind = 'award';
                IF v_total >= r.max_total THEN CONTINUE; END IF;
            END IF;
        END IF;
        INSERT INTO public.profile_points_events (profile_id, action, points, ref, created_at, kind, base_ref)
        VALUES (p_profile, r.action, r.points, p_ref, p_at, 'award', p_ref)
        ON CONFLICT (profile_id, action, ref) DO NOTHING;
        GET DIAGNOSTICS v_new = ROW_COUNT;
        IF v_new > 0 THEN
            INSERT INTO public.profile_points (profile_id, total) VALUES (p_profile, r.points)
            ON CONFLICT (profile_id) DO UPDATE SET total = public.profile_points.total + EXCLUDED.total, updated_at = now();
        END IF;
    END LOOP;
END; $function$

;

CREATE OR REPLACE FUNCTION public._revoke_points(p_profile uuid, p_event text, p_ref text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record; v_new int;
BEGIN
    IF p_profile IS NULL OR p_ref IS NULL THEN RETURN; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('points:' || p_profile::text || ':' || p_event || ':' || p_ref, 0));
    FOR a IN
        SELECT e.action, sum(e.points)::int AS net, count(*) FILTER (WHERE e.kind = 'reversal')::int AS reversals
          FROM public.profile_points_events e JOIN public.point_rules r ON r.action = e.action
         WHERE e.profile_id = p_profile AND r.event = p_event AND e.base_ref = p_ref
         GROUP BY e.action
    LOOP
        IF a.net <= 0 THEN CONTINUE; END IF;
        INSERT INTO public.profile_points_events (profile_id, action, points, ref, kind, base_ref, reason)
        VALUES (p_profile, a.action, -a.net, p_ref || '#estorno' || (a.reversals + 1), 'reversal', p_ref, left(p_reason, 120))
        ON CONFLICT (profile_id, action, ref) DO NOTHING;
        GET DIAGNOSTICS v_new = ROW_COUNT;
        IF v_new > 0 THEN
            UPDATE public.profile_points SET total = total - a.net, updated_at = now() WHERE profile_id = p_profile;
        END IF;
    END LOOP;
END;
$function$

;

CREATE OR REPLACE FUNCTION public._restore_points(p_profile uuid, p_event text, p_ref text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a record; v_new int;
BEGIN
    IF p_profile IS NULL OR p_ref IS NULL THEN RETURN; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('points:' || p_profile::text || ':' || p_event || ':' || p_ref, 0));
    FOR a IN
        SELECT e.action,
               sum(e.points) FILTER (WHERE e.kind = 'award')::int AS awarded,
               sum(e.points)::int AS net,
               count(*) FILTER (WHERE e.kind = 'restore')::int AS restores
          FROM public.profile_points_events e JOIN public.point_rules r ON r.action = e.action
         WHERE e.profile_id = p_profile AND r.event = p_event AND e.base_ref = p_ref
         GROUP BY e.action
    LOOP
        IF a.awarded IS NULL OR a.awarded <= 0 OR a.net >= a.awarded THEN CONTINUE; END IF;
        INSERT INTO public.profile_points_events (profile_id, action, points, ref, kind, base_ref, reason)
        VALUES (p_profile, a.action, a.awarded - a.net, p_ref || '#volta' || (a.restores + 1), 'restore', p_ref, 'atividade voltou a valer')
        ON CONFLICT (profile_id, action, ref) DO NOTHING;
        GET DIAGNOSTICS v_new = ROW_COUNT;
        IF v_new > 0 THEN
            UPDATE public.profile_points SET total = total + (a.awarded - a.net), updated_at = now() WHERE profile_id = p_profile;
        END IF;
    END LOOP;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.trg_points_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_owner uuid;
BEGIN
    IF NEW.buyer_id IS NULL THEN RETURN NEW; END IF;
    SELECT owner_id INTO v_owner FROM public.stores WHERE id = NEW.store_id;
    IF NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' AND v_owner IS DISTINCT FROM NEW.buyer_id THEN
        BEGIN
            PERFORM public._award_points(NEW.buyer_id, 'purchase_completed', NEW.id::text);
            PERFORM public._award_invite_activity(NEW.buyer_id, v_owner);
        EXCEPTION WHEN OTHERS THEN NULL; END;
    ELSIF OLD.status = 'paid' AND NEW.status IS DISTINCT FROM 'paid' THEN
        BEGIN
            PERFORM public._revoke_points(NEW.buyer_id, 'purchase_completed', NEW.id::text, 'o pedido deixou de estar pago');
            PERFORM public._revoke_invite_if_inactive(NEW.buyer_id, NEW.id);
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END; $function$

;

CREATE OR REPLACE FUNCTION public.trg_points_dispute()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.status = 'decided' AND OLD.status IS DISTINCT FROM 'decided' AND NEW.outcome IN ('driver_at_fault', 'store_at_fault')
       AND NEW.customer_id IS NOT NULL AND NEW.order_id IS NOT NULL THEN
        BEGIN
            PERFORM public._revoke_points(NEW.customer_id, 'purchase_completed', NEW.order_id::text, 'disputa de entrega decidida');
            PERFORM public._revoke_invite_if_inactive(NEW.customer_id, NEW.order_id);
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.trg_points_ride_invite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' AND NEW.order_id IS NULL THEN
        BEGIN PERFORM public._award_invite_activity(NEW.requester_id, NEW.driver_id); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.trg_points_appointment_invite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
        BEGIN PERFORM public._award_invite_activity(NEW.customer_id, COALESCE(NEW.provider_profile_id, NEW.owner_id)); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.get_my_points()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'total', COALESCE((SELECT total FROM public.profile_points WHERE profile_id = auth.uid()), 0),
        'rules', COALESCE((SELECT jsonb_agg(jsonb_build_object('action', r.action, 'label', r.label, 'description', r.description,
                    'points', r.points, 'daily_limit', r.daily_limit) ORDER BY r.sort_order) FROM public.point_rules r
                    WHERE r.is_active AND r.points > 0 AND (r.starts_at IS NULL OR r.starts_at <= now()) AND (r.ends_at IS NULL OR r.ends_at >= now())), '[]'::jsonb),
        'by_action', COALESCE((SELECT jsonb_agg(jsonb_build_object('action', e.action, 'times', e.times, 'points', e.pts)) FROM (
                    SELECT action, count(*) FILTER (WHERE net <> 0) AS times, sum(net) AS pts
                      FROM (SELECT action, base_ref, sum(points) AS net FROM public.profile_points_events
                             WHERE profile_id = auth.uid() GROUP BY action, base_ref) b
                     GROUP BY action) e), '[]'::jsonb)
    ) WHERE auth.uid() IS NOT NULL;
$function$

;

UPDATE public.profile_points pp SET total = pp.total - x.s, updated_at = now()
  FROM (SELECT profile_id, sum(points) AS s FROM public.profile_points_events
         WHERE action IN ('sale_completed', 'ride_completed_driver', 'delivery_completed_driver', 'service_completed_provider', 'ride_completed_passenger')
           AND counts_person GROUP BY profile_id) x
 WHERE x.profile_id = pp.profile_id;
DELETE FROM public.profile_points_events
 WHERE action IN ('sale_completed', 'ride_completed_driver', 'delivery_completed_driver', 'service_completed_provider', 'ride_completed_passenger');
DELETE FROM public.point_rules
 WHERE action IN ('sale_completed', 'ride_completed_driver', 'delivery_completed_driver', 'service_completed_provider', 'ride_completed_passenger');
DELETE FROM public.point_events
 WHERE event IN ('sale_completed', 'ride_completed_driver', 'delivery_completed_driver', 'service_completed_provider', 'ride_completed_passenger');

DROP TRIGGER IF EXISTS point_rules_fill_track ON public.point_rules;
DROP FUNCTION IF EXISTS public.point_rules_fill_track();
DROP FUNCTION IF EXISTS public.profile_points_events_totals();
DROP FUNCTION IF EXISTS public.profile_points_events_fill();
DROP INDEX IF EXISTS public.profile_points_events_track_idx;
ALTER TABLE public.profile_points_events DROP COLUMN IF EXISTS counts_person, DROP COLUMN IF EXISTS track;
ALTER TABLE public.point_rules DROP COLUMN IF EXISTS counts_person, DROP COLUMN IF EXISTS track;
ALTER TABLE public.point_events DROP COLUMN IF EXISTS counts_person, DROP COLUMN IF EXISTS track;
DROP TABLE IF EXISTS public.profile_track_points;
DROP TABLE IF EXISTS public.xp_tracks;
