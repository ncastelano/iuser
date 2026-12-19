'use client'
// Missões na v4 (/homepage/missoes): o quadro de cada pessoa — quantas concluiu, o XP de hoje por trilha contra o teto e as missões
// agrupadas por trilha, com progresso e quando reinicia. Mesma leitura da v3 (modules/mission-board). Visitante vê o convite para entrar.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Check, RefreshCw, Trophy } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '@/v4/Esqueleto'
import {
    capLeft, difficultyName, filterMissions, groupByTrack, loadMyMissions, pctOf, periodName, periodReset,
    statusOf, summaryOf, trackName, type Mission, type MissionFilter, type MissionsData,
} from '@/modules/mission-board'

const LARANJA = '#f97316'
const VERDE = '#16a34a'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const FILTROS: { key: MissionFilter; label: string }[] = [
    { key: 'all', label: 'Todas' },
    { key: 'doing', label: 'Em andamento' },
    { key: 'done', label: 'Concluídas' },
]
const TRILHAS = ['consumidor', 'comerciante', 'motorista', 'prestador', 'recrutador']

export default function MissoesV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()
    const [dados, setDados] = useState<MissionsData | null>(null)
    const [falhou, setFalhou] = useState(false)
    const [filtro, setFiltro] = useState<MissionFilter>('all')

    const recarregar = () => {
        loadMyMissions()
            .then((d) => { setDados(d); setFalhou(false) })
            .catch(() => setFalhou(true))
    }

    useEffect(() => {
        if (!userId) { setDados(null); return }
        recarregar()
        // uma missão pode ter sido cumprida em outra tela: relê ao voltar para a aba
        const aoVoltar = () => { if (document.visibilityState === 'visible') recarregar() }
        document.addEventListener('visibilitychange', aoVoltar)
        return () => document.removeEventListener('visibilitychange', aoVoltar)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId])

    const visiveis = useMemo(() => (dados ? filterMissions(dados.missions, filtro) : []), [dados, filtro])
    const grupos = useMemo(() => groupByTrack(visiveis), [visiveis])
    const resumo = useMemo(() => (dados ? summaryOf(dados.missions) : null), [dados])

    const voltar = () => (window.history.length > 1 ? router.back() : router.push('/homepage'))

    if (!loading && !userId) {
        return (
            <FrameV4>
                <div className="flex items-center gap-3 mt-2 mb-3 pr-14">
                    <button type="button" onClick={voltar} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                    <p className="text-[16px] font-black">Missões</p>
                </div>
                <div className="rounded-3xl p-8 text-center flex flex-col items-center gap-3" style={{ background: cor.cinza }}>
                    <Trophy size={34} style={{ color: LARANJA }} />
                    <p className="text-[15px] font-black">Entre na sua conta para ver suas missões</p>
                    <button type="button" onClick={() => router.push('/homepage/login')} className="h-11 px-6 rounded-full text-[13px] font-black text-white" style={{ background: GRADIENT }}>Entrar</button>
                </div>
            </FrameV4>
        )
    }

    return (
        <FrameV4>
            <div className="flex items-center gap-3 mt-2 mb-3 pr-14">
                <button type="button" onClick={voltar} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                <p className="text-[16px] font-black">Missões</p>
            </div>

            {/* resumo: concluídas e o XP que elas já deram */}
            <section className="rounded-3xl p-5" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Suas missões</p>
                {!resumo ? <Esqueleto className="h-10 w-44 rounded-xl mt-2" /> : (
                    <>
                        <p className="text-[30px] font-black leading-tight mt-1" style={{ color: VERDE }}>
                            {resumo.done} <span className="text-[15px]" style={{ color: cor.sub }}>de {resumo.total} concluídas</span>
                        </p>
                        <p className="text-[12px] mt-1" style={{ color: cor.sub }}>
                            {resumo.xp > 0 ? `${resumo.xp} XP ganhos com missões neste período` : 'Cumpra uma missão e o XP entra na sua trilha.'}
                        </p>
                    </>
                )}
            </section>

            {/* teto diário de XP repetível por trilha */}
            {dados && (
                <section className="rounded-3xl p-4 mt-3" style={{ background: cor.cinza }}>
                    <p className="text-[11px] font-black uppercase tracking-wider mb-2" style={{ color: cor.sub }}>XP de hoje (limite de {dados.dailyCap} por trilha)</p>
                    <div className="flex flex-col gap-2.5">
                        {TRILHAS.map((t) => {
                            const usado = dados.dailyRepeatableXp[t] || 0
                            const pct = Math.min(100, Math.round((usado / dados.dailyCap) * 100))
                            return (
                                <div key={t}>
                                    <div className="flex justify-between text-[11.5px] font-bold">
                                        <span>{trackName(t)}</span>
                                        <span style={{ color: cor.sub }}>{usado} de {dados.dailyCap} · faltam {capLeft(dados, t)}</span>
                                    </div>
                                    <div className="h-1.5 rounded-full mt-1 overflow-hidden" style={{ background: cor.borda }}>
                                        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: LARANJA }} />
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </section>
            )}

            {/* filtro */}
            <div className="flex gap-2 mt-3">
                {FILTROS.map((f) => {
                    const on = f.key === filtro
                    return (
                        <button key={f.key} type="button" onClick={() => setFiltro(f.key)} aria-pressed={on}
                            className="flex-1 h-10 rounded-full text-[12px] font-black"
                            style={on ? { background: GRADIENT, color: '#ffffff' } : { background: cor.cinza, color: cor.texto }}>{f.label}</button>
                    )
                })}
            </div>

            {falhou && (
                <div className="rounded-3xl p-4 mt-3 flex items-center justify-between gap-3" style={{ background: cor.cinza }}>
                    <p className="text-[12px] font-semibold" style={{ color: '#dc2626' }}>Não foi possível carregar as missões agora.</p>
                    <button type="button" onClick={recarregar} className="h-9 px-3 rounded-full text-[12px] font-black" style={{ border: `1px solid ${cor.borda}`, color: cor.texto }}>Tentar de novo</button>
                </div>
            )}

            {!dados && !falhou && (
                <div className="flex flex-col gap-2 mt-3">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-24 w-full rounded-3xl" />)}</div>
            )}

            {dados && grupos.length === 0 && !falhou && (
                <p className="text-[13px] text-center py-6 font-semibold" style={{ color: cor.sub }}>
                    {filtro === 'done' ? 'Nenhuma missão concluída ainda.' : 'Nenhuma missão aqui por enquanto.'}
                </p>
            )}

            {grupos.map((g) => (
                <section key={g.track} className="mt-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between px-1">
                        <p className="text-[14px] font-black">{g.name}</p>
                        <p className="text-[11px] font-bold" style={{ color: cor.sub }}>{g.items.filter((m) => statusOf(m) === 'done').length} de {g.items.length}</p>
                    </div>
                    {g.items.map((m) => <CartaoMissao key={m.code} m={m} cor={cor} />)}
                </section>
            ))}
        </FrameV4>
    )
}

function CartaoMissao({ m, cor }: { m: Mission; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const st = statusOf(m)
    const pct = pctOf(m)
    const feita = st === 'done'
    return (
        <div className="rounded-3xl p-4" style={{ background: cor.cinza }}>
            <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
                    style={feita ? { background: VERDE, color: '#ffffff' } : { background: '#f9731620', color: LARANJA }}>
                    {feita ? <Check size={18} /> : <Trophy size={16} />}
                </span>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[14px] font-black leading-tight">{m.title}</p>
                        <span className="text-[12px] font-black flex-shrink-0" style={{ color: feita ? VERDE : LARANJA }}>+{m.xp} XP</span>
                    </div>
                    <p className="text-[12px] mt-0.5" style={{ color: cor.sub }}>{m.description}</p>
                    <div className="flex items-center gap-2 mt-2 text-[10px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>
                        <span className="px-2 py-0.5 rounded-full" style={{ border: `1px solid ${cor.borda}` }}>{difficultyName(m.difficulty)}</span>
                        <span className="px-2 py-0.5 rounded-full" style={{ border: `1px solid ${cor.borda}` }}>{periodName(m.period)}</span>
                    </div>
                    <div className="mt-3">
                        <div className="flex justify-between text-[11px] font-bold">
                            <span style={{ color: cor.sub }}>{m.progress} de {m.goal}</span>
                            <span style={{ color: feita ? VERDE : cor.sub }}>{feita ? 'Concluída' : `${pct}%`}</span>
                        </div>
                        <div className="h-1.5 rounded-full mt-1 overflow-hidden" style={{ background: cor.borda }}>
                            <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: feita ? VERDE : LARANJA }} />
                        </div>
                        {m.repeatable && (
                            <p className="flex items-center gap-1 text-[11px] mt-1.5" style={{ color: cor.sub }}>
                                <RefreshCw size={11} /> {feita ? 'Feita neste período · ' : ''}{periodReset(m.period)}
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}
