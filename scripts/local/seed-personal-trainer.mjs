// PERSONAL TRAINER DE TESTE (só banco LOCAL): Rafael Almeida tem
//   - perfil com AGENDA aberta para atividades (treino, avaliação física, corrida orientada),
//   - uma loja de suplementos (Rafael Suplementos) com produtos à venda,
//   - um veículo cadastrado (aceita corrida nos fins de semana, modo motorista DESLIGADO).
//   node scripts/local/seed-personal-trainer.mjs     cria/atualiza (idempotente)
//   Entrar: node scripts/local/set-dev-password.mjs rafael-personal  e  /dev-login?as=profile-rafael-personal&to=/rafael-personal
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

const EMAIL = 'personal-rafael@staging.iuser.test'
const SLUG = 'rafael-personal'
const STORE_SLUG = 'rafael-suplementos'
const PASS = 'Teste-local-24h'

// colunas obrigatórias de produto (com os padrões do app)
const kebab = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const prod = (o) => ({ price_type: 'fixed', has_addons: false, show_whatsapp: false, show_chat: true, share_count: 0, delivery_units: 1, is_combo: false, combo_image_uploaded: false, is_featured: false, handling_tags: [], slug: kebab(o.name), ...o })

// 1) conta de login (o trigger on_auth_user_created cria o perfil)
let uid = null
for (let page = 1; !uid; page++) {
    const list = await api('GET', `/auth/v1/admin/users?per_page=200&page=${page}`)
    uid = (list.users || []).find((u) => u.email === EMAIL)?.id ?? null
    if (!uid && (list.users || []).length < 200) break
}
if (!uid) {
    const u = await api('POST', '/auth/v1/admin/users', { email: EMAIL, password: PASS, email_confirm: true, user_metadata: { name: 'Rafael Almeida' } })
    uid = u.id
}
// espera o perfil aparecer
let prof = null
for (let i = 0; i < 20 && !prof; i++) {
    const rows = await api('GET', `/rest/v1/profiles?select=id&id=eq.${uid}&limit=1`)
    prof = rows[0] ?? null
    if (!prof) await new Promise((r) => setTimeout(r, 300))
}
if (!prof) throw new Error('O perfil do Rafael não apareceu (o trigger on_auth_user_created falhou?)')

// 2) perfil: agenda aberta e serviços de atendimento
const hours = {
    is_active: true, slot_interval: 60, blocked_dates: [],
    weekly: {
        ...Object.fromEntries([1, 2, 3, 4, 5].map((d) => [String(d), { isOpen: true, start: '06:00', end: '20:00', lunchStart: '', lunchEnd: '' }])),
        '6': { isOpen: true, start: '06:00', end: '12:00', lunchStart: '', lunchEnd: '' },
        '0': { isOpen: true, start: '07:00', end: '11:00', lunchStart: '', lunchEnd: '' },
    },
}
await api('PATCH', `/rest/v1/profiles?id=eq.${uid}`, {
    name: 'Rafael Almeida', profileSlug: SLUG, is_active: true,
    category: 'Personal trainer', profile_type: 'agendamentos',
    description: 'Personal trainer há 9 anos. Treino de força, emagrecimento e preparação para corrida. Atendo em academia, parque ou na sua casa.',
    bio: 'Treino personalizado · Avaliação física · Corrida orientada aos fins de semana',
    allow_scheduling: true, working_hours: hours,
    show_on_map: true, show_location: true,
    store_lat: -8.7612, store_lng: -63.9021,
}, { Prefer: 'return=minimal' })

// serviços do perfil (sem valor no perfil: "a combinar" é o padrão de serviço de pessoa)
await api('DELETE', `/rest/v1/products?owner_id=eq.${uid}&listing_type=eq.service_offer`, undefined, { Prefer: 'return=minimal' })
await api('POST', '/rest/v1/products', [
    prod({ owner_id: uid, name: 'Treino personalizado', description: 'Treino de força e condicionamento, montado para o seu objetivo. 1 hora.', price: 0, type: 'service', listing_type: 'service_offer', category: 'Personal trainer', duration_minutes: 60, is_active: true }),
    prod({ owner_id: uid, name: 'Avaliação física', description: 'Medidas, bioimpedância e plano inicial. 45 minutos.', price: 0, type: 'service', listing_type: 'service_offer', category: 'Personal trainer', duration_minutes: 45, is_active: true }),
    prod({ owner_id: uid, name: 'Corrida orientada (fim de semana)', description: 'Treino de corrida no parque, sábado ou domingo de manhã, com ritmo e aquecimento.', price: 0, type: 'service', listing_type: 'service_offer', category: 'Personal trainer', duration_minutes: 60, is_active: true }),
], { Prefer: 'return=minimal' })

