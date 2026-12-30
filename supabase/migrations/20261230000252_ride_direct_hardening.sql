-- 20261230000252_ride_direct_hardening.sql — Pedir motorista com PREÇO FECHADO pronto para uso real. Depois da ...249, ...250 e ...251.
-- 1) O pedido e a chamada do carro nascem JUNTOS (request_direct_ride, só o servidor): nunca existe um pedido "sem carro" esperando candidatura.
-- 2) O preço fechado só entra pelo servidor (o app não escolhe o valor nem grava direct_*).
-- 3) A chamada tem PRAZO (60 s); sem resposta volta ao passageiro. Pedido parado há 15 min é encerrado.
-- 4) Quem recusou ou não respondeu não é chamado de novo no mesmo pedido.
-- 5) Aceitar exige o mesmo que a candidatura exigia: plano de motorista, dívida abaixo do limite, modo ligado com posição recente e perto (aberta).
-- 6) Pedido com preço fechado sai da lista de candidaturas dos outros motoristas; o motorista chamado e o passageiro são avisados.
-- Rollback: supabase/rollbacks/ride_direct_rollback.sql

ALTER TABLE public.ride_requests
    ADD COLUMN IF NOT EXISTS direct_declined_by uuid[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS direct_reason text;
ALTER TABLE public.ride_requests DROP CONSTRAINT IF EXISTS ride_requests_direct_reason_check;
ALTER TABLE public.ride_requests ADD CONSTRAINT ride_requests_direct_reason_check
    CHECK (direct_reason IS NULL OR direct_reason IN ('declined', 'timeout'));
CREATE INDEX IF NOT EXISTS ride_requests_direct_open_idx ON public.ride_requests (direct_set_at) WHERE status = 'pending' AND direct_state IS NOT NULL;

-- Prazo da chamada (segundos): UM lugar só
CREATE OR REPLACE FUNCTION public._direct_call_seconds() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 60 $$;

-- (2) o app nunca grava o preço fechado nem o valor combinado ao criar o pedido (SECURITY INVOKER: current_user é quem chama)
CREATE OR REPLACE FUNCTION public.guard_ride_direct_insert() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
    IF current_user IN ('authenticated', 'anon') AND (NEW.direct_state IS NOT NULL OR NEW.direct_price IS NOT NULL OR NEW.direct_set_at IS NOT NULL
        OR NEW.direct_reason IS NOT NULL OR NEW.direct_declined_by <> '{}' OR NEW.agreed_price IS NOT NULL) THEN
        RAISE EXCEPTION 'O preço fechado só é definido pelo servidor' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END; $function$;
DROP TRIGGER IF EXISTS ride_requests_guard_direct_insert ON public.ride_requests;
CREATE TRIGGER ride_requests_guard_direct_insert BEFORE INSERT ON public.ride_requests FOR EACH ROW EXECUTE FUNCTION public.guard_ride_direct_insert();

-- (5) pode dirigir agora? A mesma regra da política de candidatura (plano e dívida) + modo ligado, posição recente e conta ativa. NULL = pode; senão o motivo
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

-- Dos motoristas informados, quais podem ser CHAMADOS agora (o servidor usa para montar a lista de carros): livres, em dia e sem outra chamada tocando
CREATE OR REPLACE FUNCTION public.direct_available_drivers(p_drivers uuid[]) RETURNS TABLE(driver_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    SELECT d FROM unnest(p_drivers) AS d
     WHERE public._direct_driver_block(d, NULL) IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.preferred_driver_id = d AND r.status = 'pending' AND r.direct_state = 'called'
                        AND r.direct_set_at > now() - make_interval(secs => public._direct_call_seconds()));
$function$;

-- (6) avisa o motorista chamado (ilha; o push do aparelho sai do servidor do app)
CREATE OR REPLACE FUNCTION public._direct_notify_called(p_ride uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests;
BEGIN
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride;
    PERFORM public._notify(r.preferred_driver_id, 'ride_direct_call', r.requester_id, r.id, jsonb_build_object(
        'title', 'Chamaram você para uma corrida',
        'text', 'Corrida de ' || public._neg_money(r.direct_price) || ' · ' || COALESCE(public._offer_place(r.origin_address), 'perto de você') || '. Responda em 1 minuto.',
        'path', '/homepage/aceitar-corridas'), 'rideDirect:' || r.id || ':' || extract(epoch FROM clock_timestamp())::text);
EXCEPTION WHEN OTHERS THEN NULL;
END; $function$;

-- avisa o PASSAGEIRO que o carro não vem (recusou / não respondeu) ou que o pedido foi encerrado; nunca derruba a operação
CREATE OR REPLACE FUNCTION public._direct_notify_back(p_ride uuid, p_requester uuid, p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    PERFORM public._notify(p_requester, 'ride_direct_declined', NULL, p_ride, jsonb_build_object(
        'title', CASE p_reason WHEN 'closed' THEN 'Pedido encerrado' WHEN 'timeout' THEN 'O motorista não respondeu' ELSE 'Esse carro não pode vir agora' END,
        'text', CASE p_reason WHEN 'closed' THEN 'Nenhum motorista aceitou a tempo. Peça de novo quando quiser.' ELSE 'Escolha outro carro ou aumente o valor.' END,
        'path', '/homepage/pedir-motorista'), 'rideDirectNo:' || p_ride || ':' || extract(epoch FROM clock_timestamp())::text);
EXCEPTION WHEN OTHERS THEN NULL;
END; $function$;

-- (1) pedido + chamada numa operação só. SÓ o servidor chama (ele confere o login e calcula rota e preço)
CREATE OR REPLACE FUNCTION public.request_direct_ride(p_requester uuid, p_driver uuid, p_kind text, p_price numeric,
    p_origin text, p_origin_lat double precision, p_origin_lng double precision, p_dest text, p_dest_lat double precision, p_dest_lng double precision,
    p_km numeric, p_min numeric, p_payment text, p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_id uuid;
BEGIN
    IF p_driver = p_requester THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_driver'); END IF;
    IF p_price IS NULL OR p_price <= 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_price'); END IF;
    IF EXISTS (SELECT 1 FROM public.ride_requests WHERE requester_id = p_requester AND order_id IS NULL AND status IN ('pending', 'accepted')) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'already_active');
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('direct_driver:' || p_driver::text));
    IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = p_driver AND vehicle_kind = p_kind)
       OR NOT EXISTS (SELECT 1 FROM public.direct_available_drivers(ARRAY[p_driver])) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'unavailable');
    END IF;
    INSERT INTO public.ride_requests (requester_id, ride_type, origin_address, origin_lat, origin_lng, destination_address, destination_lat, destination_lng,
        distance_km, duration_min, notes, status, passenger_count, vehicle_type, payment_method, preferred_driver_id, direct_price, direct_state, direct_set_at)
    VALUES (p_requester, 'pessoa', p_origin, p_origin_lat, p_origin_lng, p_dest, p_dest_lat, p_dest_lng, p_km, p_min, NULLIF(btrim(left(COALESCE(p_notes, ''), 200)), ''),
        'pending', 1, p_kind, p_payment, p_driver, round(p_price, 2), 'called', now())
    RETURNING id INTO v_id;
    PERFORM public._direct_notify_called(v_id);
    RETURN jsonb_build_object('ok', true, 'ride_id', v_id);
EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object('ok', false, 'error', 'already_active');
END; $function$;

-- Trocar de carro no mesmo pedido (recusado, sem resposta, aberto — ou um pedido antigo que ainda esperava candidatura). Também só o servidor
DROP FUNCTION IF EXISTS public.choose_direct_driver(uuid, uuid, numeric);
CREATE OR REPLACE FUNCTION public.choose_direct_driver(p_requester uuid, p_ride uuid, p_driver uuid, p_kind text, p_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests;
BEGIN
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND OR r.requester_id IS DISTINCT FROM p_requester OR r.order_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF r.direct_state = 'called' AND r.direct_set_at > now() - make_interval(secs => public._direct_call_seconds()) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'still_calling');
    END IF;
    IF p_driver = p_requester OR p_driver = ANY (r.direct_declined_by) THEN RETURN jsonb_build_object('ok', false, 'error', 'unavailable'); END IF;
    IF p_price IS NULL OR p_price <= 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_price'); END IF;
    PERFORM pg_advisory_xact_lock(hashtext('direct_driver:' || p_driver::text));
    IF NOT EXISTS (SELECT 1 FROM public.driver_vehicles WHERE driver_id = p_driver AND vehicle_kind = p_kind)
       OR NOT EXISTS (SELECT 1 FROM public.direct_available_drivers(ARRAY[p_driver])) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'unavailable');
    END IF;
    UPDATE public.ride_requests SET preferred_driver_id = p_driver, vehicle_type = p_kind, direct_price = round(p_price, 2), direct_state = 'called', direct_reason = NULL, direct_set_at = now()
     WHERE id = p_ride;
    UPDATE public.ride_applications SET status = 'rejected' WHERE ride_request_id = p_ride AND status = 'pending';
    PERFORM public._direct_notify_called(p_ride);
    RETURN jsonb_build_object('ok', true, 'ride_id', p_ride);
