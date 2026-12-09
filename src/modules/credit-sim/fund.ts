// Caixa do programa de crédito (só conta; não grava nada). Espelha a 20261130000232:
//   receita bruta = pagantes × preço do plano
//   comissão      = receita × comissão média (bp)
//   receita líquida = receita − comissão
//   fundo         = líquida × percentual do fundo (bp)  → o que pode ser gasto em missões
//   missões        = pessoas ativas × teto mensal × adesão  (o que as pessoas tentariam ganhar)
// Quando as missões passam do fundo, o banco para de pagar (budget_empty): o caixa nunca fica negativo.

export type FundInput = {
    activePeople: number
    payingPercent: number        // 0–100: quantas das pessoas ativas pagam o plano
    planPriceCents: number       // preço de cada pagamento
    avgCommissionBp: number      // comissão média da graduação, em pontos-base (2500 = 25%)
    fundBp: number               // percentual da receita líquida que vira fundo (2000 = 20%)
    missionCapCents: number      // teto mensal de missões repetíveis por pessoa
    adherence: number            // 0–1: fração das pessoas que chegam ao teto
}

export type FundResult = {
    payers: number
    grossCents: number
    commissionCents: number
    netCents: number
    fundCents: number
    missionCostCents: number     // quanto as missões custariam com essa adesão
    paidMissionsCents: number    // quanto o fundo consegue pagar (o menor entre custo e fundo)
    operatingCents: number       // o que sobra da líquida depois do fundo (operação, servidor, equipe)
    missionsCovered: boolean     // true = o fundo paga tudo
    payersNeeded: number         // pagantes necessários para o fundo cobrir o custo das missões
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export function fundMonth(input: FundInput): FundResult {
    const people = Math.max(0, Math.floor(input.activePeople))
    const payers = Math.round(people * clamp(input.payingPercent, 0, 100) / 100)
    const gross = payers * Math.max(0, input.planPriceCents)
    const commission = Math.round(gross * clamp(input.avgCommissionBp, 0, 10000) / 10000)
    const net = gross - commission
    const fund = Math.floor(net * clamp(input.fundBp, 0, 10000) / 10000)
    const missionCost = Math.round(people * Math.max(0, input.missionCapCents) * clamp(input.adherence, 0, 1))
    const paid = Math.min(missionCost, fund)

    // Pagantes para o fundo cobrir o custo: cada pagante deixa (preço × (1 − comissão) × fundo) no fundo.
    const perPayerFund = input.planPriceCents * (1 - clamp(input.avgCommissionBp, 0, 10000) / 10000) * (clamp(input.fundBp, 0, 10000) / 10000)
    const payersNeeded = missionCost <= 0 ? 0 : perPayerFund > 0 ? Math.ceil(missionCost / perPayerFund) : Infinity

    return {
        payers,
        grossCents: gross,
        commissionCents: commission,
        netCents: net,
        fundCents: fund,
        missionCostCents: missionCost,
        paidMissionsCents: paid,
        operatingCents: net - fund,
        missionsCovered: missionCost <= fund,
        payersNeeded,
    }
}
