// Leitura pura do JSON de gamification_status (banco). Sem React: a tela só desenha o que sai daqui.
// O dinheiro é sempre em centavos inteiros. Nada aqui credita nem debita: quem decide é o banco.

export type GamMission = {
    code: string
    label: string
    kind: 'plan' | 'money' | 'xp'
    value_cents: number
    xp: number
    times: number
    done: boolean
    daily_limit: number | null
}

export type GamLevel = {
    level: number
    multiplier: number
    budget_cents: number
    money_cents: number
    reserve_cents: number
    complete: boolean
    xp: number
    missions: GamMission[]
}

export type GamificationStatus = {
    current_level: number
    xp_total: number
    cashable_cents: number
    pending_cashout: boolean
    levels: GamLevel[]
}

const LEVEL_BUDGET_FALLBACK = 10000

// Saldo ganho (soma do dinheiro de todos os níveis), o que já dá para sacar e o valor de cada nível.
export function gamificationTotals(st: GamificationStatus) {
    const levels = st.levels ?? []
    const total = levels.reduce((a, l) => a + (l.money_cents ?? 0), 0)
    const levelBudget = levels[0]?.budget_cents ?? LEVEL_BUDGET_FALLBACK
    return {
        total,
        cashable: st.cashable_cents ?? 0,
        current: st.current_level ?? 1,
        levelBudget,
        levels: levels.map((l) => ({ level: l.level, money: l.money_cents, budget: l.budget_cents, complete: l.complete })),
    }
}

// Missões do nível atual que ainda pagam e ainda não foram feitas (venda de plano não entra: não é tarefa).
// Missões sem valor (só XP) ficam de fora da lista de pagamento.
export function missoesPendentes(st: GamificationStatus, level = st.current_level) {
    const nivel = (st.levels ?? []).find((l) => l.level === level)
    return (nivel?.missions ?? [])
        .filter((m) => m.value_cents > 0 && (m.kind === 'plan' || !m.done || m.daily_limit != null))
        .map((m) => ({
            code: m.code,
            label: m.kind === 'plan' ? `${m.label} · a cada venda` : m.label,
            amount_cents: m.value_cents,
            done: m.kind === 'plan' ? false : m.done,
            times: m.times,
            daily_limit: m.daily_limit,
        }))
}

// Missões de dinheiro do nível que JÁ foram feitas (aparecem riscadas na tela, com o valor que entrou).
export function missoesFeitas(st: GamificationStatus, level = st.current_level) {
    const nivel = (st.levels ?? []).find((l) => l.level === level)
    return (nivel?.missions ?? [])
        .filter((m) => m.kind !== 'plan' && m.value_cents > 0 && m.done && m.daily_limit == null)
        .map((m) => ({ code: m.code, label: m.label, amount_cents: m.value_cents, done: true, times: m.times }))
}

// Quantas missões (de dinheiro, sem contar plano) o nível tem e quantas já foram feitas.
export function progressoNivel(st: GamificationStatus, level = st.current_level) {
    const nivel = (st.levels ?? []).find((l) => l.level === level)
    const contaveis = (nivel?.missions ?? []).filter((m) => m.kind !== 'plan' && m.value_cents > 0)
    return { feitas: contaveis.filter((m) => m.done).length, total: contaveis.length }
}
