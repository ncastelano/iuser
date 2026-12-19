// src/versions/v3/screens/ComprarScreen.tsx
//
// /comprar na interface 3.0: a página de COMPRAS. Responde "o que eu quero comprar agora?": busca por produto ou loja,
// categorias e filtros na própria página, "pedir de novo" (do histórico de pedidos), lojas abertas, o que está em alta
// e as novidades — e a barra do carrinho pra fechar a compra. Produtos simples entram no carrinho com um toque; os
// com adicionais abrem a página do produto. A regra (busca, ranking, o que é "um toque") mora em modules/shopping.
'use client'

import { cartAddedFeedback } from '@/lib/cartFeedback'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from '@/lib/toast'
import { ArrowLeft, Share2, CalendarCheck, Car, ChevronRight, Home as HomeIcon, Clock, Flame, LayoutGrid, Package, Plus, Radar, RotateCcw, Search, ShoppingCart, Sparkles, Store as StoreIcon, Truck, Users, Wrench, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme, type ThemeColors } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { categorias } from '@/lib/categorias'
import { useCartStore, cartItemLineTotal } from '@/store/useCartStore'
import StoreImageCard from '@/components/StoreImageCard'
import { handleShareLink } from '@/lib/share'
import { Spinner } from '@/components/Spinner'
import { notifyChatMessage } from '@/lib/notifyRideStatus'
import { usePagedRotation } from '@/hooks/usePagedRotation'
import { PageDots, PAGE_SLIDE_CSS } from '@/components/PageDots'
import {
    isQuickAddable, matchesQuery, sortTrending, limitPerStore, loadShop, servicePriceLabel, serviceCta, sortServices,
    type ShopData, type ShopProduct, type ShopService,
} from '@/modules/shopping'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const PAGE = 24

const catList = categorias.filter((c) => c.slug !== 'comunidades' && c.slug !== 'social')
const brl = (n: number | null) => (n == null ? '' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }))

function Section({ colors, icon: Icon, title, subtitle, onAll, allLabel = 'Ver todas', children }: { colors: ThemeColors; icon: any; title: string; subtitle?: string; onAll?: () => void; allLabel?: string; children: React.ReactNode }) {
    return (
        <section className="mt-6">
            <div className="flex items-end justify-between gap-3 mb-2.5">
                <div className="min-w-0">
                    <h2 className="flex items-center gap-1.5 text-base font-black" style={{ color: colors.textPrimary }}><Icon size={16} style={{ color: '#f97316' }} /> {title}</h2>
                    {subtitle && <p className="text-[11px]" style={{ color: colors.textSecondary }}>{subtitle}</p>}
                </div>
                {onAll && <button onClick={onAll} className="text-xs font-black flex items-center gap-0.5 flex-shrink-0" style={{ color: colors.accent }}>{allLabel} <ChevronRight size={13} /></button>}
            </div>
            {children}
        </section>
    )
}

