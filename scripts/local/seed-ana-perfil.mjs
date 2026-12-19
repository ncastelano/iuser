// PERFIL DA ANA COM TUDO (só banco LOCAL): preenche o perfil ana-silva-1 com cada bloco do perfil,
// para conferir como fica para o dono e para o cliente.
//   - agenda aberta e conversas ligadas
//   - serviços do perfil (a combinar)
//   - produtos à venda pelo perfil (novos e usados, sem carrinho)
//   - publicações
//   - uma loja (Ana Quitutes) com produtos
//   - um veículo cadastrado (modo motorista DESLIGADO)
//   node scripts/local/seed-ana-perfil.mjs     cria/atualiza (idempotente; não cria conta)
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

const SLUG = 'ana-silva-1'
const STORE_SLUG = 'ana-quitutes'

const kebab = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const prod = (o) => ({ price_type: 'fixed', has_addons: false, show_whatsapp: false, show_chat: true, share_count: 0, delivery_units: 1, is_combo: false, combo_image_uploaded: false, is_featured: false, handling_tags: [], slug: kebab(o.name), ...o })

// 1) a conta da Ana (já existe; o cadastro cria o perfil)
const [ana] = await api('GET', `/rest/v1/profiles?select=id,name&profileSlug=eq.${SLUG}&limit=1`)
if (!ana) throw new Error(`Não achei o perfil /${SLUG} no banco local`)
const uid = ana.id

// 2) perfil: agenda aberta, conversas ligadas e a descrição
const hours = {
    is_active: true, slot_interval: 60, blocked_dates: [],
    weekly: {
        ...Object.fromEntries([1, 2, 3, 4, 5].map((d) => [String(d), { isOpen: true, start: '09:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' }])),
        '6': { isOpen: true, start: '09:00', end: '13:00', lunchStart: '', lunchEnd: '' },
        '0': { isOpen: false, start: '', end: '', lunchStart: '', lunchEnd: '' },
    },
}
await api('PATCH', `/rest/v1/profiles?id=eq.${uid}`, {
    name: 'Ana Silva', is_active: true, chat_enabled: true,
    category: 'Confeitaria e cuidados', allow_scheduling: true, working_hours: hours,
    description: 'Confeiteira e personal organizadora. Bolos sob encomenda, aulas de confeitaria e organização de casas e escritórios.',
    bio: 'Bolos e doces · Aulas de confeitaria · Organização de espaços',
    show_on_map: true, show_location: true,
}, { Prefer: 'return=minimal' })

// 3) serviços do perfil (a combinar)
await api('DELETE', `/rest/v1/products?owner_id=eq.${uid}&listing_type=eq.service_offer`, undefined, { Prefer: 'return=minimal' })
await api('POST', '/rest/v1/products', [
    prod({ owner_id: uid, name: 'Aula de confeitaria', description: 'Aula prática de bolos e doces em casa. 2 horas, para até 4 pessoas.', price: 0, type: 'service', listing_type: 'service_offer', category: 'Aulas', duration_minutes: 120, is_active: true }),
    prod({ owner_id: uid, name: 'Organização de armários', description: 'Organizo cozinha, closet e despensa. Visita para ver o espaço e plano de organização.', price: 0, type: 'service', listing_type: 'service_offer', category: 'Organização', duration_minutes: 180, is_active: true }),
], { Prefer: 'return=minimal' })

// 4) produtos à venda pelo perfil: novos e usados, da mesma forma (sem carrinho, combinam com a Ana)
await api('DELETE', `/rest/v1/products?owner_id=eq.${uid}&listing_type=eq.desapego`, undefined, { Prefer: 'return=minimal' })
await api('POST', '/rest/v1/products', [
    prod({ owner_id: uid, name: 'Forma de bolo redonda 26 cm', description: 'Forma de alumínio antiaderente, nova, nunca usada.', price: 45, type: 'physical', listing_type: 'desapego', is_used: false, category: 'Cozinha', is_active: true }),
    prod({ owner_id: uid, name: 'Batedeira planetária (usada)', description: 'Batedeira em bom estado, usada por dois anos. Acompanha batedor e gancho.', price: 280, type: 'physical', listing_type: 'desapego', is_used: true, category: 'Cozinha', is_active: true }),
    prod({ owner_id: uid, name: 'Livro de receitas de doces', description: 'Livro com 80 receitas de doces caseiros. Seminovo.', price: 35, type: 'physical', listing_type: 'desapego', is_used: true, category: 'Livros', is_active: true }),
], { Prefer: 'return=minimal' })

