#!/usr/bin/env python3
# Mantém os motoristas de teste PERTO da partida da corrida pendente (até 300 m), para o passageiro não esperar.
# Só LOCAL. Ctrl-C para parar. Não mexe em quem já está numa corrida aceita nem nas contas reservadas.
#   python3 -u scripts/local/motoristas-perto.py [--para admin-teste] [--raio 300] [--a-cada 20]
import argparse, math, os, random, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import psql, q_local  # noqa: E402

RESERVED = ['ana-silva-1', 'felipe-costa-6']


def esc(s):
    return "'" + str(s).replace("'", "''") + "'"


def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--para', default='admin-teste')
    ap.add_argument('--raio', type=float, default=300.0, help='metros no máximo da partida')
    ap.add_argument('--a-cada', type=float, default=20.0, help='segundos entre as renovações')
    a = ap.parse_args()
    ultimo = None  # última partida conhecida, para manter os motoristas ali quando não há corrida pendente
    while True:
        try:
            pend = q_local(f"""select r.origin_lat, r.origin_lng from ride_requests r join profiles p on p.id = r.requester_id
                where p."profileSlug" = {esc(a.para)} and r.status = 'pending' and r.order_id is null
                order by r.created_at desc limit 1""")
            if pend:
                ultimo = (float(pend[0]['origin_lat']), float(pend[0]['origin_lng']))
            if ultimo:
                drivers = q_local(f"""select dp.driver_id as id from driver_pricing dp join profiles p on p.id = dp.driver_id
                    where dp.driver_mode_active and dp.live_location_sync
                      and p."profileSlug" <> {esc(a.para)}
                      and p."profileSlug" not in ({','.join(esc(x) for x in RESERVED)})
                      and dp.driver_id not in (select u.id from auth.users u where u.email like 'entregador-%@staging.iuser.test')
                      and not exists (select 1 from ride_requests r where r.driver_id = dp.driver_id and r.status = 'accepted')""")
                lat0, lng0 = ultimo
                for d in drivers:
                    # ponto aleatório até o raio, distribuído pela área (raiz da distância)
                    ang = random.uniform(0, 2 * math.pi)
                    dist = a.raio * math.sqrt(random.random())
                    dlat = (dist * math.cos(ang)) / 111_000
                    dlng = (dist * math.sin(ang)) / (111_000 * math.cos(math.radians(lat0)))
                    psql(['-c', f"""update driver_pricing set live_lat = {lat0 + dlat}, live_lng = {lng0 + dlng},
                        live_updated_at = now() where driver_id = {esc(d['id'])}::uuid"""])
                log(f"{len(drivers)} motoristas dentro de {a.raio:.0f} m da partida ({lat0:.5f}, {lng0:.5f})")
        except Exception as e:  # noqa: BLE001
            log(f"erro: {str(e)[:160]}")
        time.sleep(a.a_cada)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        log('parado')
