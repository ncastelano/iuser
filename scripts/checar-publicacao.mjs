// scripts/checar-publicacao.mjs — checagem ANTES de levar código para a produção (não toca em nenhum banco).
//
// Pega o que ficou de fora numa publicação: tela nova chamando função ou tabela que o banco não tem,
// migração nova que ainda precisa ir ao staging/produção, variável nova que precisa existir na Vercel.
//
//   npm run check:publicacao                 (compara com origin/main)
//   npm run check:publicacao -- --base HEAD~3
//
// Sai com código 1 se achar função ou tabela sem definição (bloqueia o CI). Migração pendente e variável nova só avisam:
// quem confirma que foram aplicadas/configuradas é a pessoa, porque o script não tem acesso ao banco nem à Vercel.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const BASE = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'origin/main'
const git = (a) => execFileSync('git', a, { cwd: RAIZ, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

// 1) o que o app NOVO chama (só as linhas acrescentadas em src/)
// arquivos NOVOS que ainda não estão no git também entram (o git diff não os mostra)
const novosNaoRastreados = git(['ls-files', '--others', '--exclude-standard', 'src']).split('\n').filter(Boolean)
const diff = git(['diff', '-U0', BASE, '--', 'src']) + novosNaoRastreados.map((f) =>
    `+++ b/${f}\n` + readFileSync(join(RAIZ, f), 'utf8').split('\n').map((l) => '+' + l).join('\n')).join('\n')
const linhasNovas = diff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
const chamadas = new Map() // "função x" / "tabela y" -> primeiro arquivo que chama
let arquivoAtual = ''
let anterior = ''
for (const l of diff.split('\n')) {
    if (l.startsWith('+++ b/')) arquivoAtual = l.slice(6)
    if (!l.startsWith('+') || l.startsWith('+++')) continue
    for (const m of l.matchAll(/\.rpc\(\s*['"`]([a-z_][a-z0-9_]*)['"`]/gi)) if (!chamadas.has(`função ${m[1]}`)) chamadas.set(`função ${m[1]}`, arquivoAtual)
    // storage.from('bucket') é bucket, não tabela. A chamada pode vir numa linha e o .from em outra
    // (supabase.storage\n  .from('avatars')): por isso junta com a linha de cima e conta só o que está na linha atual.
    const texto = l.slice(1)
    const junto = anterior.replace(/\s+$/, '') + '\n' + texto
    for (const m of junto.matchAll(/(?<!storage\s*)\.from\(\s*['"`]([a-z_][a-z0-9_]*)['"`]\s*\)/gi)) {
        if (m.index <= anterior.replace(/\s+$/, '').length) continue
        if (!chamadas.has(`tabela ${m[1]}`)) chamadas.set(`tabela ${m[1]}`, arquivoAtual)
    }
    anterior = texto
}

// 2) o que o banco DEFINE: migrações + linha de base (o esquema de produção)
const sqlFiles = [
    ...readdirSync(join(RAIZ, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).map((f) => join(RAIZ, 'supabase/migrations', f)),
    ...(existsSync(join(RAIZ, 'supabase/staging/baseline.sql')) ? [join(RAIZ, 'supabase/staging/baseline.sql')] : []),
]
const definidos = new Set()
for (const f of sqlFiles) {
    const sql = readFileSync(f, 'utf8')
    for (const m of sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) definidos.add(`função ${m[1]}`)
    for (const m of sql.matchAll(/CREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) definidos.add(`tabela ${m[1]}`)
    for (const m of sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?/gi)) definidos.add(`tabela ${m[1]}`)
}

// 3) o que o app chama e não é criado pelo projeto: tabelas do próprio Supabase (auth, storage)
const DO_PROVEDOR = /^tabela (users|objects|buckets|sessions|identities)$/
const faltando = [...chamadas.keys()].filter((k) => !definidos.has(k) && !DO_PROVEDOR.test(k))

// 4) migrações novas nesta publicação (precisam estar aplicadas em staging e produção)
const novas = [...new Set([
    ...git(['diff', '--name-only', '--diff-filter=A', BASE, '--', 'supabase/migrations']).split('\n'),
    ...git(['ls-files', '--others', '--exclude-standard', 'supabase/migrations']).split('\n'),
].filter(Boolean))]

// 5) variáveis de ambiente novas no servidor (precisam existir na Vercel)
const envs = new Set()
for (const l of linhasNovas) for (const m of l.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) envs.add(m[1])
const envsServidor = [...envs].filter((e) => !e.startsWith('NEXT_PUBLIC_'))

// ---------- relatório ----------
console.log(`Checagem de publicação (comparada com ${BASE})\n`)
console.log(`• Funções e tabelas que as telas novas chamam: ${chamadas.size}`)
if (faltando.length) {
    console.log('\n✖ FALTAM NO BANCO (bloqueia):')
    for (const k of faltando) console.log(`   - ${k}  (em ${chamadas.get(k) || '?'})`)
    console.log('   → crie a migração com essa função/tabela, aplique no staging e só depois publique o código.')
} else {
    console.log('✔ Todas as funções e tabelas chamadas existem nas migrações.')
}
console.log(`\n• Migrações novas nesta publicação: ${novas.length}`)
for (const n of novas) console.log(`   - ${n.split('/').pop()}`)
if (novas.length) console.log('   ! confirme que estão aplicadas no STAGING e na PRODUÇÃO (workflows de banco) ANTES do merge para main.')
console.log(`\n• Variáveis de ambiente novas no servidor: ${envsServidor.length}`)
for (const e of envsServidor) console.log(`   - ${e}`)
if (envsServidor.length) console.log('   ! confirme que estão configuradas na Vercel (projetos iuser e iuser-1, Production).')

process.exit(faltando.length ? 1 : 0)
