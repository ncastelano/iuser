// src/modules/gamification/simulation.ts — simulação dos 7 níveis da gamificação (regra pura, sem banco).
// Espelha gamification_award do banco (20261130000261): venda de plano conta o valor do nível no orçamento
// de R$ 100 e manda o restante (R$ 50 − valor) para a reserva do nível; missão de dinheiro só paga com a reserva;
// nível completo com reserva sobrando vira uma missão já paga no nível seguinte; venda de plano repete.
// Valores em centavos. A tela usa isto para mostrar o que aconteceria; o que vale é o banco.

export const BUDGET_CENTS = 10000
export const SALE_CENTS = 5000

export type MissionKind = 'plan' | 'money' | 'xp'
export type MissionDef = { code: string; label: string; kind: MissionKind; value: number; xp: number }
export type LevelDef = { level: number; multiplier: number; planValue: number; missions: MissionDef[] }

const plan = (planValue: number, xp: number): MissionDef[] => ([
    { code: 'plan_pos_pago', label: 'Venda de plano pós-pago', kind: 'plan', value: planValue, xp },
    { code: 'plan_pre_pago', label: 'Venda de plano pré-pago', kind: 'plan', value: planValue, xp },
])
const money = (code: string, label: string, value: number, xp: number): MissionDef => ({ code, label, kind: 'money', value, xp })
const xpOnly = (code: string, label: string, xp: number): MissionDef => ({ code, label, kind: 'xp', value: 0, xp })

// Catálogo da especificação (centavos). Igual ao seed da migração 20261130000260.
export const LEVELS: LevelDef[] = [
    { level: 1, multiplier: 1, planValue: 3000, missions: [
        ...plan(3000, 100),
        money('cadastro_loja', 'Cadastro de loja', 1000, 50),
        money('cadastro_veiculo', 'Cadastro de veículo', 1000, 50),
        money('pedir_motorista', 'Pedir motorista', 500, 20),
        money('curtida', 'Curtida', 50, 10),
        money('flash', 'Flash', 300, 30),
        money('comentario', 'Comentário', 150, 15),
    ] },
    { level: 2, multiplier: 2, planValue: 3500, missions: [
        ...plan(3500, 200),
        money('pedir_motorista', 'Pedir motorista', 500, 40),
        money('flash', 'Flash', 800, 60),
        money('curtida', 'Curtida', 200, 20),
        money('comentario', 'Comentário', 300, 30),
        money('compartilhar_publicacao', 'Compartilhar publicação', 500, 40),
        money('avaliar_loja_servico', 'Avaliar loja ou serviço', 500, 50),
        money('seguir_loja', 'Seguir loja', 200, 20),
    ] },
    { level: 3, multiplier: 3, planValue: 4000, missions: [
        ...plan(4000, 300),
        money('pedir_motorista', 'Pedir motorista', 400, 60),
        money('flash', 'Flash', 600, 90),
        money('curtida', 'Curtida', 200, 30),
        money('comentario', 'Comentário', 200, 45),
        money('compartilhar_publicacao', 'Compartilhar publicação', 200, 60),
        money('avaliar_loja_servico', 'Avaliar loja ou serviço', 200, 75),
        money('seguir_loja', 'Seguir loja', 200, 30),
        xpOnly('publicar_conteudo', 'Publicar conteúdo', 90),
        xpOnly('indicar_usuario_ativo', 'Indicar usuário ativo', 300),
        xpOnly('convidar_loja_aprovada', 'Convidar loja aprovada', 300),
    ] },
    { level: 4, multiplier: 4, planValue: 4500, missions: [
        ...plan(4500, 400),
        money('pedir_motorista', 'Pedir motorista', 200, 80),
        money('flash', 'Flash', 300, 120),
        money('curtida', 'Curtida', 100, 40),
        money('comentario', 'Comentário', 100, 60),
        money('compartilhar_publicacao', 'Compartilhar publicação', 100, 80),
        money('avaliar_loja_servico', 'Avaliar loja ou serviço', 100, 100),
        money('seguir_loja', 'Seguir loja', 100, 40),
        xpOnly('publicar_conteudo', 'Publicar conteúdo', 120),
        xpOnly('indicar_usuario_ativo', 'Indicar usuário ativo', 400),
        xpOnly('convidar_loja_aprovada', 'Convidar loja aprovada', 400),
    ] },
    { level: 5, multiplier: 5, planValue: 5000, missions: [
        ...plan(5000, 500),
        xpOnly('pedir_motorista', 'Pedir motorista', 100),
        xpOnly('flash', 'Flash', 150),
        xpOnly('curtida', 'Curtida', 50),
        xpOnly('comentario', 'Comentário', 75),
        xpOnly('compartilhar_publicacao', 'Compartilhar publicação', 100),
        xpOnly('avaliar_loja_servico', 'Avaliar loja ou serviço', 125),
        xpOnly('seguir_loja', 'Seguir loja', 50),
        xpOnly('publicar_conteudo', 'Publicar conteúdo', 150),
        xpOnly('indicar_usuario_ativo', 'Indicar usuário ativo', 500),
        xpOnly('convidar_loja_aprovada', 'Convidar loja aprovada', 500),
    ] },
    { level: 6, multiplier: 6, planValue: 5000, missions: [
        ...plan(5000, 600),
        xpOnly('pedir_motorista', 'Pedir motorista', 120),
        xpOnly('flash', 'Flash', 180),
        xpOnly('curtida', 'Curtida', 60),
        xpOnly('comentario', 'Comentário', 90),
        xpOnly('compartilhar_publicacao', 'Compartilhar publicação', 120),
        xpOnly('avaliar_loja_servico', 'Avaliar loja ou serviço', 150),
        xpOnly('seguir_loja', 'Seguir loja', 60),
        xpOnly('publicar_conteudo', 'Publicar conteúdo', 180),
        xpOnly('indicar_usuario_ativo', 'Indicar usuário ativo', 600),
        xpOnly('convidar_loja_aprovada', 'Convidar loja aprovada', 600),
    ] },
    { level: 7, multiplier: 7, planValue: 5000, missions: [
        ...plan(5000, 700),
        xpOnly('pedir_motorista', 'Pedir motorista', 140),
        xpOnly('flash', 'Flash', 210),
        xpOnly('curtida', 'Curtida', 70),
        xpOnly('comentario', 'Comentário', 105),
        xpOnly('compartilhar_publicacao', 'Compartilhar publicação', 140),
        xpOnly('avaliar_loja_servico', 'Avaliar loja ou serviço', 175),
        xpOnly('seguir_loja', 'Seguir loja', 70),
        xpOnly('publicar_conteudo', 'Publicar conteúdo', 210),
        xpOnly('indicar_usuario_ativo', 'Indicar usuário ativo', 700),
        xpOnly('convidar_loja_aprovada', 'Convidar loja aprovada', 700),
    ] },
]

