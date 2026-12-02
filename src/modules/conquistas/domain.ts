// src/modules/conquistas/domain.ts
//
// iUser Conquistas — regras PURAS de apresentação das trilhas (docs/conquistas/ARQUITETURA.md). Quem conta XP é o BANCO
// (livro profile_points_events + profile_track_points, migration 20261130000190); aqui só lemos com segurança o que vem dele
// e organizamos para a tela. Testado em scripts/test-conquistas.mjs (npm run test:conquistas).

export interface TrackRank { kind: 'xp' | 'graduacao'; code: string; name: string; min_xp: number | null; next_name: string | null; next_min_xp: number | null; xp_to_next: number | null }
export interface Track { code: string; name: string; description: string | null; icon: string; color: string; xp: number; rank: TrackRank | null }
export interface TrackRule { action: string; label: string; description: string | null; points: number; daily_limit: number | null; track: string }

const HEX = /^#[0-9a-f]{6}$/i
const CODE = /^[a-z_]{3,30}$/

const int = (v: unknown): number => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
    return Number.isFinite(n) ? Math.trunc(n) : 0
}
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Patente de uma trilha (get_my_points → track_rank_info). Linha estranha vira null: a tela não inventa patente. */
export function rankFromRow(raw: unknown): TrackRank | null {
    if (!raw || typeof raw !== 'object') return null
    const o = raw as Record<string, unknown>
    const name = text(o.name)
    const code = text(o.code)
    if (!name || !code) return null
    const kind = o.kind === 'graduacao' ? 'graduacao' : 'xp'
    const nextMin = o.next_min_xp === null || o.next_min_xp === undefined ? null : int(o.next_min_xp)
    const toNext = o.xp_to_next === null || o.xp_to_next === undefined ? null : int(o.xp_to_next)
    const minXp = o.min_xp === null || o.min_xp === undefined ? null : int(o.min_xp)
    return { kind, code, name, min_xp: minXp, next_name: text(o.next_name), next_min_xp: nextMin, xp_to_next: toNext }
}

/** Quanto da faixa atual já foi percorrido (0 a 1) até a próxima patente. Topo ou graduação = 1 (sem próxima faixa em XP). */
export function rankProgress(rank: TrackRank | null, xp: number): number {
    if (!rank || rank.kind !== 'xp' || rank.next_min_xp === null || rank.min_xp === null) return 1
    const span = rank.next_min_xp - rank.min_xp
    if (span <= 0) return 1
    return Math.min(1, Math.max(0, (Math.max(0, xp) - rank.min_xp) / span))
}

/** Lista de trilhas vinda do banco (get_my_points.tracks). Linha estranha é descartada; nunca inventa trilha. */
export function tracksFromRow(raw: unknown): Track[] {
    if (!Array.isArray(raw)) return []
    const out: Track[] = []
    for (const r of raw) {
        if (!r || typeof r !== 'object') continue
        const o = r as Record<string, unknown>
        const code = text(o.code)
        const name = text(o.name)
        if (!code || !CODE.test(code) || !name || out.some((t) => t.code === code)) continue
        const color = text(o.color)
        out.push({ code, name, description: text(o.description), icon: text(o.icon) || 'star', color: color && HEX.test(color) ? color : '#f97316', xp: int(o.xp), rank: rankFromRow(o.rank) })
    }
    return out
}

/** XP geral = soma das trilhas (estornos já descontados pelo banco; nunca negativo na tela). */
export const xpTotal = (tracks: Track[]): number => Math.max(0, tracks.reduce((s, t) => s + t.xp, 0))

/** Regras agrupadas por trilha, na ordem das trilhas. Regra de trilha desconhecida/desligada não aparece. */
export function rulesByTrack(rules: TrackRule[], tracks: Track[]): { track: Track; rules: TrackRule[] }[] {
    return tracks
        .map((track) => ({ track, rules: rules.filter((r) => r.track === track.code) }))
        .filter((g) => g.rules.length > 0)
}

/** Parte de cada trilha no XP geral (0 a 1), para a barra. Sem XP nenhum, tudo zero. */
export function trackShare(track: Track, tracks: Track[]): number {
    const total = xpTotal(tracks)
    return total > 0 ? Math.max(0, track.xp) / total : 0
}

// ── Medalhas, títulos e placas (etapa 6) ─────────────────────────────────────────────────────────────────────────
export type AchievementKind = 'medalha' | 'titulo' | 'placa'
export interface Achievement { code: string; kind: AchievementKind; name: string; icon: string; color: string; physical: boolean; description?: string | null }

const KINDS: AchievementKind[] = ['medalha', 'titulo', 'placa']

/** Vitrine de uma pessoa (get_profile_achievements): título escolhido + conquistas. Linha estranha é descartada. */
export function shelfFromRow(raw: unknown): { equipped: string | null; items: Achievement[] } {
    if (!raw || typeof raw !== 'object') return { equipped: null, items: [] }
    const o = raw as Record<string, unknown>
    const items: Achievement[] = []
    if (Array.isArray(o.items)) {
        for (const r of o.items) {
            if (!r || typeof r !== 'object') continue
            const x = r as Record<string, unknown>
            const code = text(x.code)
            const name = text(x.name)
            const kind = KINDS.find((k) => k === x.kind)
            if (!code || !name || !kind || items.some((i) => i.code === code)) continue
            const color = text(x.color)
            items.push({ code, kind, name, icon: text(x.icon) || 'award', color: color && HEX.test(color) ? color : '#f97316', physical: x.physical === true })
        }
    }
    const equipped = text(o.equipped)
    return { equipped: equipped && items.some((i) => i.code === equipped && i.kind === 'titulo') ? equipped : null, items }
}

/** Títulos que a pessoa tem (para escolher o que aparece). */
export const titlesOf = (items: Achievement[]): Achievement[] => items.filter((i) => i.kind === 'titulo')
