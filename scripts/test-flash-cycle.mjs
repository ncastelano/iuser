// Testes das regras puras do ciclo do Flash (src/modules/flashCycle/domain.ts). Rodar: npm run test:flash-cycle
import test from 'node:test'
import assert from 'node:assert/strict'
import { escolherProximo, repetido, posicoesParaBuscar } from '../src/modules/flashCycle/domain.ts'

const S = (position, key, kind = 'joined') => ({ position, key, title: key, reason: '', kind })
const slots = [S(1, 'a'), S(2, 'b'), S(3, 'c')]
const item = (key, { autor = null, href = '/' + key } = {}) => ({
    key, id: key, title: key, text: null, at: null, price: null, href,
    who: { name: autor || '', slug: autor, avatarUrl: null }, store: null, imageUrl: null, distanceKm: null,
})
const SET = { author_window: 5, item_window: 10, no_same_kind_in_row: true, skip_empty_silently: true }

test('gira na ordem das posições e volta ao começo', () => {
    const buffers = { a: [item('a1')], b: [item('b1')], c: [item('c1')] }
    const r1 = escolherProximo({ slots, buffers, feitas: new Set(), cursor: 0, ultimo: null, recentes: [], settings: SET, mostrados: new Set() })
    assert.equal(r1.slot.key, 'a')
    const r2 = escolherProximo({ slots, buffers, feitas: new Set(), cursor: r1.cursor, ultimo: r1.slot, recentes: [], settings: SET, mostrados: new Set() })
    assert.equal(r2.slot.key, 'b')
    const r3 = escolherProximo({ slots, buffers, feitas: new Set(), cursor: r2.cursor, ultimo: r2.slot, recentes: [], settings: SET, mostrados: new Set() })
    assert.equal(r3.slot.key, 'c')
    assert.equal(r3.cursor, 0)
})

test('não repete a mesma posição seguida quando há outra', () => {
    const buffers = { a: [item('a1')], b: [item('b1')], c: [] }
    const r = escolherProximo({ slots, buffers, feitas: new Set(['c']), cursor: 0, ultimo: slots[0], recentes: [], settings: SET, mostrados: new Set() })
    assert.equal(r.slot.key, 'b')
})

test('posição sem item é pulada em silêncio quando a regra está ligada', () => {
    const buffers = { a: [], b: [item('b1')], c: [] }
    const r = escolherProximo({ slots, buffers, feitas: new Set(['a', 'c']), cursor: 0, ultimo: null, recentes: [], settings: SET, mostrados: new Set() })
    assert.equal(r.tipo, 'item')
    assert.equal(r.slot.key, 'b')
})

test('posição esgotada vira aviso quando a regra de silêncio está desligada', () => {
    const buffers = { a: [], b: [], c: [] }
    const r = escolherProximo({ slots, buffers, feitas: new Set(['a']), cursor: 0, ultimo: null, recentes: [], settings: { ...SET, skip_empty_silently: false }, mostrados: new Set() })
    assert.equal(r.tipo, 'vazia')
    assert.equal(r.slot.key, 'a')
})

test('o que já foi mostrado no ciclo não volta', () => {
    const buffers = { a: [item('a1')], b: [], c: [] }
    const r = escolherProximo({ slots, buffers, feitas: new Set(['b', 'c']), cursor: 0, ultimo: null, recentes: [], settings: SET, mostrados: new Set(['a1']) })
    assert.equal(r, null)
})

test('mesma pessoa não aparece nas últimas N entradas (janela do autor)', () => {
    const recentes = [{ slot: S(1, 'a'), item: item('x1', { autor: 'ana' }) }]
    assert.equal(repetido(item('x2', { autor: 'ana' }), recentes, SET, new Set()), true)
    assert.equal(repetido(item('x3', { autor: 'bia' }), recentes, { ...SET, author_window: 0 }, new Set()), false)
})

test('mesmo destino não repete nas últimas N entradas (janela do item)', () => {
    const recentes = [{ slot: S(1, 'a'), item: item('p1', { href: '/loja/prod' }) }]
    assert.equal(repetido(item('p2', { href: '/loja/prod' }), recentes, SET, new Set()), true)
})

test('o mesmo produto, vindo de outra posição, não volta (pelo id)', () => {
    const a = { ...item('store:S1'), id: 'P1' }
    const b = { ...item('product:P1'), id: 'P1' }
    assert.equal(repetido(b, [], SET, new Set(['P1'])), true)
    assert.equal(repetido(b, [{ slot: S(1, 'x'), item: a }], SET, new Set()), true)
})

test('posicionar buscas: só o que está vazio e não foi esgotado', () => {
    const buffers = { a: [item('a1')], b: [], c: [] }
    assert.deepEqual(posicoesParaBuscar(slots, buffers, new Set(['c'])).map((s) => s.key), ['b'])
})
