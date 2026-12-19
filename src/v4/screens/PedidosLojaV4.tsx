'use client'
// Pedidos de UMA loja (dono) na v4 (/homepage/painel-loja/<storeSlug>/pedidos). Reformulada a partir da lista da v3 (StoreOrders variant="page"):
// as mesmas situações (Novos, Em preparo, Prontos, Finalizados), a ação rápida de cada pedido (Aceitar, Pronto, Finalizar) e a recusa.
// A atualização de status é a mesma da v3: muda `orders.status` pelo checkout (o banco confere as transições).
// Ao mudar de situação, a lista troca de aba com um deslocamento e o cartão que acabou de mudar ganha o efeito de herói (brilho e
// leve aumento) enquanto se desloca para a nova situação; depois volta a ser um cartão normal.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { ArrowLeft, ChevronRight, Clock, Truck, Store as StoreIcon } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { callAdminApi } from '@/lib/callAdminApi'
import { releaseOrder } from '@/modules/digital'
import { fetchStoreOrderPayments, confirmOrderPayment, type StoreOrderPayment } from '@/modules/order-payment'
import { Esqueleto } from '../Esqueleto'
import FrameV4 from './FrameV4'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

type Aba = 'novos' | 'preparo' | 'prontos' | 'finalizados'
const ABAS: { k: Aba; rotulo: string; status: string[]; cor: string }[] = [
    { k: 'novos', rotulo: 'Novos', status: ['pending'], cor: '#22c55e' },
    { k: 'preparo', rotulo: 'Em preparo', status: ['preparing'], cor: '#eab308' },
    { k: 'prontos', rotulo: 'Prontos', status: ['ready'], cor: '#a855f7' },
    { k: 'finalizados', rotulo: 'Finalizados', status: ['paid', 'completed'], cor: '#3b82f6' },
]
const ORDEM_ABAS = ABAS.map((a) => a.k)

