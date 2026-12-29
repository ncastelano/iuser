'use client'
// Ganhos na v4 (/homepage/ganhos). Mesma fonte da v3 (modules/earnings): quanto o motorista fez hoje, na semana e no mês, corridas e
// entregas de loja separadas, e as últimas concluídas. Só leitura. Só o desenho muda.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Bike, Car, ChevronLeft, ChevronRight, Clock, TrendingUp, Wallet } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { brlFromCents, loadMonthEarnings, recentCompleted, rideCents, rideMoment, summarize, type EarningPeriod, type EarningRow } from '@/modules/earnings'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const PERIODOS: { key: EarningPeriod; label: string; titulo: string; vazio: string }[] = [
    { key: 'day', label: 'Hoje', titulo: 'Ganhos de hoje', vazio: 'hoje' },
    { key: 'week', label: 'Semana', titulo: 'Ganhos da semana', vazio: 'nesta semana' },
    { key: 'month', label: 'Mês', titulo: 'Ganhos do mês', vazio: 'neste mês' },
]

export default function GanhosV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading: carregandoPerfil } = useProfile()
    const [linhas, setLinhas] = useState<EarningRow[] | null>(null)
    const [falhou, setFalhou] = useState(false)
    const [periodo, setPeriodo] = useState<EarningPeriod>('day')

    useEffect(() => {
        if (!userId) { setLinhas(null); return }
        let vivo = true
        loadMonthEarnings(userId)
            .then((r) => { if (vivo) setLinhas(r) })
            .catch(() => { if (vivo) { setFalhou(true); setLinhas([]) } })
        return () => { vivo = false }
    }, [userId])

    const resumo = useMemo(() => (linhas ? summarize(linhas) : null), [linhas])
    const recentes = useMemo(() => (linhas ? recentCompleted(linhas, 10) : []), [linhas])
    const atual = PERIODOS.find((p) => p.key === periodo)!
    const bloco = resumo?.[periodo]

    const voltar = () => {
        if (typeof window !== 'undefined' && window.history.length > 1) router.back()
        else router.push('/homepage')
    }

    const topo = (
        <div className="flex items-center gap-3 pt-2">
            <button type="button" onClick={voltar} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                <ChevronLeft size={20} />
            </button>
            <p className="text-[18px] font-black">Ganhos</p>
        </div>
    )

    if (!carregandoPerfil && !userId) {
        return (
            <div className="flex flex-col gap-4 pb-6">
                {topo}
                <div className="rounded-3xl p-6 text-center flex flex-col items-center gap-3" style={{ background: cor.cinza }}>
                    <Wallet size={32} style={{ color: LARANJA }} />
                    <p className="text-[14px] font-black">Entre na sua conta para ver seus ganhos</p>
                    <button type="button" onClick={() => router.push('/login?redirect=/homepage/ganhos')} className="h-11 px-6 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Entrar</button>
                </div>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-4 pb-6">
            {topo}

            <div className="flex gap-2">
                {PERIODOS.map((p) => {
                    const ativo = p.key === periodo
                    return (
                        <button key={p.key} type="button" onClick={() => setPeriodo(p.key)} className="flex-1 h-10 rounded-full text-[13px] font-black transition active:scale-95"
                            style={ativo ? { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' } : { background: cor.cinza, color: cor.texto }}>
                            {p.label}
                        </button>
                    )
                })}
            </div>

            <section className="rounded-3xl p-5 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{atual.titulo}</p>
                {linhas === null ? (
                    <Esqueleto className="h-10 w-40 rounded-xl" />
                ) : (
                    <p className="text-[34px] font-black leading-tight" style={{ color: '#16a34a' }}>{brlFromCents(bloco?.cents || 0)}</p>
                )}
                <div className="flex gap-2 flex-wrap">
                    <span className="flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] font-black" style={{ border: `1px solid ${cor.borda}`, color: cor.texto }}>
                        <Car size={14} style={{ color: LARANJA }} /> {bloco?.rides || 0} corridas
                    </span>
                    <span className="flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] font-black" style={{ border: `1px solid ${cor.borda}`, color: cor.texto }}>
                        <Bike size={14} style={{ color: LARANJA }} /> {bloco?.deliveries || 0} entregas
                    </span>
                </div>
                {falhou && <p className="text-[12px] font-semibold" style={{ color: '#dc2626' }}>Não foi possível carregar agora. Tente de novo em instantes.</p>}
                {linhas !== null && !falhou && (bloco?.count || 0) === 0 && (
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Nada concluído {atual.vazio} ainda.</p>
                )}
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-1" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider mb-1" style={{ color: cor.sub }}>Últimas concluídas</p>
                {linhas === null ? (
                    <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-11 rounded-2xl" />)}</div>
                ) : recentes.length === 0 ? (
                    <p className="text-[12.5px] font-semibold" style={{ color: cor.sub }}>Quando você concluir uma corrida ou entrega, ela aparece aqui.</p>
                ) : (
                    recentes.map((r, i) => {
                        const quando = rideMoment(r)!
                        const entrega = !!r.order_id
                        return (
                            <div key={i} className="flex items-center gap-3 py-2.5" style={{ borderTop: i ? `1px solid ${cor.borda}` : undefined }}>
                                <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#f9731620', color: LARANJA }}>
                                    {entrega ? <Bike size={16} /> : <Car size={16} />}
                                </span>
                                <span className="flex-1 min-w-0">
                                    <span className="block text-[13px] font-black" style={{ color: cor.texto }}>{entrega ? 'Entrega de loja' : 'Corrida'}</span>
                                    <span className="flex items-center gap-1 text-[11px] font-semibold" style={{ color: cor.sub }}>
                                        <Clock size={11} /> {quando.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
                                    </span>
                                </span>
                                <span className="text-[13px] font-black" style={{ color: '#16a34a' }}>{brlFromCents(rideCents(r))}</span>
                            </div>
                        )
                    })
                )}
            </section>

            <section className="rounded-3xl overflow-hidden" style={{ background: cor.cinza }}>
                {[
                    { icone: <TrendingUp size={16} />, titulo: 'Meu ganho mínimo por hora', desc: 'Defina quanto vale o seu tempo e receba o aviso', para: '/canal-do-motorista?aba=plano' },
                    { icone: <Car size={16} />, titulo: 'Veículo e tarifa', desc: 'Sua tarifa própria e os dados do veículo', para: '/canal-do-motorista?aba=veiculo' },
                ].map((l, i) => (
                    <button key={l.para} type="button" onClick={() => router.push(l.para)} className="w-full flex items-center gap-3 p-3.5 text-left active:opacity-70" style={{ borderTop: i ? `1px solid ${cor.borda}` : undefined }}>
                        <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#f9731620', color: LARANJA }}>{l.icone}</span>
                        <span className="flex-1 min-w-0">
                            <span className="block text-[13px] font-black" style={{ color: cor.texto }}>{l.titulo}</span>
                            <span className="block text-[11px] font-semibold" style={{ color: cor.sub }}>{l.desc}</span>
                        </span>
                        <ChevronRight size={16} style={{ color: cor.sub }} />
                    </button>
                ))}
            </section>
        </div>
    )
}
