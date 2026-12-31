CREATE OR REPLACE FUNCTION public._direct_driver_block(p_driver uuid, p_ride uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_driver AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)) THEN RETURN 'blocked'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_pricing dp WHERE dp.driver_id = p_driver AND dp.driver_mode_active AND dp.live_location_sync
                   AND dp.live_lat IS NOT NULL AND dp.live_updated_at > now() - interval '10 minutes') THEN RETURN 'offline'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_payout_keys k WHERE k.driver_id = p_driver) THEN RETURN 'no_pix'; END IF;
    IF NOT COALESCE((SELECT g.has_driver FROM public.get_active_plan_grants(p_driver) g), false) THEN RETURN 'no_plan'; END IF;
    IF public.get_driver_postpaid_debt(p_driver) >= public.get_postpaid_debt_limit() THEN RETURN 'debt'; END IF;
    IF EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.driver_id = p_driver AND r.status = 'accepted' AND r.id IS DISTINCT FROM p_ride) THEN RETURN 'busy'; END IF;
    RETURN NULL;
END; $function$;
REVOKE ALL ON FUNCTION public._direct_driver_block(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.direct_available_drivers(p_drivers uuid[])
 RETURNS TABLE(driver_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT d FROM unnest(p_drivers) AS d
     WHERE public._direct_driver_block(d, NULL) IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.preferred_driver_id = d AND r.status = 'pending' AND r.direct_state = 'called'
                        AND r.direct_set_at > now() - make_interval(secs => public._direct_call_seconds()));
$function$
;
CREATE OR REPLACE FUNCTION public.get_my_direct_calls()
 RETURNS TABLE(ride_id uuid, direct_price numeric, direct_state text, vehicle_type text, origin_place text, destination_place text, distance_km numeric, duration_min numeric, payment_method text, pickup_km numeric, expires_in integer, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    WITH me AS (
        SELECT dp.live_lat AS lat, dp.live_lng AS lng FROM public.driver_pricing dp
         WHERE dp.driver_id = auth.uid() AND public._direct_driver_block(auth.uid(), NULL) IS NULL
    ), c AS (
        SELECT r.*, 6371 * 2 * asin(least(1, sqrt(power(sin(radians(r.origin_lat - me.lat) / 2), 2)
                 + cos(radians(me.lat)) * cos(radians(r.origin_lat)) * power(sin(radians(r.origin_lng - me.lng) / 2), 2)))) * 1.3 AS pk
          FROM public.ride_requests r CROSS JOIN me
         WHERE r.status = 'pending' AND r.driver_id IS NULL AND r.direct_price IS NOT NULL AND r.requester_id <> auth.uid()
           AND ((r.direct_state = 'called' AND r.preferred_driver_id = auth.uid() AND r.direct_set_at > now() - make_interval(secs => public._direct_call_seconds()))
             OR (r.direct_state = 'open' AND EXISTS (SELECT 1 FROM public.driver_vehicles dv WHERE dv.driver_id = auth.uid() AND dv.vehicle_kind = r.vehicle_type)))
    )
    SELECT c.id, c.direct_price, c.direct_state, c.vehicle_type, COALESCE(public._offer_place(c.origin_address), 'Região aproximada'),
           COALESCE(public._offer_place(c.destination_address), 'Região aproximada'), c.distance_km, c.duration_min, c.payment_method, round(c.pk::numeric, 1),
           CASE WHEN c.direct_state = 'called' THEN GREATEST(0, public._direct_call_seconds() - extract(epoch FROM now() - c.direct_set_at)::integer) END, c.created_at
      FROM c WHERE c.direct_state = 'called' OR c.pk <= 20
     ORDER BY (c.direct_state = 'called') DESC, c.pk LIMIT 20;
$function$
;
DROP FUNCTION IF EXISTS public.direct_listed_drivers(double precision, double precision, text[], uuid, uuid[], uuid);
DROP TRIGGER IF EXISTS driver_vehicles_last_gone ON public.driver_vehicles;
DROP FUNCTION IF EXISTS public.driver_vehicles_last_gone();
