-- 20261230000256_ride_auto_raise.sql
-- AUMENTO AUTOMÁTICO do valor (corrida com preço fechado): o passageiro escolhe um LIMITE e o valor sobe R$ 2 a cada 30 s até um motorista
-- aceitar ou chegar no limite. Nunca passa do limite. Para quando o motorista aceita, outro carro é chamado, a pessoa para ou o pedido fecha.
-- O limite é só da pessoa: get_my_direct_calls não o devolve e ele é apagado quando o pedido deixa de estar aberto.
-- Depende da ...252. Rollback: supabase/rollbacks/ride_auto_raise_rollback.sql
ALTER TABLE public.ride_requests ADD COLUMN IF NOT EXISTS direct_auto_max numeric, ADD COLUMN IF NOT EXISTS direct_auto_at timestamptz;
COMMENT ON COLUMN public.ride_requests.direct_auto_max IS 'Aumento automático: até quanto o passageiro autorizou (nulo = desligado)';
COMMENT ON COLUMN public.ride_requests.direct_auto_at IS 'Aumento automático: quando o valor sobe de novo (nulo = desligado ou já no limite)';

CREATE OR REPLACE FUNCTION public._direct_auto_step() RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT 2.00 $$;
CREATE OR REPLACE FUNCTION public._direct_auto_seconds() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 30 $$;

CREATE OR REPLACE FUNCTION public.ride_direct_auto_off() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
    IF NEW.direct_auto_max IS NOT NULL AND (NEW.status <> 'pending' OR NEW.direct_state IS DISTINCT FROM 'open') THEN
        NEW.direct_auto_max := NULL; NEW.direct_auto_at := NULL;
    END IF;
    RETURN NEW;
END; $function$;
DROP TRIGGER IF EXISTS zz_ride_requests_auto_off ON public.ride_requests;
CREATE TRIGGER zz_ride_requests_auto_off BEFORE UPDATE OF status, direct_state ON public.ride_requests FOR EACH ROW EXECUTE FUNCTION public.ride_direct_auto_off();

-- Sobe os que venceram (um pedido, ou todos pela rotina). Um degrau por vez, mesmo que o relógio tenha atrasado
CREATE OR REPLACE FUNCTION public._direct_auto_raise(p_ride uuid DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE n integer;
BEGIN
    UPDATE public.ride_requests SET direct_price = LEAST(direct_price + public._direct_auto_step(), direct_auto_max), direct_set_at = now(),
           direct_auto_at = CASE WHEN direct_price + public._direct_auto_step() < direct_auto_max THEN now() + make_interval(secs => public._direct_auto_seconds()) END
     WHERE status = 'pending' AND driver_id IS NULL AND direct_state = 'open' AND direct_auto_max IS NOT NULL AND direct_auto_at <= now()
       AND direct_price < direct_auto_max AND (p_ride IS NULL OR id = p_ride);
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END; $function$;

-- Liga: abre o pedido aos motoristas por perto e já dá o primeiro aumento
CREATE OR REPLACE FUNCTION public.start_direct_auto(p_ride uuid, p_max numeric) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests; v_max numeric := round(p_max, 2);
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND OR r.requester_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501'; END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF r.direct_price IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_direct'); END IF;
    IF r.direct_state = 'called' THEN RETURN jsonb_build_object('ok', false, 'error', 'still_calling'); END IF;
    IF v_max IS NULL OR v_max <= r.direct_price THEN RETURN jsonb_build_object('ok', false, 'error', 'must_increase', 'price', r.direct_price); END IF;
    IF v_max > 5000 OR v_max > r.direct_price * 3 THEN RETURN jsonb_build_object('ok', false, 'error', 'too_high'); END IF;
    UPDATE public.ride_requests SET direct_state = 'open', direct_reason = NULL, preferred_driver_id = NULL, direct_set_at = now() WHERE id = p_ride;
    UPDATE public.ride_requests SET direct_auto_max = v_max, direct_auto_at = now() WHERE id = p_ride;
    PERFORM public._direct_auto_raise(p_ride);
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride;
    RETURN jsonb_build_object('ok', true, 'price', r.direct_price, 'max', r.direct_auto_max, 'next_at', r.direct_auto_at);
END; $function$;

CREATE OR REPLACE FUNCTION public.stop_direct_auto(p_ride uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_price numeric;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    UPDATE public.ride_requests SET direct_auto_max = NULL, direct_auto_at = NULL WHERE id = p_ride AND requester_id = auth.uid() AND status = 'pending' RETURNING direct_price INTO v_price;
    RETURN jsonb_build_object('ok', FOUND, 'price', v_price);
END; $function$;

-- a tela do passageiro confere o prazo da chamada e o do aumento (sem esperar a rotina de 1 em 1 minuto)
CREATE OR REPLACE FUNCTION public.check_my_direct_call(p_ride uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF EXISTS (SELECT 1 FROM public.ride_requests WHERE id = p_ride AND requester_id = auth.uid()) THEN
        PERFORM public.expire_direct_calls(p_ride);
        PERFORM public._direct_auto_raise(p_ride);
    END IF;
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
    -- com o aumento automático o valor pode ter subido depois que o motorista leu: aceita pelo valor de agora (o passageiro já autorizou até o limite)
    IF p_price IS NULL OR (round(p_price, 2) <> v_price AND NOT (r.direct_auto_max IS NOT NULL AND round(p_price, 2) < v_price)) THEN RETURN jsonb_build_object('ok', false, 'error', 'price_changed', 'price', v_price); END IF;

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

DO $do$ BEGIN
    PERFORM cron.unschedule('direct-auto-raise') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'direct-auto-raise');
    PERFORM cron.schedule('direct-auto-raise', '* * * * *', 'SELECT public._direct_auto_raise()');
END $do$;

REVOKE ALL ON FUNCTION public._direct_auto_step(), public._direct_auto_seconds(), public.ride_direct_auto_off(), public._direct_auto_raise(uuid), public.start_direct_auto(uuid, numeric),
    public.stop_direct_auto(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_direct_auto(uuid, numeric), public.stop_direct_auto(uuid) TO authenticated;

UPDATE public.forum_releases SET added = array_append(added, 'Aumento automático: você escolhe um limite e o valor sobe sozinho até um motorista aceitar')
 WHERE version = '3.0.81' AND NOT ('Aumento automático: você escolhe um limite e o valor sobe sozinho até um motorista aceitar' = ANY (added));
UPDATE public.forum_releases SET added = array_append(added, 'Cada carro mostra os serviços que oferece (ar-condicionado, Wi-Fi, aceita pet...)')
 WHERE version = '3.0.81' AND NOT ('Cada carro mostra os serviços que oferece (ar-condicionado, Wi-Fi, aceita pet...)' = ANY (added));
UPDATE public.forum_releases SET added = array_append(added, 'Motorista: a chamada aparece em qualquer página do app, com o valor e o tempo para responder')
 WHERE version = '3.0.81' AND NOT ('Motorista: a chamada aparece em qualquer página do app, com o valor e o tempo para responder' = ANY (added));
