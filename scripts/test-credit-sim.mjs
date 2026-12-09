// Testes do simulador de meta do crédito (src/modules/credit-sim/domain.ts). Rodar: npm run test:credit-sim
import test from 'node:test'
import assert from 'node:assert/strict'
import { simulateMonth } from '../src/modules/credit-sim/domain.ts'

const rules = [
    { code: 'pessoa_indicada', label: 'Pessoa indicada', amountCents: 200, monthlyLimit: 5, minutes: null },
    { code: 'cliente_trazido', label: 'Cliente trazido', amountCents: 200, monthlyLimit: null, minutes: 0 },
    { code: 'marco_vendas_10', label: 'Marco 10', amountCents: 200, monthlyLimit: 1, minutes: null },
]
const settings = { monthlyCapCents: 30000, dailyCapCents: 5000 }

test('soma as ações do mês e respeita o limite por regra', () => {
    const r = simulateMonth(rules, [{ code: 'pessoa_indicada', timesPerMonth: 9 }], settings)
    assert.equal(r.lines[0].allowed, 5)
    assert.equal(r.lines[0].limited, true)
    assert.equal(r.monthlyCents, 1000)
})

test('teto mensal corta o que passa de R$ 300', () => {
    const r = simulateMonth(rules, [{ code: 'cliente_trazido', timesPerMonth: 400 }], settings)
    assert.equal(r.rawCents, 80000)
    assert.equal(r.monthlyCents, 30000)
    assert.equal(r.cappedByMonth, true)
    assert.equal(r.reachesGoal, true)
})

test('dias necessários respeitam o teto diário de R$ 50', () => {
    const r = simulateMonth(rules, [{ code: 'cliente_trazido', timesPerMonth: 100 }], settings)
    assert.equal(r.monthlyCents, 20000)
    assert.equal(r.daysNeeded, 4)
})

test('cadastro sem tempo fica fora do tempo e é contado à parte', () => {
    const r = simulateMonth(rules, [{ code: 'marco_vendas_10', timesPerMonth: 1 }, { code: 'cliente_trazido', timesPerMonth: 10 }], settings)
    assert.equal(r.untimedCount, 1)
    assert.equal(r.minutesTotal, 0)
})

test('tempo por dia de trabalho sai do total de minutos dividido pelos dias', () => {
    const timed = [{ code: 'x', label: 'x', amountCents: 200, monthlyLimit: null, minutes: 15 }]
    const r = simulateMonth(timed, [{ code: 'x', timesPerMonth: 100 }], settings)
    assert.equal(r.minutesTotal, 1500)
    assert.equal(r.daysNeeded, 4)
    assert.equal(r.minutesPerDay, 375)
})

test('ação desligada ou sem vezes não entra', () => {
    const r = simulateMonth(rules, [{ code: 'inexistente', timesPerMonth: 5 }, { code: 'cliente_trazido', timesPerMonth: 0 }], settings)
    assert.equal(r.lines.length, 0)
    assert.equal(r.monthlyCents, 0)
    assert.equal(r.daysNeeded, 0)
})
