-- Rollback de 20261130000188_points_reversal_invite.sql: devolve as funções como estavam antes (definições tiradas do banco),
-- remove os gatilhos de estorno/convite e as funções novas. Os lançamentos de estorno já gravados ficam no histórico (o total
-- de cada pessoa não é recalculado): para desfazê-los, some os lançamentos kind <> 'award' de volta em profile_points.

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
                 WHERE profile_id = p_profile AND action = r.action AND created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
                IF v_today >= r.daily_limit THEN CONTINUE; END IF;
            END IF;
            IF r.max_total IS NOT NULL THEN
                SELECT count(*) INTO v_total FROM public.profile_points_events WHERE profile_id = p_profile AND action = r.action;
                IF v_total >= r.max_total THEN CONTINUE; END IF;
            END IF;
        END IF;
        INSERT INTO public.profile_points_events (profile_id, action, points, ref, created_at) VALUES (p_profile, r.action, r.points, p_ref, p_at)
        ON CONFLICT (profile_id, action, ref) DO NOTHING;
        GET DIAGNOSTICS v_new = ROW_COUNT;
        IF v_new > 0 THEN
            INSERT INTO public.profile_points (profile_id, total) VALUES (p_profile, r.points)
            ON CONFLICT (profile_id) DO UPDATE SET total = public.profile_points.total + EXCLUDED.total, updated_at = now();
        END IF;
    END LOOP;
END; $function$

;

CREATE OR REPLACE FUNCTION public.trg_points_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' AND NEW.buyer_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = NEW.store_id AND s.owner_id = NEW.buyer_id) THEN
        BEGIN PERFORM public._award_points(NEW.buyer_id, 'purchase_completed', NEW.id::text); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END; $function$

;

CREATE OR REPLACE FUNCTION public.trg_points_invite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.upline_id IS NOT NULL AND NEW.upline_id <> NEW.id
       AND (TG_OP = 'INSERT' OR NEW.upline_id IS DISTINCT FROM OLD.upline_id) THEN
        PERFORM public._award_points(NEW.upline_id, 'invite_signup', NEW.id::text);
    END IF;
    RETURN NEW;
END; $function$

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
                    SELECT action, count(*) AS times, sum(points) AS pts FROM public.profile_points_events WHERE profile_id = auth.uid() GROUP BY action) e), '[]'::jsonb)
    ) WHERE auth.uid() IS NOT NULL;
$function$

;

DROP TRIGGER IF EXISTS delivery_disputes_points ON public.delivery_disputes;
DROP TRIGGER IF EXISTS product_reviews_points_revoke ON public.product_reviews;
DROP TRIGGER IF EXISTS follows_points_revoke ON public.follows;
DROP TRIGGER IF EXISTS products_points_revoke ON public.products;
DROP TRIGGER IF EXISTS content_moderation_points ON public.content_moderation;
DROP TRIGGER IF EXISTS ride_requests_points_invite ON public.ride_requests;
DROP TRIGGER IF EXISTS appointments_points_invite ON public.appointments;
DROP FUNCTION IF EXISTS public.trg_points_dispute();
DROP FUNCTION IF EXISTS public.trg_points_review_revoke();
DROP FUNCTION IF EXISTS public.trg_points_follow_revoke();
DROP FUNCTION IF EXISTS public.trg_points_product_revoke();
DROP FUNCTION IF EXISTS public.trg_points_moderation();
DROP FUNCTION IF EXISTS public.trg_points_ride_invite();
DROP FUNCTION IF EXISTS public.trg_points_appointment_invite();
DROP FUNCTION IF EXISTS public._revoke_invite_if_inactive(uuid);
DROP FUNCTION IF EXISTS public._invitee_has_activity(uuid, uuid);
DROP FUNCTION IF EXISTS public._award_invite_activity(uuid, uuid);
DROP FUNCTION IF EXISTS public._restore_points(uuid, text, text);
DROP FUNCTION IF EXISTS public._revoke_points(uuid, text, text, text);
DROP INDEX IF EXISTS public.profile_points_events_base_idx;
ALTER TABLE public.profile_points_events DROP COLUMN IF EXISTS reason, DROP COLUMN IF EXISTS base_ref, DROP COLUMN IF EXISTS kind;
UPDATE public.point_events SET label = 'Convidar alguém', description = 'Uma pessoa criou a conta pelo convite' WHERE event = 'invite_signup';
UPDATE public.point_rules SET label = 'Convidar alguém', description = 'Uma pessoa criou a conta pelo seu convite' WHERE action = 'invite_signup';
