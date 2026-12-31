-- 20261230000260_direct_driver_list.sql
-- PEDIR MOTORISTA (decisão do dono, 30/12/2026): quem tem VEÍCULO cadastrado aparece na lista; sem veículo ninguém é motorista.
--  · lista e chamada: tem veículo, conta ativa e não está em corrida nem sendo chamado agora. Não exige mais modo ligado, posição, Pix nem plano
--  · aceitar continua exigindo modo ligado, Pix, plano e sem dívida (_direct_driver_block); a posição passa a valer 24 h (era 10 min)
--  · quem apaga o último veículo sai do modo motorista
-- Rollback: supabase/rollbacks/direct_driver_list_rollback.sql
CREATE OR REPLACE FUNCTION public._direct_driver_block(p_driver uuid, p_ride uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_driver AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)) THEN RETURN 'blocked'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_pricing dp WHERE dp.driver_id = p_driver AND dp.driver_mode_active AND dp.live_location_sync
                   AND dp.live_lat IS NOT NULL AND dp.live_updated_at > now() - interval '24 hours') THEN RETURN 'offline'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_payout_keys k WHERE k.driver_id = p_driver) THEN RETURN 'no_pix'; END IF;
    IF NOT COALESCE((SELECT g.has_driver FROM public.get_active_plan_grants(p_driver) g), false) THEN RETURN 'no_plan'; END IF;
    IF public.get_driver_postpaid_debt(p_driver) >= public.get_postpaid_debt_limit() THEN RETURN 'debt'; END IF;
    IF EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.driver_id = p_driver AND r.status = 'accepted' AND r.id IS DISTINCT FROM p_ride) THEN RETURN 'busy'; END IF;
    RETURN NULL;
END; $function$;
REVOKE ALL ON FUNCTION public._direct_driver_block(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- pode ser oferecido e chamado
CREATE OR REPLACE FUNCTION public.direct_available_drivers(p_drivers uuid[]) RETURNS TABLE(driver_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    SELECT d FROM unnest(p_drivers) AS d
     WHERE EXISTS (SELECT 1 FROM public.driver_vehicles v WHERE v.driver_id = d)
       AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = d AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false))
       AND NOT EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.driver_id = d AND r.status = 'accepted')
       AND NOT EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.preferred_driver_id = d AND r.status = 'pending' AND r.direct_state = 'called'
                        AND r.direct_set_at > now() - make_interval(secs => public._direct_call_seconds()));
