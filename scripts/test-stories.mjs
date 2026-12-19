// Testes das regras puras das histórias do iUser (src/modules/stories/domain.ts). Rodar: npm run test:stories
import test from 'node:test'
import assert from 'node:assert/strict'
import { STORY_KINDS, STORY_TONE, isStoryKind, storyFromRow, storyLink, interleaveStories, BOOKING_MODE_LABEL, BOOKING_DECISION_LABEL } from '../src/modules/stories/domain.ts'

const linha = (over = {}) => ({
    id: 'h1', kind: 'loja_abriu', text: 'Pizzaria X abriu no iUser', created_at: '2026-12-19T10:00:00Z',
    actor_name: 'Ana', actor_slug: 'ana', actor_avatar: null, store_name: 'Pizzaria X', store_slug: 'pizzaria-x',
    store_logo: null, mine: false, ...over,
})

test('todo tipo do banco tem rótulo e cor', () => {
    for (const k of STORY_KINDS) {
        assert.ok(STORY_TONE[k].label.length > 0, k)
        assert.match(STORY_TONE[k].color, /^#[0-9a-f]{6}$/i, k)
    }
    assert.equal(STORY_KINDS.length, 10)
})

test('tipo que o app não conhece não entra no feed', () => {
    assert.equal(isStoryKind('tipo_novo'), false)
    assert.equal(storyFromRow(linha({ kind: 'tipo_novo' })), null)
    assert.equal(storyFromRow(linha({ text: null })), null)
})

test('a linha vira história com os campos certos', () => {
    const s = storyFromRow(linha({ mine: true }))
    assert.equal(s.kind, 'loja_abriu')
    assert.equal(s.actorName, 'Ana')
    assert.equal(s.mine, true)
    assert.equal(storyFromRow(linha({ actor_name: null })).actorName, 'Alguém')
})

test('o toque leva à loja quando é de loja, senão à pessoa', () => {
    assert.equal(storyLink(storyFromRow(linha())), '/pizzaria-x')
    assert.equal(storyLink(storyFromRow(linha({ store_slug: null, kind: 'pessoa_entrou' }))), '/ana')
    assert.equal(storyLink(storyFromRow(linha({ store_slug: null, actor_slug: null }))), null)
})

test('mistura: uma história a cada N flashes, sem repetir e sem perder flash', () => {
    const flashes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    const historias = ['a', 'b', 'c']
    const out = interleaveStories(flashes, historias, 4)
    const hist = out.filter((x) => x.tipo === 'historia').map((x) => x.v)
    const base = out.filter((x) => x.tipo === 'base').map((x) => x.v)
    assert.deepEqual(hist, ['a', 'b']) // 10 flashes = 2 blocos de 4
    assert.deepEqual(base, flashes)
    assert.equal(out[4].tipo, 'historia') // depois do 4º flash
})

test('sem histórias, o feed fica igual; a cada 0 ou negativo não quebra', () => {
    assert.equal(interleaveStories([1, 2], [], 4).filter((x) => x.tipo === 'historia').length, 0)
    assert.equal(interleaveStories([1, 2, 3], ['x'], 0).length, 4)
})

test('rótulos das decisões e dos modos existem', () => {
    assert.equal(Object.keys(BOOKING_MODE_LABEL).join(','), 'ask,show,hide')
    assert.equal(Object.keys(BOOKING_DECISION_LABEL).join(','), 'show,remove,later')
})
