#!/usr/bin/env python3
"""Leva UMA corrida de passageiro até o fim, como o motorista faria no app (SÓ no Supabase LOCAL).

O motorista aceito anda pelas ruas (rota do Mapbox, posição ao vivo a cada segundo, que o passageiro vê no mapa) e
segue cada etapa com os mesmos comandos do app: sai (a caminho) → chega na partida → inicia a corrida → chega ao
destino → conclui (complete_ride, que só aceita a até 100 m do destino).

  python3 -u scripts/local/drive-passenger-ride.py                  # pega a corrida aceita mais recente
  python3 -u scripts/local/drive-passenger-ride.py --driver caio --kmh 40
"""
import argparse, json, math, os, re, sys, time, urllib.request
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import psql, q_local, ROOT  # noqa: E402


def esc(s):
    return "'" + str(s).replace("'", "''") + "'"


def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def as_user(uid, sql):
    claims = json.dumps({'sub': uid, 'role': 'authenticated'})
    script = f"begin;\nselect set_config('request.jwt.claim.sub', {esc(uid)}, true), set_config('request.jwt.claims', {esc(claims)}, true);\nset local role authenticated;\n{sql}\ncommit;\n"
    return psql(['-At'], stdin=script)


def token():
    for f in ('.env.local', '.env.development.local'):
        p = os.path.join(ROOT, f)
        if os.path.exists(p):
            m = re.search(r'^NEXT_PUBLIC_MAPBOX_TOKEN=(\S+)', open(p).read(), re.M)
            if m:
                return m.group(1).strip('"\'')
    return os.environ.get('NEXT_PUBLIC_MAPBOX_TOKEN', '')


TOKEN = token()


def hav_km(a, b):
    r = 6371.0
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * r * math.asin(min(1, math.sqrt(h)))


def road_route(a, b):
    try:
        url = f"https://api.mapbox.com/directions/v5/mapbox/driving/{a[1]},{a[0]};{b[1]},{b[0]}?geometries=geojson&overview=full&access_token={TOKEN}"
        with urllib.request.urlopen(url, timeout=12) as r:
            d = json.loads(r.read())
        pts = [(c[1], c[0]) for c in d['routes'][0]['geometry']['coordinates']]
        if len(pts) >= 2:
            return pts
    except Exception as e:  # noqa: BLE001
        log(f"  (Mapbox sem resposta: {str(e)[:60]} — indo em linha reta)")
    return [a, b]


class Motorista:
    def __init__(self, slug, kmh):
        r = q_local(f"select p.id, p.name from profiles p where p.\"profileSlug\" like {esc(slug + '%')} order by p.\"profileSlug\" limit 1")
        if not r:
            sys.exit(f"Motorista '{slug}' não encontrado: rode  node scripts/local/seed-motos-passageiro.mjs")
        self.id, self.name, self.kmh = r[0]['id'], r[0]['name'], kmh

    def pos(self):
        r = q_local(f"select live_lat, live_lng from driver_pricing where driver_id = {esc(self.id)}::uuid")
        return (float(r[0]['live_lat']), float(r[0]['live_lng']))

    def put_pos(self, p):
        psql(['-c', f"update driver_pricing set live_lat = {p[0]}, live_lng = {p[1]}, live_updated_at = now() where driver_id = {esc(self.id)}::uuid"])

    def go(self, dest, label):
        here = self.pos()
        route = road_route(here, dest)
        cum = [0.0]
        for i in range(len(route) - 1):
            cum.append(cum[-1] + hav_km(route[i], route[i + 1]))
        km = cum[-1]
        log(f"  🏍️  {self.name} anda até {label} ({km:.2f} km, ~{max(1, round(km / self.kmh * 60))} min de verdade)")
        step = self.kmh / 3600.0
        d, i = step, 0
        while d < km:
            while cum[i + 1] < d:
                i += 1
            seg = cum[i + 1] - cum[i]
            f = (d - cum[i]) / seg if seg else 1
            a, b = route[i], route[i + 1]
            self.put_pos((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
            time.sleep(1.0)
            d += step
        self.put_pos(dest)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--driver', default='caio', help='slug do motorista de teste (caio | bia | duda)')
    ap.add_argument('--kmh', type=float, default=40.0)
    a = ap.parse_args()
    m = Motorista(a.driver, a.kmh)
    ride = q_local(f"""select r.id, r.origin_lat, r.origin_lng, r.destination_lat, r.destination_lng, r.origin_address, r.destination_address
        from ride_requests r where r.driver_id = {esc(m.id)}::uuid and r.status = 'accepted' and r.order_id is null order by r.created_at desc limit 1""")
    if not ride:
        sys.exit(f"{m.name} não tem corrida aceita. Peça uma corrida e espere o motorista ser escolhido.")
    r = ride[0]
    rid = r['id']
    origem = (float(r['origin_lat']), float(r['origin_lng']))
    destino = (float(r['destination_lat']), float(r['destination_lng']))
    log(f"Corrida {rid[:8]} de {m.name}: {r['origin_address']} → {r['destination_address']}")

    as_user(m.id, f"update driver_pricing set driver_mode_active = true, live_location_sync = true where driver_id = {esc(m.id)}::uuid;")
    as_user(m.id, f"update ride_requests set driver_en_route = true where id = {esc(rid)}::uuid;")
    log(f"  🛣️  saiu para te buscar (a caminho)")
    m.go(origem, 'a partida')
    as_user(m.id, f"update ride_requests set driver_arrived_at = now() where id = {esc(rid)}::uuid;")
    log(f"  📍 chegou na partida")
    time.sleep(6)
    as_user(m.id, f"update ride_requests set ride_started_at = now() where id = {esc(rid)}::uuid;")
    log(f"  ▶️  corrida iniciada")
    m.go(destino, 'o destino')
    out = as_user(m.id, f"select complete_ride({esc(rid)}::uuid, {destino[0]}, {destino[1]});")
    log(f"  🎉 corrida concluída ({out.strip().splitlines()[-2][:80] if out.strip() else 'ok'})")


if __name__ == '__main__':
    main()
