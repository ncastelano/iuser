// src/components/ProfileDashboard/MyPoints.tsx
//
// "Minha pontuação": total de pontos, quanto cada ação já rendeu e como ganhar mais. Os pontos (e o peso de cada ação,
// ajustado pelo admin) somam em "Melhores perfis". Tudo vem do banco (get_my_points). Não é mais um cartão separado:
// o Commission (o cartão único "Minha pontuação e graduação", com abas) usa o hook e o corpo daqui.
'use client'

import { useMyGraduation } from './MyGraduation'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import SeasonRankingCard from '@/components/conquistas/SeasonRankingCard'
import RewardsCard from '@/components/conquistas/RewardsCard'
import { Trophy, Heart, Store, Car, Briefcase, Users, Star } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { AREA_INFO, POINTS_AREAS, areaShares, bonusLabel, loadScoreboard, type Scoreboard } from '@/modules/points'
import { rankProgress, rulesByTrack, trackShare, tracksFromRow, xpTotal, type Track, type TrackRule } from '@/modules/conquistas'

interface Rule { action: string; label: string; description: string | null; points: number; daily_limit: number | null; track?: string }
// tracks/xp_total vêm do banco a partir da etapa 2 do iUser Conquistas (migration 20261130000190); sem eles a tela fica como antes
export interface MyPointsData { total: number; xp_total?: number; tracks?: unknown; rules: Rule[]; by_action: { action: string; times: number; points: number }[] }

const TRACK_ICONS: Record<string, typeof Star> = { heart: Heart, store: Store, car: Car, briefcase: Briefcase, users: Users, star: Star }

export function useMyPoints() {
    const [data, setData] = useState<MyPointsData | null>(null)
    useEffect(() => {
        let cancelled = false
        supabase.rpc('get_my_points').then(({ data: d }) => { if (!cancelled) setData((d as MyPointsData) || null) })
        return () => { cancelled = true }
    }, [])
    return data
}

/** PLACAR DO PERFIL: o que cada área (lojas, serviços, motorista...) rende, o bônus de diversidade e o total. Some se não houver nada. */
function ScoreboardCard() {
    const { colors } = useTheme()
    const [sb, setSb] = useState<Scoreboard | null>(null)
    // a graduação aparece SÓ no placar (não no Outdoor)
    const grad = useMyGraduation().data
    useEffect(() => {
        let alive = true
        void loadScoreboard().then((r) => { if (alive) setSb(r) })
        return () => { alive = false }
    }, [])
    if (!sb) return null
    const shares = areaShares(sb.areas)
    // só vale mostrar quando há mais de uma área em jogo ou algo fora de "pessoa": quem só tem pontos de pessoa já vê o total logo acima
    if (shares.length === 0 || (shares.length === 1 && shares[0].area === 'pessoa' && sb.bonusPct === 0)) return null
    const idle = POINTS_AREAS.filter((a) => !(sb.areas[a] > 0))
    const bonus = bonusLabel(sb.bonusPct)
    return (
        <div className="flex flex-col gap-2.5 rounded-2xl p-4" style={{ border: `1px solid ${colors.border}` }} aria-label="Placar do perfil">
            <div className="flex items-baseline justify-between gap-3">
                <p className="text-xs font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Placar do perfil</p>
                <p className="text-lg font-black leading-none" style={{ color: '#f97316' }}>{sb.total.toLocaleString('pt-BR')} <span className="text-[11px] font-bold">pts</span></p>
            </div>
            <div className="flex flex-col gap-1.5">
                {shares.map(({ area, points, share }) => (
                    <div key={area} className="flex items-center gap-2">
                        <span className="w-[74px] text-[11px] font-black flex-shrink-0" style={{ color: colors.textPrimary }}>{AREA_INFO[area].label}</span>
                        <span className="flex-1 h-2.5 rounded-full overflow-hidden" style={{ background: `${colors.border}55` }}>
                            <span className="block h-full rounded-full" style={{ width: `${Math.max(4, Math.round(share * 100))}%`, background: AREA_INFO[area].color }} />
                        </span>
                        <span className="w-14 text-right text-[11px] font-bold flex-shrink-0" style={{ color: colors.textSecondary }}>{points.toLocaleString('pt-BR')}</span>
                    </div>
                ))}
            </div>
            {grad?.level && (
                <p className="text-[12px] font-black" style={{ color: colors.textPrimary }}>Graduação: <span style={{ color: '#f97316' }}>{grad.level.name}</span></p>
            )}
            <p className="text-[11px] leading-snug" style={{ color: colors.textSecondary }}>
                {bonus
                    ? <>Bônus de diversidade <b style={{ color: '#16a34a' }}>{bonus}</b> por usar várias áreas do iUser.</>
                    : <>Usar mais de uma área do iUser (lojas, serviços, motorista...) dá bônus de diversidade{idle.length > 0 ? ` — ainda sem pontos em ${idle.slice(0, 3).map((a) => AREA_INFO[a].label).join(', ')}${idle.length > 3 ? ' e outras' : ''}` : ''}.</>}
                {!sb.useTotal && <> Por enquanto o ranking público usa só os seus pontos de pessoa ({sb.rankingPoints.toLocaleString('pt-BR')}).</>}
            </p>
        </div>
    )
}