// 5) publicações (para os seguidores)
await api('DELETE', `/rest/v1/products?owner_id=eq.${uid}&listing_type=eq.publication`, undefined, { Prefer: 'return=minimal' })
await api('POST', '/rest/v1/products', [
    prod({ owner_id: uid, name: 'Bolo de cenoura da semana', description: 'Quem quiser encomendar esta semana, me chame. Cobertura de chocolate.', price: 0, type: 'physical', listing_type: 'publication', category: 'Publicação', is_active: true }),
    prod({ owner_id: uid, name: 'Vagas abertas nas aulas de sábado', description: 'Sobraram duas vagas na turma de sábado de manhã.', price: 0, type: 'physical', listing_type: 'publication', category: 'Publicação', is_active: true }),
    prod({ owner_id: uid, name: 'Dica: organize a despensa por validade', description: 'Coloque o que vence primeiro na frente. Simples e funciona.', price: 0, type: 'physical', listing_type: 'publication', category: 'Publicação', is_active: true }),
], { Prefer: 'return=minimal' })

// 6) loja da Ana com produtos
const [existing] = await api('GET', `/rest/v1/stores?select=id&storeSlug=eq.${STORE_SLUG}&limit=1`)
const storeBody = {
    owner_id: uid, name: 'Ana Quitutes', storeSlug: STORE_SLUG, is_active: true,
    category: 'Confeitaria', store_model: 'products',
    description: 'Bolos, tortas e doces caseiros, feitos na hora. Encomendas com 2 dias de antecedência.',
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
    prod({ store_id: storeId, name: 'Bolo de chocolate (inteiro)', description: 'Massa de chocolate com recheio de brigadeiro. Serve 12 pessoas.', price: 75, type: 'physical', listing_type: 'sale', category: 'Bolos', is_active: true }),
    prod({ store_id: storeId, name: 'Brigadeiro gourmet (cx 20)', description: 'Brigadeiros de chocolate belga e pistache.', price: 48, type: 'physical', listing_type: 'sale', category: 'Doces', is_active: true }),
    prod({ store_id: storeId, name: 'Torta de limão', description: 'Torta de limão com merengue. Serve 8.', price: 60, type: 'physical', listing_type: 'sale', category: 'Tortas', is_active: true }),
], { Prefer: 'return=minimal' })

// 7) veículo cadastrado (modo motorista desligado: a Ana não fica online sozinha)
const [veh] = await api('GET', `/rest/v1/driver_vehicles?select=id&driver_id=eq.${uid}&limit=1`)
const vehBody = {
    driver_id: uid, vehicle_kind: 'carro', car_brand: 'Chevrolet', car_model: 'Onix', car_color: 'Prata',
    car_plate: 'ANA0A21', vehicle_slug: 'ana-onix', services: ['ar_condicionado', 'carregador'], delivery_capacity: 1,
}
if (veh) await api('PATCH', `/rest/v1/driver_vehicles?id=eq.${veh.id}`, vehBody, { Prefer: 'return=minimal' })
else await api('POST', '/rest/v1/driver_vehicles', vehBody, { Prefer: 'return=minimal' })
const [pricing] = await api('GET', `/rest/v1/driver_pricing?select=driver_id&driver_id=eq.${uid}&limit=1`)
const pricingBody = { driver_id: uid, pricing_mode: 'platform', driver_mode_active: false, live_location_sync: false }
if (pricing) await api('PATCH', `/rest/v1/driver_pricing?driver_id=eq.${uid}`, pricingBody, { Prefer: 'return=minimal' })
else await api('POST', '/rest/v1/driver_pricing', pricingBody, { Prefer: 'return=minimal' })

console.log(`Ana pronta: /${SLUG} com agenda, 2 serviços, 3 produtos à venda (1 novo e 2 usados), 3 publicações, loja /${STORE_SLUG} (3 produtos) e veículo Onix.`)
