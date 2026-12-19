#!/usr/bin/env python3
"""CORRIDAS DE 200 EM 200 METROS PARA A ANA (só LOCAL). Ida e volta: A→B, depois B→A, sempre alternando.
O motorista NUNCA avança sozinho: quem anda cada passo é quem está com o motorista na tela (botão continuar).

Quem testa é a cliente (ana-silva-1), como ela mesma (authenticated + JWT, então RLS e gatilhos valem):
  1. sem corrida ativa, faz um pedido de ~200 m (origem fixa, destino a 200 m em direção variável);
  2. os motoristas de teste se candidatam (faz `candidatos-corrida.py --para ana-silva-1` em outro terminal);
  3. QUEM ESCOLHE O MOTORISTA É A ANA, na tela — este script nunca escolhe por ela;
  4. depois de escolhido, o motorista escolhido "aceita" a corrida e segue os passos: a caminho da partida,
     chegou, corrida iniciada, corrida concluída (cada passo com uma pausa, para acompanhar na tela);
  5. concluída, espera um pouco e faz o próximo pedido de 200 m.

Uso:
  python3 -u scripts/local/corridas-200m.py [--passo 6] [--pausa 12] [--metros 200]
"""
import argparse, json, math, os, random, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from _common import psql, q_local  # noqa: E402

ANA = '28e08603-96b0-49fc-867e-efc3d8e7d63b'   # ana-silva-1
PONTO_A = (-8.7612, -63.9034)                   # ponto A (Rua Jacy Paraná)
PONTO_B = (-8.7594229270754, -63.9031325620665) # ponto B, ~200 m de A (ida e volta alternadas)
ULTIMA = {'sentido': 'B'}                        # a próxima corrida sai do ponto oposto ao da última
R = random.Random()


def esc(s):
    return "'" + str(s).replace("'", "''") + "'"


def as_user(uid, sql):
    claims = json.dumps({'sub': uid, 'role': 'authenticated'})
    script = f"begin;\nselect set_config('request.jwt.claim.sub', {esc(uid)}, true), set_config('request.jwt.claims', {esc(claims)}, true);\nset local role authenticated;\n{sql}\ncommit;\n"
    return psql(['-At'], stdin=script)


def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def pedir(metros):
    """Alterna: se a última foi de A para B, esta sai de B para A (e vice-versa)."""
    if ULTIMA['sentido'] == 'B':
        (o, d), nome_o, nome_d, ULTIMA['sentido'] = (PONTO_B, PONTO_A), 'Ponto B (teste)', 'Rua Jacy Paraná, Porto Velho', 'A'
    else:
        (o, d), nome_o, nome_d, ULTIMA['sentido'] = (PONTO_A, PONTO_B), 'Rua Jacy Paraná, Porto Velho', 'Ponto B (teste)', 'B'
    km = round(metros / 1000.0, 3)
    sql = f"""insert into ride_requests (requester_id, ride_type, origin_address, destination_address, status, passenger_count, vehicle_type,
        origin_lat, origin_lng, destination_lat, destination_lng, distance_km, duration_min)
        values ({esc(ANA)}::uuid, 'pessoa', {esc(nome_o)}, {esc(nome_d)}, 'pending', 1, 'qualquer',
                {o[0]}, {o[1]}, {d[0]}, {d[1]}, {km}, 1);"""
    as_user(ANA, sql)
    log(f"🚗 pedido de {metros} m: {nome_o} → {nome_d} (aguardando a escolha da Ana na tela)")


def ativa():
    rows = q_local(f"""select id, status, driver_id, driver_en_route, driver_arrived_at is not null as arrived, ride_started_at is not null as started,
        destination_lat, destination_lng from ride_requests where requester_id = {esc(ANA)}::uuid and status in ('pending','accepted') and order_id is null
        order by created_at desc limit 1""")
    return rows[0] if rows else None


def passo(r, pausa_passo):
    """Um passo do motorista escolhido: a corrida só anda quando a Ana já escolheu (status accepted + driver_id)."""
    rid, did = r['id'], r['driver_id']
    if not r['driver_en_route']:
        as_user(did, f"update ride_requests set driver_en_route = true, driver_departed_at = now() where id = {esc(rid)}::uuid;")
        log('  🚦 motorista a caminho da partida')
    elif not r['arrived']:
        as_user(did, f"update ride_requests set driver_arrived_at = now() where id = {esc(rid)}::uuid;")
        log('  🚦 motorista chegou na partida')
    elif not r['started']:
        as_user(did, f"update ride_requests set ride_started_at = now() where id = {esc(rid)}::uuid;")
        log('  🚦 corrida iniciada')
    else:
        as_user(did, f"select complete_ride({esc(rid)}::uuid, {r['destination_lat']}, {r['destination_lng']});")
        log('  ✅ CORRIDA CONCLUÍDA — próximo pedido em instantes')
        return 'concluida'
    time.sleep(pausa_passo)
    return 'andando'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--passo', type=float, default=6, help='segundos entre os passos do motorista')
    ap.add_argument('--pausa', type=float, default=12, help='segundos depois de concluir, antes do próximo pedido')
    ap.add_argument('--metros', type=int, default=200)
    a = ap.parse_args()
    log(f"🟢 corridas de {a.metros} m da Ana (Ctrl-C para parar). Escolha o motorista na tela; o resto anda sozinho.")
    feita_em = None
    anunciado = None
    while True:
        try:
            r = ativa()
            if r is None:
                if feita_em is None or time.time() - feita_em > a.pausa:
                    pedir(a.metros)
                    feita_em = time.time()
                    anunciado = None
                time.sleep(3)
                continue
            if r['status'] == 'pending':
                if anunciado != 'pending':
                    log('⏳ aguardando a Ana escolher um motorista na tela')
                    anunciado = 'pending'
                time.sleep(3)
                continue
            # accepted: a Ana escolheu; daqui para frente o MOTORISTA avança cada passo pelo botão na tela (este script não mexe)
            if anunciado != 'accepted':
                log(f"🤝 corrida {r['id'][:8]} aceita — o motorista avança pelo botão continuar na tela")
                anunciado = 'accepted'
            time.sleep(3)
        except KeyboardInterrupt:
            log('⏹ parado')
            return
        except Exception as e:  # noqa: BLE001
            log(f"  ✗ {str(e).splitlines()[0][:140]}")
            time.sleep(4)


if __name__ == '__main__':
    main()