/** SUAS TRILHAS (iUser Conquistas): o XP de cada trilha — Comunidade, Comerciante, Motorista, Prestador, Recrutador — e o XP geral. */
function TracksCard({ tracks }: { tracks: Track[] }) {
    const { colors } = useTheme()
    return (
        <div className="flex flex-col gap-2.5 rounded-2xl p-4" style={{ border: `1px solid ${colors.border}` }} aria-label="Suas trilhas">
            <div className="flex items-baseline justify-between gap-3">
                <p className="text-xs font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Suas trilhas</p>
                <p className="text-lg font-black leading-none" style={{ color: '#f97316' }}>{xpTotal(tracks).toLocaleString('pt-BR')} <span className="text-[11px] font-bold">XP</span></p>
            </div>
            <div className="flex flex-col gap-2">
                {tracks.map((t) => {
                    const Icon = TRACK_ICONS[t.icon] || Star
                    return (
                        <div key={t.code} className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-white" style={{ background: t.color }} data-keep-color>
                                <Icon size={15} />
                            </span>
                            <div className="flex-1 min-w-0">
                                <div className="flex items-baseline justify-between gap-2">
                                    <span className="text-[13px] font-black truncate" style={{ color: colors.textPrimary }}>
                                        {t.name}{t.rank ? <span className="font-bold" style={{ color: t.color }} data-keep-color> · {t.rank.name}</span> : null}
                                    </span>
                                    <span className="text-[12px] font-bold flex-shrink-0" style={{ color: colors.textSecondary }}>{Math.max(0, t.xp).toLocaleString('pt-BR')} XP</span>
                                </div>
                                <span className="block h-1.5 mt-1 rounded-full overflow-hidden" style={{ background: `${colors.border}55` }}>
                                    <span className="block h-full rounded-full" style={{ width: `${t.rank?.kind === 'xp' ? Math.max(t.xp > 0 ? 4 : 0, Math.round(rankProgress(t.rank, t.xp) * 100)) : (t.xp > 0 ? Math.max(4, Math.round(trackShare(t, tracks) * 100)) : 0)}%`, background: t.color }} data-keep-color />
                                </span>
                                {t.rank?.kind === 'xp' && t.rank.next_name && t.rank.xp_to_next !== null && (
                                    <span className="block text-[10.5px] mt-0.5" style={{ color: colors.textSecondary }}>Faltam {t.rank.xp_to_next.toLocaleString('pt-BR')} XP para {t.rank.next_name}</span>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>
            <p className="text-[11px] leading-snug" style={{ color: colors.textSecondary }}>
                Cada trilha sobe com o que você faz de verdade no iUser. Se algo for cancelado ou estornado, o XP daquilo sai.
            </p>
        </div>
    )
}

function RuleRow({ r, mine }: { r: Rule; mine?: { times: number; points: number } }) {
    const { colors } = useTheme()
    return (
        <div className="flex items-center justify-between gap-3 p-3 rounded-2xl" style={{ border: `1px solid ${colors.border}` }}>
            <div className="min-w-0">
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>{r.label}</p>
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                    {mine && mine.times > 0 ? `${mine.times}x · já rendeu ${mine.points} pts` : 'Ainda não fez'}
                    {r.daily_limit ? ` · vale até ${r.daily_limit}x por dia` : ''}
                </p>
            </div>
            <span className="text-sm font-black flex-shrink-0" style={{ color: '#f97316' }}>+{r.points}</span>
        </div>
    )
}

export function MyPointsBody({ data }: { data: MyPointsData }) {
    const { colors } = useTheme()
    const done = new Map(data.by_action.map((a) => [a.action, a]))
    const tracks = tracksFromRow(data.tracks)
    const groups = tracks.length > 0
        ? rulesByTrack(data.rules.map((r) => ({ ...r, track: r.track || 'consumidor' })) as TrackRule[], tracks)
        : []
    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 rounded-2xl p-4 text-white" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>
                <Trophy size={30} />
                <div>
                    <p className="text-3xl font-black leading-none">{data.total}</p>
                    <p className="text-xs font-bold opacity-90 mt-1">pontos no total · sobem você em Melhores perfis</p>
                </div>
            </div>

            {tracks.length > 0 && <TracksCard tracks={tracks} />}

            <Link href="/missoes" className="flex items-center justify-between rounded-2xl p-4 active:opacity-80" style={{ border: `1px solid ${colors.border}` }}>
                <span className="flex items-center gap-2 text-sm font-black"><Trophy size={16} style={{ color: '#f97316' }} /> Minhas missões</span>
                <span className="text-xs font-bold" style={{ color: colors.textSecondary }}>Ver o progresso ›</span>
            </Link>

            <RewardsCard colors={colors} />

            {tracks.length > 0 && <SeasonRankingCard tracks={tracks.map((t) => ({ code: t.code, name: t.name, color: t.color }))} colors={colors} />}

            <ScoreboardCard />

            <div className="flex flex-col gap-2">
                <p className="text-xs font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Como ganhar mais</p>
                {groups.length > 0
                    ? groups.map((g) => (
                        <div key={g.track.code} className="flex flex-col gap-2">
                            <p className="text-[12px] font-black mt-1" style={{ color: g.track.color }} data-keep-color>{g.track.name}</p>
                            {g.rules.map((r) => <RuleRow key={r.action} r={r} mine={done.get(r.action)} />)}
                        </div>
                    ))
                    : data.rules.map((r) => <RuleRow key={r.action} r={r} mine={done.get(r.action)} />)}
            </div>
        </div>
    )
}