END; $function$;

-- O passageiro sobe o valor: só depois que a chamada acabou (recusada, sem resposta) ou com o pedido já aberto
CREATE OR REPLACE FUNCTION public.set_direct_price(p_ride uuid, p_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND OR r.requester_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501'; END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF r.direct_price IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_direct'); END IF;
    IF r.direct_state = 'called' THEN RETURN jsonb_build_object('ok', false, 'error', 'still_calling'); END IF;
    IF p_price IS NULL OR round(p_price, 2) <= r.direct_price THEN RETURN jsonb_build_object('ok', false, 'error', 'must_increase', 'price', r.direct_price); END IF;
    IF p_price > 5000 OR p_price > r.direct_price * 3 THEN RETURN jsonb_build_object('ok', false, 'error', 'too_high'); END IF;
    UPDATE public.ride_requests SET direct_price = round(p_price, 2), direct_state = 'open', direct_reason = NULL, preferred_driver_id = NULL, direct_set_at = now() WHERE id = p_ride;
    RETURN jsonb_build_object('ok', true, 'state', 'open', 'price', round(p_price, 2));
END; $function$;

CREATE OR REPLACE FUNCTION public.decline_direct_ride(p_ride uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO r FROM public.ride_requests WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
    IF r.status <> 'pending' OR r.driver_id IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'closed'); END IF;
    IF r.direct_state IS DISTINCT FROM 'called' OR r.preferred_driver_id IS DISTINCT FROM auth.uid() THEN RETURN jsonb_build_object('ok', false, 'error', 'not_called'); END IF;
    UPDATE public.ride_requests SET direct_state = 'declined', direct_reason = 'declined', direct_declined_by = array_append(direct_declined_by, auth.uid()),
           preferred_driver_id = NULL, direct_set_at = now() WHERE id = p_ride;
    PERFORM public._direct_notify_back(p_ride, r.requester_id, 'declined');
    RETURN jsonb_build_object('ok', true, 'state', 'declined');
END; $function$;

