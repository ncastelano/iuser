// Testes da leitura do gamification_status (src/modules/gamification/status.ts). Rodar: npm run test:gamification-status
import test from 'node:test'
import assert from 'node:assert/strict'
import { gamificationTotals, missoesPendentes } from '../src/modules/gamification/status.ts'

const st = {
    current_level: 2, xp_total: 40, cashable_cents: 10000, pending_cashout: false,
    levels: [
        { level: 1, multiplier: 1, budget_cents: 10000, money_cents: 10000, reserve_cents: 0, complete: true, xp: 10, missions: [] },
        { level: 2, multiplier: 2, budget_cents: 10000, money_cents: 3000, reserve_cents: 500, complete: false, xp: 30, missions: [
            { code: 'plan_pos_pago', label: 'Venda de plano pós-pago', kind: 'plan', value_cents: 3500, xp: 0, times: 2, done: true },
            { code: 'curtida', label: 'Curtida', kind: 'money', value_cents: 100, xp: 0, times: 0, done: false },
            { code: 'comentario', label: 'Comentário', kind: 'money', value_cents: 150, xp: 0, times: 1, done: true },
            { code: 'flash', label: 'Flash', kind: 'xp', value_cents: 0, xp: 5, times: 0, done: false },
        ] },
    ],
}

test('totais: dinheiro ganho soma todos os níveis, saque é o que está completo e não sacado', () => {
    const t = gamificationTotals(st)
    assert.equal(t.total, 13000)
    assert.equal(t.cashable, 10000)
    assert.equal(t.current, 2)
    assert.equal(t.levelBudget, 10000)
    assert.deepEqual(t.levels[0], { level: 1, money: 10000, budget: 10000, complete: true })
})

test('pendentes: só missão de dinheiro do nível atual, sem plano, sem XP-only e sem as já feitas', () => {
    assert.deepEqual(missoesPendentes(st), [{ code: 'curtida', label: 'Curtida', amount_cents: 100, done: false }])
    assert.deepEqual(missoesPendentes(st, 9), [])
})

test('sem dados: valores padrão, sem quebrar', () => {
    const vazio = { current_level: 1, xp_total: 0, cashable_cents: 0, pending_cashout: false, levels: [] }
    const t = gamificationTotals(vazio)
    assert.equal(t.total, 0)
    assert.equal(t.levelBudget, 10000)
    assert.deepEqual(missoesPendentes(vazio), [])
})
