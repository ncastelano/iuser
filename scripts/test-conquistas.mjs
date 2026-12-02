// Testes das regras puras do iUser Conquistas (src/modules/conquistas/domain.ts). A fonte da verdade do XP é o banco
// (supabase/tests/conquistas_etapa1_scenarios.sql e conquistas_etapa2_scenarios.sql); aqui conferimos a leitura e a organização.
// Rodar: npm run test:conquistas
import test from 'node:test'
import assert from 'node:assert/strict'
import { tracksFromRow, xpTotal, rulesByTrack, trackShare } from '../src/modules/conquistas/domain.ts'

const row = [
    { code: 'consumidor', name: 'Comunidade', description: 'Comprar', icon: 'heart', color: '#ec4899', xp: 120 },
    { code: 'motorista', name: 'Motorista', description: null, icon: 'car', color: '#16a34a', xp: '80' },
]

test('lê as trilhas do banco e converte o XP em número inteiro', () => {
    const t = tracksFromRow(row)
    assert.equal(t.length, 2)
    assert.equal(t[1].xp, 80)
    assert.equal(t[1].description, null)
})

test('descarta linhas estranhas, repetidas e cor inválida vira a cor padrão', () => {
    const t = tracksFromRow([...row, { code: 'consumidor', name: 'Dup' }, { code: 'X!', name: 'ruim' }, null, 'lixo', { code: 'prestador', name: 'Prestador', color: 'vermelho', xp: 1 }])
    assert.deepEqual(t.map((x) => x.code), ['consumidor', 'motorista', 'prestador'])
    assert.equal(t[2].color, '#f97316')
})

test('sem lista do banco, nenhuma trilha (nunca inventa)', () => {
    assert.deepEqual(tracksFromRow(null), [])
    assert.deepEqual(tracksFromRow({}), [])
})

test('XP geral soma as trilhas e nunca fica negativo na tela', () => {
    assert.equal(xpTotal(tracksFromRow(row)), 200)
    assert.equal(xpTotal(tracksFromRow([{ code: 'motorista', name: 'M', xp: -50 }])), 0)
})

test('regras agrupadas na ordem das trilhas; trilha sem regra e regra sem trilha somem', () => {
    const tracks = tracksFromRow(row)
    const rules = [
        { action: 'ride', label: 'Corrida', description: null, points: 20, daily_limit: 20, track: 'motorista' },
        { action: 'buy', label: 'Compra', description: null, points: 100, daily_limit: 3, track: 'consumidor' },
        { action: 'x', label: 'X', description: null, points: 1, daily_limit: null, track: 'inexistente' },
    ]
    const g = rulesByTrack(rules, tracks)
    assert.deepEqual(g.map((x) => x.track.code), ['consumidor', 'motorista'])
    assert.equal(g[0].rules[0].action, 'buy')
})

test('parte de cada trilha no XP geral', () => {
    const tracks = tracksFromRow(row)
    assert.equal(trackShare(tracks[0], tracks), 0.6)
    assert.equal(trackShare(tracks[0], tracksFromRow([{ code: 'consumidor', name: 'C', xp: 0 }])), 0)
})
