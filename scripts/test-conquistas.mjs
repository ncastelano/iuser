// Testes das regras puras do iUser Conquistas (src/modules/conquistas/domain.ts). A fonte da verdade do XP é o banco
// (supabase/tests/conquistas_etapa1_scenarios.sql e conquistas_etapa2_scenarios.sql); aqui conferimos a leitura e a organização.
// Rodar: npm run test:conquistas
import test from 'node:test'
import assert from 'node:assert/strict'
import { tracksFromRow, xpTotal, rulesByTrack, trackShare, rankFromRow, rankProgress, shelfFromRow, titlesOf } from '../src/modules/conquistas/domain.ts'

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

test('patente: lê a patente da trilha do banco e a graduação (recrutador)', () => {
    const r = rankFromRow({ kind: 'xp', code: 'prata', name: 'Prata', min_xp: 100, next_name: 'Ouro', next_min_xp: 500, xp_to_next: 300 })
    assert.equal(r.name, 'Prata')
    assert.equal(r.next_min_xp, 500)
    const g = rankFromRow({ kind: 'graduacao', code: 'inicial', name: 'Inicial', min_xp: null, next_name: null, next_min_xp: null, xp_to_next: null })
    assert.equal(g.kind, 'graduacao')
    assert.equal(rankFromRow({ name: '' }), null)
    assert.equal(rankFromRow(null), null)
})

test('progresso até a próxima patente: 0 no início, metade no meio, 1 no topo ou na graduação', () => {
    const prata = rankFromRow({ kind: 'xp', code: 'prata', name: 'Prata', min_xp: 100, next_name: 'Ouro', next_min_xp: 500, xp_to_next: 300 })
    assert.equal(rankProgress(prata, 100), 0)
    assert.equal(rankProgress(prata, 300), 0.5)
    assert.equal(rankProgress(prata, 1000), 1)
    assert.equal(rankProgress(null, 50), 1)
    const topo = rankFromRow({ kind: 'xp', code: 'diamante', name: 'Diamante', min_xp: 4000, next_name: null, next_min_xp: null, xp_to_next: null })
    assert.equal(rankProgress(topo, 9000), 1)
    const g = rankFromRow({ kind: 'graduacao', code: 'inicial', name: 'Inicial', min_xp: null, next_name: null, next_min_xp: null, xp_to_next: null })
    assert.equal(rankProgress(g, 0), 1)
})

test('tracksFromRow lê a patente junto com o XP da trilha', () => {
    const t = tracksFromRow([{ code: 'comerciante', name: 'Comerciante', xp: 300, rank: { kind: 'xp', code: 'prata', name: 'Prata', min_xp: 100, next_name: 'Ouro', next_min_xp: 500, xp_to_next: 200 } }])
    assert.equal(t[0].rank.name, 'Prata')
    assert.equal(tracksFromRow([{ code: 'motorista', name: 'M', xp: 0 }])[0].rank, null)
})

test('vitrine: lê medalhas, títulos e placas; título escolhido só vale se for um título da lista', () => {
    const s = shelfFromRow({ equipped: 'vendedor-prata', items: [
        { code: 'primeira-venda', kind: 'medalha', name: 'Primeira venda', icon: 'store', color: '#f97316', physical: false },
        { code: 'vendedor-prata', kind: 'titulo', name: 'Vendedor Prata', icon: 'store', color: '#94a3b8', physical: false },
        { code: 'placa-x', kind: 'placa', name: 'Placa', icon: 'award', color: '#38bdf8', physical: true },
        { code: 'lixo', kind: 'outro', name: 'x' },
        { code: 'primeira-venda', kind: 'medalha', name: 'dup' },
    ] })
    assert.equal(s.items.length, 3)
    assert.equal(s.equipped, 'vendedor-prata')
    assert.equal(titlesOf(s.items).length, 1)
    assert.equal(shelfFromRow({ equipped: 'primeira-venda', items: [{ code: 'primeira-venda', kind: 'medalha', name: 'P' }] }).equipped, null)
    assert.deepEqual(shelfFromRow(null), { equipped: null, items: [] })
})
