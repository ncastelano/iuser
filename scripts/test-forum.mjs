// Testes das regras puras do Fórum (src/modules/forum/domain.ts). Rodar: npm run test:forum
// (votos, limites e permissões no banco: supabase/tests/forum_scenarios.sql)
import test from 'node:test'
import assert from 'node:assert/strict'
import { sortIdeas, nextVote, applyVote, validateIdea, trending, ago, STATUS_INFO, validateReleaseImages, releaseNeedsImage, RELEASE_MAX_IMAGES } from '../src/modules/forum/domain.ts'

const now = Date.parse('2026-11-19T12:00:00Z')
const h = (n) => new Date(now - n * 3600_000).toISOString()
const ideas = [
    { id: 'a', up: 10, down: 2, createdAt: h(200) },
    { id: 'b', up: 5, down: 0, createdAt: h(1) },
    { id: 'c', up: 1, down: 0, createdAt: h(0.1) },
]
test('ordenar: mais votadas, novas e em alta', () => {
    assert.deepEqual(sortIdeas(ideas, 'top', now).map((i) => i.id), ['a', 'b', 'c'])
    assert.deepEqual(sortIdeas(ideas, 'new', now).map((i) => i.id), ['c', 'b', 'a'])
    assert.equal(sortIdeas(ideas, 'trending', now)[0].id, 'b')   // nova e com votos passa a antiga
    assert.ok(trending(ideas[1], now) > trending(ideas[0], now))
})
test('voto: tocar de novo tira; trocar move o contador', () => {
    assert.equal(nextVote(0, 1), 1); assert.equal(nextVote(1, 1), 0); assert.equal(nextVote(1, -1), -1)
    const i = { up: 3, down: 1, mine: 1 }
    assert.deepEqual(applyVote(i, -1), { up: 2, down: 2, mine: -1 })
    assert.deepEqual(applyVote(i, 0), { up: 2, down: 1, mine: 0 })
    assert.deepEqual(applyVote({ up: 0, down: 0, mine: 0 }, 1), { up: 1, down: 0, mine: 1 })
})
test('validação e textos', () => {
    assert.ok(validateIdea('oi', ''))
    assert.equal(validateIdea('Modo escuro automático', ''), null)
    assert.ok(validateIdea('x'.repeat(101), ''))
    assert.equal(ago(h(0.5), now), 'há 30 min')
    assert.equal(ago(h(48), now), 'há 2 dias')
    assert.equal(Object.keys(STATUS_INFO).length, 6)
})

import { GUIDE, GUIDE_TOPICS } from '../src/modules/forum/guide.ts'
import { readFileSync } from 'node:fs'
test('guia: todo tópico tem texto, id único e atalho para uma página que existe no proxy', () => {
    const proxy = readFileSync(new URL('../src/proxy.ts', import.meta.url), 'utf8')
    const ids = new Set()
    assert.ok(GUIDE.length >= 4 && GUIDE_TOPICS.length >= 15)
    for (const t of GUIDE_TOPICS) {
        assert.ok(!ids.has(t.id), 'id repetido: ' + t.id); ids.add(t.id)
        assert.ok(t.title && t.summary.length > 40, t.id)
        assert.ok(t.steps?.length || t.rules?.length, t.id + ' sem passos nem regras')
        for (const l of [t.link, t.link2].filter(Boolean)) {
            assert.ok(l.path.startsWith('/') && !l.path.startsWith('//'), l.path)
            const first = '/' + l.path.split(/[/?]/)[1]
            assert.ok(first === '/' || first === '/lojas' || proxy.includes(`'${first}'`) || proxy.includes(`'${first}/'`), 'rota fora do proxy: ' + l.path)
        }
    }
})

test('novidades com imagens: até 6, endereço https, legenda até 120', () => {
    assert.equal(validateReleaseImages([]), null)
    assert.equal(validateReleaseImages([{ url: 'https://x.test/posts/u/a.png', caption: 'Tela nova' }]), null)
    assert.match(validateReleaseImages(Array.from({ length: RELEASE_MAX_IMAGES + 1 }, () => ({ url: 'https://x.test/a.png' }))), /até 6/)
    assert.match(validateReleaseImages([{ url: 'javascript:alert(1)' }]), /válido/)
    assert.equal(validateReleaseImages([{ url: 'http://x.test/a.png' }]), null)  // http e https são aceitos (o banco confere o mesmo)
    assert.match(validateReleaseImages([{ url: 'https://x.test/a.png', caption: 'a'.repeat(121) }]), /120/)
})
test('regra de publicação: novidade nova com itens novos ou melhorados precisa de imagem', () => {
    assert.equal(releaseNeedsImage(['Pedido rápido'], [], 0), true)
    assert.equal(releaseNeedsImage([], ['Mapa mais leve'], 0), true)
    assert.equal(releaseNeedsImage(['Pedido rápido'], [], 1), false)
    assert.equal(releaseNeedsImage([], [], 0), false)          // só "saiu": não exige imagem
    assert.equal(releaseNeedsImage(['  '], [], 0), false)      // linha em branco não conta
})
