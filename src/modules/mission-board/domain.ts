// src/modules/mission-board/domain.ts
//
// iUser Conquistas — regras PURAS do quadro de missões da pessoa (/missoes). Quem conta, concede e guarda é o BANCO
// (migration 20261130000207: missions, mission_completions, my_missions). Aqui só lemos com segurança o que vem dele
// e organizamos para mostrar. Testado em scripts/test-mission-board.mjs (npm run test:mission-board).
// (As missões da LOJA são outro módulo: src/modules/missions.)

export type MissionPeriod = 'inicial' | 'diaria' | 'semanal' | 'mensal' | 'lendaria'
export type MissionStatus = 'done' | 'doing' | 'todo'

export interface Mission {
    code: string
    track: string
    difficulty: string
    xp: number
    title: string
    description: string
    period: MissionPeriod
    repeatable: boolean
    goal: number
    progress: number
    completed: boolean
    periodKey: string
}

export interface MissionsData {
    missions: Mission[]
    /** XP de missões repetíveis de hoje, por trilha (o teto diário é dailyCap por trilha) */
    dailyRepeatableXp: Record<string, number>
    dailyCap: number
}

/** Ordem em que as trilhas aparecem na tela */
export const TRACK_ORDER = ['consumidor', 'comerciante', 'motorista', 'prestador', 'recrutador'] as const

const TRACK_NAMES: Record<string, string> = {
    consumidor: 'Comunidade',
    comerciante: 'Comerciante',
    motorista: 'Motorista',
    prestador: 'Prestador',
    recrutador: 'Recrutador',
}

const DIFFICULTY_NAMES: Record<string, string> = {
    'muito-facil': 'Muito fácil',
    facil: 'Fácil',
    media: 'Média',
    dificil: 'Difícil',
    'muito-dificil': 'Muito difícil',
    lendaria: 'Lendária',
}

const PERIOD_NAMES: Record<MissionPeriod, string> = {
    inicial: 'Uma vez',
    diaria: 'Diária',
    semanal: 'Semanal',
    mensal: 'Mensal',
    lendaria: 'Lendária',
}

/** Quando a missão volta a valer: a mesma janela que o banco usa (dia, semana e mês em Porto Velho). */
const RESETS: Record<MissionPeriod, string> = {
    inicial: 'não reinicia',
    lendaria: 'não reinicia',
    diaria: 'reinicia à meia-noite',
    semanal: 'reinicia na segunda',
    mensal: 'reinicia no dia 1',
}

export const trackName = (code: string): string => TRACK_NAMES[code] || 'Outras'
export const difficultyName = (code: string): string => DIFFICULTY_NAMES[code] || code
export const periodName = (p: MissionPeriod): string => PERIOD_NAMES[p] || p
export const periodReset = (p: MissionPeriod): string => RESETS[p] || ''

const int = (v: unknown): number => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
    return Number.isFinite(n) ? Math.trunc(n) : 0
}
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** Lê uma missão do banco. Linha sem código, trilha ou título vira null: a tela não inventa missão. */
export function missionFromRow(raw: unknown): Mission | null {
    if (!raw || typeof raw !== 'object') return null
    const o = raw as Record<string, unknown>
    const code = text(o.code)
    const track = text(o.track)
    const title = text(o.title)
    if (!code || !track || !title) return null
    const period = (['inicial', 'diaria', 'semanal', 'mensal', 'lendaria'] as const).includes(o.period as MissionPeriod)
        ? (o.period as MissionPeriod) : 'inicial'
    const goal = Math.max(1, int(o.goal))
    return {
        code,
        track,
        difficulty: text(o.difficulty),
        xp: int(o.xp),
        title,
        description: text(o.description),
        period,
        repeatable: o.repeatable === true,
        goal,
        progress: Math.max(0, Math.min(int(o.progress), goal)),
        completed: o.completed === true,
        periodKey: text(o.periodKey),
    }
}

/** Resposta de my_missions(): {missions, dailyRepeatableXp, dailyCap}. Resposta inválida vira null (a tela mostra o aviso). */
export function missionsFromRow(raw: unknown): MissionsData | null {
    if (!raw || typeof raw !== 'object') return null
    const o = raw as Record<string, unknown>
    if (!Array.isArray(o.missions)) return null
    const missions = o.missions.map(missionFromRow).filter((m): m is Mission => m !== null)
    const daily: Record<string, number> = {}
    if (o.dailyRepeatableXp && typeof o.dailyRepeatableXp === 'object') {
        for (const [k, v] of Object.entries(o.dailyRepeatableXp as Record<string, unknown>)) daily[k] = Math.max(0, int(v))
    }
    return { missions, dailyRepeatableXp: daily, dailyCap: Math.max(1, int(o.dailyCap) || 300) }
}

/** Situação da missão na tela: concluída neste período, em andamento ou a fazer. */
export function statusOf(m: Mission): MissionStatus {
    if (m.completed) return 'done'
    if (m.progress > 0) return 'doing'
    return 'todo'
}

/** Porcentagem inteira do progresso (0 a 100). */
export function pctOf(m: Mission): number {
    return Math.round((m.progress / m.goal) * 100)
}

/** Quanto ainda cabe no teto diário de XP repetível da trilha (nunca negativo). */
export function capLeft(data: MissionsData, track: string): number {
    return Math.max(0, data.dailyCap - (data.dailyRepeatableXp[track] || 0))
}

export type MissionFilter = 'all' | 'doing' | 'done'

export function filterMissions(missions: Mission[], f: MissionFilter): Mission[] {
    if (f === 'all') return missions
    if (f === 'done') return missions.filter((m) => statusOf(m) === 'done')
    return missions.filter((m) => statusOf(m) !== 'done')
}

/** Agrupa por trilha, na ordem da tela; trilha sem missão some. */
export function groupByTrack(missions: Mission[]): { track: string; name: string; items: Mission[] }[] {
    const out: { track: string; name: string; items: Mission[] }[] = []
    const seen = new Set<string>()
    for (const t of TRACK_ORDER) {
        const items = missions.filter((m) => m.track === t)
        if (items.length) out.push({ track: t, name: trackName(t), items })
        seen.add(t)
    }
    const rest = missions.filter((m) => !seen.has(m.track))
    if (rest.length) out.push({ track: 'outras', name: 'Outras', items: rest })
    return out
}

/** Contagem para o cabeçalho: concluídas neste período de quantas existem, e o XP que essas concluídas já deram. */
export function summaryOf(missions: Mission[]): { done: number; total: number; xp: number } {
    const done = missions.filter((m) => m.completed)
    return { done: done.length, total: missions.length, xp: done.reduce((s, m) => s + m.xp, 0) }
}
