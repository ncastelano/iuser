'use client'
// Extrato da loja na v4 (/homepage/painel-loja/<slug>/extrato): tudo o que ENTROU na loja no período, no desenho do painel v4
// (pílulas, cartões cinza, ícones coloridos). A conta é a mesma da v3 (components/StoreDashboard/painel/extratoLoad).
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, CalendarDays, ClipboardList, GraduationCap, Heart, Store } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '@/v4/Esqueleto'
import { loadLancs, NOME_TIPO, type Forma, type Lanc, type Tipo } from '@/components/StoreDashboard/painel/extratoLoad'
import type { ExtratoPeriodo } from '@/components/StoreDashboard/painel/ExtratoCompleto'

const LARANJA = '#f97316'
const PERIODOS: { k: ExtratoPeriodo; t: string }[] = [
    { k: 'hoje', t: 'Hoje' }, { k: 'ontem', t: 'Ontem' }, { k: 'semana', t: '7 dias' }, { k: 'mes', t: 'Mês' },
]
const TIPO_COR: Record<Tipo, string> = { pedido: '#22c55e', balcao: LARANJA, servico: '#14b8a6', digital: '#a855f7', apoio: '#8b5cf6' }
const TIPO_IC: Record<Tipo, React.ReactNode> = {
    pedido: <ClipboardList size={16} />, balcao: <Store size={16} />, servico: <CalendarDays size={16} />, digital: <GraduationCap size={16} />, apoio: <Heart size={16} />,
}
const FORMA_COR: Record<Forma, string> = { Pix: '#22c55e', Cartão: '#3b82f6', Dinheiro: '#eab308', Outro: '#9ca3af' }
const FORMAS: Forma[] = ['Pix', 'Cartão', 'Dinheiro', 'Outro']
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const diaChave = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
function diaTitulo(d: Date) {
    const hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1)
    const sem = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][d.getDay()]
    const rot = diaChave(d) === diaChave(hoje) ? 'Hoje' : diaChave(d) === diaChave(ontem) ? 'Ontem' : sem.charAt(0).toUpperCase() + sem.slice(1)
    return `${rot} · ${d.getDate()} de ${d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}`
}