$function$;
REVOKE ALL ON FUNCTION public.direct_available_drivers(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.direct_available_drivers(uuid[]) TO service_role;

-- a lista: até 30 km (posição ao vivo, senão a última, senão o local salvo; sem nenhum, vem no fim). Só o servidor chama.
-- A posição só sai quando é ao vivo (até 10 min): o local salvo da pessoa nunca é usado para mostrar distância nem tempo
CREATE OR REPLACE FUNCTION public.direct_listed_drivers(p_lat double precision, p_lng double precision, p_kinds text[], p_only uuid, p_exclude uuid[], p_requester uuid)
RETURNS TABLE(driver_id uuid, status text, live_lat double precision, live_lng double precision) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    WITH c AS (
        SELECT p.id, COALESCE(dp.driver_mode_active AND dp.live_location_sync, false) AS on_mode,
               COALESCE(dp.driver_mode_active AND dp.live_location_sync AND dp.live_lat IS NOT NULL AND dp.live_updated_at > now() - interval '10 minutes', false) AS live,
               dp.live_lat::double precision AS la, dp.live_lng::double precision AS lo,
               public._dist_m(p_lat, p_lng, COALESCE(dp.live_lat, p.store_lat)::double precision, COALESCE(dp.live_lng, p.store_lng)::double precision) AS m
          FROM public.profiles p LEFT JOIN public.driver_pricing dp ON dp.driver_id = p.id
         WHERE EXISTS (SELECT 1 FROM public.driver_vehicles v WHERE v.driver_id = p.id AND v.vehicle_kind = ANY (p_kinds))
           AND p.id IS DISTINCT FROM p_requester AND (p_only IS NULL OR p.id = p_only) AND NOT (p.id = ANY (COALESCE(p_exclude, '{}'::uuid[])))
           AND EXISTS (SELECT 1 FROM public.direct_available_drivers(ARRAY[p.id]))
    )
    SELECT id, CASE WHEN live THEN 'live' WHEN on_mode THEN 'away' ELSE 'off' END, CASE WHEN live THEN la END, CASE WHEN live THEN lo END
      FROM c WHERE m IS NULL OR m <= 30000
     ORDER BY live DESC, on_mode DESC, m NULLS LAST, id LIMIT 40;
$function$;
REVOKE ALL ON FUNCTION public.direct_listed_drivers(double precision, double precision, text[], uuid, uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.direct_listed_drivers(double precision, double precision, text[], uuid, uuid[], uuid) TO service_role;

-- quem foi CHAMADO vê a chamada mesmo com o modo desligado (para aceitar, liga o modo); as abertas seguem só para quem pode aceitar
CREATE OR REPLACE FUNCTION public.get_my_direct_calls()
 RETURNS TABLE(ride_id uuid, direct_price numeric, direct_state text, vehicle_type text, origin_place text, destination_place text, distance_km numeric, duration_min numeric, payment_method text, pickup_km numeric, expires_in integer, created_at timestamp with time zone)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    WITH me AS (
        SELECT (SELECT dp.live_lat FROM public.driver_pricing dp WHERE dp.driver_id = auth.uid()) AS lat, (SELECT dp.live_lng FROM public.driver_pricing dp WHERE dp.driver_id = auth.uid()) AS lng,
               public._direct_driver_block(auth.uid(), NULL) IS NULL AS livre
    ), c AS (
        SELECT r.*, me.livre, 6371 * 2 * asin(least(1, sqrt(power(sin(radians(r.origin_lat - me.lat) / 2), 2)
                 + cos(radians(me.lat)) * cos(radians(r.origin_lat)) * power(sin(radians(r.origin_lng - me.lng) / 2), 2)))) * 1.3 AS pk
          FROM public.ride_requests r CROSS JOIN me
         WHERE auth.uid() IS NOT NULL AND r.status = 'pending' AND r.driver_id IS NULL AND r.direct_price IS NOT NULL AND r.requester_id <> auth.uid()
           AND ((r.direct_state = 'called' AND r.preferred_driver_id = auth.uid() AND r.direct_set_at > now() - make_interval(secs => public._direct_call_seconds()))
             OR (r.direct_state = 'open' AND me.livre AND EXISTS (SELECT 1 FROM public.driver_vehicles dv WHERE dv.driver_id = auth.uid() AND dv.vehicle_kind = r.vehicle_type)))
    )
    SELECT c.id, c.direct_price, c.direct_state, c.vehicle_type, COALESCE(public._offer_place(c.origin_address), 'Região aproximada'),
           COALESCE(public._offer_place(c.destination_address), 'Região aproximada'), c.distance_km, c.duration_min, c.payment_method, CASE WHEN c.livre THEN round(c.pk::numeric, 1) END,
           CASE WHEN c.direct_state = 'called' THEN GREATEST(0, public._direct_call_seconds() - extract(epoch FROM now() - c.direct_set_at)::integer) END, c.created_at
      FROM c WHERE c.direct_state = 'called' OR c.pk <= 20
     ORDER BY (c.direct_state = 'called') DESC, c.pk LIMIT 20;
$function$;
REVOKE ALL ON FUNCTION public.get_my_direct_calls() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_direct_calls() TO authenticated;

-- sem veículo não é motorista: apagou o último, sai do modo (ligar sem veículo já era barrado pela 20261130000135)
CREATE OR REPLACE FUNCTION public.driver_vehicles_last_gone() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    UPDATE public.driver_pricing SET driver_mode_active = false, live_location_sync = false
     WHERE driver_id = OLD.driver_id AND driver_mode_active AND NOT EXISTS (SELECT 1 FROM public.driver_vehicles v WHERE v.driver_id = OLD.driver_id);
    RETURN NULL;
END; $function$;
REVOKE ALL ON FUNCTION public.driver_vehicles_last_gone() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS driver_vehicles_last_gone ON public.driver_vehicles;
CREATE TRIGGER driver_vehicles_last_gone AFTER DELETE ON public.driver_vehicles FOR EACH ROW EXECUTE FUNCTION public.driver_vehicles_last_gone();
UPDATE public.driver_pricing dp SET driver_mode_active = false, live_location_sync = false
 WHERE dp.driver_mode_active AND NOT EXISTS (SELECT 1 FROM public.driver_vehicles v WHERE v.driver_id = dp.driver_id);

INSERT INTO public.forum_releases (version, title, summary, added, improved, removed)
SELECT '3.0.83', 'Mais motoristas ao pedir corrida', 'Quem tem veículo cadastrado já aparece na lista de quem pede corrida.', ARRAY[]::text[],
       ARRAY['Pedir motorista mostra todos os motoristas com veículo na região; quem está com o app fechado recebe a chamada pelo aviso do celular',
             'Motorista parado com o app aberto não some mais da lista'], ARRAY[]::text[]
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.83');
