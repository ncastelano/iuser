-- Cenários da corrida com PREÇO FECHADO (...249 a ...252). SÓ LOCAL (superusuário), transação desfeita. Cada linha "ok" é um caso.
\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on
BEGIN;
CREATE FUNCTION pg_temp.ok(c boolean, t text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'FALHOU: %', t; END IF; RETURN 'ok ' || t; END $$;
CREATE FUNCTION pg_temp.as_user(u uuid) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', u::text, true); $$;
CREATE TEMP TABLE t AS
SELECT (SELECT id FROM profiles p WHERE NOT EXISTS (SELECT 1 FROM driver_vehicles v WHERE v.driver_id = p.id) AND NOT EXISTS (SELECT 1 FROM ride_requests r WHERE r.requester_id = p.id AND r.status IN ('pending','accepted')) ORDER BY id LIMIT 1) AS pax,
       NULL::uuid AS d1, NULL::uuid AS d2, NULL::uuid AS ride;
WITH d AS (SELECT driver_id, row_number() OVER (ORDER BY driver_id) n FROM (SELECT v.driver_id FROM driver_vehicles v JOIN driver_pricing dp USING (driver_id) JOIN profiles p ON p.id = v.driver_id
    WHERE v.vehicle_kind = 'carro' AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false) AND NOT EXISTS (SELECT 1 FROM ride_requests r WHERE r.driver_id = v.driver_id AND r.status = 'accepted')
      AND (SELECT has_driver FROM get_active_plan_grants(v.driver_id)) AND get_driver_postpaid_debt(v.driver_id) < get_postpaid_debt_limit() ORDER BY v.driver_id LIMIT 2) x)
UPDATE t SET d1 = (SELECT driver_id FROM d WHERE n = 1), d2 = (SELECT driver_id FROM d WHERE n = 2);
UPDATE driver_pricing SET driver_mode_active = true, live_location_sync = true, live_lat = -8.76, live_lng = -63.90, live_updated_at = now() WHERE driver_id IN (SELECT d1 FROM t UNION SELECT d2 FROM t);
UPDATE ride_requests SET status = 'cancelled' WHERE status = 'pending' AND direct_state IS NOT NULL;
GRANT SELECT ON t TO authenticated;
-- sem Pix o motorista não é oferecido nem fica online (...254)
DELETE FROM driver_payout_keys WHERE driver_id IN (SELECT d1 FROM t UNION SELECT d2 FROM t);
SELECT pg_temp.ok((SELECT count(*) = 2 FROM t, direct_available_drivers(ARRAY[d1, d2])) AND (SELECT _direct_driver_block(d1, NULL) = 'no_pix' FROM t), '0 com veículo aparece mesmo sem Pix, mas sem Pix não aceita (...260)');
SELECT pg_temp.ok((SELECT NOT EXISTS (SELECT 1 FROM direct_available_drivers(ARRAY[pax])) FROM t), '0b sem veículo não aparece');
UPDATE driver_pricing SET driver_mode_active = false WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.as_user(d1) FROM t;
DO $$ BEGIN UPDATE driver_pricing SET driver_mode_active = true WHERE driver_id = (SELECT d1 FROM t); RAISE EXCEPTION 'passou'; EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM NOT LIKE '%Pix%' AND SQLERRM NOT LIKE '%declaração%' THEN RAISE; END IF; END $$;
INSERT INTO driver_payout_keys (driver_id, pix_key_type, pix_key) SELECT d1, 'phone', '69999990001' FROM t UNION ALL SELECT d2, 'phone', '69999990002' FROM t;
SELECT set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
UPDATE driver_pricing SET driver_mode_active = true WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.ok((SELECT count(*) = 2 FROM t, direct_available_drivers(ARRAY[d1, d2])), '0c com Pix volta para a lista');

UPDATE driver_pricing SET driver_mode_active = false, live_updated_at = now() - interval '9 days' WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.ok((SELECT status = 'off' AND l.live_lat IS NULL FROM t, direct_listed_drivers(-8.76, -63.9, ARRAY['carro'], d1, '{}', pax) l), '0d modo desligado há dias: aparece, sem posição');
UPDATE driver_pricing SET driver_mode_active = true, live_updated_at = now() WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.ok((SELECT status = 'live' FROM t, direct_listed_drivers(-8.76, -63.9, ARRAY['carro'], d1, '{}', pax)), '0e app aberto: ao vivo');
SAVEPOINT v; DELETE FROM driver_vehicles WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.ok((SELECT NOT driver_mode_active FROM driver_pricing WHERE driver_id = (SELECT d1 FROM t)), '0f sem o último veículo sai do modo motorista');
ROLLBACK TO v;