export default function ComprarScreen() {
    const router = useRouter()
    // Veio da homepage (cartão Comprar, ?foco=1): o campo de busca sobe do lugar onde estava na home (como o hero do Flutter)
    const heroRowRef = useRef<HTMLDivElement>(null)
    const heroBoxRef = useRef<HTMLDivElement>(null)
    const heroBackRef = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        if (typeof window === 'undefined') return
        if (new URLSearchParams(window.location.search).get('foco') !== '1') return
        const raw = sessionStorage.getItem('iuser_hero_busca')
        sessionStorage.removeItem('iuser_hero_busca')
        if (raw) heroFromRef.current = JSON.parse(raw)
        const box = heroBoxRef.current
        const row = heroRowRef.current
        if (!box || !row) return
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        if (reduce || !raw) {
            box.animate([{ boxShadow: `0 0 0 0 ${colors.accent}66` }, { boxShadow: `0 0 0 14px ${colors.accent}00` }], { duration: 1200, iterations: 2 })
            return
        }
        const from = JSON.parse(raw) as { x: number; y: number; w: number; h: number }
        const to = box.getBoundingClientRect()
        const dx = from.x - to.left
        const dy = from.y - to.top
        const sx = from.w / to.width
        const sy = from.h / to.height
        const EASE = 'cubic-bezier(.2,.8,.2,1)'
        // 1) o campo sobe da posição da home até o lugar dele aqui
        box.style.transformOrigin = '0 0'
        const hero = box.animate(
            [{ transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transform: 'translate(0, 0) scale(1, 1)' }],
            { duration: 620, easing: EASE, fill: 'both' },
        )
        // 2) o botão de voltar entra pela esquerda, ao lado
        heroBackRef.current?.animate(
            [{ opacity: 0, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'translateX(0)' }],
            { duration: 420, delay: 260, easing: EASE, fill: 'both' },
        )
        // 3) o resto da página sobe por baixo, em sequência
        Array.from(row.parentElement?.children ?? []).forEach((el, i) => {
            if (el === row) return
            ;(el as HTMLElement).animate(
                [{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'translateY(0)' }],
                { duration: 480, delay: 300 + i * 90, easing: EASE, fill: 'both' },
            )
        })
        // 4) pulso leve quando pousa, para chamar a pessoa a escrever
        hero.onfinish = () => {
            box.animate([{ boxShadow: `0 0 0 0 ${colors.accent}66` }, { boxShadow: `0 0 0 12px ${colors.accent}00` }], { duration: 1100, iterations: 2 })
        }
    }, [])
    const { colors } = useTheme()
    const { userId, loading: profileLoading } = useProfile()
    const soft = `${colors.border}40`

    const [data, setData] = useState<ShopData | null>(null)
    const [query, setQuery] = useState('')
    const [category, setCategory] = useState<string>('todas')
    const [onlyOpen, setOnlyOpen] = useState(false)
    const [freeDelivery, setFreeDelivery] = useState(false)
    // Desapegar: só os itens USADOS (de loja e de perfil)
    const [soDesapego, setSoDesapego] = useState(false)
    const [limit, setLimit] = useState(PAGE)

    // categoria vinda do endereço (?categoria=alimentacao) — o link é compartilhável
    useEffect(() => {
        try {
            const c = new URLSearchParams(window.location.search).get('categoria')
            if (c && catList.some((x) => x.slug === c)) setCategory(c)
        } catch { /* sem window */ }
    }, [])
    const pickCategory = (slug: string) => {
        setCategory(slug)
        setLimit(PAGE)
        try {
            const url = new URL(window.location.href)
            if (slug === 'todas') url.searchParams.delete('categoria'); else url.searchParams.set('categoria', slug)
            window.history.replaceState(null, '', url.toString())
        } catch { /* ignora */ }
    }

    // Onde a pessoa está (endereço salvo no perfil): serve pro valor da entrega e o tempo de cada loja
    const [me, setMe] = useState<{ lat: number; lng: number } | null>(null)
    const [meLoaded, setMeLoaded] = useState(false)
    useEffect(() => {
        if (profileLoading) return
        if (!userId) { setMeLoaded(true); return }
        let cancelled = false
        supabase.from('my_profile').select('store_lat, store_lng').eq('id', userId).maybeSingle().then(({ data: d }) => {
            if (cancelled) return
            const row = d as { store_lat: number | null; store_lng: number | null } | null
            if (row?.store_lat != null && row?.store_lng != null) setMe({ lat: Number(row.store_lat), lng: Number(row.store_lng) })
            setMeLoaded(true)
        })
        return () => { cancelled = true }
    }, [userId, profileLoading])

    useEffect(() => {
        if (!meLoaded) return
        let cancelled = false
        loadShop(supabase, userId || null, me).then((d) => { if (!cancelled) setData(d) }).catch(() => { if (!cancelled) setData({ stores: [], products: [], reorder: [], services: [] }) })
        return () => { cancelled = true }
    }, [meLoaded, me, userId])

    // ----- carrinho -----
    const itemsByStore = useCartStore((st) => st.itemsByStore)
    const addItem = useCartStore((st) => st.addItem)
    const [cartReady, setCartReady] = useState(false)
    useEffect(() => setCartReady(true), [])
    const cartCount = cartReady ? Object.values(itemsByStore).reduce((a, items) => a + items.reduce((n, i) => n + i.quantity, 0), 0) : 0
    const cartTotal = cartReady ? Object.values(itemsByStore).reduce((a, items) => a + items.reduce((n, i) => n + cartItemLineTotal(i), 0), 0) : 0
    const inCart = useCallback((productId: string) => {
        if (!cartReady) return 0
        let n = 0
        for (const items of Object.values(itemsByStore)) for (const i of items) if (i.product.id === productId) n += i.quantity
        return n
    }, [itemsByStore, cartReady])

    const quickAdd = (p: ShopProduct) => {
        addItem(p.storeSlug, { name: p.storeName, logo_url: p.storeLogo }, { id: p.id, name: p.name, price: p.price || 0, image_url: p.imageUrl, slug: p.slug })
        toast.success(`${p.name} no carrinho`)
        void cartAddedFeedback()
    }
    const openProduct = (p: ShopProduct) => router.push(`/${p.storeSlug}/${p.slug}`)
    const openService = (v: ShopService) => router.push(`/${v.ownerSlug}/${v.slug}`)
    // "Combinar" (serviço de pessoa, valor a combinar): abre direto a conversa com o profissional, já com o serviço no chat.
    // Se ele não recebe conversas pelo iUser, cai na página do serviço (que mostra o contato que ele liberou).
    const [combining, setCombining] = useState<string | null>(null)
    const combine = async (v: ShopService) => {
        if (!userId) { router.push('/login?redirect=/comprar'); return }
        setCombining(v.id)
        const { data, error } = await supabase.rpc('start_conversation_about_product', { p_product: v.id })
        setCombining(null)
        if (error || !data) { toast.message('Esse profissional não recebe conversas pelo iUser. Veja o contato na página do serviço.'); openService(v); return }
        notifyChatMessage(data as string)
        router.push(`/conversas?c=${data}`)
    }

    // ----- filtros -----
    const passes = useCallback((p: ShopProduct) => {
        if (category !== 'todas' && p.storeCategorySlug !== category) return false
        if (onlyOpen && !p.storeOpen) return false
        if (freeDelivery && !/gr[aá]tis/i.test(p.delivery || '')) return false
        if (soDesapego && !p.desapego) return false
        return true
    }, [category, onlyOpen, freeDelivery, soDesapego])

    const view = useMemo(() => {
        if (!data) return null
        const q = query.trim()
        const products = data.products.filter(passes).filter((p) => !q || matchesQuery([p.name, p.storeName, p.category], q))
        const stores = soDesapego ? [] : data.stores.filter((s) => {
            if (category !== 'todas' && s.categorySlug !== category) return false
            if (onlyOpen && !s.open) return false
            if (freeDelivery && !/gr[aá]tis/i.test(s.delivery || '')) return false
            return !q || matchesQuery([s.name, s.category], q)
        }).sort((a, b) => Number(b.open) - Number(a.open) || b.orders - a.orders || b.views - a.views)
        // Serviços: os de loja seguem a categoria/"aberta" da loja; os de pessoa só aparecem sem filtro (não têm categoria nem horário); entrega não se aplica
        const services = sortServices(soDesapego ? [] : data.services.filter((v) => {
            if (freeDelivery) return false
            if (v.kind === 'store' ? (category !== 'todas' && v.storeCategorySlug !== category) || (onlyOpen && !v.storeOpen) : category !== 'todas' || onlyOpen) return false
            return !q || matchesQuery([v.name, v.ownerName, v.category], q)
        }))
        return {
            products,
            stores,
            storeServices: services.filter((v) => v.kind === 'store'),
            peopleServices: services.filter((v) => v.kind === 'person'),
            reorder: data.reorder.filter(passes),
            trending: limitPerStore(sortTrending(products), 2).slice(0, 8),
            fresh: [...products].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 10),
        }
    }, [data, passes, query, category, onlyOpen, freeDelivery, soDesapego])

    // Voltar: se o campo veio da homepage, ele desce de volta ao lugar dele lá antes de sair
    const heroFromRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
    const back = () => {
        const from = heroFromRef.current
        const box = heroBoxRef.current
        const leave = () => (window.history.length > 1 ? router.back() : router.push('/'))
        const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        if (!from || !box || reduce) return leave()
        const cur = box.getBoundingClientRect()
        const dx = from.x - cur.left
        const dy = from.y - cur.top
        const sx = from.w / cur.width
        const sy = from.h / cur.height
        const EASE = 'cubic-bezier(.4,0,.2,1)'
        // o resto da página some e o campo desce até a posição da home
        Array.from(heroRowRef.current?.parentElement?.children ?? []).forEach((el) => {
            if (el !== heroRowRef.current) (el as HTMLElement).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: EASE, fill: 'forwards' })
        })
        heroBackRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' })
        const down = box.animate(
            [{ transform: 'translate(0, 0) scale(1, 1)' }, { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }],
            { duration: 520, easing: EASE, fill: 'forwards' },
        )
        down.onfinish = leave
    }
    const searching = query.trim().length > 0
    // "Todos os produtos": poucos por vez (4), que passam sozinhos, deslizando ou pelos pontinhos — como "Produtos em destaque"; o resto fica no "Ver todos"
    const allProducts = usePagedRotation(view?.products.length ?? 0, 4)

    // categorias que têm loja primeiro
    const orderedCats = useMemo(() => {
        const n: Record<string, number> = {}
        for (const s of data?.stores || []) if (s.categorySlug) n[s.categorySlug] = (n[s.categorySlug] || 0) + 1
        return [...catList].sort((a, b) => (n[b.slug] || 0) - (n[a.slug] || 0)).filter((c) => (n[c.slug] || 0) > 0 || !data)
    }, [data])

    // ----- peças -----
    const chip = (active: boolean, color?: string) => (active
        ? { background: color || GRADIENT, color: '#fff', boxShadow: '0 4px 12px #f9731640' }
        : { background: soft, color: colors.textPrimary })

    const renderTile = (p: ShopProduct) => {
        const n = inCart(p.id)
        const quick = isQuickAddable(p)
        return (
            <div key={p.id} className="rounded-3xl overflow-hidden flex flex-col text-left" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                <button onClick={() => openProduct(p)} className="relative block w-full aspect-square overflow-hidden" style={{ background: GRADIENT }}>
                    {p.imageUrl
                        ? <img src={p.imageUrl} alt="" className="w-full h-full object-cover" loading="lazy" />
                        : <span className="absolute inset-0 flex items-center justify-center text-white/90"><Package size={34} /></span>}
                    {!p.storeOpen && <span className="absolute left-2 top-2 text-[10px] font-black uppercase px-2 py-0.5 rounded-full text-white" style={{ background: '#dc2626' }}>Fechada</span>}
                </button>
                <div className="p-2.5 flex flex-col gap-1 flex-1">
                    <button onClick={() => openProduct(p)} className="text-left">
                        <span className="block text-[13px] font-black leading-snug" style={{ color: colors.textPrimary, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.name}</span>
                    </button>
                    <button onClick={() => router.push(`/${p.storeSlug}`)} className="flex items-center gap-1.5 text-left min-w-0">
                        <span className="w-4 h-4 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: GRADIENT }}>
                            {p.storeLogo ? <img src={p.storeLogo} alt="" className="w-full h-full object-cover" /> : <StoreIcon size={9} color="#fff" />}
                        </span>
                        <span className="text-[11px] truncate" style={{ color: colors.textSecondary }}>{p.storeName}</span>
                    </button>
                    {(p.delivery || p.time) && (
                        <span className="flex items-center gap-1 text-[10px] truncate" style={{ color: colors.textSecondary }}>
                            {p.delivery?.toLowerCase().includes('grátis') ? <Truck size={10} className="flex-shrink-0" style={{ color: '#16a34a' }} /> : <Clock size={10} className="flex-shrink-0" />}
                            <span className="truncate">{[p.delivery, p.time].filter(Boolean).join(' · ')}</span>
                        </span>
                    )}
                    <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                        <span className="text-sm font-black" style={{ color: colors.textPrimary }}>{p.price != null ? brl(p.price) : 'Sob consulta'}</span>
                        {quick ? (
                            <button
                                onClick={() => quickAdd(p)}
                                aria-label={`Adicionar ${p.name} ao carrinho`}
                                className="relative h-9 min-w-9 px-2 rounded-full flex items-center justify-center gap-1 text-white text-xs font-black transition active:scale-90"
                                style={{ background: GRADIENT }}
                            >
                                {n > 0 ? <>{n}<Plus size={13} strokeWidth={3} /></> : <Plus size={17} strokeWidth={3} />}
                            </button>
                        ) : (
                            <button onClick={() => openProduct(p)} aria-label="Ver produto" className="h-9 w-9 rounded-full flex items-center justify-center" style={{ background: soft, color: colors.textPrimary }}>
                                <ChevronRight size={17} />
                            </button>
                        )}
                    </div>
                </div>
            </div>
        )
    }

    const grid = (items: ShopProduct[]) => (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">{items.map((p) => renderTile(p))}</div>
    )
    const storeRow = (stores: ShopData['stores']) => (
        <div className="flex gap-3 overflow-x-auto scrollbar-hide snap-x scroll-pl-4 scroll-pr-4 -mx-4 px-4 pt-3 pb-5 -mt-3 -mb-3">
            {stores.slice(0, 12).map((s) => <StoreImageCard key={s.id} s={s} onClick={() => router.push(`/${s.slug}`)} />)}
        </div>
    )
    const productRow = (items: ShopProduct[]) => (
        <div className="flex gap-3 overflow-x-auto scrollbar-hide snap-x scroll-pl-4 scroll-pr-4 -mx-4 px-4 pb-1">
            {items.map((p) => <div key={p.id} className="flex-shrink-0 w-40 snap-start">{renderTile(p)}</div>)}
        </div>
    )

    const renderService = (v: ShopService) => (
        <div key={v.id} className="rounded-3xl overflow-hidden flex flex-col text-left w-full h-full" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
            <button onClick={() => openService(v)} className="relative block w-full aspect-square overflow-hidden" style={{ background: GRADIENT }}>
                {v.imageUrl
                    ? <img src={v.imageUrl} alt="" className="w-full h-full object-cover" loading="lazy" />
                    : <span className="absolute inset-0 flex items-center justify-center text-white/90"><Wrench size={34} /></span>}
                {v.kind === 'store' && !v.storeOpen && <span className="absolute left-2 top-2 text-[10px] font-black uppercase px-2 py-0.5 rounded-full text-white" style={{ background: '#dc2626' }}>Fechada</span>}
            </button>
            <div className="p-2.5 flex flex-col gap-1 flex-1">
                <button onClick={() => openService(v)} className="text-left">
                    <span className="block text-[13px] font-black leading-snug" style={{ color: colors.textPrimary, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '2.75em' }}>{v.name}</span>
                </button>
                <button onClick={() => router.push(`/${v.ownerSlug}`)} className="flex items-center gap-1.5 text-left min-w-0">
                    <span className="w-4 h-4 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: GRADIENT }}>
                        {v.ownerImage ? <img src={v.ownerImage} alt="" className="w-full h-full object-cover" /> : v.kind === 'store' ? <StoreIcon size={9} color="#fff" /> : <Users size={9} color="#fff" />}
                    </span>
                    <span className="text-[11px] truncate" style={{ color: colors.textSecondary }}>{v.ownerName}</span>
                </button>
                <div className="mt-auto pt-1 flex flex-col gap-1.5">
                    <span className="text-sm font-black leading-tight" style={{ color: v.price ? colors.textPrimary : colors.textSecondary }}>{servicePriceLabel(v.price)}</span>
                    <button onClick={() => (v.kind === 'store' ? openService(v) : combine(v))} disabled={combining === v.id} className="h-9 w-full rounded-full flex items-center justify-center gap-1.5 text-white text-xs font-black transition active:scale-95 disabled:opacity-70" style={{ background: GRADIENT }}>
                        {combining === v.id ? <Spinner size={13} color="#fff" /> : v.kind === 'store' ? <CalendarCheck size={13} /> : <Users size={13} />}{serviceCta(v.kind)}
                    </button>
                </div>
            </div>
        </div>
    )
    const serviceRow = (items: ShopService[]) => (
        <div className="flex gap-3 overflow-x-auto scrollbar-hide snap-x scroll-pl-4 scroll-pr-4 -mx-4 px-4 pb-1">
            {items.slice(0, 12).map((v) => <div key={v.id} className="flex-shrink-0 w-40 snap-start flex">{renderService(v)}</div>)}
        </div>
    )
    const serviceGrid = (items: ShopService[]) => (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">{items.map((v) => renderService(v))}</div>
    )
    // Além de comprar: o que mais se pede no iUser
    const quick: { label: string; desc: string; icon: any; color: string; to: string }[] = [
        { label: 'Buscar imóvel', desc: 'Casa, apartamento, kitnet, sala', icon: HomeIcon, color: '#16a34a', to: '/imoveis' },
        { label: 'Pedir motorista', desc: 'Corrida ou entrega', icon: Car, color: '#ea580c', to: '/pedir-motorista' },
        { label: 'Contratar profissional', desc: 'Descreva o que precisa', icon: Wrench, color: '#7c3aed', to: '/solicitar-servico' },
        { label: 'Ver ao redor', desc: 'Lojas e serviços no mapa', icon: Radar, color: '#0891b2', to: '/radar' },
    ]
    const quickRow = (
        <div className="flex gap-2.5 overflow-x-auto scrollbar-hide -mx-4 px-4 pb-1">
            {quick.map((q) => {
                const Icon = q.icon
                return (
                    <button key={q.label} onClick={() => router.push(q.to)} className="flex-shrink-0 flex items-center gap-2.5 pl-2.5 pr-4 py-2.5 rounded-2xl text-left transition active:scale-95" style={{ background: soft }}>
                        <span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `${q.color}22`, color: q.color }}><Icon size={19} /></span>
                        <span className="min-w-0">
                            <span className="block text-[13px] font-black leading-tight whitespace-nowrap" style={{ color: colors.textPrimary }}>{q.label}</span>
                            <span className="block text-[10.5px] whitespace-nowrap" style={{ color: colors.textSecondary }}>{q.desc}</span>
                        </span>
                    </button>
                )
            })}
        </div>
    )

    const empty = view && view.products.length === 0 && view.stores.length === 0 && view.storeServices.length === 0 && view.peopleServices.length === 0

    return (
        <div className="pb-28">
            {/* Voltar + busca: a mesma pílula da homepage (é ela que sobe da home até aqui) */}
            {/* Fixo no topo, sem fundo: ao rolar só ficam o voltar e a busca */}
            <div ref={heroRowRef} className="sticky top-[var(--shell-top,0px)] z-20 flex items-center gap-2 pt-3 pb-3">
                <button ref={heroBackRef} onClick={back} aria-label="Voltar" className="flex-shrink-0 rounded-full flex items-center justify-center transition active:scale-95" style={{ width: 40, height: 40, background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                    <ArrowLeft size={20} />
                </button>
                <div ref={heroBoxRef} data-hero="busca" className="flex-1 min-w-0 flex items-center gap-2 px-4 rounded-full" style={{ height: 48, background: colors.surface, border: `1.5px solid ${colors.border}` }}>
                    <Search size={18} className="flex-shrink-0" style={{ color: colors.accent }} />
                    <input
                        type="search"
                        inputMode="search"
                        enterKeyHint="search"
                        value={query}
                        onChange={(e) => { setQuery(e.target.value); setLimit(PAGE) }}
                        placeholder="O que você quer comprar?"
                        className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none appearance-none [&::-webkit-search-cancel-button]:hidden"
                        style={{ color: colors.textPrimary }}
                    />
                    {query && <button onClick={() => setQuery('')} aria-label="Limpar busca" style={{ color: colors.textSecondary }}><X size={17} /></button>}
                </div>
                {/* compartilhar: no lado direito da busca, na mesma linha do voltar */}
                <button
                    onClick={() => { void handleShareLink({ title: 'Compre no iUser', text: 'Veja o que tem para comprar e contratar no iUser', url: `${typeof window !== 'undefined' ? window.location.origin : ''}/comprar` }) }}
                    aria-label="Compartilhar"
                    className="flex-shrink-0 rounded-full flex items-center justify-center transition active:scale-95"
                    style={{ width: 40, height: 40, background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                >
                    <Share2 size={18} />
                </button>
            </div>


            {/* Filtros: tudo o que se pode comprar, e o "Desapegar" (itens usados) */}
            <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-2 mt-1">
                {[
                    { k: 'tudo', label: 'Tudo', on: !soDesapego && !onlyOpen && !freeDelivery, act: () => { setSoDesapego(false); setOnlyOpen(false); setFreeDelivery(false) } },
                    { k: 'desapegar', label: 'Desapegar', on: soDesapego, act: () => setSoDesapego((v) => !v), cor: '#16a34a' },
                    { k: 'abertas', label: 'Abertas agora', on: onlyOpen, act: () => { setSoDesapego(false); setOnlyOpen((v) => !v) } },
                    { k: 'gratis', label: 'Entrega grátis', on: freeDelivery, act: () => { setSoDesapego(false); setFreeDelivery((v) => !v) } },
                ].map((f) => (
                    <button key={f.k} onClick={f.act} className="flex-shrink-0 h-9 px-4 rounded-full text-[13px] font-black transition active:scale-95" style={chip(f.on, f.cor)}>
                        {f.label}
                    </button>
                ))}
            </div>

            {/* Conteúdo */}
            {view === null ? (
                <div className="flex justify-center py-16"><Spinner size={26} color={colors.accent} /></div>
            ) : empty ? (
                <div className="mt-6 rounded-3xl p-8 text-center flex flex-col items-center gap-2" style={{ background: soft }}>
                    <Package size={34} style={{ color: colors.textSecondary }} />
                    <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Nada encontrado</p>
                    <p className="text-xs" style={{ color: colors.textSecondary }}>Tente outra palavra ou tire algum filtro.</p>
                    <button onClick={() => { setQuery(''); pickCategory('todas'); setOnlyOpen(false); setFreeDelivery(false) }} className="mt-1 text-xs font-black" style={{ color: colors.accent }}>Limpar tudo</button>
                </div>
            ) : searching ? (
                <>
                    {view.stores.length > 0 && (
                        <Section colors={colors} icon={StoreIcon} title={`Lojas (${view.stores.length})`}>{storeRow(view.stores)}</Section>
                    )}
                    {view.storeServices.length > 0 && (
                        <Section colors={colors} icon={CalendarCheck} title={`Serviços de lojas (${view.storeServices.length})`}>{serviceGrid(view.storeServices.slice(0, limit))}</Section>
                    )}
                    {view.peopleServices.length > 0 && (
                        <Section colors={colors} icon={Users} title={`Serviços de pessoas (${view.peopleServices.length})`}>{serviceGrid(view.peopleServices.slice(0, limit))}</Section>
                    )}
                    {view.products.length > 0 && (
                        <Section colors={colors} icon={Package} title={`Produtos (${view.products.length})`}>
                            {grid(view.products.slice(0, limit))}
                            {view.products.length > limit && (
                                <button onClick={() => setLimit((l) => l + PAGE)} className="mt-3 w-full h-11 rounded-full text-sm font-black" style={{ background: soft, color: colors.textPrimary }}>Ver mais</button>
                            )}
                        </Section>
                    )}
                </>
            ) : (
                <>
                    {view.reorder.length > 0 && (
                        <Section colors={colors} icon={RotateCcw} title="Pedir de novo" subtitle="O que você já pediu">{productRow(view.reorder)}</Section>
                    )}
                    {view.stores.length > 0 && (
                        <Section colors={colors} icon={StoreIcon} title={onlyOpen ? 'Lojas abertas' : 'Lojas'} subtitle="Entrega, tempo e nota de cada uma" onAll={() => router.push(category !== 'todas' ? `/lojas?categoria=${category}` : '/lojas')}>
                            {storeRow(view.stores)}
                        </Section>
                    )}
                    <Section colors={colors} icon={Sparkles} title="Também dá para pedir" subtitle="Além de comprar, o iUser leva você e traz quem faz">{quickRow}</Section>
                    {view.trending.length > 0 && (
                        <Section colors={colors} icon={Flame} title="Em alta" subtitle="O que mais sai agora" onAll={() => router.push('/produtos?ordem=alta')}>{productRow(view.trending)}</Section>
                    )}
                    {view.fresh.length > 0 && (
                        <Section colors={colors} icon={Sparkles} title="Novidades" subtitle="Chegou há pouco" onAll={() => router.push('/produtos?ordem=novidades')}>{productRow(view.fresh)}</Section>
                    )}
                    {view.storeServices.length > 0 && (
                        <Section colors={colors} icon={CalendarCheck} title="Serviços para agendar" subtitle="Marque um horário em lojas e estúdios" onAll={() => router.push('/servicos-disponiveis?tipo=agendar')}>{serviceRow(view.storeServices)}</Section>
                    )}
                    {view.peopleServices.length > 0 && (
                        <Section colors={colors} icon={Users} title="Atendimento profissional" subtitle="Serviços de pessoas, com valor combinado" onAll={() => router.push('/servicos-disponiveis?tipo=profissionais')}>{serviceRow(view.peopleServices)}</Section>
                    )}
                    {view.products.length > 0 && (
                        <Section colors={colors} icon={Package} title="Todos os produtos" subtitle={`${view.products.length} ${view.products.length === 1 ? 'produto' : 'produtos'}`} allLabel="Ver todos" onAll={() => router.push('/produtos')}>
                            <div {...allProducts.handlers}>
                                <div key={allProducts.page} className={allProducts.dir > 0 ? 'page-in-next' : 'page-in-prev'} style={{ touchAction: 'pan-y' }}>
                                    {grid(view.products.slice(allProducts.visibleRange[0], allProducts.visibleRange[1]))}
                                </div>
                            </div>
                            <PageDots pages={allProducts.pages} page={allProducts.page} onGo={allProducts.goTo} label="Ver produtos, página" />
                            <style>{PAGE_SLIDE_CSS}</style>
                        </Section>
                    )}
                </>
            )}

            {/* O carrinho ("Ver carrinho · N itens · R$") agora faz parte da barra de baixo da casca (ModeShell): fundido a ela, sem fundo próprio */}
        </div>
    )
}
