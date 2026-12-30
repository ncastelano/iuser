-- Chamadas diretas (preço fechado): lista para o motorista e proteção contra candidatura.
-- Complementa 20261230000249_ride_direct_accept.sql.

-- 1) Chamadas que o motorista pode aceitar agora. Só o que a LISTA da corrida já mostra (rua + bairro, sem número).
CREATE OR REPLACE FUNCTION public.get_my_direct_calls()
RETURNS TABLE(ride_id uuid, direct_price numeric, direct_state text, vehicle_type text, origin_place text,
              destination_place text, distance_km numeric, duration_min numeric, passenger_name text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    SELECT r.id, r.direct_price, r.direct_state, r.vehicle_type,
           COALESCE(public._offer_place(r.origin_address), 'Região aproximada'),
           COALESCE(public._offer_place(r.destination_address), 'Região aproximada'),
           r.distance_km, r.duration_min,
           split_part(COALESCE(p.name, 'Passageiro'), ' ', 1),
           r.created_at
    FROM public.ride_requests r
    LEFT JOIN public.profiles p ON p.id = r.requester_id
    WHERE auth.uid() IS NOT NULL
      AND r.status = 'pending'
      AND r.driver_id IS NULL
      AND r.direct_price IS NOT NULL
      AND r.requester_id <> auth.uid()
      AND (
            (r.direct_state = 'called' AND r.preferred_driver_id = auth.uid())
         OR (r.direct_state = 'open' AND EXISTS (
                SELECT 1 FROM public.driver_vehicles dv
                WHERE dv.driver_id = auth.uid() AND dv.vehicle_kind = r.vehicle_type))
      )
    ORDER BY r.created_at DESC
    LIMIT 20;
$function$;
REVOKE ALL ON FUNCTION public.get_my_direct_calls() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_direct_calls() TO authenticated;

-- 2) Corrida com preço fechado não recebe candidatura: só o aceite direto (accept_direct_ride) pode criar a linha.
CREATE OR REPLACE FUNCTION public.ride_applications_direct_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF COALESCE(current_setting('iuser.direct_accept', true), '') = '1' THEN RETURN NEW; END IF;
    IF EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.id = NEW.ride_request_id AND r.direct_state IS NOT NULL) THEN
        RAISE EXCEPTION 'Esta corrida tem preço fechado: não é preciso se candidatar.' USING ERRCODE = '23514', HINT = 'direct_ride';
    END IF;
    RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS ride_applications_direct_guard ON public.ride_applications;
CREATE TRIGGER ride_applications_direct_guard BEFORE INSERT ON public.ride_applications
    FOR EACH ROW EXECUTE FUNCTION public.ride_applications_direct_guard();

-- 3) O aceite direto precisa poder criar a candidatura (só ele, na mesma transação).
CREATE OR REPLACE FUNCTION public.accept_direct_ride(p_ride uuid, p_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests; v_app uuid; v_price numeric;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND OR r.direct_price IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_direct'); END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF r.requester_id = auth.uid() THEN RETURN jsonb_build_object('ok', false, 'error', 'own_ride'); END IF;
    IF NOT (
        (r.direct_state = 'called' AND r.preferred_driver_id = auth.uid())
        OR r.direct_state = 'open'
    ) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'not_called');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles dv WHERE dv.driver_id = auth.uid() AND dv.vehicle_kind = r.vehicle_type) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'no_vehicle');
    END IF;
    v_price := round(r.direct_price, 2);
    IF p_price IS NULL OR round(p_price, 2) <> v_price THEN
        RETURN jsonb_build_object('ok', false, 'error', 'price_changed', 'price', v_price);
    END IF;

    PERFORM set_config('iuser.direct_accept', '1', true);
    INSERT INTO public.ride_applications (ride_request_id, applicant_id, status, proposed_price)
    VALUES (p_ride, auth.uid(), 'pending', v_price)
    ON CONFLICT (ride_request_id, applicant_id) DO UPDATE SET proposed_price = EXCLUDED.proposed_price, status = 'pending'
    RETURNING id INTO v_app;
    PERFORM set_config('iuser.direct_accept', '', true);

    UPDATE public.ride_requests SET status = 'accepted', driver_id = auth.uid(), agreed_price = v_price
     WHERE id = p_ride AND status = 'pending';
    UPDATE public.ride_applications SET status = 'accepted' WHERE id = v_app;
    UPDATE public.ride_applications SET status = 'rejected' WHERE ride_request_id = p_ride AND status = 'pending' AND id <> v_app;
    UPDATE public.ride_price_offers SET status = 'cancelled', responded_at = now() WHERE ride_request_id = p_ride AND status = 'pending';
    RETURN jsonb_build_object('ok', true, 'driver_id', auth.uid(), 'price', v_price);
END;
$function$;