export default function ExtratoLojaV4() {
    const router = useRouter()
    const params = useParams()
    const slug = (Array.isArray(params.storeSlug) ? params.storeSlug[0] : params.storeSlug) || ''
    const { userId, loading: perfilCarregando } = useProfile()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }

    const [loja, setLoja] = useState<{ id: string; name: string } | null | undefined>(undefined)
    const [periodo, setPeriodo] = useState<ExtratoPeriodo>('semana')
    const [tipo, setTipo] = useState<Tipo | 'tudo'>('tudo')
    const [lancs, setLancs] = useState<Lanc[] | null>(null)

    useEffect(() => {
        if (perfilCarregando) return
        if (!userId) { setLoja(null); return }
        let vivo = true
        Promise.resolve(supabase.from('my_stores').select('id, name').eq('storeSlug', slug).eq('owner_id', userId).maybeSingle())
            .then(({ data }) => { if (vivo) setLoja((data as { id: string; name: string } | null) ?? null) })
            .catch(() => { if (vivo) setLoja(null) })
        return () => { vivo = false }
    }, [slug, userId, perfilCarregando])

    useEffect(() => {
        if (!loja) return
        let vivo = true
        setLancs(null)
        loadLancs(loja.id, periodo).then((l) => { if (vivo) setLancs(l) }).catch(() => { if (vivo) setLancs([]) })
        return () => { vivo = false }
    }, [loja, periodo])

    const lista = useMemo(() => (lancs || []).filter((l) => tipo === 'tudo' || l.tipo === tipo), [lancs, tipo])
    const total = lista.reduce((t, l) => t + l.valor, 0)
    const porForma = FORMAS.map((f) => ({ f, v: lista.filter((l) => l.forma === f).reduce((t, l) => t + l.valor, 0) })).filter((x) => x.f !== 'Outro' || x.v > 0)
    const grupos = useMemo(() => {
        const m = new Map<string, { dia: Date; ls: Lanc[] }>()
        lista.forEach((l) => { const k = diaChave(l.at); if (!m.has(k)) m.set(k, { dia: l.at, ls: [] }); m.get(k)!.ls.push(l) })
        return [...m.values()]
    }, [lista])
    const cartao = { background: cor.cinza }

    if (loja === undefined) {
        return (
            <FrameV4>
                <div className="flex flex-col gap-3 mt-4">
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                    <Esqueleto className="h-[120px] w-full rounded-3xl" />
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                </div>
            </FrameV4>
        )
    }
    if (!loja) {
        return (
            <FrameV4>
                <div className="mt-6 rounded-3xl p-6 text-center" style={cartao}>
                    <p className="text-sm font-bold">Esta loja não é sua</p>
                    <p className="text-xs mt-1" style={{ color: cor.sub }}>Só quem é dona da loja vê o extrato.</p>
                </div>
            </FrameV4>
        )
    }

    return (
        <FrameV4>
            {/* cabeçalho: voltar + título, no mesmo lugar em que o painel mostra a loja */}
            <div className="flex items-center gap-3 mb-3">
                <button type="button" onClick={() => router.push(`/homepage/painel-loja/${encodeURIComponent(slug)}`)} aria-label="Voltar para o painel"
                    className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}>
                    <ChevronLeft size={20} />
                </button>
                <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-black leading-tight truncate">Extrato</p>
                    <p className="text-[12px] font-semibold truncate" style={{ color: cor.sub }}>{loja.name}</p>
                </div>
            </div>

            {/* período: pílulas, como as do painel (Hoje · Semana · Mês) */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
                {PERIODOS.map((p) => (
                    <button key={p.k} type="button" onClick={() => setPeriodo(p.k)} aria-pressed={periodo === p.k}
                        className="h-8 px-3 rounded-full text-[12px] font-black flex-shrink-0 transition active:scale-95"
                        style={periodo === p.k ? { background: LARANJA, color: '#ffffff' } : { background: cor.borda, color: cor.texto }}>
                        {p.t}
                    </button>
                ))}
            </div>

            {/* total do período e a divisão por forma de pagamento */}
            <div className="rounded-3xl p-4 mt-3" style={cartao}>
                {lancs === null ? <Esqueleto className="h-[64px] w-full rounded-2xl" /> : (
                    <>
                        <p className="text-[12px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Entrou no período</p>
                        <p className="text-[30px] font-black leading-tight mt-1">{brl(total)}</p>
                        <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>{lista.length} {lista.length === 1 ? 'lançamento' : 'lançamentos'}</p>
                        {total > 0 && (
                            <>
                                <div className="flex h-2.5 rounded-full overflow-hidden mt-3" style={{ background: cor.borda }}>
                                    {porForma.map((x) => <span key={x.f} style={{ width: `${(x.v / total) * 100}%`, background: FORMA_COR[x.f] }} />)}
                                </div>
                                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
                                    {porForma.map((x) => (
                                        <span key={x.f} className="text-[11.5px] font-semibold flex items-center gap-1.5" style={{ color: cor.sub }}>
                                            <span className="w-2 h-2 rounded-full" style={{ background: FORMA_COR[x.f] }} />{x.f} · {brl(x.v)}
                                        </span>
                                    ))}
                                </div>
                            </>
                        )}
                    </>
                )}
            </div>

            {/* o que entrou: Tudo ou um tipo */}
            <div className="flex gap-1.5 overflow-x-auto mt-3 pb-1">
                {(['tudo', 'pedido', 'balcao', 'servico', 'digital', 'apoio'] as const).map((k) => (
                    <button key={k} type="button" onClick={() => setTipo(k)} aria-pressed={tipo === k}
                        className="h-8 px-3 rounded-full text-[12px] font-black flex-shrink-0 transition active:scale-95"
                        style={tipo === k ? { background: k === 'tudo' ? cor.texto : TIPO_COR[k], color: k === 'tudo' ? cor.cinza : '#ffffff' } : { background: cor.cinza, color: cor.sub }}>
                        {k === 'tudo' ? 'Tudo' : NOME_TIPO[k]}
                    </button>
                ))}
            </div>

            {/* lançamentos agrupados por dia, com o subtotal do dia */}
            {lancs === null ? (
                <div className="flex flex-col gap-2 mt-4">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-[60px] w-full rounded-2xl" />)}</div>
            ) : grupos.length === 0 ? (
                <div className="rounded-2xl p-5 text-center mt-4" style={cartao}>
                    <p className="text-[14px] font-black">Nada entrou neste período</p>
                    <p className="text-[12px] mt-0.5" style={{ color: cor.sub }}>Pedidos pagos, balcão, serviços, digitais e apoios aparecem aqui.</p>
                </div>
            ) : (
                <div className="flex flex-col gap-4 mt-4 mb-2">
                    {grupos.map((g) => {
                        const subtotal = g.ls.reduce((t, l) => t + l.valor, 0)
                        return (
                            <div key={diaChave(g.dia)}>
                                <div className="flex items-baseline justify-between px-1 mb-2">
                                    <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{diaTitulo(g.dia)}</p>
                                    <p className="text-[12px] font-black" style={{ color: cor.texto }}>{brl(subtotal)}</p>
                                </div>
                                <div className="flex flex-col gap-2">
                                    {g.ls.map((l, i) => (
                                        <div key={`${l.at.getTime()}-${i}`} className="flex items-center gap-3 rounded-2xl p-3" style={cartao}>
                                            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${TIPO_COR[l.tipo]}26`, color: TIPO_COR[l.tipo] }}>{TIPO_IC[l.tipo]}</span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[14px] font-black leading-tight truncate" style={{ color: cor.texto }}>{l.desc}</span>
                                                <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>
                                                    {l.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · {l.quem} · {l.forma}
                                                </span>
                                            </span>
                                            <span className="text-[14px] font-black flex-shrink-0" style={{ color: cor.texto }}>{brl(l.valor)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </FrameV4>
    )
}
