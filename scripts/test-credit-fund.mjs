// Testes do caixa do programa de crédito (src/modules/credit-sim/fund.ts). Rodar: npm run test:credit-fund
import test from 'node:test'
import assert from 'node:assert/strict'
import { fundMonth } from '../src/modules/credit-sim/fund.ts'

const base = { activePeople: 100, payingPercent: 10, planPriceCents: 10000, avgCommissionBp: 2500, fundBp: 2000, missionCapCents: 200, adherence: 0.6 }

test('receita, comissão e líquida batem com 10 pagantes de R$ 100 e comissão de 25%', () => {
    const r = fundMonth(base)
    assert.equal(r.payers, 10)
    assert.equal(r.grossCents, 100000)
    assert.equal(r.commissionCents, 25000)
    assert.equal(r.netCents, 75000)
})

test('fundo é 20% da líquida, não da receita bruta', () => {
    const r = fundMonth(base)
    assert.equal(r.fundCents, 15000)
})

test('com 10 pagantes e teto de R$ 2, o fundo cobre as missões', () => {
    const r = fundMonth(base)
    assert.equal(r.missionCostCents, 12000)
    assert.equal(r.missionsCovered, true)
    assert.equal(r.paidMissionsCents, 12000)
    assert.equal(r.operatingCents, 60000)
})

test('teto de R$ 30 por pessoa estoura o fundo: o banco para de pagar no limite', () => {
    const r = fundMonth({ ...base, missionCapCents: 3000 })
    assert.equal(r.missionsCovered, false)
    assert.equal(r.paidMissionsCents, r.fundCents)
    assert.ok(r.operatingCents >= 0, 'a operação nunca fica negativa por causa das missões')
})

test('pagantes necessários para cobrir as missões', () => {
    const r = fundMonth(base)
    assert.equal(r.payersNeeded, 8)
})

test('sem pagantes não há fundo nem gasto garantido', () => {
    const r = fundMonth({ ...base, payingPercent: 0 })
    assert.equal(r.fundCents, 0)
    assert.equal(r.paidMissionsCents, 0)
    assert.equal(r.missionsCovered, false)
})

test('percentuais fora da faixa são limitados', () => {
    const r = fundMonth({ ...base, payingPercent: 500, adherence: 9 })
    assert.equal(r.payers, 100)
    assert.equal(r.missionCostCents, 20000)
})