interface Pedido {
    id: string; checkout_id: string; buyer_name: string | null; buyer_profile_slug: string | null
    total_amount: number | string; delivery_fee: number | string | null; delivery_option: string | null
    payment_method: string | null; status: string; created_at: string
    delivery_address: string | null
    /** só produto digital: não tem preparo nem entrega; a loja confirma o pagamento e libera o acesso (mesma regra da v3) */
    is_digital: boolean
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
// entrega = tem endereço de entrega (a v3 trata "Retirada no local" como retirada)
const ehEntrega = (p: Pedido) => !!p.delivery_address && p.delivery_address !== 'Retirada no local'
const FORMA: Record<string, string> = { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro', combinar: 'Combinar' }

export default function PedidosLojaV4() {
    const router = useRouter()
    const params = useParams()
    const storeSlug = (Array.isArray(params.storeSlug) ? params.storeSlug[0] : params.storeSlug) || ''
    const tema = useTheme((s) => s.current)
    const claro = tema !== 'escuro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()

    const [loja, setLoja] = useState<{ id: string; name: string; iuserDelivery: boolean } | null | undefined>(undefined)
    const [pedidos, setPedidos] = useState<Pedido[] | null>(null)
    const [pagamentos, setPagamentos] = useState<Map<string, StoreOrderPayment>>(new Map())
    const [aba, setAba] = useState<Aba>('novos')
    const [ocupado, setOcupado] = useState<string | null>(null)
    const [limite, setLimite] = useState(20)
    // a troca de situação: direção do deslocamento (1 = para a direita, -1 = para a esquerda), contador para reiniciar a animação,
    // e o pedido que acabou de mudar (efeito de herói só durante o deslocamento)
    const [troca, setTroca] = useState<{ dir: number; n: number; destaque: string | null }>({ dir: 1, n: 0, destaque: null })

    // a loja: só a que é da pessoa (view my_stores, a mesma da v3)
    useEffect(() => {
        if (loading) return
        if (!userId) { setLoja(null); return }
        supabase.from('my_stores').select('id, name, iuser_delivery_enabled').eq('storeSlug', storeSlug).eq('owner_id', userId).maybeSingle()
            .then(({ data }) => setLoja(data ? { id: data.id, name: data.name, iuserDelivery: !!data.iuser_delivery_enabled } : null))
    }, [userId, loading, storeSlug])

    const carregar = useCallback(async () => {
        if (!loja) return
        const { data, error } = await supabase.from('orders')
            .select('id, checkout_id, buyer_name, buyer_profile_slug, total_amount, delivery_fee, delivery_option, delivery_address, payment_method, status, created_at, order_items(product_id)')
            .eq('store_id', loja.id).in('status', ['pending', 'preparing', 'ready', 'paid', 'completed'])
            .order('created_at', { ascending: false }).limit(300)
        if (error) { setPedidos((atual) => atual ?? []); return }
        // produto digital: os itens do pedido são todos de produtos do tipo digital (mesma conta da v3)
        const rows = (data as any[]) || []
        const ids = [...new Set(rows.flatMap((o) => (o.order_items || []).map((i: any) => i.product_id).filter(Boolean)))] as string[]
        const digitais = new Set<string>()
        if (ids.length > 0) {
            const { data: tipos } = await supabase.from('products').select('id').eq('type', 'digital').in('id', ids)
            ;(tipos || []).forEach((t: any) => digitais.add(t.id))
        }
        setPedidos(rows.map((o) => ({ ...o, is_digital: (o.order_items || []).length > 0 && (o.order_items || []).every((i: any) => digitais.has(i.product_id)) })) as Pedido[])
        // pagamentos antecipados (Pix / cartão): a loja confirma o recebimento
        fetchStoreOrderPayments(loja.id).then(setPagamentos).catch(() => { })
    }, [loja])

    useEffect(() => {
        if (!loja) return
        carregar()
        const id = setInterval(() => { if (document.visibilityState === 'visible') carregar() }, 20000)
        return () => clearInterval(id)
    }, [loja, carregar])

    const contagem = useMemo(() => {
        const c: Record<Aba, number> = { novos: 0, preparo: 0, prontos: 0, finalizados: 0 }
        ;(pedidos || []).forEach((p) => { const a = ABAS.find((x) => x.status.includes(p.status)); if (a) c[a.k]++ })
        return c
    }, [pedidos])

    // os pedidos da aba aberta; o que acabou de chegar nela vai para o topo enquanto o efeito de herói dura
    const daAba = useMemo(() => {
        const st = ABAS.find((x) => x.k === aba)?.status || []
        const lista = (pedidos || []).filter((p) => st.includes(p.status))
        const d = troca.destaque
        return d ? [...lista.filter((p) => p.id === d), ...lista.filter((p) => p.id !== d)] : lista
    }, [pedidos, aba, troca.destaque])

    // a câmera acompanha o pedido que mudou: a cada troca de situação a tela rola para deixá-lo no centro, para não perdê-lo de vista
    useEffect(() => {
        if (!troca.destaque) return
        const el = document.querySelector<HTMLElement>('[data-heroi="true"]')
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, [troca.n, troca.destaque])

    // muda o status do pedido (mesma regra da v3: pelo checkout; o banco confere a transição)
    const mudar = async (p: Pedido, novo: string, msgOk: string) => {
        setOcupado(p.id)
        const { error } = await supabase.from('orders').update({ status: novo }).eq('checkout_id', p.checkout_id)
        setOcupado(null)
        if (error) { toast.error('Não foi possível atualizar: ' + error.message); return }
        toast.success(msgOk)
        // o cliente é avisado (push), como na v3
        supabase.auth.getSession().then(({ data: { session } }) => {
            if (!session) return
            fetch('/api/push/send-order-status-update', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
                body: JSON.stringify({ checkoutId: p.checkout_id, status: novo }),
            }).catch(() => { })
        })
        // entregador iUser: ao preparar um pedido com entrega, avisa os motoristas da região (mesmo pedido da v3)
        if (novo === 'preparing' && loja?.iuserDelivery && p.delivery_address) {
            callAdminApi('/api/store-orders/dispatch-driver', { orderId: p.id }).catch(() => { })
        }
        // os números das abas atualizam na hora; se o pedido foi para outra situação, a lista troca para ela
        const de = ABAS.find((x) => x.status.includes(p.status))?.k
        const destino = ABAS.find((x) => x.status.includes(novo))?.k
        setPedidos((l) => (l || []).map((x) => (x.id === p.id ? { ...x, status: novo } : x)))
        if (destino && de && destino !== de) {
            const dir = ORDEM_ABAS.indexOf(destino) > ORDEM_ABAS.indexOf(de) ? 1 : -1
            setAba(destino)
            setLimite(20)
            setTroca((t) => ({ dir, n: t.n + 1, destaque: p.id }))
            // o herói dura o deslocamento; depois o cartão vira um cartão normal
            setTimeout(() => setTroca((t) => (t.destaque === p.id ? { ...t, destaque: null } : t)), 2200)
        }
        carregar()
    }

    // Recebi o Pix / cartão antes de preparar (a v3 pede a confirmação na própria linha do pedido)
    const recebido = async (p: Pedido) => {
        const pp = pagamentos.get(p.id)
        const como = pp?.method === 'link_cartao' ? 'o pagamento do cartão' : 'o Pix'
        if (!window.confirm(`Confirmar que ${como} caiu na sua conta?${pp?.status === 'reported' ? '' : ' (O cliente ainda não avisou que pagou.)'}`)) return
        setOcupado(p.id)
        try { await confirmOrderPayment(p.id, true); toast.success('Pagamento confirmado', { description: 'Agora é só marcar "Pronto" quando terminar.' }); carregar() }
        catch (e: any) { toast.error(e?.message || 'Não deu para confirmar') }
        finally { setOcupado(null) }
    }

    // produto digital: a loja libera o acesso (mesma função da v3)
    const liberar = async (p: Pedido) => {
        setOcupado(p.id)
        try { await releaseOrder(p.id); toast.success('Acesso liberado! O cliente já pode abrir o conteúdo.'); carregar() }
        catch (e: any) { toast.error(e?.message || 'Não foi possível liberar') }
        finally { setOcupado(null) }
    }

    const acao = (p: Pedido): { texto: string; ir: () => void; perigo?: () => void } | null => {
        if (p.is_digital && p.status !== 'paid' && p.status !== 'rejected') return { texto: 'Liberar acesso', ir: () => liberar(p) }
        if (p.status === 'pending') return { texto: 'Aceitar', ir: () => mudar(p, 'preparing', 'Pedido aceito. Bom preparo!'), perigo: () => { if (window.confirm('Recusar este pedido?')) mudar(p, 'rejected', 'Pedido recusado') } }
        if (p.status === 'preparing') return { texto: 'Pronto', ir: () => mudar(p, 'ready', 'Pedido marcado como pronto') }
        if (p.status === 'ready' && !ehEntrega(p)) return { texto: 'Finalizar', ir: () => mudar(p, 'paid', 'Pedido entregue ao cliente') }
        return null
    }

    const aguardaEntregador = (p: Pedido) => p.status === 'ready' && ehEntrega(p)
    const cartao = { background: cor.cinza }
    const abaAtual = ABAS.find((x) => x.k === aba)!

    return (
        <FrameV4>
            {/* cabeçalho: voltar para o painel da loja */}
            <div className="flex items-center gap-3 mb-4">
                <button onClick={() => router.push(`/homepage/painel-loja/${storeSlug}`)} aria-label="Voltar ao painel da loja"
                    className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}>
                    <ArrowLeft size={18} />
                </button>
                <div className="min-w-0">
                    <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{loja?.name || 'Pedidos'}</p>
                    <h1 className="text-[20px] font-black leading-tight" style={{ color: cor.texto }}>Pedidos da loja</h1>
                </div>
            </div>

            {loja === null ? (
                <div className="rounded-3xl p-6 text-center" style={cartao}>
                    <p className="text-sm font-bold">Esta loja não foi encontrada na sua conta.</p>
                </div>
            ) : loja === undefined || pedidos === null ? (
                <div className="flex flex-col gap-3"><Esqueleto className="h-[44px] w-full rounded-full" /><Esqueleto className="h-[92px] w-full rounded-2xl" /><Esqueleto className="h-[92px] w-full rounded-2xl" /></div>
            ) : (
                <>
                    <style>{`
                        @keyframes v4-pulso { 0% { transform: scale(1.45) } 100% { transform: scale(1) } }
                        .v4-pulso { animation: v4-pulso .45s cubic-bezier(.2,.8,.2,1) }
                        /* o cartão que mudou fica no lugar: só ganha um brilho (sem sumir nem mudar de opacidade) */
                        @keyframes v4-brilho { 0% { box-shadow: 0 0 16px 2px rgba(249,115,22,.32) } 100% { box-shadow: 0 0 0 0 rgba(249,115,22,0) } }
                        .v4-heroi { animation: v4-brilho 1.4s ease-out both }
                        @media (prefers-reduced-motion: reduce) { .v4-troca, .v4-heroi, .v4-pulso { animation: none } }
                    `}</style>

                    {/* abas com a contagem de cada situação */}
                    <div className="flex gap-2 overflow-x-auto pb-3 mb-2" style={{ scrollbarWidth: 'none' }} role="tablist" aria-label="Situação dos pedidos">
                        {ABAS.map((a) => {
                            const on = aba === a.k
                            return (
                                <button key={a.k} role="tab" aria-selected={on} onClick={() => { setAba(a.k); setLimite(20) }}
                                    className="h-10 px-4 rounded-full text-[13px] font-black flex items-center gap-2 flex-shrink-0 transition active:scale-[0.97]"
                                    style={on ? { background: LARANJA, color: '#ffffff' } : { background: cor.cinza, color: cor.texto, border: `1px solid ${cor.borda}` }}>
                                    {a.rotulo}
                                    <span key={contagem[a.k]} className="v4-pulso min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-black flex items-center justify-center" style={{ background: on ? 'rgba(255,255,255,0.25)' : `${a.cor}26`, color: on ? '#ffffff' : a.cor }}>{contagem[a.k]}</span>
                                </button>
                            )
                        })}
                    </div>

                    {/* a lista da aba: ao trocar de situação, ela desliza para a nova */}
                    <div>
                        {daAba.length === 0 ? (
                            <div className="rounded-3xl p-6 text-center" style={cartao}>
                                <p className="text-[14px] font-black" style={{ color: cor.texto }}>Nenhum pedido em {abaAtual.rotulo.toLowerCase()}</p>
                                <p className="text-[12px] mt-1" style={{ color: cor.sub }}>Quando chegar, o pedido aparece aqui.</p>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2.5">
                                {daAba.slice(0, limite).map((p) => {
                                    const a = acao(p)
                                    const entrega = ehEntrega(p)
                                    const heroi = troca.destaque === p.id
                                    return (
                                        <div key={p.id} data-heroi={heroi ? 'true' : undefined} className={`rounded-2xl p-3.5 ${heroi ? 'v4-heroi' : ''}`} style={{ ...cartao, borderLeft: `4px solid ${abaAtual.cor}`, transition: 'border-color .4s ease, background-color .4s ease' }}>
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="text-[15px] font-black truncate" style={{ color: cor.texto }}>
                                                        {p.buyer_profile_slug ? `@${p.buyer_profile_slug}` : p.buyer_name || 'Cliente'}
                                                    </p>
                                                    <p className="text-[12px] font-semibold mt-0.5 flex items-center gap-1.5" style={{ color: cor.sub }}>
                                                        <Clock size={12} /> {hora(p.created_at)} · {FORMA[p.payment_method || ''] || 'Pagamento a combinar'}
                                                    </p>
                                                </div>
                                                <p className="text-[16px] font-black flex-shrink-0" style={{ color: LARANJA }}>{brl(Number(p.total_amount || 0))}</p>
                                            </div>

                                            {/* como o pedido sai: entrega ou retirada, e a espera do entregador */}
                                            <p className="mt-2 text-[12px] font-bold flex items-center gap-1.5" style={{ color: aguardaEntregador(p) ? '#eab308' : cor.sub }}>
                                                {entrega ? <Truck size={13} /> : <StoreIcon size={13} />}
                                                {entrega
                                                    ? (aguardaEntregador(p) ? 'Pronto · aguardando o entregador' : 'Entrega')
                                                    : 'Retirada na loja'}
                                            </p>

                                            {(a || p.buyer_profile_slug) && (
                                                <div className="mt-3 flex gap-2">
                                                    {a && (
                                                        <button onClick={a.ir} disabled={ocupado === p.id}
                                                            className="h-10 flex-1 rounded-full text-[13px] font-black text-white transition active:scale-[0.98] disabled:opacity-60" style={{ background: GRADIENT }}>
                                                            {ocupado === p.id ? 'Atualizando…' : a.texto}
                                                        </button>
                                                    )}
                                                    {p.status === 'preparing' && pagamentos.get(p.id) && ['pix', 'link_cartao'].includes(pagamentos.get(p.id)!.method) && pagamentos.get(p.id)!.status !== 'confirmed' && (
                                                        <button onClick={() => recebido(p)} disabled={ocupado === p.id}
                                                            className="h-10 px-4 rounded-full text-[13px] font-black text-white disabled:opacity-60" style={{ background: '#16a34a' }}>
                                                            {pagamentos.get(p.id)!.method === 'link_cartao' ? 'Recebi o cartão' : 'Recebi o Pix'}
                                                        </button>
                                                    )}
                                                    {a?.perigo && (
                                                        <button onClick={a.perigo} disabled={ocupado === p.id}
                                                            className="h-10 px-4 rounded-full text-[13px] font-black" style={{ background: '#ef444426', color: '#ef4444' }}>Recusar</button>
                                                    )}
                                                    {p.buyer_profile_slug && (
                                                        <button onClick={() => router.push(`/${p.buyer_profile_slug}`)} className="h-10 px-4 rounded-full text-[13px] font-black flex items-center gap-1" style={{ background: cor.borda, color: cor.texto }}>
                                                            Ver <ChevronRight size={14} />
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )
                                })}
                                {daAba.length > limite && (
                                    <button onClick={() => setLimite((l) => l + 20)} className="h-11 rounded-full text-[13px] font-black" style={{ background: cor.cinza, color: cor.texto, border: `1px solid ${cor.borda}` }}>
                                        Mostrar mais {daAba.length - limite}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                </>
            )}
        </FrameV4>
    )
}
