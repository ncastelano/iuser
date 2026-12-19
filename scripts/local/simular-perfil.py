#!/usr/bin/env python3
"""ATIVIDADE DO PERFIL DA ANA SILVA (só LOCAL, para ver os avisos chegando na navbar da v4).

Fica rodando e, de tempos em tempos, faz a Ana (e quem fala com ela) agir como no app:
  - COMPRA: abre um pedido na pizzaria (chama simular-pedido.py); o pedido muda de status sozinho;
  - CORRIDA: a Ana pede um carro; os motoristas de teste se candidatam (candidatos-corrida.py);
    ela escolhe um; a corrida vai até a partida, inicia e termina;
  - SERVIÇO: a Ana publica um pedido de serviço (eletricista, encanador...) para os profissionais;
  - CONVERSA: clientes de teste mandam mensagem para a Ana, e ela responde às vezes.
As ações da Ana usam a conta dela (JWT + RLS); o avanço da corrida é feito pelo banco, como o simulador faz.

Uso (com o comando único dos simuladores já rodando):
  python3 -u scripts/local/simular-perfil.py [--cada 25]
"""
import argparse, json, os, random, subprocess, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from _common import psql, q_local  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ANA_SLUG = 'ana-silva-1'
R = random.Random()

PLACES = [
    ('Rua Jacy Paraná, 2682 (Roque), Porto Velho - RO', -8.7612, -63.9034),
    ('Rua Resplendor, 6675 (Aeroclube), Porto Velho - RO', -8.7470, -63.8920),
    ('Rua Elias Gorayeb, 1136 (Nossa Sra. das Graças), Porto Velho - RO', -8.7330, -63.9150),
    ('Rua Altemar Dutra, 3788 (Tancredo Neves), Porto Velho - RO', -8.7930, -63.9310),
    ('Avenida Rio Madeira, Lavoraço, Porto Velho - RO', -8.7600, -63.9100),
    ('Rodoviária de Porto Velho, Porto Velho - RO', -8.7715, -63.9013),
]
SERVICOS = ['eletricista', 'encanador', 'diarista', 'montador', 'pintor', 'personal']
MENSAGENS = [
    'Oi! Vi seu perfil, vocês atendem no fim de semana?',
    'Boa tarde, ainda está disponível?',
    'Consigo marcar para amanhã cedo?',
    'Você faz orçamento sem visita?',
    'Obrigado pela atenção!',
]
RESPOSTAS = [
    'Oi! Atendo sim, me diz o horário que você prefere.',
    'Ainda disponível, pode chamar.',
    'Consigo amanhã cedo, às 8h. Serve?',
]


def esc(s):
    return "'" + str(s).replace("'", "''") + "'"


def as_user(uid, sql):
    claims = json.dumps({'sub': uid, 'role': 'authenticated'})
    script = (f"begin;\nselect set_config('request.jwt.claim.sub', {esc(uid)}, true), "
              f"set_config('request.jwt.claims', {esc(claims)}, true);\nset local role authenticated;\n{sql}\ncommit;\n")
    return psql(['-At'], stdin=script)


def last_line(out):
    lines = [l for l in (out or '').strip().splitlines() if l.strip() and l.strip() not in ('BEGIN', 'COMMIT', 'SET')]
    return lines[-1] if lines else ''


