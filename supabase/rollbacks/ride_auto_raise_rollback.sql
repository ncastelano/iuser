-- Desfaz a ...256 (aumento automático). Rode ANTES dos outros rollbacks da corrida com preço fechado.
DO $do$ BEGIN PERFORM cron.unschedule('direct-auto-raise') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'direct-auto-raise'); END $do$;
DROP TRIGGER IF EXISTS zz_ride_requests_auto_off ON public.ride_requests;
CREATE OR REPLACE FUNCTION public.check_my_direct_call(p_ride uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF EXISTS (SELECT 1 FROM public.ride_requests WHERE id = p_ride AND requester_id = auth.uid()) THEN PERFORM public.expire_direct_calls(p_ride); END IF;
END; $function$;
CREATE OR REPLACE FUNCTION public.accept_direct_ride(p_ride uuid, p_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests; v_app uuid; v_price numeric; v_block text;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    PERFORM pg_advisory_xact_lock(hashtext('direct_driver:' || auth.uid()::text));   -- dois toques em corridas diferentes: só uma entra
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND OR r.direct_price IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_direct'); END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF r.requester_id = auth.uid() THEN RETURN jsonb_build_object('ok', false, 'error', 'own_ride'); END IF;
    IF NOT ((r.direct_state = 'called' AND r.preferred_driver_id = auth.uid()) OR r.direct_state = 'open') THEN RETURN jsonb_build_object('ok', false, 'error', 'not_called'); END IF;
    -- 5 s de folga para o toque dado no último instante
    IF r.direct_state = 'called' AND r.direct_set_at <= now() - make_interval(secs => public._direct_call_seconds() + 5) THEN RETURN jsonb_build_object('ok', false, 'error', 'expired'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles dv WHERE dv.driver_id = auth.uid() AND dv.vehicle_kind = r.vehicle_type) THEN RETURN jsonb_build_object('ok', false, 'error', 'no_vehicle'); END IF;
    v_block := public._direct_driver_block(auth.uid(), p_ride);
    IF v_block IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', v_block); END IF;
    v_price := round(r.direct_price, 2);
    IF p_price IS NULL OR round(p_price, 2) <> v_price THEN RETURN jsonb_build_object('ok', false, 'error', 'price_changed', 'price', v_price); END IF;

    -- a marca vale até o fim da operação: libera a candidatura interna e troca os avisos "se candidatou"/"foi escolhido" pelo aviso certo
    PERFORM set_config('iuser.direct_accept', '1', true);
    INSERT INTO public.ride_applications (ride_request_id, applicant_id, status, proposed_price) VALUES (p_ride, auth.uid(), 'pending', v_price)
    ON CONFLICT (ride_request_id, applicant_id) DO UPDATE SET proposed_price = EXCLUDED.proposed_price, status = 'pending' RETURNING id INTO v_app;
    UPDATE public.ride_requests SET status = 'accepted', driver_id = auth.uid(), agreed_price = v_price WHERE id = p_ride;
    UPDATE public.ride_applications SET status = 'accepted' WHERE id = v_app;
    UPDATE public.ride_price_offers SET status = 'cancelled', responded_at = now() WHERE ride_request_id = p_ride AND status = 'pending';
    PERFORM set_config('iuser.direct_accept', '', true);
    PERFORM public._notify(r.requester_id, 'ride_direct_accepted', auth.uid(), p_ride, jsonb_build_object('title', 'Motorista confirmado',
        'text', 'O carro aceitou a sua corrida por ' || public._neg_money(v_price), 'path', '/homepage/pedir-motorista'), 'rideDirectOk:' || p_ride);
    RETURN jsonb_build_object('ok', true, 'price', v_price);
END; $function$;
DROP FUNCTION IF EXISTS public.start_direct_auto(uuid, numeric), public.stop_direct_auto(uuid), public._direct_auto_raise(uuid), public.ride_direct_auto_off(), public._direct_auto_step(), public._direct_auto_seconds();
ALTER TABLE public.ride_requests DROP COLUMN IF EXISTS direct_auto_max, DROP COLUMN IF EXISTS direct_auto_at;
