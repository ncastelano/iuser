-- Corrida com PREÇO FECHADO e aceite direto (sem candidatura), como 99 e Uber.
-- O passageiro escolhe o carro (com o valor que o motorista definiu para si) e a corrida vai só para ele.
--   direct_state = 'called'   : chamada a um motorista escolhido; só ele pode aceitar, pelo valor de direct_price
--                 = 'declined' : o motorista recusou; ninguém aceita até o passageiro escolher outro carro ou aumentar o valor
--                 = 'open'     : o passageiro aumentou o valor; qualquer motorista do tipo pode aceitar
-- Quem aceita vira o motorista da corrida (mesma regra do select_ride_driver, mas sem candidatura).
-- Só o passageiro muda o preço, e só para CIMA. O motorista só aceita ou recusa.

ALTER TABLE public.ride_requests
    ADD COLUMN IF NOT EXISTS direct_price numeric(10,2),
    ADD COLUMN IF NOT EXISTS direct_state text,
    ADD COLUMN IF NOT EXISTS direct_set_at timestamptz;

ALTER TABLE public.ride_requests DROP CONSTRAINT IF EXISTS ride_requests_direct_state_check;
ALTER TABLE public.ride_requests ADD CONSTRAINT ride_requests_direct_state_check
    CHECK (direct_state IS NULL OR direct_state IN ('called', 'declined', 'open'));
ALTER TABLE public.ride_requests DROP CONSTRAINT IF EXISTS ride_requests_direct_price_check;
ALTER TABLE public.ride_requests ADD CONSTRAINT ride_requests_direct_price_check
    CHECK (direct_price IS NULL OR direct_price > 0);

-- Passageiro escolhe um carro (motorista) e o valor dele. Vale para a corrida pendente, sem motorista.
CREATE OR REPLACE FUNCTION public.choose_direct_driver(p_ride uuid, p_driver uuid, p_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND OR r.requester_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501'; END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF p_driver IS NULL OR p_driver = auth.uid() THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_driver'); END IF;
    IF p_price IS NULL OR p_price <= 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_price'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles dv WHERE dv.driver_id = p_driver AND dv.vehicle_kind = r.vehicle_type) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'driver_without_vehicle');
    END IF;
    UPDATE public.ride_requests
       SET preferred_driver_id = p_driver, direct_price = round(p_price, 2), direct_state = 'called', direct_set_at = now()
     WHERE id = p_ride;
    RETURN jsonb_build_object('ok', true, 'state', 'called');
END;
$function$;

-- Passageiro aumenta o valor (sem trocar de carro): a corrida fica aberta para os motoristas do tipo.
CREATE OR REPLACE FUNCTION public.set_direct_price(p_ride uuid, p_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND OR r.requester_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501'; END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF r.direct_price IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_direct'); END IF;
    IF p_price IS NULL OR round(p_price, 2) <= r.direct_price THEN RETURN jsonb_build_object('ok', false, 'error', 'must_increase', 'price', r.direct_price); END IF;
    UPDATE public.ride_requests
       SET direct_price = round(p_price, 2), direct_state = 'open', preferred_driver_id = NULL, direct_set_at = now()
     WHERE id = p_ride;
    RETURN jsonb_build_object('ok', true, 'state', 'open', 'price', round(p_price, 2));
END;
$function$;

-- Motorista chamado recusa: a corrida fica parada até o passageiro escolher outro carro ou aumentar o valor.
CREATE OR REPLACE FUNCTION public.decline_direct_ride(p_ride uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF r.direct_state IS DISTINCT FROM 'called' OR r.preferred_driver_id IS DISTINCT FROM auth.uid() THEN
        RETURN jsonb_build_object('ok', false, 'error', 'not_called');
    END IF;
    UPDATE public.ride_requests SET direct_state = 'declined', preferred_driver_id = NULL, direct_set_at = now() WHERE id = p_ride;
    RETURN jsonb_build_object('ok', true, 'state', 'declined');
END;
$function$;

-- Motorista aceita pelo valor mostrado. Se o valor não bate (mudou), recusa e devolve o valor atual.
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

    -- a candidatura nasce e é escolhida na mesma transação (o gatilho de piso e de capacidade continua valendo)
    INSERT INTO public.ride_applications (ride_request_id, applicant_id, status, proposed_price)
    VALUES (p_ride, auth.uid(), 'pending', v_price)
    ON CONFLICT (ride_request_id, applicant_id) DO UPDATE SET proposed_price = EXCLUDED.proposed_price, status = 'pending'
    RETURNING id INTO v_app;

    UPDATE public.ride_requests SET status = 'accepted', driver_id = auth.uid(), agreed_price = v_price
     WHERE id = p_ride AND status = 'pending';
    UPDATE public.ride_applications SET status = 'accepted' WHERE id = v_app;
    UPDATE public.ride_applications SET status = 'rejected' WHERE ride_request_id = p_ride AND status = 'pending' AND id <> v_app;
    UPDATE public.ride_price_offers SET status = 'cancelled', responded_at = now() WHERE ride_request_id = p_ride AND status = 'pending';
    RETURN jsonb_build_object('ok', true, 'driver_id', auth.uid(), 'price', v_price);
END;
$function$;

REVOKE ALL ON FUNCTION public.choose_direct_driver(uuid, uuid, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_direct_price(uuid, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decline_direct_ride(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.accept_direct_ride(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.choose_direct_driver(uuid, uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_direct_price(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_direct_ride(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_direct_ride(uuid, numeric) TO authenticated;