-- criar: nasce já chamado, com aviso ao motorista
UPDATE t SET ride = (request_direct_ride(pax, d1, 'carro', 30, 'Rua A 1, Centro, Porto Velho', -8.761, -63.901, 'Rua B 2, Centro, Porto Velho', -8.77, -63.91, 3, 8, 'pix', 'oi')->>'ride_id')::uuid;
SELECT pg_temp.ok((SELECT direct_state = 'called' AND preferred_driver_id = (SELECT d1 FROM t) FROM ride_requests WHERE id = (SELECT ride FROM t)), '1 pedido nasce chamando o carro');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM profile_notifications WHERE kind = 'ride_direct_call' AND profile_id = (SELECT d1 FROM t) AND ref_id = (SELECT ride FROM t)), '1b motorista avisado');
SELECT pg_temp.ok((SELECT request_direct_ride(pax, d2, 'carro', 30, 'a', -8.76, -63.9, 'b', -8.77, -63.91, 3, 8, 'pix', NULL)->>'error' = 'already_active' FROM t), '2 um pedido por vez');
SELECT pg_temp.ok((SELECT NOT EXISTS (SELECT 1 FROM direct_available_drivers(ARRAY[d1])) FROM t), '3 carro com chamada tocando sai da lista');
SELECT pg_temp.ok((SELECT NOT _offer_open_to(ride, d2) FROM t), '4 pedido fechado some da lista de candidaturas');

-- o app não consegue forjar preço
SELECT pg_temp.as_user(d2) FROM t;
SET LOCAL ROLE authenticated;
DO $$ BEGIN INSERT INTO ride_requests (requester_id, ride_type, origin_address, destination_address, direct_price, direct_state) VALUES (auth.uid(), 'pessoa', 'a', 'b', 1, 'called'); RAISE EXCEPTION 'passou'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;
SELECT pg_temp.ok(true, '5 app não grava preço fechado');
SELECT pg_temp.ok(NOT has_function_privilege('authenticated', 'public.request_direct_ride(uuid,uuid,text,numeric,text,double precision,double precision,text,double precision,double precision,numeric,numeric,text,text)', 'execute')
    AND NOT has_function_privilege('authenticated', 'public.choose_direct_driver(uuid,uuid,uuid,text,numeric)', 'execute'), '5b criar/escolher só pelo servidor');
SELECT pg_temp.as_user(pax) FROM t;
SELECT pg_temp.ok((SELECT set_direct_price(ride, 40)->>'error' = 'still_calling' FROM t), '6 não sobe o valor enquanto chama');

