// Testes das regras puras das missões (src/modules/mission-board/domain.ts). Rodar: npm run test:mission-board
// (conta, teto e progresso no banco: supabase/tests/missions_engine_scenarios.sql)
import test from 'node:test'
import assert from 'node:assert/strict'
import {
    missionFromRow, missionsFromRow, statusOf, pctOf, capLeft, filterMissions, groupByTrack, summaryOf,
    periodName, periodReset, difficultyName, trackName,
} from '../src/modules/mission-board/domain.ts'

const row = (o = {}) => ({
    code: 'D10', track: 'motorista', difficulty: 'media', xp: 40, title: 'Fique online 4 horas', description: '240 minutos no dia.',
    period: 'diaria', repeatable: true, goal: 240, progress: 120, completed: false, periodKey: '2026-12-01', ...o,
})

test('lê uma missão e limita o progresso à meta', () => {
    const m = missionFromRow(row({ progress: 999 }))
    assert.equal(m.progress, 240)
    assert.equal(m.goal, 240)
    assert.equal(m.period, 'diaria')
    assert.equal(m.repeatable, true)
})

test('linha sem código, trilha ou título não vira missão', () => {
    assert.equal(missionFromRow(row({ code: '' })), null)
    assert.equal(missionFromRow(row({ track: undefined })), null)
    assert.equal(missionFromRow(row({ title: '   ' })), null)
    assert.equal(missionFromRow(null), null)
})

test('período desconhecido cai em "inicial" e meta zero vira 1', () => {
    const m = missionFromRow(row({ period: 'eterna', goal: 0, progress: 0 }))
    assert.equal(m.period, 'inicial')
    assert.equal(m.goal, 1)
})

test('resposta de my_missions: lista, XP diário e teto; resposta sem lista é inválida', () => {
    const d = missionsFromRow({ missions: [row(), row({ code: 'C2', track: 'consumidor', period: 'inicial', repeatable: false })],
        dailyRepeatableXp: { motorista: 260 }, dailyCap: 300 })
    assert.equal(d.missions.length, 2)
    assert.equal(d.dailyCap, 300)
    assert.equal(capLeft(d, 'motorista'), 40)
    assert.equal(capLeft(d, 'comerciante'), 300)
    assert.equal(missionsFromRow({ foo: 1 }), null)
    assert.equal(missionsFromRow(null), null)
})

test('teto nunca fica negativo', () => {
    const d = missionsFromRow({ missions: [], dailyRepeatableXp: { motorista: 999 }, dailyCap: 300 })
    assert.equal(capLeft(d, 'motorista'), 0)
})

test('situação: concluída, em andamento ou a fazer', () => {
    assert.equal(statusOf(missionFromRow(row({ completed: true, progress: 240 }))), 'done')
    assert.equal(statusOf(missionFromRow(row({ progress: 5 }))), 'doing')
    assert.equal(statusOf(missionFromRow(row({ progress: 0 }))), 'todo')
    assert.equal(pctOf(missionFromRow(row({ progress: 120, goal: 240 }))), 50)
})

test('filtros: todas, em andamento (inclui a fazer) e concluídas', () => {
    const list = [row({ code: 'A', completed: true, progress: 240 }), row({ code: 'B', progress: 3 }), row({ code: 'C', progress: 0 })].map(missionFromRow)
    assert.deepEqual(filterMissions(list, 'all').map((m) => m.code), ['A', 'B', 'C'])
    assert.deepEqual(filterMissions(list, 'done').map((m) => m.code), ['A'])
    assert.deepEqual(filterMissions(list, 'doing').map((m) => m.code), ['B', 'C'])
})

test('agrupa por trilha na ordem da tela; trilha desconhecida vai para Outras', () => {
    const list = [row({ code: 'X', track: 'recrutador' }), row({ code: 'Y', track: 'consumidor' }), row({ code: 'Z', track: 'estranha' })].map(missionFromRow)
    const g = groupByTrack(list)
    assert.deepEqual(g.map((x) => x.track), ['consumidor', 'recrutador', 'outras'])
    assert.equal(g[0].name, 'Comunidade')
    assert.equal(g[2].name, 'Outras')
})

test('resumo: concluídas de quantas, e o XP que já deram', () => {
    const list = [row({ completed: true, xp: 40 }), row({ code: 'B', xp: 25 }), row({ code: 'C', completed: true, xp: 100 })].map(missionFromRow)
    assert.deepEqual(summaryOf(list), { done: 2, total: 3, xp: 140 })
})

test('nomes de período, reinício, dificuldade e trilha', () => {
    assert.equal(periodName('inicial'), 'Uma vez')
    assert.equal(periodName('diaria'), 'Diária')
    assert.equal(periodReset('semanal'), 'reinicia na segunda')
    assert.equal(periodReset('inicial'), 'não reinicia')
    assert.equal(difficultyName('muito-facil'), 'Muito fácil')
    assert.equal(trackName('prestador'), 'Prestador')
})
