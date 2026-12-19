// Testes da regra das figurinhas (src/modules/stickers/domain.ts). Rodar: npm run test:stickers
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transpileModule } from 'typescript'

const src = readFileSync(new URL('../src/modules/stickers/domain.ts', import.meta.url), 'utf8')
const js = transpileModule(src, { compilerOptions: { module: 'es2020', target: 'es2020' } }).outputText
const mod = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
const { validateStickers, normalizeSticker, MAX_STICKERS, MAX_STICKER_TEXT } = mod

const REF = '6f1c8a2e-1b2c-4d3e-8f90-123456789abc'
const base = { x: 10, y: 20, escala: 1, rot: 0 }

test('figurinha de texto não precisa de referência', () => {
    const s = normalizeSticker({ ...base, tipo: 'texto', rotulo: 'Promoção de hoje' })
    assert.equal(s.tipo, 'texto')
    assert.equal(s.ref, undefined)
})

test('menção, perfil, loja e produto precisam de uma referência válida', () => {
    for (const tipo of ['mencao', 'perfil', 'loja', 'produto']) {
        assert.equal(normalizeSticker({ ...base, tipo, rotulo: 'Ana' }), null, tipo + ' sem ref')
        assert.equal(normalizeSticker({ ...base, tipo, rotulo: 'Ana', ref: 'nao-e-uuid' }), null, tipo + ' com ref ruim')
        assert.equal(normalizeSticker({ ...base, tipo, rotulo: 'Ana', ref: REF }).ref, REF, tipo + ' ok')
    }
})

test('local e horário não têm referência', () => {
    assert.equal(normalizeSticker({ ...base, tipo: 'local', rotulo: 'Centro' }).tipo, 'local')
    assert.equal(normalizeSticker({ ...base, tipo: 'horario', rotulo: 'Sáb 19h' }).tipo, 'horario')
})

test('posição, escala e rotação são cortadas nos limites', () => {
    const s = normalizeSticker({ tipo: 'texto', rotulo: 'x', x: -5, y: 250, escala: 9, rot: 400 })
    assert.equal(s.x, 0)
    assert.equal(s.y, 100)
    assert.equal(s.escala, 3)
    assert.equal(s.rot, 180)
})

test('texto é cortado em 60 caracteres e rótulo vazio é recusado', () => {
    const s = normalizeSticker({ ...base, tipo: 'texto', rotulo: 'a'.repeat(200) })
    assert.equal(s.rotulo.length, MAX_STICKER_TEXT)
    assert.equal(normalizeSticker({ ...base, tipo: 'texto', rotulo: '   ' }), null)
})

test('tipo desconhecido é recusado', () => {
    assert.equal(normalizeSticker({ ...base, tipo: 'enquete', rotulo: 'x' }), null)
})

test('a lista tem limite de figurinhas', () => {
    const muitas = Array.from({ length: MAX_STICKERS + 1 }, () => ({ ...base, tipo: 'texto', rotulo: 'oi' }))
    assert.equal(validateStickers(muitas).ok, false)
    assert.equal(validateStickers(muitas.slice(0, MAX_STICKERS)).ok, true)
})

test('lista vazia e ausente são válidas', () => {
    assert.deepEqual(validateStickers(null), { ok: true, stickers: [] })
    assert.deepEqual(validateStickers([]), { ok: true, stickers: [] })
})

test('uma figurinha incompleta faz a lista inteira ser recusada', () => {
    const r = validateStickers([{ ...base, tipo: 'texto', rotulo: 'ok' }, { ...base, tipo: 'mencao', rotulo: 'sem ref' }])
    assert.equal(r.ok, false)
})
