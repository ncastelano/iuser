// Testes de src/lib/jsonLd.ts (JSON seguro dentro de <script>). Rodar: npm run test:json-ld
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { jsonLdHtml } from '../src/lib/jsonLd.ts'

test('texto que tenta fechar o <script> não fecha', () => {
    const ataque = { name: 'Loja', description: '</script><script>alert(document.cookie)</script>' }
    const html = jsonLdHtml(ataque)
    assert.equal(html.includes('</script'), false)
    assert.equal(html.includes('<'), false)
    assert.equal(html.includes('>'), false)
})

test('comentário HTML, & e separadores de linha também viram escape', () => {
    const html = jsonLdHtml({ a: '<!-- x -->', b: 'A & B', c: 'linha\u2028nova\u2029par' })
    for (const proibido of ['<', '>', '&', '\u2028', '\u2029']) assert.equal(html.includes(proibido), false, proibido)
})

test('o JSON continua lendo o mesmo objeto', () => {
    const original = { '@type': 'Store', name: 'Pizzaria <Forno> & Cia', description: '</script> ok \u2028', rating: 4.5, tags: ['a', 'b'] }
    assert.deepEqual(JSON.parse(jsonLdHtml(original)), original)
})

test('nenhum <script type="application/ld+json"> do app usa JSON.stringify direto', () => {
    const files = []
    const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(tsx|ts)$/.test(f)) files.push(p) } }
    walk('src')
    const ruins = files.filter((f) => {
        const s = readFileSync(f, 'utf8')
        return /application\/ld\+json/.test(s) && /__html:\s*JSON\.stringify/.test(s)
    })
    assert.deepEqual(ruins, [], 'use jsonLdHtml() de src/lib/jsonLd.ts')
})