-- (3) chamada sem resposta volta ao passageiro; pedido parado há 15 min é encerrado (cancelled_by nulo = pelo sistema)
CREATE OR REPLACE FUNCTION public.expire_direct_calls(p_ride uuid DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE x record; n integer := 0;
BEGIN
    FOR x IN UPDATE public.ride_requests SET direct_state = 'declined', direct_reason = 'timeout', direct_declined_by = array_append(direct_declined_by, preferred_driver_id),
                    preferred_driver_id = NULL, direct_set_at = now()
              WHERE status = 'pending' AND direct_state = 'called' AND preferred_driver_id IS NOT NULL AND (p_ride IS NULL OR id = p_ride)
                AND direct_set_at <= now() - make_interval(secs => public._direct_call_seconds())
             RETURNING id, requester_id
    LOOP PERFORM public._direct_notify_back(x.id, x.requester_id, 'timeout'); n := n + 1; END LOOP;
    IF p_ride IS NULL THEN
        FOR x IN UPDATE public.ride_requests SET status = 'cancelled'
                  WHERE status = 'pending' AND direct_state IN ('declined', 'open') AND direct_set_at <= now() - interval '15 minutes'
                 RETURNING id, requester_id
        LOOP PERFORM public._direct_notify_back(x.id, x.requester_id, 'closed'); n := n + 1; END LOOP;
    END IF;
    RETURN n;
END; $function$;

-- O passageiro pede a conferência do prazo da própria chamada (a tela não espera o minuto do agendador)
CREATE OR REPLACE FUNCTION public.check_my_direct_call(p_ride uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF EXISTS (SELECT 1 FROM public.ride_requests WHERE id = p_ride AND requester_id = auth.uid()) THEN PERFORM public.expire_direct_calls(p_ride); END IF;
END; $function$;

-- Chamadas do motorista: com o tempo que resta, e as ABERTAS só perto dele (15 km) e se ele pode dirigir agora
DROP FUNCTION IF EXISTS public.get_my_direct_calls();
CREATE FUNCTION public.get_my_direct_calls()
RETURNS TABLE(ride_id uuid, direct_price numeric, direct_state text, vehicle_type text, origin_place text, destination_place text, distance_km numeric, duration_min numeric,
              payment_method text, pickup_km numeric, expires_in integer, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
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
$function$;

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

CREATE OR REPLACE FUNCTION public.trg_notify_ride_application() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_requester uuid;
BEGIN
    IF COALESCE(current_setting('iuser.direct_accept', true), '') = '1' THEN RETURN NEW; END IF;   -- preço fechado: ninguém "se candidatou"
    BEGIN
        SELECT requester_id INTO v_requester FROM public.ride_requests WHERE id = NEW.ride_request_id;
        PERFORM public._notify(v_requester, 'ride_application', NEW.applicant_id, NEW.ride_request_id, jsonb_build_object('price', NEW.proposed_price), 'rideapp:' || NEW.id);
    EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.trg_notify_ride_selected() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF COALESCE(current_setting('iuser.direct_accept', true), '') = '1' THEN RETURN NEW; END IF;   -- quem aceitou já sabe
    IF NEW.driver_id IS NOT NULL AND NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
        BEGIN
            PERFORM public._notify(NEW.driver_id, 'ride_selected', NEW.requester_id, NEW.id, '{}'::jsonb, 'rideSel:' || NEW.id || ':' || NEW.driver_id);
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END; $function$;

-- mensagem no chat da corrida: avisa o OUTRO lado (antes ninguém ficava sabendo). Nunca derruba o envio
CREATE OR REPLACE FUNCTION public.trg_notify_ride_message() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.ride_requests; v_motorista boolean;
BEGIN
    BEGIN
        SELECT * INTO r FROM public.ride_requests WHERE id = NEW.ride_request_id;
        v_motorista := NEW.sender_id = r.driver_id;
        PERFORM public._notify(CASE WHEN v_motorista THEN r.requester_id ELSE r.driver_id END, 'ride_message', NEW.sender_id, r.id, jsonb_build_object(
            'title', CASE WHEN v_motorista THEN 'Mensagem do motorista' ELSE 'Mensagem do passageiro' END, 'text', left(NEW.message, 120),
            'path', CASE WHEN v_motorista THEN '/homepage/pedir-motorista' ELSE '/homepage/aceitar-corridas/mapa' END), 'rideMsg:' || NEW.id);
    EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN NEW;
END; $function$;
DROP TRIGGER IF EXISTS ride_messages_notify ON public.ride_messages;
CREATE TRIGGER ride_messages_notify AFTER INSERT ON public.ride_messages FOR EACH ROW EXECUTE FUNCTION public.trg_notify_ride_message();

-- (6) preço fechado não aparece na lista de candidaturas (a política ride_offers_select usa esta função)
CREATE OR REPLACE FUNCTION public._offer_open_to(p_ride uuid, p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    SELECT NOT EXISTS (
        SELECT 1 FROM public.ride_requests r WHERE r.id = p_ride AND (
            r.direct_state IS NOT NULL
            OR (r.exclusive_until IS NOT NULL AND r.exclusive_until > now() AND NOT public._is_accepted_favorite(r.store_id, p_user)))
    )
$function$;

-- tipos novos de aviso: acrescenta ao CHECK que estiver valendo, sem reescrever a lista
DO $do$
DECLARE d text; n text;
BEGIN
    SELECT conname, pg_get_constraintdef(oid) INTO n, d FROM pg_constraint WHERE conrelid = 'public.profile_notifications'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%ride_selected%';
    IF d IS NULL THEN RAISE EXCEPTION 'CHECK de profile_notifications não encontrado'; END IF;
    IF d NOT LIKE '%''ride_message''%' THEN
        d := replace(replace(replace(d, ', ''ride_direct_call''::text', ''), ', ''ride_direct_accepted''::text', ''), ', ''ride_direct_declined''::text', '');
        EXECUTE format('ALTER TABLE public.profile_notifications DROP CONSTRAINT %I', n);
        EXECUTE format('ALTER TABLE public.profile_notifications ADD CONSTRAINT %I %s', n, replace(d, '''ride_selected''::text', '''ride_selected''::text, ''ride_direct_call''::text, ''ride_direct_accepted''::text, ''ride_direct_declined''::text, ''ride_message''::text'));
    END IF;
END $do$;

-- o passageiro também é avisado com o app fechado (a MESMA lista de LIVE_PUSH_KINDS em src/lib/livePushPayload.ts; o motorista chamado recebe direto do servidor do app)
CREATE OR REPLACE FUNCTION public.trg_ping_live_push() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.kind = ANY (ARRAY[
        'delivery_driver_assigned', 'delivery_picked_up', 'delivery_at_door', 'delivery_message', 'delivery_issue',
        'delivery_driver_accepted', 'delivery_driver_arrived', 'delivery_driver_cancelled', 'delivery_cancelled',
        'delivery_order_ready', 'delivery_completed', 'favorite_invite', 'favorite_accepted', 'favorite_declined',
        'dues_update', 'dispute_update', 'moderation_update', 'ride_offer_new', 'ride_offer_declined',
        'ride_offer_agreed', 'ride_offer_expired', 'ride_wait_requested', 'ride_wait_started', 'ride_wait_declined',
        'ride_wait_ended', 'order_waiting_store', 'order_store_timeout', 'order_customer_cancelled',
        'delivery_driver_idle', 'delivery_driver_waiting', 'delivery_late', 'delivery_quit_blocked',
        'store_reject_warning', 'order_no_driver', 'order_payment', 'store_client_request', 'store_client_approved',
        'store_visit', 'store_product_view', 'store_cart_add', 'flash_new', 'ride_direct_accepted', 'ride_direct_declined', 'ride_message'
    ]) THEN
        PERFORM public._ping_delivery_events();
    END IF;
    RETURN NEW;
END; $$;

DO $do$ BEGIN
    PERFORM cron.unschedule('direct-rides-expire') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'direct-rides-expire');
    PERFORM cron.schedule('direct-rides-expire', '* * * * *', 'SELECT public.expire_direct_calls()');
END $do$;

REVOKE ALL ON FUNCTION public.guard_ride_direct_insert(), public.trg_notify_ride_message(), public._direct_call_seconds(), public._direct_driver_block(uuid, uuid), public.direct_available_drivers(uuid[]), public._direct_notify_called(uuid), public._direct_notify_back(uuid, uuid, text),
    public.request_direct_ride(uuid, uuid, text, numeric, text, double precision, double precision, text, double precision, double precision, numeric, numeric, text, text),
    public.choose_direct_driver(uuid, uuid, uuid, text, numeric), public.expire_direct_calls(uuid), public.check_my_direct_call(uuid), public.get_my_direct_calls() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.direct_available_drivers(uuid[]),
    public.request_direct_ride(uuid, uuid, text, numeric, text, double precision, double precision, text, double precision, double precision, numeric, numeric, text, text),
    public.choose_direct_driver(uuid, uuid, uuid, text, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_my_direct_call(uuid), public.get_my_direct_calls() TO authenticated;
