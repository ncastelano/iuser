// MOTORISTAS DE TESTE PARA PASSAGEIRO (banco LOCAL): três motos novas, separadas dos entregadores da pizzaria,
// perto da partida "Rua das Orquídeas" (Porto Velho), com o modo motorista ligado e posição ao vivo.
//   node scripts/local/seed-motos-passageiro.mjs     (idempotente)
import { execFileSync } from 'node:child_process'

const env = Object.fromEntries(execFileSync('npx', ['supabase', 'status', '-o', 'env', '--workdir', '.local-supabase'], { encoding: 'utf8', env: { ...process.env, SUPABASE_ACCESS_TOKEN: '' } })
    .split('\n').map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]))
const API = env.API_URL, KEY = env.SERVICE_ROLE_KEY
if (!API || !KEY || !/127\.0\.0\.1|localhost/.test(API)) throw new Error('Supabase LOCAL desligado — este script só roda no banco local')
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }
const api = async (method, p, body, extra = {}) => {
    const r = await fetch(`${API}${p}`, { method, headers: { ...H, ...extra }, body: body === undefined ? undefined : JSON.stringify(body) })
    const t = await r.text()
    if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${t.slice(0, 300)}`)
    return t ? JSON.parse(t) : null
}
const upsert = (table, rows, onConflict) => api('POST', `/rest/v1/${table}?on_conflict=${onConflict}`, rows, { Prefer: 'resolution=merge-duplicates,return=minimal' })
const PASSWORD = 'Teste-local-24h'
// partida de referência (a sua "Rua das Orquídeas"): cada moto fica a uns 100–300 m dela
const BASE = { lat: -8.783283, lng: -63.872711 }
const MOTOS = [
    { key: 'caio', name: 'Caio Corrida', slug: 'caio-corrida', model: 'Honda CG 160', color: 'Preta', plate: 'NCO-1C60', dx: 0.0012, dy: 0.0008 },
    { key: 'bia', name: 'Bia Moto', slug: 'bia-moto', model: 'Yamaha Fazer 250', color: 'Branca', plate: 'NBI-2B25', dx: -0.0015, dy: 0.0004 },
    { key: 'duda', name: 'Duda Veloz', slug: 'duda-veloz', model: 'Honda Biz 125', color: 'Vermelha', plate: 'NDU-3D12', dx: 0.0004, dy: -0.0021 },
]

const existing = new Map()
for (let page = 1; ; page++) {
    const list = await api('GET', `/auth/v1/admin/users?per_page=200&page=${page}`)
    for (const u of list.users || []) existing.set(u.email, u.id)
    if ((list.users || []).length < 200) break
}

for (const m of MOTOS) {
    const email = `motorista-teste-${m.key}@staging.iuser.test`
    let id = existing.get(email)
    if (!id) id = (await api('POST', '/auth/v1/admin/users', { email, password: PASSWORD, email_confirm: true, user_metadata: { name: m.name } })).id
    else await api('PUT', `/auth/v1/admin/users/${id}`, { password: PASSWORD })
    await upsert('profiles', [{ id, name: m.name, profileSlug: m.slug, email, is_active: true, description: 'Motorista de teste (moto)' }], 'id')
    await upsert('driver_vehicles', [{ driver_id: id, vehicle_kind: 'moto', car_model: m.model, car_color: m.color, car_plate: m.plate, services: [], passenger_capacity: 1, delivery_capacity: 2 }], 'driver_id,vehicle_kind')
    await upsert('driver_pricing', [{ driver_id: id, pricing_mode: 'platform', driver_mode_active: true, live_location_sync: true, live_lat: BASE.lat + m.dx, live_lng: BASE.lng + m.dy, live_updated_at: new Date().toISOString() }], 'driver_id')
    console.log(`${m.name}: moto ${m.model} ${m.color}, ${m.plate}, perto da partida`)
}
