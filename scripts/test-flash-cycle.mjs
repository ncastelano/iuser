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

test('passada de socorro: quem passou há pouco pode voltar, o que já foi mostrado não volta', () => {
    const s = (id, key, autor) => ({ key, id, title: key, text: null, at: null, price: null, href: '/x/' + key, who: { name: autor, slug: autor, avatarUrl: null }, store: null, imageUrl: null, distanceKm: null })
    const slots = [{ position: 1, key: 'joined', title: 'Chegou agora', reason: '', kind: 'joined' }]
    const recente = { slot: slots[0], item: s('p1', 'profile:p1', 'ana') }
    const buffers = { joined: [s('p1', 'profile:p1', 'ana'), s('p2', 'profile:p2', 'ana')] }
    const settings = { author_window: 5, item_window: 10, no_same_kind_in_row: true, skip_empty_silently: true }
    const base = { slots, buffers, feitas: new Set(), cursor: 0, ultimo: null, recentes: [recente], settings, mostrados: new Set(['profile:p1']) }
    // a janela do autor bloqueia a Ana (p2 é dela), mas a passada de socorro acha a p2 (ainda não vista)
    assert.equal(escolherProximo(base), null)
    const socorro = escolherProximo({ ...base, ignorarJanelas: true })
    assert.equal(socorro?.tipo, 'item')
    assert.equal(buffers.joined[socorro.indice].key, 'profile:p2')
    // a p1, já mostrada nesta volta, nunca volta, nem na socorro
    const soVista = escolherProximo({ ...base, buffers: { joined: [s('p1', 'profile:p1', 'ana')] }, ignorarJanelas: true })
    assert.equal(soVista, null)
})

// Preferência de rodada: uma pessoa aparece no máximo uma vez por rodada das posições, mas não trava o ciclo.
import { jaNaRodada } from '../src/modules/flashCycle/domain.ts'
test('rodada: prefere o item que ainda não apareceu na rodada', () => {
    const s = [S(1, 'a', 'joined'), S(2, 'b', 'joined')]
    const buffers = { a: [item('x'), item('y')], b: [] }
    const esc = escolherProximo({ slots: s, buffers, feitas: new Set(['b']), cursor: 0, ultimo: null, recentes: [], settings: SET, mostrados: new Set(), rodada: new Set(['x']) })
    assert.equal(esc.tipo, 'item')
    assert.equal(esc.indice, 1)   // pula o x, que já apareceu nesta rodada
})
test('rodada: se só sobrou item da rodada, mostra mesmo assim (não trava)', () => {
    const s = [S(1, 'a', 'joined')]
    const buffers = { a: [item('x')] }
    const esc = escolherProximo({ slots: s, buffers, feitas: new Set(), cursor: 0, ultimo: null, recentes: [], settings: SET, mostrados: new Set(), rodada: new Set(['x']) })
    assert.equal(esc.tipo, 'item')
    assert.equal(esc.indice, 0)
})
test('rodada: jaNaRodada confere o item e o destino', () => {
    assert.equal(jaNaRodada(item('z'), new Set(['href:/z'])), true)
    assert.equal(jaNaRodada(item('z'), new Set(['q'])), false)
})
