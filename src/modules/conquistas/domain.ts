// src/modules/conquistas/domain.ts
//
// iUser Conquistas — regras PURAS de apresentação das trilhas (docs/conquistas/ARQUITETURA.md). Quem conta XP é o BANCO
// (livro profile_points_events + profile_track_points, migration 20261130000190); aqui só lemos com segurança o que vem dele
// e organizamos para a tela. Testado em scripts/test-conquistas.mjs (npm run test:conquistas).

export interface Track { code: string; name: string; description: string | null; icon: string; color: string; xp: number }
export interface TrackRule { action: string; label: string; description: string | null; points: number; daily_limit: number | null; track: string }

const HEX = /^#[0-9a-f]{6}$/i
const CODE = /^[a-z_]{3,30}$/

const int = (v: unknown): number => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
    return Number.isFinite(n) ? Math.trunc(n) : 0
}
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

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
        out.push({ code, name, description: text(o.description), icon: text(o.icon) || 'star', color: color && HEX.test(color) ? color : '#f97316', xp: int(o.xp) })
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
