'use client'
// "Compras do perfil" da v4: quanto a pessoa gastou (hoje, na semana e por período), o gráfico dos dias,
// e as abas Compras (pedidos), Favoritas (lojas que mais compra) e Avaliações (o que ela avaliou).
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import { format, startOfDay, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, addWeeks, addMonths } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '../Esqueleto'

const LARANJA = '#f97316'
const GRADIENTE = 'linear-gradient(135deg, #f97316, #dc2626)'
const reais = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`

type Aba = 'compras' | 'favoritas' | 'avaliacoes'
type Periodo = 'week' | 'month'
interface Pedido { id: string; store_name: string; store_slug: string; created_at: string; status: string; totalPrice: number; items: { product_name: string; quantity: number }[] }
interface Loja { name: string; slug: string; orderCount: number; isOwned: boolean }
interface Avaliacao { id: string; rating: number; comment: string | null; product_name: string; product_slug: string; store_slug: string; created_at: string }

export default function ComprasPerfilV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId } = useProfile()
    const [aberto, setAberto] = useState(true)
    const [aba, setAba] = useState<Aba>('compras')
    const [periodo, setPeriodo] = useState<Periodo>('week')
    const [ancora, setAncora] = useState(() => new Date())
    const [pedidos, setPedidos] = useState<Pedido[] | null>(null)
    const [lojas, setLojas] = useState<Loja[]>([])
    const [avaliacoes, setAvaliacoes] = useState<Avaliacao[] | null>(null)
    const [dia, setDia] = useState<{ date: string; amount: number }[] | null>(null)
    const [totalPeriodo, setTotalPeriodo] = useState(0)

    // pedidos da pessoa (últimos 50) e as lojas em que mais compra
    useEffect(() => {
        if (!userId) return
        let vivo = true
        void (async () => {
            const { data: minhasLojas } = await supabase.from('stores').select('storeSlug').eq('owner_id', userId)
            const donas = new Set((minhasLojas || []).map((s: any) => s.storeSlug))
            const { data } = await supabase
                .from('orders')
                .select(`id, store_id, total_amount, delivery_fee, status, created_at, stores:store_id ( name, storeSlug ), order_items ( total_price, product_name, quantity )`)
                .eq('buyer_id', userId)
                .order('created_at', { ascending: false })
                .limit(50)
            if (!vivo) return
            const linhas = (data || []) as any[]
            setPedidos(linhas.map((o) => {
                const loja = Array.isArray(o.stores) ? o.stores[0] : o.stores
                const itens = o.order_items || []
                const subtotal = itens.reduce((soma: number, i: any) => soma + Number(i.total_price || 0), 0)
                return {
                    id: o.id,
                    store_name: loja?.name || 'Loja',
                    store_slug: loja?.storeSlug || '',
                    created_at: o.created_at,
                    status: o.status,
                    totalPrice: Number(o.total_amount || subtotal + Number(o.delivery_fee || 0)),
                    items: itens.map((i: any) => ({ product_name: i.product_name, quantity: i.quantity })),
                }
            }))
            const contagem = new Map<string, { name: string; n: number }>()
            linhas.forEach((o) => {
                const loja = Array.isArray(o.stores) ? o.stores[0] : o.stores
                if (!loja?.storeSlug) return
                const atual = contagem.get(loja.storeSlug) || { name: loja.name, n: 0 }
                contagem.set(loja.storeSlug, { name: atual.name, n: atual.n + 1 })
            })
            setLojas(Array.from(contagem.entries()).sort((a, b) => b[1].n - a[1].n).slice(0, 10)
                .map(([slug, v]) => ({ name: v.name || slug, slug, orderCount: v.n, isOwned: donas.has(slug) })))
        })()
        return () => { vivo = false }
    }, [userId])

    // avaliações de produto que a pessoa fez (últimas 10)
    useEffect(() => {
        if (!userId) return
        let vivo = true
        void (async () => {
            const { data } = await supabase
                .from('product_reviews')
                .select(`id, rating, comment, created_at, products:product_id ( name, slug, stores:store_id ( storeSlug ) )`)
                .eq('profile_id', userId)
                .order('created_at', { ascending: false })
                .limit(10)
            if (!vivo) return
            setAvaliacoes(((data || []) as any[]).map((r) => {
                const p = Array.isArray(r.products) ? r.products[0] : r.products
                const loja = Array.isArray(p?.stores) ? p?.stores[0] : p?.stores
                return { id: r.id, rating: r.rating, comment: r.comment, product_name: p?.name || 'Produto', product_slug: p?.slug || '', store_slug: loja?.storeSlug || '', created_at: r.created_at }
            }))
        })()
        return () => { vivo = false }
    }, [userId])

    // gráfico: gasto de cada dia do período escolhido (só pedidos pagos)
    const carregarPeriodo = useCallback(async () => {
        if (!userId) return
        const inicio = periodo === 'week' ? startOfWeek(ancora, { weekStartsOn: 0 }) : startOfMonth(ancora)
        const fim = periodo === 'week' ? endOfWeek(ancora, { weekStartsOn: 0 }) : endOfMonth(ancora)
        const { data } = await supabase
            .from('orders')
            .select('created_at, total_amount')
            .eq('buyer_id', userId)
            .eq('status', 'paid')
            .gte('created_at', inicio.toISOString())
            .lte('created_at', fim.toISOString())
        const porDia = new Map<string, number>()
        let total = 0
        ;(data || []).forEach((o: any) => {
            const chave = format(new Date(o.created_at), 'yyyy-MM-dd')
            const valor = Number(o.total_amount) || 0
            porDia.set(chave, (porDia.get(chave) || 0) + valor)
            total += valor
        })
        setDia(eachDayOfInterval({ start: inicio, end: fim }).map((d) => ({ date: format(d, 'dd/MM'), amount: porDia.get(format(d, 'yyyy-MM-dd')) || 0 })))
        setTotalPeriodo(total)
    }, [userId, periodo, ancora])

    useEffect(() => { void carregarPeriodo() }, [carregarPeriodo])

    const pagos = (pedidos || []).filter((p) => p.status === 'paid')
    const hojeInicio = startOfDay(new Date()).getTime()
    const semanaInicio = startOfWeek(new Date(), { weekStartsOn: 0 }).getTime()
    const gastoHoje = pagos.filter((p) => new Date(p.created_at).getTime() >= hojeInicio).reduce((s, p) => s + p.totalPrice, 0)
    const gastoSemana = pagos.filter((p) => new Date(p.created_at).getTime() >= semanaInicio).reduce((s, p) => s + p.totalPrice, 0)
    const max = Math.max(1, ...(dia || []).map((d) => d.amount))
    const rotulo = periodo === 'week'
        ? `Semana de ${format(startOfWeek(ancora, { weekStartsOn: 0 }), 'dd/MM')} a ${format(endOfWeek(ancora, { weekStartsOn: 0 }), 'dd/MM')}`
        : format(ancora, 'MMMM/yyyy', { locale: ptBR })
    const andar = (sentido: 1 | -1) => setAncora((d) => (periodo === 'week' ? addWeeks(d, sentido) : addMonths(d, sentido)))

    const estiloAba = (ativa: boolean) => ({ background: ativa ? GRADIENTE : cor.borda, color: ativa ? '#ffffff' : cor.sub })

    return (
        <div className="rounded-3xl overflow-hidden" style={{ background: cor.cinza }}>
            <button onClick={() => setAberto((v) => !v)} className="w-full p-4 flex items-center justify-between gap-3 text-left">
                <div className="min-w-0">
                    <p className="text-[15px] font-black" style={{ color: cor.texto }}>Compras do perfil</p>
                    {!aberto && (
                        <p className="text-[12px] mt-0.5" style={{ color: cor.sub }}>
                            Hoje <b style={{ color: LARANJA }}>{reais(gastoHoje)}</b> · Esta semana <b style={{ color: '#10b981' }}>{reais(gastoSemana)}</b>
                        </p>
                    )}
                </div>
                {aberto ? <ChevronUp size={18} style={{ color: cor.sub }} /> : <ChevronDown size={18} style={{ color: cor.sub }} />}
            </button>

            {aberto && (
                <div className="px-4 pb-5 flex flex-col gap-5" style={{ borderTop: `1px solid ${cor.borda}` }}>
                    <div className="pt-4 flex items-center justify-between">
                        <div>
                            <p className="text-[11px]" style={{ color: cor.sub }}>Gastos hoje</p>
                            <p className="text-[20px] font-black" style={{ color: LARANJA }}>{reais(gastoHoje)}</p>
                        </div>
                        <div className="text-right">
                            <p className="text-[11px]" style={{ color: cor.sub }}>{periodo === 'week' ? 'Esta semana' : 'Este mês'}</p>
                            <p className="text-[15px] font-black" style={{ color: '#10b981' }}>{reais(totalPeriodo)}</p>
                        </div>
                    </div>

                    {/* gráfico dos dias */}
                    <div>
                        <div className="flex items-center justify-between mb-3 gap-2">
                            <div className="flex gap-1 rounded-full p-0.5" style={{ background: cor.borda }}>
                                {(['week', 'month'] as Periodo[]).map((p) => (
                                    <button key={p} onClick={() => { setPeriodo(p); setAncora(new Date()) }} className="px-3 py-1 rounded-full text-[11px] font-black" style={estiloAba(periodo === p)}>
                                        {p === 'week' ? 'Semana' : 'Mês'}
                                    </button>
                                ))}
                            </div>
                            <div className="flex items-center gap-1">
                                <button onClick={() => andar(-1)} aria-label="Período anterior" className="w-7 h-7 rounded-full flex items-center justify-center" style={{ color: cor.sub }}><ChevronLeft size={14} /></button>
                                <span className="text-[10px] font-bold px-1 text-center" style={{ color: cor.sub }}>{rotulo}</span>
                                <button onClick={() => andar(1)} aria-label="Próximo período" className="w-7 h-7 rounded-full flex items-center justify-center" style={{ color: cor.sub }}><ChevronRight size={14} /></button>
                            </div>
                        </div>
                        {dia === null ? (
                            <Esqueleto className="h-20 w-full rounded-2xl" />
                        ) : totalPeriodo === 0 ? (
                            <p className="text-[12px] text-center py-6" style={{ color: cor.sub }}>Nenhum gasto neste período</p>
                        ) : (
                            <div className="flex items-end gap-1.5 h-24">
                                {dia.map((d, i) => (
                                    <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
                                        {d.amount > 0 && <span className="text-[9px] font-bold mb-0.5" style={{ color: LARANJA }}>R${d.amount.toFixed(0)}</span>}
                                        <div className="w-full" style={{ height: `${Math.max((d.amount / max) * 100, d.amount > 0 ? 6 : 2)}%`, background: d.amount > 0 ? GRADIENTE : cor.borda, borderRadius: '4px 4px 0 0' }} />
                                        <span className="text-[8px] mt-0.5" style={{ color: cor.sub }}>{d.date}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* abas */}
                    <div className="flex gap-1.5">
                        {([['compras', 'Compras'], ['favoritas', 'Favoritas'], ['avaliacoes', 'Avaliações']] as [Aba, string][]).map(([k, t]) => (
                            <button key={k} onClick={() => setAba(k)} className="flex-1 py-2 rounded-full text-[12px] font-black" style={estiloAba(aba === k)}>{t}</button>
                        ))}
                    </div>

                    {aba === 'compras' && (
                        pedidos === null ? <Esqueleto className="h-24 w-full rounded-2xl" /> :
                        pedidos.length === 0 ? <p className="text-[12px] text-center py-6" style={{ color: cor.sub }}>Você ainda não fez compras</p> : (
                            <ul className="flex flex-col gap-2">
                                {pedidos.slice(0, 20).map((p) => (
                                    <li key={p.id}>
                                        <button onClick={() => router.push('/homepage/itens?aba=historico')} className="w-full text-left rounded-2xl p-3" style={{ background: cor.borda }}>
                                            <span className="flex items-center justify-between gap-2">
                                                <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{p.store_name}</span>
                                                <span className="text-[13px] font-black" style={{ color: cor.texto }}>{reais(p.totalPrice)}</span>
                                            </span>
                                            <span className="block text-[11px] mt-0.5" style={{ color: cor.sub }}>
                                                {format(new Date(p.created_at), "dd/MM/yyyy 'às' HH:mm")} · {p.status === 'paid' ? 'Pago' : p.status === 'rejected' ? 'Recusado' : 'Em andamento'}
                                            </span>
                                            {p.items.length > 0 && <span className="block text-[11px] mt-1 truncate" style={{ color: cor.sub }}>{p.items.map((i) => `${i.quantity}× ${i.product_name}`).join(', ')}</span>}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )
                    )}

                    {aba === 'favoritas' && (
                        lojas.length === 0 ? <p className="text-[12px] text-center py-6" style={{ color: cor.sub }}>Compre em uma loja para ela aparecer aqui</p> : (
                            <ul className="flex flex-col gap-2">
                                {lojas.map((l) => (
                                    <li key={l.slug}>
                                        <button onClick={() => router.push(`/${l.slug}`)} className="w-full text-left rounded-2xl p-3" style={{ background: cor.borda }}>
                                            <span className="block text-[13px] font-black truncate" style={{ color: cor.texto }}>{l.name}</span>
                                            <span className="block text-[11px]" style={{ color: cor.sub }}>{l.orderCount} {l.orderCount === 1 ? 'compra' : 'compras'}{l.isOwned ? ' · sua loja' : ''}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )
                    )}

                    {aba === 'avaliacoes' && (
                        avaliacoes === null ? <Esqueleto className="h-24 w-full rounded-2xl" /> :
                        avaliacoes.length === 0 ? <p className="text-[12px] text-center py-6" style={{ color: cor.sub }}>Você ainda não avaliou nenhum produto</p> : (
                            <ul className="flex flex-col gap-2">
                                {avaliacoes.map((r) => (
                                    <li key={r.id}>
                                        <button onClick={() => r.store_slug && r.product_slug && router.push(`/${r.store_slug}/${r.product_slug}`)} className="w-full text-left rounded-2xl p-3" style={{ background: cor.borda }}>
                                            <span className="flex items-center justify-between gap-2">
                                                <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{r.product_name}</span>
                                                <span className="text-[12px] font-black" style={{ color: '#eab308' }}>{'★'.repeat(r.rating)}</span>
                                            </span>
                                            {r.comment && <span className="block text-[12px] mt-1" style={{ color: cor.texto }}>{r.comment}</span>}
                                            <span className="block text-[11px] mt-1" style={{ color: cor.sub }}>{format(new Date(r.created_at), 'dd/MM/yyyy')}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )
                    )}
                </div>
            )}
        </div>
    )
}
