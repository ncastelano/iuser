#!/usr/bin/env python3
"""CORRIDAS DE 100 m PARA O ADMIN-TESTE, ESCOLHIDA SOZINHA, PARA VER AS ETAPAS NA NAVBAR (só LOCAL).

Quem pede é o admin-teste (como ele mesmo: authenticated + JWT, RLS e gatilhos valem). A cada ciclo:
  1. pede uma corrida de ~100 m (pendente, aparece como "Buscando um motorista" na navbar);
  2. um motorista de teste se candidata (com um valor);
  3. a corrida ESCOLHE esse motorista sozinha (aceita automática);
  4. o motorista anda até a partida, chega, inicia, anda até o destino e conclui (cada etapa com pausa curta);
  5. entre as etapas chegam avisos na ilha (profile_notifications), para ver o aviso e o ícone de avisos.

Para ver: entre como o admin-teste (`/dev-login?as=profile-admin-teste&to=/homepage`) e observe a navbar.
Os pedidos da loja (aviso de pedido novo na barra) vêm do `simular-pedido.py` (ver a ajuda dele).

  python3 -u scripts/local/simular-navbar.py                  # pausa curta entre as etapas
  python3 -u scripts/local/simular-navbar.py --pausa 4 --ciclos 3
"""
import argparse, json, math, os, random, re, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import psql, q_local  # noqa: E402

ADMIN = 'c86da741-189b-4eab-a347-08166081b31a'   # admin-teste
RESERVADAS = ('28e08603-96b0-49fc-867e-efc3d8e7d63b', 'e72ff0cd-7a15-4177-b615-a035d3ef569c')  # Ana Silva e Felipe Costa
PONTO_A = (-8.7612, -63.9034)
R = random.Random()


def esc(s):
    return "'" + str(s).replace("'", "''") + "'"


def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def as_user(uid, sql):
    claims = json.dumps({'sub': uid, 'role': 'authenticated'})
    script = (f"begin;\nselect set_config('request.jwt.claim.sub', {esc(uid)}, true), set_config('request.jwt.claims', {esc(claims)}, true);\n"
              f"set local role authenticated;\n{sql}\ncommit;\n")
    return psql(['-At'], stdin=script)


def motoristas():
    rows = q_local(f"""select driver_id as id from driver_pricing where driver_mode_active
        and driver_id not in ({esc(ADMIN)}::uuid, {esc(RESERVADAS[0])}::uuid, {esc(RESERVADAS[1])}::uuid)""")
    return [r['id'] for r in rows]


def pedir_corrida(metros, sentido):
    o = PONTO_A
    delta = metros / 111000.0   # ~111 km por grau de latitude
    d = (PONTO_A[0] + delta, PONTO_A[1]) if sentido == 0 else (PONTO_A[0] - delta, PONTO_A[1])
    km = round(metros / 1000.0, 3)
    as_user(ADMIN, f"""insert into ride_requests (requester_id, ride_type, origin_address, destination_address, status, passenger_count, vehicle_type,
        origin_lat, origin_lng, destination_lat, destination_lng, distance_km, duration_min)
        values ({esc(ADMIN)}::uuid, 'pessoa', 'Ponto de teste A', 'Ponto de teste B', 'pending', 1, 'qualquer',
                {o[0]}, {o[1]}, {d[0]}, {d[1]}, {km}, 1);""")
    r = q_local(f"select id, destination_lat, destination_lng from ride_requests where requester_id={esc(ADMIN)}::uuid and status='pending' order by created_at desc limit 1")
    return r[0], d


def aviso(kind, texto, path='/homepage/pedir-motorista'):
    meta = json.dumps({'text': texto, 'title': 'Teste da navbar', 'path': path})
    psql(['-c', f"insert into profile_notifications (profile_id, kind, meta) values ({esc(ADMIN)}::uuid, {esc(kind)}, {esc(meta)}::jsonb);"])