export type LevelState = { level: number; money: number; reserve: number; xp: number; carried: boolean; done: Record<string, number> }
export type SimLog = { text: string; ok: boolean }
export type SimState = { levels: LevelState[]; log: SimLog[] }

export function newSim(): SimState {
    return {
        levels: LEVELS.map((d) => ({ level: d.level, money: 0, reserve: 0, xp: 0, carried: false, done: {} })),
        log: [],
    }
}

// Nível atual: o primeiro cujo orçamento ainda não chegou a R$ 100 (no máximo 7)
export function currentLevel(sim: SimState): number {
    const open = sim.levels.find((l) => l.money < BUDGET_CENTS)
    return open ? open.level : 7
}

// Nível completo com reserva sobrando: a reserva vira uma missão já paga no próximo nível (uma vez)
function carry(sim: SimState, n: number) {
    const lv = sim.levels[n - 1]
    if (n >= 7 || lv.money < BUDGET_CENTS || lv.reserve <= 0 || lv.carried) return
    const amount = lv.reserve
    lv.reserve = 0
    lv.carried = true
    sim.levels[n].money += amount
    sim.log.unshift({ text: `Reserva de ${brl(amount)} do nível ${n} virou missão paga no nível ${n + 1}`, ok: true })
}

export const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// Aplica uma atividade no nível atual. Devolve um novo estado (a tela troca a referência).
// Não altera o estado recebido (o React pode rodar a atualização mais de uma vez: sem cópia a venda entrava em dobro).
export function applyMission(sim: SimState, code: string): SimState {
    const copia: SimState = {
        levels: sim.levels.map((l) => ({ ...l, done: { ...l.done } })),
        log: [...sim.log],
    }
    return applyMutating(copia, code)
}

function applyMutating(sim: SimState, code: string): SimState {
    const n = currentLevel(sim)
    const def = LEVELS[n - 1].missions.find((m) => m.code === code)
    if (!def) return sim
    const lv = sim.levels[n - 1]
    if (def.kind === 'plan') {
        // Venda de plano: o valor do nível vai ao orçamento (o excedente segue para o próximo nível)
        let remaining = def.value
        let target = n
        while (remaining > 0 && target <= 7) {
            const st = sim.levels[target - 1]
            const take = Math.min(remaining, Math.max(BUDGET_CENTS - st.money, 0))
            st.money += take
            remaining -= take
            target++
        }
        const extra = SALE_CENTS - def.value
        lv.reserve += extra
        lv.xp += def.xp
        lv.done[code] = (lv.done[code] ?? 0) + 1
        sim.log.unshift({ text: `${def.label}: +${brl(def.value)} no nível ${n} e ${brl(extra)} na reserva (+${def.xp} XP)`, ok: true })
        carry(sim, n)
        return { ...sim, levels: [...sim.levels] }
    }
    if (lv.done[code]) {
        sim.log.unshift({ text: `${def.label}: já feita neste nível`, ok: false })
        return { ...sim, log: [...sim.log] }
    }
    if (def.value > 0 && lv.reserve < def.value) {
        sim.log.unshift({ text: `${def.label}: aguarda reserva (tem ${brl(lv.reserve)}, precisa de ${brl(def.value)})`, ok: false })
        return { ...sim, log: [...sim.log] }
    }
    const take = Math.min(def.value, Math.max(BUDGET_CENTS - lv.money, 0))
    lv.money += take
    lv.reserve -= take
    lv.xp += def.xp
    lv.done[code] = 1
    sim.log.unshift({ text: `${def.label}: +${brl(take)} (+${def.xp} XP)`, ok: true })
    carry(sim, n)
    return { ...sim, levels: [...sim.levels] }
}

export type MissionView = 'plan' | 'done' | 'waiting' | 'open'
// Situação de uma missão no nível: venda de plano sempre disponível; as outras somem depois de paga
export function missionView(sim: SimState, def: MissionDef, level: number): MissionView {
    const lv = sim.levels[level - 1]
    if (def.kind === 'plan') return 'plan'
    if (lv.done[def.code]) return 'done'
    if (def.value > 0 && lv.reserve < def.value) return 'waiting'
    return 'open'
}
