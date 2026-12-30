-- Desfaz a ...254: o Pix volta a ser opcional para o motorista. Rode ANTES de ride_direct_rollback.sql, se for desfazer as duas.
DROP TRIGGER IF EXISTS driver_pricing_pix ON public.driver_pricing;
DROP FUNCTION IF EXISTS public.driver_pricing_require_pix();
CREATE OR REPLACE FUNCTION public._direct_driver_block(p_driver uuid, p_ride uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_driver AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)) THEN RETURN 'blocked'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_pricing dp WHERE dp.driver_id = p_driver AND dp.driver_mode_active AND dp.live_location_sync
                   AND dp.live_lat IS NOT NULL AND dp.live_updated_at > now() - interval '10 minutes') THEN RETURN 'offline'; END IF;
    IF NOT COALESCE((SELECT g.has_driver FROM public.get_active_plan_grants(p_driver) g), false) THEN RETURN 'no_plan'; END IF;
    IF public.get_driver_postpaid_debt(p_driver) >= public.get_postpaid_debt_limit() THEN RETURN 'debt'; END IF;
    IF EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.driver_id = p_driver AND r.status = 'accepted' AND r.id IS DISTINCT FROM p_ride) THEN RETURN 'busy'; END IF;
    RETURN NULL;
END; $function$;
