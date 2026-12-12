#!/usr/bin/env python3
"""PEDIDOS VARIADOS DE CORRIDA (só LOCAL).

Cria pedidos PENDENTES de pessoa, animal e objeto para passageiros de teste (cliente-%), como eles mesmos
(authenticated + JWT: RLS, gatilhos e mínimos valem). Varia veículo, nº de pessoas, paradas-de-compras,
pet (peso, caixa), objeto (tamanho, sensível, onde entregar), pagamento e os trajetos de Porto Velho.

Uso:
  python3 -u scripts/local/simulate-pedidos-variados.py [--n 8] [--every 20]
"""
import argparse, json, math, os, random, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from _common import psql, q_local  # noqa: E402

R = random.Random()
RESERVED = ('28e08603-96b0-49fc-867e-efc3d8e7d63b', 'e72ff0cd-7a15-4177-b615-a035d3ef569c')  # Ana Silva, Felipe Costa

PLACES = [
    ('Rua Jacy Paraná, 2682 (Roque), Porto Velho - RO', -8.7612, -63.9034),
    ('Rua Resplendor, 6675 (Aeroclube), Porto Velho - RO', -8.7470, -63.8920),
    ('Rua Elias Gorayeb, 1136 (Nossa Sra. das Graças), Porto Velho - RO', -8.7330, -63.9150),
    ('Rua Altemar Dutra, 3788 (Tancredo Neves), Porto Velho - RO', -8.7930, -63.9310),
    ('Avenida Rio Madeira, Lavoraço, Porto Velho - RO', -8.7600, -63.9100),
    ('Rua Valdemar Estrela, 5402 (Rio Madeira), Porto Velho - RO', -8.7780, -63.9440),
    ('Avenida Carlos Gomes, 1200 (Centro), Porto Velho - RO', -8.7620, -63.9020),
    ('Rua Venezuela, 890 (Embratel), Porto Velho - RO', -8.7480, -63.8880),
]
OBJETOS = ['Caixa com roupas', 'Bolo de aniversário', 'Documentos (envelope)', 'Mochila escolar', 'Peça de bicicleta', 'Caixa de ferramentas']
PETS = [('Cachorro médio, dourado, manso', '5_a_15kg'), ('Gato, castrado', 'ate_5kg'), ('Cachorro grande, precisa de caixa', '15_a_30kg'), ('Cachorrinha pequena', 'ate_5kg')]


def esc(s):
    return "'" + str(s).replace("'", "''") + "'"


def as_user(uid, sql):
    claims = json.dumps({'sub': uid, 'role': 'authenticated'})
    script = f"begin;\nselect set_config('request.jwt.claim.sub', {esc(uid)}, true), set_config('request.jwt.claims', {esc(claims)}, true);\nset local role authenticated;\n{sql}\ncommit;\n"
    return psql(['-At'], stdin=script)


def hav(a1, o1, a2, o2):
    r = math.pi / 180
    x = math.sin((a2 - a1) * r / 2) ** 2 + math.cos(a1 * r) * math.cos(a2 * r) * math.sin((o2 - o1) * r / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(x))


def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def free_passengers(n):
    return q_local(f"""select p.id, p.name from profiles p join auth.users u on u.id = p.id
        where u.email like 'cliente-%@staging.iuser.test' and p.id not in ({','.join(esc(x) for x in RESERVED)})
        and not exists (select 1 from ride_requests r where r.requester_id = p.id and r.status in ('pending','accepted'))
        and not exists (select 1 from driver_pricing d where d.driver_id = p.id and d.driver_mode_active)
        order by random() limit {n}""")


def build(kind):
    a, b = R.sample(PLACES, 2)
    while hav(a[1], a[2], b[1], b[2]) < 0.8:
        a, b = R.sample(PLACES, 2)
    km = round(hav(a[1], a[2], b[1], b[2]) * 1.3, 1)
    cols = {
        'requester': None, 'ride_type': kind, 'origin_address': a[0], 'destination_address': b[0],
        'origin_lat': a[1], 'origin_lng': a[2], 'destination_lat': b[1], 'destination_lng': b[2],
        'distance_km': km, 'duration_min': max(3, round(km * 2.4)),
        'payment_method': R.choice(['pix', 'pix', 'dinheiro', 'cartao']),
    }
    if kind == 'pessoa':
        cols.update(passenger_count=R.choice([1, 1, 2, 3]), vehicle_type=R.choice(['carro', 'carro', 'moto', 'van']))
        if cols['passenger_count'] > 1 and cols['vehicle_type'] == 'moto':
            cols['vehicle_type'] = 'carro'
        if R.random() < 0.3:
            cols.update(has_shopping=True, is_grocery_shopping=True, bag_count=R.choice([1, 2, 3]), grocery_bag_size=R.choice(['pequeno', 'medio', 'grande']))
    elif kind == 'animal':
        desc, peso = R.choice(PETS)
        cols.update(passenger_count=1, vehicle_type=R.choice(['carro', 'moto']), pet_description=desc, pet_weight_range=peso,
                    pet_has_carrier=R.random() < 0.5, sender_name='Quem envia', recipient_name='Quem recebe',
                    sender_whatsapp='69999990000', recipient_whatsapp='69999990001')
    else:  # objeto
        cols.update(passenger_count=1, vehicle_type=R.choice(['moto', 'carro']), object_description=R.choice(OBJETOS),
                    object_size=R.choice(['pequeno', 'medio', 'grande']), object_is_sensitive=R.random() < 0.2,
                    delivery_location=R.choice(['portaria', 'area_interna', 'apartamento']),
                    sender_name='Quem envia', recipient_name='Quem recebe', sender_whatsapp='69999990000', recipient_whatsapp='69999990001')
    return cols


def insert(uid, cols):
    keys = [k for k in cols if k != 'requester' and cols[k] is not None]
    vals = []
    for k in keys:
        v = cols[k]
        if isinstance(v, bool):
            vals.append('true' if v else 'false')
        elif isinstance(v, (int, float)):
            vals.append(str(v))
        else:
            vals.append(esc(v))
    sql = f"insert into ride_requests (requester_id, {', '.join(keys)}, status) values ({esc(uid)}::uuid, {', '.join(vals)}, 'pending');"
    return as_user(uid, sql)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--n', type=int, default=8, help='quantos pedidos criar')
    ap.add_argument('--every', type=float, default=20, help='segundos entre um pedido e o próximo')
    ap.add_argument('--mix', default='pessoa:50,animal:25,objeto:25', help='proporção dos tipos')
    args = ap.parse_args()
    weights = [(k, int(v)) for k, v in (p.split(':') for p in args.mix.split(','))]
    kinds = [k for k, w in weights for _ in range(w)]
    pool = free_passengers(args.n)
    if not pool:
        log('nenhum passageiro de teste livre agora (todos já têm corrida ativa)')
        return
    for p in pool[: args.n]:
        kind = R.choice(kinds)
        cols = build(kind)
        try:
            insert(p['id'], cols)
            log(f"{kind:7} · {p['name']}: {cols['origin_address'].split(',')[0]} → {cols['destination_address'].split(',')[0]} ({cols['distance_km']} km, {cols['vehicle_type']}, {cols['payment_method']})")
        except Exception as e:  # noqa: BLE001
            log(f"✗ {p['name']} não conseguiu pedir ({kind}): {str(e).splitlines()[0][:160]}")
        time.sleep(args.every)


if __name__ == '__main__':
    main()