def andar(did, de, ate, passos, pausa):
    """move a posição ao vivo do motorista em linha reta (100 m é pouco, dá para ver o carro andar no mapa)."""
    for i in range(1, passos + 1):
        t = i / passos
        lat, lng = de[0] + (ate[0] - de[0]) * t, de[1] + (ate[1] - de[1]) * t
        as_user(did, f"update driver_pricing set live_lat={lat}, live_lng={lng}, live_updated_at=now() where driver_id={esc(did)}::uuid;")
        time.sleep(pausa)


def ciclo(pausa, sentido, a_metros=400):
    # uma corrida ativa por pessoa: o que sobrou de um ciclo anterior sai antes de pedir outra (só LOCAL)
    psql(['-c', f"update ride_requests set status='cancelled', cancelled_by='requester' where requester_id={esc(ADMIN)}::uuid and status in ('pending','accepted') and order_id is null;"])
    ride, dest = pedir_corrida(a_metros, sentido)  # dest = (lat, lng) do destino
    rid = ride['id']
    log(f"🚗 corrida de {a_metros} m pedida pelo admin-teste ({rid[:8]}) — buscando motorista")
    time.sleep(pausa)
    pool = motoristas()
    if not pool:
        log('  ✗ nenhum motorista de teste ativo (rode seed-drivers.py --loop)')
        return False
    preco = 10.0
    did, app = None, None
    R.shuffle(pool)
    for cand in pool[:6]:   # um motorista livre (sem corrida em andamento) se candidata
        try:
            app = as_user(cand, f"""insert into ride_applications (ride_request_id, applicant_id, status, proposed_price)
                values ({esc(rid)}::uuid, {esc(cand)}::uuid, 'pending', {preco}) returning id;""")
            app = re.findall(r'[0-9a-f-]{36}', app)[-1]
            did = cand
            break
        except Exception:  # noqa: BLE001 — ocupado ou fora da regra: tenta o próximo
            continue
    if did is None:
        log('  ✗ nenhum motorista livre se candidatou')
        return False
    log(f"  🙋 um motorista se candidatou por R$ {preco:.2f}")
    time.sleep(pausa)
    as_user(ADMIN, f"select select_ride_driver({esc(rid)}::uuid, {esc(app)}::uuid, {preco});")
    log('  🤝 corrida escolhida automaticamente — motorista aceito')
    
    time.sleep(pausa)
    origem = PONTO_A
    as_user(did, f"update ride_requests set driver_en_route = true, driver_departed_at = now() where id = {esc(rid)}::uuid;")
    log('  🚦 motorista a caminho da partida')
    andar(did, (origem[0] + 0.0004, origem[1] + 0.0004), origem, 3, pausa / 3)
    as_user(did, f"update ride_requests set driver_arrived_at = now() where id = {esc(rid)}::uuid;")
    log('  🚦 motorista chegou na partida')
    
    time.sleep(pausa)
    as_user(did, f"update ride_requests set ride_started_at = now() where id = {esc(rid)}::uuid;")
    log('  🚦 corrida iniciada')
    time.sleep(pausa)
    andar(did, origem, dest, 4, pausa / 4)
    as_user(did, f"select complete_ride({esc(rid)}::uuid, {dest[0]}, {dest[1]});")
    log('  ✅ CORRIDA CONCLUÍDA')
    
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pausa', type=float, default=5, help='segundos entre as etapas')
    ap.add_argument('--ciclos', type=int, default=0, help='quantas corridas (0 = sem parar)')
    ap.add_argument('--metros', type=int, default=400, help='tamanho de cada corrida')
    a = ap.parse_args()
    log(f"🟢 corridas de {a.metros} m do admin-teste (Ctrl-C para parar). pausa {a.pausa}s")
    n = 0
    sentido = 0
    while True:
        try:
            ciclo(a.pausa, sentido, a.metros)
            sentido = 1 - sentido
            n += 1
            if a.ciclos and n >= a.ciclos:
                log('fim')
                return
            time.sleep(a.pausa * 3)
        except KeyboardInterrupt:
            log('⏹ parado')
            return
        except Exception as e:  # noqa: BLE001
            log(f"  ✗ {str(e).splitlines()[0][:160]}")
            time.sleep(4)


if __name__ == '__main__':
    main()
