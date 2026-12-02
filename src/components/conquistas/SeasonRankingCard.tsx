// src/components/conquistas/SeasonRankingCard.tsx
//
// Ranking da temporada atual (iUser Conquistas, etapa 7): o top 10 de uma trilha e a posição de quem vê.
// Os números vêm do banco (get_season_ranking, my_season_position). Quem não está logado vê só o top 10.
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase/client'
import type { ThemeColors } from '@/app/contexts/theme'

interface Row { rank: number; slug: string; name: string | null; avatar_url: string | null; total: number }
interface Track { code: string; name: string; color: string }

export default function SeasonRankingCard({ tracks, colors }: { tracks: Track[]; colors: ThemeColors }) {
    const [track, setTrack] = useState(tracks[0]?.code ?? 'consumidor')
    const [rows, setRows] = useState<Row[] | null>(null)
    const [me, setMe] = useState<{ total: number; rank: number | null; players: number } | null>(null)

    useEffect(() => {
        let alive = true
        supabase.rpc('get_season_ranking', { p_track: track, p_limit: 10 }).then(({ data }) => {
            if (alive) setRows(Array.isArray(data) ? (data as Row[]) : [])
        }, () => { if (alive) setRows([]) })
        supabase.rpc('my_season_position', { p_track: track }).then(({ data }) => {
            if (!alive) return
            const d = data as { total?: number; rank?: number | null; players?: number } | null
            setMe(d ? { total: Number(d.total) || 0, rank: d.rank ?? null, players: Number(d.players) || 0 } : null)
        }, () => { if (alive) setMe(null) })
        return () => { alive = false }
    }, [track])

    const current = tracks.find((t) => t.code === track)
    return (
        <div className="flex flex-col gap-3 rounded-2xl p-4" style={{ border: `1px solid ${colors.border}` }} aria-label="Ranking da temporada">
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Ranking da temporada</p>
                <Link href="/convidados" className="text-[11px] font-bold" style={{ color: colors.textSecondary }}>zera a cada temporada</Link>
            </div>
            <div className="flex flex-wrap gap-1.5">
                {tracks.map((t) => (
                    <button key={t.code} onClick={() => setTrack(t.code)} className="text-[11px] font-black px-2.5 py-1 rounded-full"
                        style={t.code === track ? { background: t.color, color: '#fff' } : { background: colors.background, color: colors.textPrimary, border: `1px solid ${colors.border}` }} data-keep-color>
                        {t.name}
                    </button>
                ))}
            </div>
            {me && (
                <p className="text-[12px]" style={{ color: colors.textPrimary }}>
                    {me.rank ? <>Você está em <b style={{ color: current?.color }} data-keep-color>{me.rank}º</b> de {me.players}</> : 'Você ainda não pontuou nesta trilha nesta temporada.'}
                    {me.total > 0 && <span style={{ color: colors.textSecondary }}> · {me.total.toLocaleString('pt-BR')} XP nesta temporada</span>}
                </p>
            )}
            {rows === null ? null : rows.length === 0 ? (
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>Ninguém pontuou nesta trilha ainda nesta temporada.</p>
            ) : (
                <ol className="flex flex-col gap-1.5">
                    {rows.map((r) => (
                        <li key={r.slug}>
                            <Link href={`/${r.slug}`} className="flex items-center gap-2 rounded-xl px-2 py-1.5" style={{ background: colors.background }}>
                                <span className="w-6 text-right text-[12px] font-black" style={{ color: r.rank <= 3 ? current?.color : colors.textSecondary }} data-keep-color>{r.rank}</span>
                                {r.avatar_url ? <img src={r.avatar_url} alt="" referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover" /> : <span className="w-7 h-7 rounded-full" style={{ background: colors.border }} />}
                                <span className="flex-1 min-w-0 truncate text-[12px] font-bold" style={{ color: colors.textPrimary }}>{r.name || `@${r.slug}`}</span>
                                <span className="text-[11px] font-bold" style={{ color: colors.textSecondary }}>{Number(r.total).toLocaleString('pt-BR')} XP</span>
                            </Link>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    )
}
