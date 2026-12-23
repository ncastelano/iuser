// Testes das regras puras da timeline "Movimento" (src/modules/timeline/domain.ts). Rodar: npm run test:timeline
import test from 'node:test'
import assert from 'node:assert/strict'
import { timelineText, summaryNames, isKnownItem, TIMELINE_KINDS } from '../src/modules/timeline/domain.ts'

const base = { at: '2026-12-23T10:00:00Z', count: 1, title: null, names: [], who: { name: 'Ana', slug: 'ana', avatar: null }, store: null, image: null, href: '/ana', keys: ['x:1'] }

test('frase de cada tipo', () => {
    assert.equal(timelineText({ ...base, kind: 'joined' }), 'Ana entrou no iUser')
    assert.equal(timelineText({ ...base, kind: 'person_post' }), 'Ana publicou')
    assert.equal(timelineText({ ...base, kind: 'person_service', title: 'Aula' }), 'Ana oferece Aula')
    const loja = { name: 'Pizzaria', slug: 'pizza', logo: null }
    assert.equal(timelineText({ ...base, kind: 'store_post', store: loja }), 'Pizzaria publicou')
    assert.equal(timelineText({ ...base, kind: 'product', store: loja, title: 'Pizza' }), 'Pizzaria adicionou Pizza')
    assert.equal(timelineText({ ...base, kind: 'store_service', store: loja, title: 'Rodízio' }), 'Pizzaria adicionou o serviço Rodízio')
})

test('resumo de loja: quantidade no texto e nomes sem repetir', () => {
    const loja = { name: 'Pizzaria', slug: 'pizza', logo: null }
    const resumo = { ...base, kind: 'store_items', store: loja, count: 3, names: ['Pizza', 'Pizza', 'Refri'] }
    assert.equal(timelineText(resumo), 'Pizzaria adicionou 3 itens')
    assert.equal(summaryNames(resumo), 'Pizza, Refri e mais 1')
    assert.equal(timelineText({ ...resumo, count: 1 }), 'Pizzaria adicionou 1 item')
})

test('item desconhecido ou sem destino interno é descartado', () => {
    assert.equal(isKnownItem({ ...base, kind: 'joined' }), true)
    assert.equal(isKnownItem({ ...base, kind: 'novo_tipo' }), false)
    assert.equal(isKnownItem({ ...base, kind: 'joined', href: 'https://fora.com' }), false)
    assert.equal(isKnownItem(null), false)
    assert.equal(TIMELINE_KINDS.length, 7)
})