-- outro motorista não aceita; o chamado vê e recusa
SELECT pg_temp.as_user(d2) FROM t;
SELECT pg_temp.ok((SELECT accept_direct_ride(ride, 30)->>'error' = 'not_called' FROM t), '7 só o chamado aceita');
SELECT pg_temp.as_user(d1) FROM t;
SELECT pg_temp.ok((SELECT count(*) = 1 AND min(expires_in) BETWEEN 1 AND 60 FROM get_my_direct_calls()), '7b o chamado vê com o tempo');
SELECT pg_temp.ok((SELECT decline_direct_ride(ride)->>'ok' = 'true' FROM t), '8 recusa');
SELECT pg_temp.ok((SELECT choose_direct_driver(pax, ride, d1, 'carro', 30)->>'error' = 'unavailable' FROM t), '8b quem recusou não é chamado de novo');
-- outro carro, sem resposta
SELECT pg_temp.ok((SELECT choose_direct_driver(pax, ride, d2, 'carro', 28)->>'ok' = 'true' FROM t), '9 troca de carro');
SELECT pg_temp.ok((SELECT choose_direct_driver(pax, ride, d2, 'carro', 28)->>'error' = 'still_calling' FROM t), '9b não troca enquanto chama');
UPDATE ride_requests SET direct_set_at = now() - interval '70 seconds' WHERE id = (SELECT ride FROM t);
SELECT pg_temp.as_user(d2) FROM t;
SELECT pg_temp.ok((SELECT accept_direct_ride(ride, 28)->>'error' = 'expired' FROM t), '10 aceite atrasado não vale');
SELECT pg_temp.as_user(pax) FROM t;
SELECT check_my_direct_call(ride) FROM t;
SELECT pg_temp.ok((SELECT direct_state = 'declined' AND direct_reason = 'timeout' FROM ride_requests WHERE id = (SELECT ride FROM t)), '10b sem resposta volta ao passageiro');
SELECT pg_temp.ok((SELECT count(*) = 2 FROM profile_notifications WHERE kind = 'ride_direct_declined' AND ref_id = (SELECT ride FROM t)), '10c passageiro avisado da recusa e da falta de resposta');
-- sobe o valor e abre
SELECT pg_temp.ok((SELECT set_direct_price(ride, 28)->>'error' = 'must_increase' FROM t), '11 só para cima');
SELECT pg_temp.ok((SELECT set_direct_price(ride, 900)->>'error' = 'too_high' FROM t), '11b valor absurdo recusado');
SELECT pg_temp.ok((SELECT set_direct_price(ride, 35)->>'state' = 'open' FROM t), '11c abre aos motoristas');
SELECT pg_temp.as_user(d1) FROM t;
SELECT pg_temp.ok((SELECT count(*) = 1 FROM get_my_direct_calls()), '12 motorista perto vê a corrida aberta');
UPDATE driver_pricing SET live_lat = -10.9 WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.ok((SELECT count(*) = 0 FROM get_my_direct_calls()), '12b motorista de outra cidade não vê');
UPDATE driver_pricing SET live_lat = -8.76, live_updated_at = now() - interval '8 hours' WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.ok((SELECT count(*) = 1 FROM get_my_direct_calls()), '12c app fechado há 8 h e modo ligado: continua disponível (...260)');
UPDATE driver_pricing SET live_updated_at = now() - interval '25 hours' WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.ok((SELECT count(*) = 0 FROM get_my_direct_calls()), '12d mais de 24 h sem abrir o app: sai');
UPDATE driver_pricing SET live_updated_at = now() WHERE driver_id = (SELECT d1 FROM t);
UPDATE driver_pricing SET live_lat = -8.76, driver_mode_active = false WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.ok((SELECT accept_direct_ride(ride, 35)->>'error' = 'offline' FROM t), '13 modo desligado não aceita');
SELECT set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);   -- religar o modo como sistema (pelo app exige a declaração do motorista)
UPDATE driver_pricing SET driver_mode_active = true WHERE driver_id = (SELECT d1 FROM t);
SELECT pg_temp.as_user(d1) FROM t;
SAVEPOINT s;
ALTER TABLE driver_postpaid_charges DISABLE TRIGGER USER;
INSERT INTO driver_postpaid_charges (driver_id, type, amount) SELECT d1, 'service_fee', get_postpaid_debt_limit() + 1 FROM t;
SELECT pg_temp.ok((SELECT accept_direct_ride(ride, 35)->>'error' = 'debt' FROM t), '14 em dívida não aceita');
ROLLBACK TO s;
SELECT pg_temp.ok((SELECT accept_direct_ride(ride, 28)->>'error' = 'price_changed' FROM t), '15 valor velho não vale');
SELECT pg_temp.ok((SELECT accept_direct_ride(ride, 35)->>'ok' = 'true' FROM t), '16 aceita');
SELECT pg_temp.ok((SELECT status = 'accepted' AND driver_id = (SELECT d1 FROM t) AND agreed_price = 35 FROM ride_requests WHERE id = (SELECT ride FROM t)), '16b corrida fechada no valor');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM profile_notifications WHERE kind = 'ride_direct_accepted' AND ref_id = (SELECT ride FROM t)) AND NOT EXISTS (SELECT 1 FROM profile_notifications WHERE kind IN ('ride_application', 'ride_selected') AND ref_id = (SELECT ride FROM t)), '16c passageiro recebe o aviso certo');
SELECT pg_temp.as_user(d2) FROM t;
SELECT pg_temp.ok((SELECT accept_direct_ride(ride, 35)->>'error' = 'closed' FROM t), '17 segundo motorista chega tarde');
SELECT pg_temp.ok((SELECT NOT EXISTS (SELECT 1 FROM direct_available_drivers(ARRAY[d1])) FROM t), '18 carro em corrida sai da lista');
-- pedido parado é encerrado
UPDATE ride_requests SET status = 'cancelled' WHERE id = (SELECT ride FROM t);
UPDATE t SET ride = (request_direct_ride(pax, d2, 'carro', 30, 'a', -8.76, -63.9, 'b', -8.77, -63.91, 3, 8, 'dinheiro', NULL)->>'ride_id')::uuid;
UPDATE ride_requests SET direct_state = 'declined', direct_set_at = now() - interval '16 minutes' WHERE id = (SELECT ride FROM t);
SELECT expire_direct_calls() > 0;
SELECT pg_temp.ok((SELECT status = 'cancelled' AND cancelled_by IS NULL FROM ride_requests WHERE id = (SELECT ride FROM t)), '19 pedido parado é encerrado');
-- aumento automático (...256)
UPDATE ride_requests SET status = 'cancelled' WHERE status = 'pending' AND direct_state IS NOT NULL;
UPDATE driver_pricing SET live_updated_at = now() WHERE driver_id IN (SELECT d1 FROM t UNION SELECT d2 FROM t);
UPDATE t SET ride = (request_direct_ride(pax, d1, 'carro', 30, 'a', -8.76, -63.9, 'b', -8.77, -63.91, 3, 8, 'pix', NULL)->>'ride_id')::uuid;
SELECT pg_temp.as_user(pax) FROM t;
SELECT pg_temp.ok((SELECT start_direct_auto(ride, 35)->>'error' = 'still_calling' FROM t), '20 não liga enquanto chama');
UPDATE ride_requests SET direct_state = 'declined', preferred_driver_id = NULL WHERE id = (SELECT ride FROM t);
SELECT pg_temp.ok((SELECT start_direct_auto(ride, 30)->>'error' = 'must_increase' AND start_direct_auto(ride, 91)->>'error' = 'too_high' FROM t), '21 limite precisa ser maior e até o triplo');
SELECT pg_temp.ok((SELECT (start_direct_auto(ride, 35)->>'price')::numeric = 32 FROM t), '22 liga e já sobe R$ 2');
SELECT pg_temp.ok((SELECT _direct_auto_raise(ride) = 0 FROM t), '23 não sobe antes da hora');
UPDATE ride_requests SET direct_auto_at = now() - interval '5 minutes' WHERE id = (SELECT ride FROM t);
SELECT check_my_direct_call(ride) FROM t;
SELECT pg_temp.ok((SELECT direct_price = 34 AND direct_auto_at > now() FROM ride_requests WHERE id = (SELECT ride FROM t)), '24 sobe um degrau por vez, mesmo atrasado');
UPDATE ride_requests SET direct_auto_at = now() - interval '1 second' WHERE id = (SELECT ride FROM t);
SELECT _direct_auto_raise();
SELECT pg_temp.ok((SELECT direct_price = 35 AND direct_auto_at IS NULL AND direct_auto_max = 35 FROM ride_requests WHERE id = (SELECT ride FROM t)), '25 para exatamente no limite');
SELECT pg_temp.as_user(d2) FROM t;
SELECT set_config('x.r', ride::text, true) FROM t;
SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM start_direct_auto(current_setting('x.r')::uuid, 60); RAISE EXCEPTION 'passou'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
SELECT stop_direct_auto(current_setting('x.r')::uuid);
RESET ROLE;
SELECT pg_temp.ok((SELECT direct_auto_max = 35 FROM ride_requests WHERE id = (SELECT ride FROM t)) AND NOT has_function_privilege('authenticated', 'public._direct_auto_raise(uuid)', 'execute'), '26 outra pessoa não liga, não para nem força');
SELECT pg_temp.ok((SELECT accept_direct_ride(ride, 36)->>'error' = 'price_changed' FROM t), '27 motorista não aceita acima do valor');
SELECT pg_temp.ok((SELECT (accept_direct_ride(ride, 34)->>'price')::numeric = 35 FROM t), '28 valor que subiu no meio do toque: fecha no valor de agora');
SELECT pg_temp.ok((SELECT status = 'accepted' AND agreed_price = 35 AND direct_auto_max IS NULL FROM ride_requests WHERE id = (SELECT ride FROM t)), '29 aceita: automático desliga e o limite some');
ROLLBACK;
