// scripts/local/forum-capturas/capturar.mjs — PRINT DO ANTES E DO DEPOIS para a novidade do Fórum (só LOCAL).
//
// Regra do dono (08/12/2026): a novidade mostra o que mudou SEM upload manual.
//   1) ANTES da mudança:  node scripts/local/forum-capturas/capturar.mjs --fase antes --nome flash-filtros --rota /flash
//   2) DEPOIS da mudança: node scripts/local/forum-capturas/capturar.mjs --fase depois --nome flash-filtros --rota /flash --gerar
//   3) Enviar para a novidade (local): ... --enviar --release <uuid-da-novidade>
//
// Usa o Chrome headless do próprio Mac (scripts/local/gravar/cdp.mjs), sem dependência nova. Sai em
// .local-supabase/capturas/<nome>/<n>-<fase>.jpg; com --gerar monta <n>.gif (antes ↔ depois, em loop) pelo ImageIO (gif-antes-depois.swift).
// Limites do Fórum: até 6 imagens por novidade, legenda de 120 letras, endereço https/http. Só páginas PÚBLICAS (visitante); páginas
// que pedem login ficam de fora até termos sessão de teste no script.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { abrirChrome } from '../gravar/cdp.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ = join(AQUI, '..', '..', '..')
const args = process.argv.slice(2)
const opt = (nome, padrao) => { const i = args.indexOf(nome); return i >= 0 ? args[i + 1] : padrao }
const todos = (nome) => args.flatMap((a, i) => (a === nome ? [args[i + 1]] : []))
const FASE = opt('--fase', null), NOME = opt('--nome', null), LARGURA = Number(opt('--largura', 1280))
const ROTAS = todos('--rota'), APP = process.env.APP_URL || 'http://localhost:3100'
const SAIDA = join(RAIZ, '.local-supabase', 'capturas', NOME || 'sem-nome')

if (!NOME || !/^[a-z0-9-]{3,40}$/.test(NOME)) { console.error('Informe --nome (letras minúsculas, números e hífen).'); process.exit(2) }
mkdirSync(SAIDA, { recursive: true })

const env = Object.fromEntries(execFileSync('npx', ['supabase', 'status', '-o', 'env', '--workdir', '.local-supabase'], { encoding: 'utf8', env: { ...process.env, SUPABASE_ACCESS_TOKEN: '' } })
    .split('\n').map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]))

if (FASE) {
    if (ROTAS.length === 0) { console.error('Informe ao menos um --rota (ex.: --rota /flash).'); process.exit(2) }
    const chrome = await abrirChrome({ largura: LARGURA, altura: 800, escala: 1, mobile: false })
    try {
        for (const [n, rota] of ROTAS.entries()) {
            await chrome.ir(APP + rota)
            await new Promise((r) => setTimeout(r, 2500)) // deixa a tela assentar (imagens, skeleton)
            const foto = await chrome.foto(85)
            const arq = join(SAIDA, `${n + 1}-${FASE}.jpg`)
            writeFileSync(arq, foto)
            console.log(`${FASE}: ${rota} → ${arq}`)
        }
    } finally { await chrome.fechar() }
}

if (args.includes('--gerar')) {
    const bin = join(AQUI, 'gif-antes-depois')
    if (!existsSync(bin)) execFileSync('swiftc', ['-O', join(AQUI, 'gif-antes-depois.swift'), '-o', bin], { stdio: 'inherit' })
    const pares = [...new Set(readdirSync(SAIDA).map((f) => f.match(/^(\d+)-antes\.jpg$/)?.[1]).filter(Boolean))]
    for (const n of pares) {
        const antes = join(SAIDA, `${n}-antes.jpg`), depois = join(SAIDA, `${n}-depois.jpg`)
        if (!existsSync(depois)) { console.log(`faltou o depois de ${n}`); continue }
        const gif = join(SAIDA, `${n}.gif`)
        execFileSync(bin, [gif, '1.6', antes, depois, antes, depois], { stdio: 'inherit' })
        console.log(`gif: ${gif}`)
    }
}

if (args.includes('--enviar')) {
    const release = opt('--release', null)
    if (!release) { console.error('Informe --release <uuid>.'); process.exit(2) }
    // SÓ LOCAL: este script escreve no Storage e no banco com a chave de serviço (regra do repositório)
    if (!/127\.0\.0\.1|localhost/.test(env.API_URL)) { console.error('Recusado: o envio só roda no banco LOCAL.'); process.exit(3) }
    const API = env.API_URL, KEY = env.SERVICE_ROLE_KEY
    const cabecalho = { apikey: KEY, Authorization: `Bearer ${KEY}` }
    const rest = async (caminho, init = {}) => {
        const r = await fetch(`${API}/rest/v1/${caminho}`, { ...init, headers: { ...cabecalho, 'Content-Type': 'application/json', ...(init.headers || {}) } })
        if (!r.ok) throw new Error(`${caminho}: ${r.status} ${await r.text()}`)
        return r.status === 204 ? null : r.json()
    }
    // quem é o administrador geral (a pasta do envio tem de ser a dele: a função de imagens confere o prefixo)
    const [admin] = await rest('profiles?select=id&profileSlug=eq.admin-teste')
    if (!admin) throw new Error('Conta admin-teste não encontrada no banco local.')
    const existentes = await rest(`forum_release_images?select=image_url,caption,position&release_id=eq.${release}&order=position.asc`)
    const arquivos = readdirSync(SAIDA).filter((f) => /^\d+-depois\.jpg$/.test(f) || /^\d+\.gif$/.test(f)).sort()
    const novas = []
    for (const f of arquivos) {
        const path = `${admin.id}/forum/${NOME}/${f}`
        const bytes = readFileSync(join(SAIDA, f))
        const up = await fetch(`${API}/storage/v1/object/posts/${path}`, { method: 'POST', headers: { ...cabecalho, 'Content-Type': f.endsWith('.gif') ? 'image/gif' : 'image/jpeg', 'x-upsert': 'true' }, body: bytes })
        if (!up.ok) throw new Error(`envio de ${f}: ${up.status} ${await up.text()}`)
        const legenda = f.endsWith('.gif') ? 'Antes e depois' : 'Como ficou'
        novas.push({ url: `${API}/storage/v1/object/public/posts/${path}`, caption: legenda })
    }
    const todas = [...(existentes || []).map((i) => ({ url: i.image_url, caption: i.caption || '' })), ...novas].slice(0, 6)
    await rest('rpc/admin_forum_set_images', { method: 'POST', body: JSON.stringify({ p_release: release, p_images: todas, p_admin: admin.id }) })
    console.log(`enviado: ${novas.length} imagem(ns) nova(s); a novidade tem ${todas.length} no total.`)
}
