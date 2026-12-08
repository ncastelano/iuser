// Simulador de META do crédito promocional (só conta; não grava nada).
// Entrada: quantas vezes por mês a pessoa faz cada ação + os limites do banco (teto mensal, teto diário, limite por regra).
// Saída: quanto ela ganha no mês, em quantos dias de trabalho chega à meta e quanto tempo isso leva.
// Regras espelham grant_promo_earning (migrações 228 e 231): teto diário de R$ 50 por pessoa, teto mensal de R$ 300,
// limite por regra por mês. Cadastro de veículo é uma vez só e NÃO tem tempo (o tempo vazio = a ação fica fora do tempo).

export type SimRule = { code: string; label: string; amountCents: number; monthlyLimit: number | null; minutes: number | null }
export type SimPlan = { code: string; timesPerMonth: number }
export type SimSettings = { monthlyCapCents: number; dailyCapCents: number }

export type SimLine = { code: string; label: string; asked: number; allowed: number; cents: number; minutes: number | null; limited: boolean }
export type SimResult = {
    lines: SimLine[]
    rawCents: number
    monthlyCents: number
    cappedByMonth: boolean
    goalCents: number
    reachesGoal: boolean
    daysNeeded: number
    minutesTotal: number
    untimedCount: number
    minutesPerDay: number
}

export function simulateMonth(rules: SimRule[], plans: SimPlan[], settings: SimSettings): SimResult {
    const byCode = new Map(rules.map((r) => [r.code, r]))
    const lines: SimLine[] = []
    let raw = 0
    let minutesTotal = 0
    let untimed = 0

    for (const p of plans) {
        const rule = byCode.get(p.code)
        if (!rule || p.timesPerMonth <= 0) continue
        const asked = Math.floor(p.timesPerMonth)
        const allowed = rule.monthlyLimit != null ? Math.min(asked, rule.monthlyLimit) : asked
        const cents = allowed * rule.amountCents
        raw += cents
        if (rule.minutes == null) {
            untimed += allowed
        } else {
            minutesTotal += allowed * rule.minutes
        }
        lines.push({
            code: rule.code, label: rule.label, asked, allowed, cents,
            minutes: rule.minutes == null ? null : allowed * rule.minutes,
            limited: allowed < asked,
        })
    }

    const monthly = Math.min(raw, settings.monthlyCapCents)
    const daysNeeded = settings.dailyCapCents > 0 ? Math.ceil(monthly / settings.dailyCapCents) : 0
    return {
        lines,
        rawCents: raw,
        monthlyCents: monthly,
        cappedByMonth: raw > settings.monthlyCapCents,
        goalCents: settings.monthlyCapCents,
        reachesGoal: raw >= settings.monthlyCapCents,
        daysNeeded,
        minutesTotal,
        untimedCount: untimed,
        minutesPerDay: daysNeeded > 0 ? Math.round(minutesTotal / daysNeeded) : 0,
    }
}
