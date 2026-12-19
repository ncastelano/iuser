// Foto de carro para os veículos de teste que ainda não têm uma (só LOCAL).
// Desenha um carro simples por cima de cada veículo sem foto, na cor do próprio veículo, e grava no bucket driver-car-photos.
// Uso: node scripts/local/seed-car-photos.mjs
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'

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

// cor do desenho: a cor escrita no veículo, se for uma cor conhecida; senão uma cor estável pelo id
const CORES = { preta: '#1f2937', preto: '#1f2937', branca: '#e5e7eb', branco: '#e5e7eb', vermelha: '#dc2626', vermelho: '#dc2626', azul: '#2563eb', prata: '#94a3b8', cinza: '#6b7280', verde: '#16a34a', amarela: '#eab308', amarelo: '#eab308', rosa: '#ec4899', laranja: '#f97316', roxa: '#a855f7' }
const corDo = (v) => {
    const k = String(v.car_color ?? '').toLowerCase().trim()
    if (CORES[k]) return CORES[k]
    const h = [...String(v.driver_id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
    return ['#2563eb', '#dc2626', '#16a34a', '#eab308', '#a855f7', '#f97316'][h % 6]
}

const svgCarro = (cor, nome) => `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300" viewBox="0 0 480 300">
<rect width="480" height="300" fill="#e5e7eb"/>
<rect x="60" y="150" width="360" height="72" rx="28" fill="${cor}"/>
<path d="M130 150 L170 96 L310 96 L350 150 Z" fill="${cor}"/>
<path d="M150 146 L182 104 L240 104 L240 146 Z" fill="#dbeafe" opacity="1"/>
<path d="M254 146 L254 104 L300 104 L328 146 Z" fill="#dbeafe" opacity="1"/>
<circle cx="140" cy="224" r="34" fill="#111827"/><circle cx="140" cy="224" r="14" fill="#9ca3af"/>
<circle cx="340" cy="224" r="34" fill="#111827"/><circle cx="340" cy="224" r="14" fill="#9ca3af"/>
<text x="240" y="282" font-family="Arial" font-size="18" text-anchor="middle" fill="#374151">${nome.replace(/[<&]/g, '')}</text>
</svg>`

const veiculos = await api('GET', '/rest/v1/driver_vehicles?select=driver_id,car_model,car_color,car_photo_url,vehicle_kind&car_photo_url=is.null')
console.log(`${veiculos.length} veículo(s) sem foto`)
for (const v of veiculos) {
    const nome = [v.car_model, v.car_color].filter(Boolean).join(' · ') || 'Veículo'
    const png = await sharp(Buffer.from(svgCarro(corDo(v), nome))).png().toBuffer()
    const path = `${v.driver_id}/carro.png`
    const r = await fetch(`${API}/storage/v1/object/driver-car-photos/${path}`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: png })
    if (!r.ok) throw new Error(`upload ${path}: ${r.status} ${await r.text()}`)
    await api('PATCH', `/rest/v1/driver_vehicles?driver_id=eq.${v.driver_id}`, { car_photo_url: path }, { Prefer: 'return=minimal' })
    console.log(`  ✓ ${nome}`)
}
console.log('pronto')