import re
UUID = re.compile(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')


def achar_id(out):
    m = UUID.search(out or '')
    return m.group(0) if m else ''


def log(msg):
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def ana():
    r = q_local(f"select id, name from profiles where \"profileSlug\" = {esc(ANA_SLUG)}")
    return r[0] if r else None


def clientes():
    return q_local("select id, name, \"profileSlug\" from profiles where \"profileSlug\" like 'cliente-%' limit 200")


def conversa_com_clientes(a):
    """Um cliente de teste manda mensagem para a Ana; às vezes ela responde."""
    cli = R.choice(clientes())
    try:
        conv = last_line(as_user(cli['id'], f"select start_conversation({esc(a['id'])}::uuid, null);")).strip().strip('"')
        if not conv:
            return
        texto = R.choice(MENSAGENS)
        as_user(cli['id'], f"insert into direct_messages (conversation_id, sender_id, content, kind) values ({esc(conv)}::uuid, {esc(cli['id'])}::uuid, {esc(texto)}, 'text');")
        log(f"💬 {cli['name']} mandou para a Ana: “{texto}”")
        if R.random() < 0.5:
            time.sleep(R.uniform(6, 14))
            resp = R.choice(RESPOSTAS)
            as_user(a['id'], f"insert into direct_messages (conversation_id, sender_id, content, kind) values ({esc(conv)}::uuid, {esc(a['id'])}::uuid, {esc(resp)}, 'text');")
            log(f"   ↩︎ Ana respondeu: “{resp}”")
    except Exception as e:  # noqa: BLE001
        log(f"   ✗ conversa: {str(e).splitlines()[0][:160]}")


def pedido_servico(a):
    tipo = R.choice(SERVICOS)
    lugar = R.choice(PLACES)
    try:
        as_user(a['id'], (
            "insert into service_requests (requester_id, service_type, location_address, location_needs_access, "
            "description, photo_urls, status, approx_lat, approx_lng) values ("
            f"{esc(a['id'])}::uuid, {esc(tipo)}, {esc(lugar[0])}, false, {esc('Preciso de um ' + tipo + ' para hoje, pode ser à tarde.')}, "
            f"'{{}}', 'pending', {lugar[1]}, {lugar[2]});"))
        log(f"🔧 Ana publicou um pedido de serviço: {tipo} · {lugar[0].split(',')[0]}")
    except Exception as e:  # noqa: BLE001
        log(f"   ✗ serviço: {str(e).splitlines()[0][:160]}")


def pedir_corrida(a):
    """A Ana pede um carro. Motoristas de teste se candidatam (candidatos-corrida.py) e ela escolhe."""
    partida, dest = R.sample(PLACES, 2)
    km = round(R.uniform(2.5, 9.0), 2)
    minutos = round(km / 40 * 60 + 4)
    preco = round(max(12.0, km * 3.2), 2)
    try:
        rid = achar_id(as_user(a['id'], (
            "insert into ride_requests (requester_id, ride_type, origin_address, destination_address, passenger_count, "
            "vehicle_type, origin_needs_access, destination_needs_access, has_shopping, has_extra_object, has_child, has_pet, "
            "object_is_sensitive, has_special_needs, payment_method, status, applicant_count, driver_en_route, "
            "origin_lat, origin_lng, destination_lat, destination_lng, distance_km, duration_min) values ("
            f"{esc(a['id'])}::uuid, 'pessoa', {esc(partida[0])}, {esc(dest[0])}, 1, 'qualquer', false, false, false, false, false, false, "
            f"false, false, 'pix', 'pending', 0, false, {partida[1]}, {partida[2]}, {dest[1]}, {dest[2]}, {km}, {minutos}) returning id;"))).strip()
        log(f"🚗 Ana pediu uma corrida: {partida[0].split(',')[0]} → {dest[0].split(',')[0]} · R$ {str(preco).replace('.', ',')}")
        subprocess.Popen([sys.executable, '-u', os.path.join(HERE, 'candidatos-corrida.py'), '--para', ANA_SLUG, '--max', '1', '--gap', '5', '5'],
                         stdout=open('/tmp/iuser-candidatos-ana.log', 'a'), stderr=subprocess.STDOUT)
        return rid
    except Exception as e:  # noqa: BLE001
        log(f"   ✗ corrida: {str(e).splitlines()[0][:200]}")
        return None


def escolher_motorista_e_andar(a, rid):
    """Espera um motorista se candidatar, a Ana escolhe, e a corrida anda: a caminho → chegou → iniciou → terminou."""
    ap = []
    for _ in range(40):   # até ~4 min
        time.sleep(6)
        ap = q_local(f"select id, applicant_id as driver_id from ride_applications where ride_request_id = {esc(rid)}::uuid and status = 'pending' order by created_at limit 1")
        if ap:
            break
    if not ap:
        log('   · ninguém se candidatou a tempo (a corrida fica aberta)')
        return
    try:
        as_user(a['id'], f"select select_ride_driver({esc(rid)}::uuid, {esc(ap[0]['id'])}::uuid);")
        log('✅ Ana escolheu um motorista')
    except Exception as e:  # noqa: BLE001
        log(f"   ✗ escolher motorista: {str(e).splitlines()[0][:160]}")
        return
    # o motorista conduz a corrida como no app: as etapas e o fim vão pela própria conta dele (RLS e guardas valem)
    dest = q_local(f"select destination_lat, destination_lng from ride_requests where id = {esc(rid)}::uuid")[0]
    passos = [
        f"update ride_requests set driver_en_route = true where id = {esc(rid)}::uuid",
        f"update ride_requests set driver_arrived_at = now() where id = {esc(rid)}::uuid",
        f"update ride_requests set ride_started_at = now() where id = {esc(rid)}::uuid",
        f"select complete_ride({esc(rid)}::uuid, {dest['destination_lat']}, {dest['destination_lng']});",
    ]
    textos = ['🚙 o motorista está a caminho', '📍 o motorista chegou na partida', '🛣️ a corrida começou', '🏁 a corrida terminou']
    for sql, texto in zip(passos, textos):
        time.sleep(R.uniform(12, 20))
        try:
            as_user(ap[0]['driver_id'], sql)
            log(f"   {texto}")
        except Exception as e:  # noqa: BLE001
            log(f"   ✗ {texto}: {str(e).splitlines()[0][:180]}")
            return


def compra():
    try:
        subprocess.Popen([sys.executable, '-u', os.path.join(HERE, 'simular-pedido.py'), '--cliente', ANA_SLUG, '--pausa', '12', '--inicio', '3'],
                         stdout=open('/tmp/iuser-ana-pedido.log', 'a'), stderr=subprocess.STDOUT)
        log('🛒 a Ana fez um pedido na pizzaria (acompanhe a faixa)')
    except Exception as e:  # noqa: BLE001
        log(f"   ✗ compra: {e}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cada', type=int, default=25, help='segundos entre as ações')
    args = ap.parse_args()
    a = ana()
    if not a:
        sys.exit('Perfil ana-silva-1 não encontrado no banco local.')
    log(f"Atividade da {a['name']} ligada (ação a cada ~{args.cada} s). Ctrl-C para parar.")
    ciclo = 0
    while True:
        ciclo += 1
        try:
            ativa = q_local(f"select 1 from ride_requests where requester_id = {esc(a['id'])}::uuid and status in ('pending','accepted') and order_id is null limit 1")
            if ciclo % 3 == 1:
                conversa_com_clientes(a)
            elif ciclo % 4 == 2:
                pedido_servico(a)
            elif ciclo % 6 == 3 and not ativa:
                rid = pedir_corrida(a)
                if rid:
                    escolher_motorista_e_andar(a, rid)
            elif ciclo % 9 == 5:
                compra()
            else:
                conversa_com_clientes(a)
        except Exception as e:  # noqa: BLE001
            log(f"✗ ciclo {ciclo}: {str(e).splitlines()[0][:200]}")
        time.sleep(args.cada)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        log('parado')
