// Links pessoais (acompanhar a corrida, link do entregador) nunca em lugar público. npm run test:private-links
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../src/lib/privateLinks.ts', import.meta.url), 'utf8')
const re = new RegExp(src.match(/PRIVATE_LINK_RE = \/(.+)\/i/)[1].replace(/\\\//g, '/'), 'i')
const sql = readFileSync(new URL('../supabase/migrations/20261130000162_private_links_guard.sql', import.meta.url), 'utf8')

test('reconhece os links pessoais', () => {
    assert.ok(re.test('https://www.iuser.com.br/acompanhar-corrida/2da432f5e2ad4120a170c7b578f49a2a6ecc22bd'))
    assert.ok(re.test('Acompanhe\nhttp://localhost:3100/entregador/abcDEF123456'))
})
test('não pega links comuns', () => {
    assert.ok(!re.test('https://www.iuser.com.br/pizzaria-forno-de-ouro'))
    assert.ok(!re.test('https://www.iuser.com.br/acompanhar-corrida'))
    assert.ok(!re.test('https://www.iuser.com.br/entregas'))
})
test('o banco usa a mesma regra', () => {
    assert.match(sql, /\/\(acompanhar-corrida\|entregador\)\/\[A-Za-z0-9_-\]\{8,\}/)
})
test('compartilhar no iUser recusa o link pessoal no perfil e na comunidade', () => {
    const share = readFileSync(new URL('../src/lib/shareToIuser.ts', import.meta.url), 'utf8')
    assert.equal((share.match(/isPrivateLink\(/g) || []).length, 2)
    const dlg = readFileSync(new URL('../src/components/ShareLinkDialog.tsx', import.meta.url), 'utf8')
    assert.match(dlg, /const personal = isPrivateLink\(url\)/)
})
