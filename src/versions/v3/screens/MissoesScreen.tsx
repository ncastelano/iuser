// src/versions/v3/screens/MissoesScreen.tsx
//
// MISSÕES (/missoes; motor na migration 20261130000207, regras em modules/missions). O quadro de cada pessoa: quantas concluiu,
// o XP de hoje por trilha contra o teto de 300, e as missões agrupadas por trilha, com progresso e quando reinicia.
// Visitante não vê o quadro: pede para entrar. Filtro na tela: todas, em andamento e concluídas.
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, RefreshCw, Trophy } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme, type ThemeColors } from '@/app/contexts/theme'
import { Shimmer } from '@/components/Skeleton'
import Header from '@/components/Header'
import {
    capLeft, difficultyName, filterMissions, groupByTrack, loadMyMissions, missionsFromRow, pctOf, periodName, periodReset,
    statusOf, summaryOf, trackName, type Mission, type MissionFilter, type MissionsData,
} from '@/modules/mission-board'

const ORANGE = '#f97316'
const GREEN = '#16a34a'
const FILTERS: { key: MissionFilter; label: string }[] = [
    { key: 'all', label: 'Todas' },
    { key: 'doing', label: 'Em andamento' },
    { key: 'done', label: 'Concluídas' },
]

export default function MissoesScreen() {
    const router = useRouter()
    const { colors } = useTheme()
    const { userId, loading } = useProfile()
    const [data, setData] = useState<MissionsData | null>(null)
    const [failed, setFailed] = useState(false)
    const [busy, setBusy] = useState(false)
    const [filter, setFilter] = useState<MissionFilter>('all')

    const reload = () => {
        setBusy(true)
        loadMyMissions()
            .then((d) => { setData(d); setFailed(false) })
            .catch(() => { setFailed(true) })
            .finally(() => setBusy(false))
    }

    useEffect(() => {
        if (!userId) { setData(null); return }
        reload()
        // Atualiza ao voltar para a aba (uma missão pode ter sido cumprida em outra tela)
        const onVisible = () => { if (document.visibilityState === 'visible') reload() }
        document.addEventListener('visibilitychange', onVisible)
        return () => document.removeEventListener('visibilitychange', onVisible)
    }, [userId])

    const goBack = () => { if (typeof window !== 'undefined' && window.history.length > 1) router.back(); else router.push('/') }
    const card = { background: colors.background, border: `1px solid ${colors.border}`, boxShadow: '0 4px 14px rgba(0,0,0,0.07)' } as const

    const shown = useMemo(() => (data ? filterMissions(data.missions, filter) : []), [data, filter])
    const groups = useMemo(() => groupByTrack(shown), [shown])
    const summary = useMemo(() => (data ? summaryOf(data.missions) : null), [data])

    if (!loading && !userId) {
        return (
            <div className="space-y-3">
                <Header title="Missões" showBack onBack={goBack} />
                <div className="rounded-3xl p-8 text-center flex flex-col items-center gap-3" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                    <Trophy size={34} style={{ color: ORANGE }} />
                    <p className="text-base font-black">Entre na sua conta para ver suas missões</p>
                    <Link href="/login" className="text-xs font-black underline" style={{ color: colors.accent }}>Entrar</Link>
                </div>
            </div>
        )
    }

    return (
        <div className="pb-8 space-y-3">
            <Header title="Missões" showBack onBack={goBack} />

            {/* Resumo: concluídas e o XP que elas já deram */}
            <div className="rounded-3xl p-5" style={card}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Suas missões</p>
                {!summary ? <Shimmer className="h-10 w-44 rounded-xl mt-2" /> : (
                    <>
                        <p className="text-[34px] font-black leading-tight mt-1" style={{ color: GREEN }}>
                            {summary.done} <span className="text-base" style={{ color: colors.textSecondary }}>de {summary.total} concluídas</span>
                        </p>
                        <p className="text-xs mt-1" style={{ color: colors.textSecondary }}>
                            {summary.xp > 0 ? `${summary.xp} XP ganhos com missões neste período` : 'Cumpra uma missão e o XP entra na sua trilha.'}
                        </p>
                    </>
                )}
            </div>

            {/* Teto diário de XP repetível por trilha */}
            {data && (
                <div className="rounded-3xl p-4" style={card}>
                    <p className="text-[11px] font-black uppercase tracking-wider mb-2" style={{ color: colors.textSecondary }}>
                        XP de hoje (limite de {data.dailyCap} por trilha)
                    </p>
                    <div className="space-y-2">
                        {['consumidor', 'comerciante', 'motorista', 'prestador', 'recrutador'].map((t) => {
                            const used = data.dailyRepeatableXp[t] || 0
                            const pct = Math.min(100, Math.round((used / data.dailyCap) * 100))
                            return (
                                <div key={t}>
                                    <div className="flex justify-between text-[11px] font-bold">
                                        <span>{trackName(t)}</span>
                                        <span style={{ color: colors.textSecondary }}>{used} de {data.dailyCap} · faltam {capLeft(data, t)}</span>
                                    </div>
                                    <div className="h-1.5 rounded-full mt-1 overflow-hidden" style={{ background: colors.border }}>
                                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: ORANGE }} />
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}

            {/* Filtro */}
            <div className="flex gap-2">
                {FILTERS.map((f) => (
                    <button key={f.key} onClick={() => setFilter(f.key)} className="flex-1 h-10 rounded-full text-xs font-black active:scale-95 transition"
                        style={f.key === filter ? { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' } : { ...card, color: colors.textPrimary }}>{f.label}</button>
                ))}
            </div>

            {failed && (
                <div className="rounded-3xl p-4 flex items-center justify-between gap-3" style={card}>
                    <p className="text-xs font-semibold" style={{ color: '#dc2626' }}>Não foi possível carregar as missões agora.</p>
                    <button onClick={reload} className="h-9 px-3 rounded-full text-xs font-black" style={{ border: `1px solid ${colors.border}` }}>Tentar de novo</button>
                </div>
            )}

            {!data && !failed && (
                <div className="space-y-2">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-24 rounded-3xl" />)}</div>
            )}

            {data && groups.length === 0 && !failed && (
                <p className="text-sm text-center py-6" style={{ color: colors.textSecondary }}>
                    {filter === 'done' ? 'Nenhuma missão concluída ainda.' : 'Nenhuma missão aqui por enquanto.'}
                </p>
            )}

            {groups.map((g) => (
                <section key={g.track} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                        <p className="text-sm font-black">{g.name}</p>
                        <p className="text-[11px] font-bold" style={{ color: colors.textSecondary }}>
                            {g.items.filter((m) => statusOf(m) === 'done').length} de {g.items.length}
                        </p>
                    </div>
                    {g.items.map((m) => <MissionCard key={m.code} m={m} colors={colors} card={card} />)}
                </section>
            ))}
        </div>
    )
}

function MissionCard({ m, colors, card }: { m: Mission; colors: ThemeColors; card: React.CSSProperties }) {
    const st = statusOf(m)
    const pct = pctOf(m)
    const done = st === 'done'
    return (
        <div className="rounded-3xl p-4" style={card}>
            <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
                    style={done ? { background: GREEN, color: '#fff' } : { background: '#f9731620', color: ORANGE }}>
                    {done ? <Check size={18} /> : <Trophy size={16} />}
                </span>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[14px] font-black leading-tight">{m.title}</p>
                        <span className="text-[12px] font-black flex-shrink-0" style={{ color: done ? GREEN : ORANGE }}>+{m.xp} XP</span>
                    </div>
                    <p className="text-[12px] mt-0.5" style={{ color: colors.textSecondary }}>{m.description}</p>

                    <div className="flex items-center gap-2 mt-2 text-[10px] font-black uppercase tracking-wide" style={{ color: colors.textSecondary }}>
                        <span className="px-2 py-0.5 rounded-full" style={{ border: `1px solid ${colors.border}` }}>{difficultyName(m.difficulty)}</span>
                        <span className="px-2 py-0.5 rounded-full" style={{ border: `1px solid ${colors.border}` }}>{periodName(m.period)}</span>
                    </div>

                    <div className="mt-3">
                        <div className="flex justify-between text-[11px] font-bold">
                            <span style={{ color: colors.textSecondary }}>{m.progress} de {m.goal}</span>
                            <span style={{ color: done ? GREEN : colors.textSecondary }}>{done ? 'Concluída' : `${pct}%`}</span>
                        </div>
                        <div className="h-1.5 rounded-full mt-1 overflow-hidden" style={{ background: colors.border }}>
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: done ? GREEN : ORANGE }} />
                        </div>
                        {m.repeatable && (
                            <p className="flex items-center gap-1 text-[11px] mt-1.5" style={{ color: colors.textSecondary }}>
                                <RefreshCw size={11} /> {done ? 'Feita neste período · ' : ''}{periodReset(m.period)}
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}
