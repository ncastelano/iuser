'use client'
// ITENS da v4 (/homepage/itens?aba=itens): tudo o que a pessoa já tem — produtos comprados, digitais e serviços agendados.
// Cópia do ItensScreen da v3 com o desenho da v4 (pílulas laranja #f97316, cartões de superfície do tema). Regras vêm de modules/items.
// O Histórico dos pedidos NÃO fica aqui: é a outra aba da página (ItensPageV4).

import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ShoppingBag, CalendarCheck, PlayCircle, ChevronRight, RotateCcw } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import BibliotecaDigitalV4 from './BibliotecaDigitalV4'
import { ITEMS_VIEWS, loadMyServices, loadOwnedProducts, repeatOrder, type ItemsView, type MyService, type OwnedProductCard } from '@/modules/items'
import { usePageLoadBar } from '@/hooks/usePageLoadBar'

const ORANGE = '#f97316'
const fmtDate = (iso: string) => (iso ? new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : '')
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// Chips desta página: o Histórico tem aba própria (ItensPageV4)
const CHIPS = ITEMS_VIEWS.filter((v) => v.key !== 'historico')

export default function ItensV4({ ver }: { ver: ItemsView }) {
    const router = useRouter()
    const { colors } = useTheme()
    const { userId } = useProfile()
    const [products, setProducts] = useState<OwnedProductCard[] | null>(null)
    const [services, setServices] = useState<MyService[] | null>(null)
    usePageLoadBar(products === null || services === null)

    useEffect(() => {
        if (!userId) return
        loadOwnedProducts(userId).then(setProducts).catch(() => setProducts([]))
        loadMyServices(userId).then(setServices).catch(() => setServices([]))
    }, [userId])

    const view: ItemsView = ver === 'historico' ? 'tudo' : ver
    const pick = (v: ItemsView) => router.replace(v === 'tudo' ? '/homepage/itens?aba=itens' : `/homepage/itens?aba=itens&ver=${v}`, { scroll: false })
    const again = async (id: string) => {
        try { const r = await repeatOrder(id); if (r.added) router.push('/homepage/itens?aba=carrinho') } catch { /* sem aviso aqui */ }
    }

    const cartao = { background: colors.surface, border: `1px solid ${colors.border}` }
    const vazio = (texto: string) => <p className="rounded-2xl p-4 text-[13px]" style={{ ...cartao, color: colors.textSecondary }}>{texto}</p>
    const carregando = <div className="py-6 flex justify-center"><span className="inline-block w-6 h-6 rounded-full border-2 border-orange-200 border-t-orange-500 animate-spin" /></div>
    const titulo = (texto: string, mais?: ItemsView) => (
        <div className="flex items-center justify-between mt-5 mb-2">
            <h2 className="text-[15px] font-black" style={{ color: colors.textPrimary }}>{texto}</h2>
            {mais && <button onClick={() => pick(mais)} className="text-[12.5px] font-black flex items-center" style={{ color: ORANGE }}>Ver todos <ChevronRight size={15} /></button>}
        </div>
    )

    const listaProdutos = (lista: OwnedProductCard[]) => (
        <div className="flex flex-col gap-2">
            {lista.map((p) => (
                <div key={p.key} className="rounded-2xl p-3 flex items-center gap-3" style={cartao}>
                    {p.image
                        ? <img src={p.image} alt="" className="w-16 h-16 rounded-xl object-cover flex-shrink-0" />
                        : <div className="w-16 h-16 rounded-xl flex-shrink-0 flex items-center justify-center" style={{ background: colors.border, color: colors.textSecondary }}><ShoppingBag size={22} /></div>}
                    <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{p.name}</p>
                        <p className="text-[12px] truncate" style={{ color: colors.textSecondary }}>{p.storeName || 'Loja'}</p>
                        <p className="text-[11.5px] mt-0.5" style={{ color: colors.textSecondary }}>{p.times > 1 ? `Comprou ${p.times} vezes` : `${p.quantity} ${p.quantity === 1 ? 'unidade' : 'unidades'}`} · última em {fmtDate(p.lastAt)} · {brl(p.lastPrice)}</p>
                    </div>
                    {p.storeSlug && (
                        <button onClick={() => router.push(p.slug ? `/${p.storeSlug}/${p.slug}` : `/${p.storeSlug}`)} className="h-9 px-3 rounded-full text-[12px] font-black flex items-center gap-1 flex-shrink-0" style={{ background: ORANGE, color: '#ffffff' }}>
                            <RotateCcw size={13} /> De novo
                        </button>
                    )}
                </div>
            ))}
        </div>
    )
    const listaServicos = (lista: MyService[]) => (
        <div className="flex flex-col gap-2">
            {lista.map((s) => (
                <button key={s.id} onClick={() => router.push(`/compromisso/${s.id}`)} className="rounded-2xl p-3 flex items-center gap-3 text-left" style={cartao}>
                    {s.logo
                        ? <img src={s.logo} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} className="w-12 h-12 rounded-xl object-cover flex-shrink-0" />
                        : <div className="w-12 h-12 rounded-xl flex-shrink-0 flex items-center justify-center" style={{ background: colors.border, color: colors.textSecondary }}><CalendarCheck size={20} /></div>}
                    <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-black truncate" style={{ color: colors.textPrimary }}>{s.name}</p>
                        <p className="text-[12px] truncate" style={{ color: colors.textSecondary }}>{s.with ? `${s.with} · ` : ''}{fmtDate(s.date)} às {s.time}</p>
                    </div>
                    <span className="px-2.5 h-6 rounded-full text-[11px] font-black flex items-center flex-shrink-0" style={{ background: ORANGE, color: '#ffffff', opacity: s.status === 'completed' ? 0.6 : 1 }}>{s.status === 'completed' ? 'Feito' : 'Agendado'}</span>
                </button>
            ))}
        </div>
    )

    if (!userId) return <p className="py-10 text-center text-[13.5px]" style={{ color: colors.textSecondary }}>Entre na sua conta para ver os seus itens.</p>

    return (
        <div>
            <div className="flex gap-2 overflow-x-auto pb-1">
                {CHIPS.map((v) => {
                    const ativo = view === v.key
                    return (
                        <button
                            key={v.key}
                            onClick={() => pick(v.key)}
                            className="h-9 px-3.5 rounded-full text-[12.5px] font-black whitespace-nowrap flex-shrink-0"
                            style={ativo ? { background: ORANGE, color: '#ffffff' } : { background: 'transparent', border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                        >
                            {v.label}
                        </button>
                    )
                })}
            </div>

            {view === 'digitais' ? (
                <div className="mt-3"><BibliotecaDigitalV4 userId={userId} /></div>
            ) : view === 'produtos' ? (
                <div className="mt-3">{products === null ? carregando : products.length ? listaProdutos(products) : vazio('Os produtos que você comprar aparecem aqui depois que o pedido for concluído.')}</div>
            ) : view === 'servicos' ? (
                <div className="mt-3">{services === null ? carregando : services.length ? listaServicos(services) : vazio('Os serviços que você agendar aparecem aqui quando forem confirmados.')}</div>
            ) : (
                <>
                    {titulo('Produtos', products && products.length > 6 ? 'produtos' : undefined)}
                    {products === null ? carregando : products.length ? listaProdutos(products.slice(0, 6)) : vazio('Você ainda não comprou produtos.')}
                    {titulo('Serviços', services && services.length > 6 ? 'servicos' : undefined)}
                    {services === null ? carregando : services.length ? listaServicos(services.slice(0, 6)) : vazio('Nenhum serviço agendado ainda.')}
                    {titulo('Digitais')}
                    <BibliotecaDigitalV4 userId={userId} />
                    <p className="mt-4 flex items-center gap-2 text-[12px]" style={{ color: colors.textSecondary }}><PlayCircle size={14} /> Cursos, músicas e programas liberados aparecem na aba Digitais.</p>
                </>
            )}
        </div>
    )
}