// 3) loja de suplementos
const [existing] = await api('GET', `/rest/v1/stores?select=id&storeSlug=eq.${STORE_SLUG}&limit=1`)
const storeBody = {
    owner_id: uid, name: 'Rafael Suplementos', storeSlug: STORE_SLUG, is_active: true,
    category: 'Suplementos', store_model: 'mixed', allow_scheduling: false,
    description: 'Suplementos originais para treino e recuperação. Whey, creatina e pré-treino. Retirada na loja ou entrega iUser.',
    store_lat: -8.7612, store_lng: -63.9021,
}
let storeId = existing?.id
if (storeId) {
    await api('PATCH', `/rest/v1/stores?id=eq.${storeId}`, storeBody, { Prefer: 'return=minimal' })
} else {
    const [created] = await api('POST', '/rest/v1/stores', storeBody, { Prefer: 'return=representation' })
    storeId = created.id
}
await api('DELETE', `/rest/v1/products?store_id=eq.${storeId}`, undefined, { Prefer: 'return=minimal' })
await api('POST', '/rest/v1/products', [
    prod({ store_id: storeId, name: 'Whey Protein 900g', description: 'Whey concentrado, sabor baunilha. Pote de 900 g.', price: 189.9, type: 'physical', listing_type: 'sale', category: 'Proteínas', is_active: true }),
    prod({ store_id: storeId, name: 'Creatina Monohidratada 300g', description: 'Creatina pura, sem sabor. 60 doses.', price: 99.9, type: 'physical', listing_type: 'sale', category: 'Performance', is_active: true }),
    prod({ store_id: storeId, name: 'Pré-treino 300g', description: 'Energia e foco para o treino. Sabor frutas vermelhas.', price: 79.9, type: 'physical', listing_type: 'sale', category: 'Performance', is_active: true }),
    prod({ store_id: storeId, name: 'BCAA 120 cápsulas', description: 'Aminoácidos para recuperação muscular.', price: 64.9, type: 'physical', listing_type: 'sale', category: 'Recuperação', is_active: true }),
], { Prefer: 'return=minimal' })

// 4) veículo para corrida (fins de semana): cadastro do carro e tarifa própria, com o modo motorista DESLIGADO
const [veh] = await api('GET', `/rest/v1/driver_vehicles?select=id&driver_id=eq.${uid}&limit=1`)
const vehBody = {
    driver_id: uid, vehicle_kind: 'carro', car_model: 'Onix', car_color: 'Preto', car_plate: 'RTP4B21',
    vehicle_slug: 'rafael-onix', services: ['ar_condicionado', 'carregador'], delivery_capacity: 1,
}
if (veh) await api('PATCH', `/rest/v1/driver_vehicles?id=eq.${veh.id}`, vehBody, { Prefer: 'return=minimal' })
else await api('POST', '/rest/v1/driver_vehicles', vehBody, { Prefer: 'return=minimal' })
const [pricing] = await api('GET', `/rest/v1/driver_pricing?select=driver_id&driver_id=eq.${uid}&limit=1`)
const pricingBody = { driver_id: uid, pricing_mode: 'platform', driver_mode_active: false, live_location_sync: false }
if (pricing) await api('PATCH', `/rest/v1/driver_pricing?driver_id=eq.${uid}`, pricingBody, { Prefer: 'return=minimal' })
else await api('POST', '/rest/v1/driver_pricing', pricingBody, { Prefer: 'return=minimal' })

console.log(`Rafael pronto: perfil /${SLUG} (agenda aberta), loja /${STORE_SLUG} (4 produtos), veículo Onix (modo motorista desligado).`)
console.log(`Entrar: node scripts/local/set-dev-password.mjs ${SLUG}  →  /dev-login?as=profile-${SLUG}&to=/${SLUG}`)
