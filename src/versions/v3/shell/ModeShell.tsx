// src/versions/v3/shell/ModeShell.tsx
//
// Casca das páginas da 3.0 (/v3, /modoprestador...): uma ILHA no topo (foto do modo + cumprimento, ou o que está vivo agora:
// corrida, pedido pronto, mensagens), uma BARRA flutuante embaixo (carrinho, conversas, iUser no centro, radar e a foto) e o HUB,
// painel em que a ilha cresce para a pessoa escolher o modo — perfil/prestador, loja ou motorista — e ir a qualquer lugar do iUser.
// A barra de baixo só aparece nas páginas "raiz" (as de tela cheia, mapas e conversa aberta ficam livres). O conteúdo entra como `children`.
'use client'

import { LogIn as LogInIcon } from 'lucide-react'
import { ReactNode, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
    Store as StoreIcon, Car, User, ChevronRight, X, ShoppingBag, LayoutDashboard, Check, Plus, Pencil, Bike,
    Search, MessageCircle, ClipboardList, Wallet, Bell, Package, ShoppingCart, History, UserPlus,
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { isStoreOpenNow, type BusinessHours } from '@/lib/storeHours'
import PlanAvatarRing, { usePlanRing } from '@/components/PlanAvatarRing'
import { useChatUnread } from '@/hooks/useChatUnread'
import { useOrderStatusCounts } from '@/hooks/useOrderStatusCounts'
import { useCartStore, cartItemLineTotal } from '@/store/useCartStore'
import { ORDER_COLORS, SERVICE_COLOR, useCalledPrivate, useShellLive } from '@/hooks/useShellLive'
import { useMyActiveOrders } from '@/hooks/useMyActiveOrders'
import { orderStripItems } from '@/modules/orders'
import { registerIslandConsumer, toast, useIslandMessage } from '@/lib/toast'
import { useShellCompact } from '@/lib/shellCompact'
import { useShellBar } from '@/lib/shellBar'
import { startNavProgress } from '@/components/NavProgress'
import { toastStyle } from '@/lib/toastStyle'
import BottomNavBar, { BAR_SPACE, PLAYER_H, stripHeightFor, stripVisible, type BarExtra, type BarPlayer, type BarTab } from '@/components/BottomNavBar'
import { MODE_COLOR as BAR_MODE_COLOR } from '@/components/BottomNavBar'
import GlobalPlayerHost from '@/components/player/GlobalPlayerHost'
import { usePlayerStore } from '@/store/usePlayerStore'
import { miniHidden, subtitleOf } from '@/modules/player'
import { HISTORY_PATH, NOTIFICATIONS_PATH, isActivityPath, smartPath, type AtividadeAba } from '@/versions/v3/atividade'
import { BarKindProvider } from '@/versions/v3/bar/kind'
import { activeBarKey, barKindOf, isOwnVehiclePage, barPathOf, barTabsFor, type BarKey } from '@/versions/v3/bar/domain'
import { LAST_ABA_KEY } from '@/versions/v3/screens/AtividadeTabs'
import { lockBodyScroll } from '@/lib/bodyScrollLock'
import PwaDownloadLink from '@/components/PwaDownloadLink'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

const toPublicImage = (bucket: string, path: string | null | undefined) => {
    if (!path) return null
    return path.startsWith('http') ? path : supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

// ===================== HUB (o antigo menu lateral) =====================
// Abre ao tocar na ilha do topo ou na foto da barra de baixo: a ilha CRESCE para baixo e vira um painel sobre o degradê do iUser,
// com os modos (perfil, prestador, lojas, veículos), a busca/explorar e atalhos. Cada modo tem a sua página: Meu perfil
// (/painel-perfil), Modo prestador (/modoprestador), cada loja (/painel-loja/<slug>) e cada veículo (/<vehicle_slug>).
interface DrawerData {
    stores: { id: string; name: string; slug: string; logo: string | null; open: boolean }[]
    vehicles: { kind: string; slug: string; model: string | null; plate: string | null; photo: string | null }[]
    /** Modo motorista ligado (driver_pricing.driver_mode_active) */
    driverActive: boolean
    /** Modo prestador ligado no perfil (profiles.service_mode_active) */
    providerOn: boolean
}
const VEHICLE_LABEL: Record<string, string> = { carro: 'Carro', moto: 'Moto', bicicleta: 'Bicicleta' }

/** Resumo do topo guardado no aparelho (pra desenhar o cabeçalho na hora na próxima abertura) */
interface HeaderSnap {
    userId: string; mode: string; line1: string; line2: string; image: string | null
    noRing: boolean; label: string; icon: 'user' | 'store' | 'car'
}

/** Página de cada modo (o que abre ao escolher o modo no menu) */
function modePath(mode: string, data: DrawerData): string {
    if (mode === 'perfil') return '/painel-perfil'
    if (mode === 'prestador') return '/modoprestador'
    if (mode.startsWith('loja:')) return `/painel-loja/${encodeURIComponent(mode.slice(5))}`
    // a página do veículo saiu (17/11/2026): o modo motorista abre o Canal do Motorista
    if (mode.startsWith('motorista:')) return '/canal-do-motorista?aba=painel'
    return '/'
}

// ===== MENU DE MODOS (o hub; desenho aprovado em /paginateste): uma lista de cartões IGUAIS, um por modo. CADA CARTÃO É COMPLETO: o cabeçalho (foto, nome, subtítulo, ✓),
// as fichinhas de NOTIFICAÇÃO do que é daquele modo (conversas, carrinho, pedidos...) e, no modo escolhido, os botões dele (Ver perfil/Painel, Ver loja/Editar/Painel...).
// Escolher um cartão (tocar no cabeçalho) seleciona o modo e abre a página dele, como sempre.
// a MESMA paleta da barra de baixo (BottomNavBar.MODE_COLOR): o cartão de cada modo tem a cor que a barra terá nesse modo
const MODE_COLOR = BAR_MODE_COLOR

/** Uma fichinha de notificação do cartão: ícone, número e nome, na cor do assunto; leva ao lugar dele */
interface ModeChip { key: string; icon: ReactNode; count: number; label: string; color: string; onClick: () => void }
interface ModeAction { label: string; icon: ReactNode; onClick: () => void; solid?: boolean }

function ModeChips({ items }: { items: ModeChip[] }) {
    const shown = items.filter((c) => c.count > 0)
    if (shown.length === 0) return null
    return (
        <div className="flex flex-wrap gap-1.5">
            {shown.map((c) => (
                <button
                    key={c.key}
                    onClick={c.onClick}
                    className="h-7 pl-1.5 pr-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-black transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f97316]"
                    style={{ background: `${c.color}1f`, color: c.color }}
                >
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center text-white text-[10px] leading-none" style={{ background: c.color }}>{c.count > 99 ? '99+' : c.count}</span>
                    {c.icon}<span>{c.label}</span>
                </button>
            ))}
        </div>
    )
}

/** Um modo: foto (ou ícone colorido), nome, subtítulo e, à direita, o ✓ do modo escolhido; embaixo, no mesmo cartão, as fichinhas de notificação e os botões do modo escolhido */
function ModeCard({ selected, kind, image, title, desc, dot, onClick, chips, actions }: {
    selected: boolean; kind: keyof typeof MODE_COLOR; image?: string | null; title: string; desc?: string; dot?: string; onClick: () => void
    chips?: ModeChip[]; actions?: ModeAction[] | null
}) {
    const Icon = kind === 'store' ? StoreIcon : kind === 'car' ? Car : User
    const c = MODE_COLOR[kind]
    const hasChips = !selected && (chips || []).some((c) => c.count > 0)   // as fichinhas só nos modos NÃO escolhidos (19/11/2026: no escolhido elas repetiam a barra)
    const hasActions = selected && !!actions && actions.length > 0
    return (
        <div className="w-full rounded-2xl overflow-hidden transition" style={{ border: `1.5px solid ${selected ? c : `${c}40`}`, background: selected ? `linear-gradient(0deg, ${c}33, ${c}0a)` : `${c}08` }}>
            <button
                onClick={onClick}
                aria-pressed={selected}
                className="w-full flex items-center gap-3 p-2.5 text-left transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#f97316]"
            >
                <span className="w-10 h-10 rounded-full flex items-center justify-center text-white flex-shrink-0 overflow-hidden" style={{ background: image ? 'var(--hub-soft)' : c, boxShadow: `0 0 0 2px ${c}` }}>
                    {image ? <img src={image} alt="" className="w-full h-full object-cover" /> : <Icon size={18} />}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-black leading-tight truncate">{title}</span>
                    {desc && (
                        <span className="flex items-center gap-1.5 text-[11px] opacity-80 truncate mt-0.5">
                            {dot && <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: dot }} />}<span className="truncate">{desc}</span>
                        </span>
                    )}
                </span>
                {selected ? <Check size={17} className="flex-shrink-0" style={{ color: c }} /> : <ChevronRight size={16} className="flex-shrink-0 opacity-60" />}
            </button>
            {(hasChips || hasActions) && (
                <div className="px-2.5 pb-2.5 flex flex-col gap-2">
                    {hasChips && <ModeChips items={chips!} />}
                    {hasActions && <ModeActions items={actions!} color={c} />}
                </div>
            )}
        </div>
    )
}

/** Cartão de chamada (cadastrar loja / virar motorista): do mesmo tamanho dos modos, só que tracejado */
function ModeCta({ kind, title, desc, onClick }: { kind: keyof typeof MODE_COLOR; title: string; desc: string; onClick: () => void }) {
    const Icon = kind === 'store' ? StoreIcon : kind === 'car' ? Car : User
    return (
        <button onClick={onClick} className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f97316]" style={{ border: '1.5px dashed var(--hub-line)' }}>
            <span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'var(--hub-soft)', color: MODE_COLOR[kind] }}><Icon size={18} /></span>
            <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-black leading-tight truncate">{title}</span>
                <span className="block text-[11px] opacity-80 truncate mt-0.5">{desc}</span>
            </span>
            <Plus size={16} className="flex-shrink-0 opacity-60" />
        </button>
    )
}

/** A linha de botões iguais do modo escolhido (2 ou 3, mesma largura e altura) */
function ModeActions({ items, color = '#f97316' }: { items: ModeAction[]; color?: string }) {
    return (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
            {items.map((it) => (
                <button
                    key={it.label}
                    onClick={it.onClick}
                    className="h-10 px-2 flex items-center justify-center gap-1.5 rounded-full text-[12px] font-black transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f97316]"
                    style={it.solid ? { background: color, color: '#fff' } : { border: `1px solid ${color}55`, color: 'var(--hub-fg)' }}
                >
                    {it.icon}<span className="truncate">{it.label}</span>
                </button>
            ))}
        </div>
    )
}

/** O cabeçalho do menu: a pergunta, quem está usando e o fechar */
function HubHeader({ title, sub, onClose, right }: { title: string; sub?: string; onClose: () => void; right?: ReactNode }) {
    return (
        <div className="flex items-center gap-2 px-3.5 pt-3.5 pb-2.5 flex-shrink-0">
            <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black leading-tight">{title}</span>
                {sub && <span className="block text-[11px] opacity-80 truncate mt-0.5">{sub}</span>}
            </span>
            {right}
            <button onClick={onClose} aria-label="Fechar menu" className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ border: '1px solid var(--hub-line)' }}>
                <X size={15} />
            </button>
        </div>
    )
}

function MenuDrawerContent({ data, active, storeOrders, calledN = 0, calledPath = '/aceitar-corridas?tab=privado', slug, avatarUrl, counts, onSelect, onGo }: {
    /** Pedidos de cada loja (novos, em preparo, prontos) */
    storeOrders: Record<string, { pending: number; preparing: number; ready: number; services: number; way: number }>
    /** pedidos PRIVADOS de motorista (chamados só para o perfil) — aparecem no cartão do modo motorista */
    calledN?: number
    calledPath?: string
    data: DrawerData
    /** Modo selecionado: 'perfil' | 'prestador' | 'loja:<slug>' | 'motorista:<vehicle_slug>' */
    active: string
    slug: string | null
    avatarUrl: string | null | undefined
    /** O que pede atenção, por modo: conversas não lidas da caixa de cada um ('perfil' e o id de cada loja), carrinho, pedidos da pessoa e notificações do perfil */
    counts: { rooms: Record<string, number>; cart: number; orders: { pending: number; preparing: number; ready: number }; notifs: number }
    onSelect: (mode: string) => void; onGo: (path: string) => void
}) {
    const ic = (I: typeof User) => <I size={12} className="flex-shrink-0" />
    const act = (I: typeof User) => <I size={14} className="flex-shrink-0" />

    // PESSOA: o que é da conta pessoal
    const myOrders = counts.orders.pending + counts.orders.preparing + counts.orders.ready
    const personChips: ModeChip[] = [
        { key: 'chat', icon: ic(MessageCircle), count: counts.rooms.perfil || 0, label: (counts.rooms.perfil || 0) === 1 ? 'conversa' : 'conversas', color: '#16a34a', onClick: () => onGo('/conversas') },
        { key: 'cart', icon: ic(ShoppingCart), count: counts.cart, label: 'no carrinho', color: '#f97316', onClick: () => onGo('/atividade?aba=carrinho') },
        { key: 'orders', icon: ic(History), count: myOrders, label: myOrders === 1 ? 'pedido' : 'pedidos', color: counts.orders.ready > 0 ? '#a855f7' : '#16a34a', onClick: () => onGo(HISTORY_PATH) },   // Histórico (dentro de Itens)
        { key: 'notifs', icon: ic(Bell), count: counts.notifs, label: counts.notifs === 1 ? 'notificação' : 'notificações', color: '#ef4444', onClick: () => onGo(NOTIFICATIONS_PATH) },
    ]
    const personActions: ModeAction[] = [
        ...(slug ? [{ label: 'Ver perfil', icon: act(User), onClick: () => onGo(`/${slug}`) }] : []),
        { label: 'Painel', icon: act(LayoutDashboard), onClick: () => onSelect('perfil'), solid: true },
    ]
    // LOJA: pedidos, serviços e a caixa de conversas dela
    const storeChips = (st: DrawerData['stores'][number]): ModeChip[] => {
        const o = storeOrders[st.id] || { pending: 0, preparing: 0, ready: 0, services: 0, way: 0 }
        const going = o.preparing + o.ready
        const orders = `/painel-loja/${encodeURIComponent(st.slug)}/pedidos`
        const unread = counts.rooms[st.id] || 0
        return [
            { key: 'new', icon: ic(ShoppingBag), count: o.pending, label: o.pending === 1 ? 'pedido novo' : 'pedidos novos', color: '#22c55e', onClick: () => onGo(orders) },
            { key: 'svc', icon: ic(Bell), count: o.services, label: o.services === 1 ? 'serviço' : 'serviços', color: '#14b8a6', onClick: () => onGo(orders) },
            { key: 'going', icon: ic(Package), count: going, label: 'em andamento', color: o.ready > 0 ? '#a855f7' : '#eab308', onClick: () => onGo(orders) },
            { key: 'chat', icon: ic(MessageCircle), count: unread, label: unread === 1 ? 'conversa' : 'conversas', color: '#16a34a', onClick: () => onGo(`/conversas?sala=${encodeURIComponent(st.slug)}`) },
        ]
    }
    const storeActions = (st: DrawerData['stores'][number]): ModeAction[] => [
        { label: 'Ver loja', icon: act(StoreIcon), onClick: () => onGo(`/${st.slug}`) },
        { label: 'Editar', icon: act(Pencil), onClick: () => onGo(`/editar-loja/${encodeURIComponent(st.slug)}`) },
        { label: 'Painel', icon: act(LayoutDashboard), onClick: () => onSelect(`loja:${st.slug}`), solid: true },
    ]
    const vehicleActions = (v: DrawerData['vehicles'][number]): ModeAction[] => [
        { label: 'Veículo', icon: act(Car), onClick: () => onGo(`/${v.slug}`) },   // a página do veículo (o link para compartilhar) voltou em 22/11/2026
        { label: 'Entregas', icon: act(Bike), onClick: () => onGo('/entregas') },
        { label: 'Painel', icon: act(LayoutDashboard), onClick: () => onGo('/canal-do-motorista?aba=painel'), solid: true },
    ]
    return (
        <div className="w-full flex flex-col gap-2 px-3.5 pb-3.5">
            {/* Pessoa */}
            <ModeCard selected={active === 'perfil'} kind="user" image={avatarUrl} title="Pessoa" desc={`${slug ? `@${slug} · ` : ''}comprar, contratar, publicar`} onClick={() => onSelect('perfil')} chips={personChips} actions={personActions} />
            {/* Lojas */}
            {data.stores.length > 0 ? data.stores.map((st) => {
                return <ModeCard key={st.id} selected={active === `loja:${st.slug}`} kind="store" image={st.logo} title={st.name} desc={`Modo loja · ${st.open ? 'Aberta agora' : 'Fechada agora'}`} dot={st.open ? '#4ade80' : '#fca5a5'} onClick={() => onSelect(`loja:${st.slug}`)} chips={storeChips(st)} actions={storeActions(st)} />
            }) : <ModeCta kind="store" title="Criar minha loja" desc="Cadastre sua loja grátis" onClick={() => onGo('/criar-loja')} />}
            {/* Motorista: um card por veículo */}
            {data.vehicles.length > 0 ? data.vehicles.map((v) => (
                <ModeCard key={v.slug} selected={active === `motorista:${v.slug}`} kind="car" image={v.photo} title={`${VEHICLE_LABEL[v.kind] || 'Veículo'}${v.model ? ` · ${v.model}` : ''}`} desc={`Modo motorista · ${data.driverActive ? 'ativado' : 'desligado'}`} dot={data.driverActive ? '#4ade80' : '#fca5a5'} onClick={() => onSelect(`motorista:${v.slug}`)} chips={calledN > 0 ? [{ key: 'called', icon: ic(Car), count: calledN, label: calledN === 1 ? 'pedido privado' : 'pedidos privados', color: '#f97316', onClick: () => onGo(calledPath) }] : undefined} actions={vehicleActions(v)} />
            )) : <ModeCta kind="car" title="Ser motorista" desc="Cadastre seu veículo e receba corridas" onClick={() => onGo('/canal-do-motorista?aba=painel')} />}
        </div>
    )
}

// Menu de quem não tem conta: o "modo" é o de visitante (já escolhido), mais entrar e criar conta — no mesmo desenho dos modos
function VisitorDrawerContent({ onGo }: { onGo: (path: string) => void; onClose?: () => void }) {
    return (
        <div className="w-full flex flex-col gap-2 px-3.5 pb-3.5">
            {/* o visitante e o criar conta são UM cartão: deixa claro que está sem conta e o próximo passo (quem já tem conta entra pelo "Já tenho conta" do cadastro) */}
            <ModeCard selected kind="user" title="Visitante" desc="Sem conta · crie a sua grátis, leva um minuto" dot="#fde68a"
                onClick={() => onGo('/cadastrar')}
                actions={[
                    { label: 'Criar conta', icon: <UserPlus size={15} />, onClick: () => onGo('/cadastrar'), solid: true },
                    { label: 'Fazer login', icon: <LogInIcon size={15} />, onClick: () => onGo('/login'), solid: false },
                ]} />
            {/* deixa claro que dá para ter loja e ser motorista: cria a conta e já cai no próximo passo */}
            <ModeCta kind="store" title="Criar minha loja" desc="Crie a conta e cadastre sua loja grátis" onClick={() => onGo(`/cadastrar?redirect=${encodeURIComponent('/criar-loja')}`)} />
            <ModeCta kind="car" title="Ser motorista" desc="Crie a conta e cadastre seu veículo" onClick={() => onGo(`/cadastrar?redirect=${encodeURIComponent('/canal-do-motorista?aba=painel')}`)} />
        </div>
    )
}
// (--staging-banner-h: a faixa "ambiente de teste" fica embaixo no staging/local; vale 0 em produção)
// Espaço que a barra de baixo ocupa (var --shell-bottom): quem tem algo fixo embaixo se afasta dele
const SHELL_BOTTOM = BAR_SPACE
const LOGO_RING = { border: '2px solid #fff', overflow: 'hidden', boxShadow: '0 1px 6px rgba(0,0,0,0.18)' } as const
// Páginas "raiz" que mostram a barra de baixo (as demais têm o próprio rodapé, mapa ou campo de digitar)
// Nas páginas de compra, o carrinho vira uma faixa FUNDIDA à barra de baixo (uma peça só) quando há itens
const BAR_PATHS = ['/', '/saldo', '/comissoes', '/convidados', '/missoes', '/forum', '/social', '/flash', '/entregas', '/comprar', '/lojas', '/produtos', '/digitais', '/servicos-disponiveis', '/atividade', '/carrinho', '/conversas', '/aceitar-corridas', '/ganhos', '/canal-do-motorista', '/painel-perfil', '/modoprestador', '/imoveis', '/meus-imoveis', '/anunciar-imovel']

// Foto do modo (perfil, logo da loja, foto do carro) — ou o ícone do modo quando não há imagem. Troca de modo = pequeno "estouro".
function ModeAvatar({ userId, image, noRing, modeIcon, popToken, colors, size = 40 }: {
    userId: string | null; image: string | null | undefined; noRing: boolean; modeIcon: ReactNode; popToken: number; colors: any; size?: number
}) {
    const planRing = usePlanRing(userId)
    const inner = planRing && !noRing ? size - 6 : size
    return (
        <PlanAvatarRing userId={noRing ? null : userId} width={2} linkToProfile={false}>
            <span
                key={popToken}
                className="rounded-full overflow-hidden flex items-center justify-center flex-shrink-0"
                style={{ width: inner, height: inner, background: image ? `${colors.border}60` : GRADIENT, color: '#fff', animation: popToken ? 'shellPop 420ms cubic-bezier(0.34, 1.56, 0.64, 1)' : undefined }}
            >
                {image ? <img src={image} alt="" className="w-full h-full object-cover" /> : modeIcon}
            </span>
        </PlanAvatarRing>
    )
}

// Avisa a casca quando há uma conversa aberta (?c=): a barra de baixo sai da frente do campo de digitar. Fica à parte porque
// useSearchParams precisa de um Suspense em volta.
function ChatThreadWatcher({ onChange }: { onChange: (open: boolean, aba: string | null) => void }) {
    const sp = useSearchParams()
    const open = !!sp.get('c')
    const aba = sp.get('aba')
    useEffect(() => { onChange(open, aba) }, [open, aba, onChange])
    return null
}

export default function ModeShell({ children }: {
    children: ReactNode
    /** (herdado) busca da página: a barra nova não tem lupa; quem usa a busca da home a encontra no topo da própria página */
    search?: { value: string; onChange: (v: string) => void; placeholder?: string; inline?: boolean; focus?: () => void }
}) {
    const router = useRouter()
    const pathname = usePathname()
    const { colors } = useTheme()
    const { userId, profileSlug, profileName, avatarUrl, loading: profileLoading } = useProfile()
    const go = (path: string) => router.push(path)

    // Selos do topo: não lidas do chat e itens do carrinho
    const topUnread = useChatUnread(userId)
    const orderCounts = useOrderStatusCounts(userId)
    const myOrders = useMyActiveOrders(userId)
    const ordersActive = orderCounts.pending + orderCounts.preparing + orderCounts.ready
    const cartMap = useCartStore((st) => st.itemsByStore)
    const [cartReady, setCartReady] = useState(false)
    useEffect(() => setCartReady(true), [])
    const topCart = cartReady ? Object.values(cartMap).reduce((a, items) => a + items.reduce((n, i) => n + i.quantity, 0), 0) : 0
    const cartTotal = cartReady ? Object.values(cartMap).reduce((a, items) => a + items.reduce((n, i) => n + cartItemLineTotal(i), 0), 0) : 0

    // Hub: abre pela ilha do topo ou pela foto da barra de baixo. Carrega o que a pessoa tem (loja, veículo, modo prestador) pra mostrar só isso.
    const [drawerOpen, setDrawerOpen] = useState(false)
    const [pendingTab, setPendingTab] = useState<BarKey | null>(null)   // a aba tocada acende antes de a página chegar
    // o player completo (cresce da barra) está aberto?
    const [playerFull, setPlayerFull] = useState(false)
    // Conversa aberta (?c=): a barra de baixo sai da frente
    const [threadOpen, setThreadOpen] = useState(false)
    // o ?aba= da página Atividade (a barra da loja marca Conversas quando a Atividade está nas conversas)
    const [abaParam, setAbaParam] = useState<string | null>(null)
    const [drawerData, setDrawerData] = useState<DrawerData>({ stores: [], vehicles: [], driverActive: false, providerOn: false })
    const [dataLoaded, setDataLoaded] = useState(false)
    // Pedidos de cada loja da pessoa (novos, em preparo, prontos): aparecem no cartão da loja do menu
    const [storeOrders, setStoreOrders] = useState<Record<string, { pending: number; preparing: number; ready: number; services: number; way: number }>>({})
    // Modo selecionado (guardado no aparelho, por conta): 'perfil' | 'prestador' | 'loja:<slug>' | 'motorista:<vehicle_slug>'
    const [activeMode, setActiveMode] = useState('perfil')
    // Com uma loja escolhida no menu, as conversas já abrem na sala dessa loja (?sala=<slug>)
    const chatPath = activeMode.startsWith('loja:') ? `/conversas?sala=${encodeURIComponent(activeMode.slice(5))}` : '/conversas'
    const [modeTick, setModeTick] = useState(0)
    // Resumo do topo da última visita: desenha o cabeçalho na hora (sem esperar o banco) e depois confere
    const [snap, setSnap] = useState<HeaderSnap | null>(null)
    useEffect(() => {
        try {
            const raw = localStorage.getItem('iuser_header_last')
            if (raw) {
                const parsed = JSON.parse(raw) as HeaderSnap
                setSnap(parsed)
                if (parsed.mode) setActiveMode(parsed.mode)
                // as imagens já começam a baixar antes mesmo dos dados chegarem
                if (parsed.image) { const im = new Image(); im.src = parsed.image }
            }
        } catch { /* sem armazenamento */ }
    }, [])
    useEffect(() => {
        if (!userId) return
        try { setActiveMode(localStorage.getItem(`iuser_mode_${userId}`) || 'perfil') } catch { /* sem armazenamento */ }
    }, [userId])
    useEffect(() => {
        if (!userId) {
            setDrawerData({ stores: [], vehicles: [], driverActive: false, providerOn: false })
            setDataLoaded(!profileLoading)
            return
        }
        let cancelled = false
        ;(async () => {
            const [{ data: sts }, { data: veh }, { data: drv }, { data: prof }] = await Promise.all([
                supabase.from('stores').select('id, name, "storeSlug", logo_url, business_hours').eq('owner_id', userId),
                supabase.from('driver_vehicles').select('vehicle_kind, vehicle_slug, car_model, car_plate, car_photo_url').eq('driver_id', userId),
                supabase.from('driver_pricing').select('driver_mode_active').eq('driver_id', userId).maybeSingle(),
                supabase.from('profiles').select('service_mode_active').eq('id', userId).maybeSingle(),
            ])
            if (cancelled) return
            setDrawerData({
                stores: (sts || []).map((st: any) => ({
                    id: st.id, name: st.name, slug: st.storeSlug,
                    logo: toPublicImage('store-logos', st.logo_url),
                    open: isStoreOpenNow(st.business_hours as BusinessHours | null),
                })),
                vehicles: (veh || []).map((v: any) => ({
                    kind: v.vehicle_kind, slug: v.vehicle_slug || v.vehicle_kind, model: v.car_model || null, plate: v.car_plate || null,
                    photo: v.car_photo_url ? supabase.storage.from('driver-car-photos').getPublicUrl(v.car_photo_url).data.publicUrl : null,
                })),
                driverActive: !!(drv as any)?.driver_mode_active,
                providerOn: !!(prof as any)?.service_mode_active,
            })
            setDataLoaded(true)
        })().catch(() => { if (!cancelled) setDataLoaded(true) /* o menu só mostra o perfil */ })
        return () => { cancelled = true }
    }, [userId, profileLoading])

    const storeIdsKey = drawerData.stores.map((st) => st.id).join(',')
    useEffect(() => {
        if (!storeIdsKey) return
        let cancelled = false
        const load = async () => {
            if (document.hidden && !drawerOpen) return
            const ids = storeIdsKey.split(',')
            const [{ data }, { data: svc }] = await Promise.all([
                supabase.from('orders').select('id, store_id, status').in('store_id', ids).in('status', ['pending', 'preparing', 'ready']),
                // pedidos de SERVIÇO (agendamentos que a loja ainda precisa aceitar)
                supabase.from('appointments').select('store_id').in('store_id', ids).eq('status', 'pending'),
            ])
            if (cancelled || !data) return
            const rows = data as { id: string; store_id: string; status: 'pending' | 'preparing' | 'ready' }[]
            // "a caminho do cliente": pronto cuja entrega já está com o motorista (stage in_transit)
            const readyIds = rows.filter((r) => r.status === 'ready').map((r) => r.id)
            const onWay = new Set<string>()
            if (readyIds.length > 0) {
                const { data: disp } = await supabase.from('order_delivery_dispatches').select('order_id').in('order_id', readyIds.slice(0, 200)).eq('stage', 'in_transit')
                for (const d of (disp || []) as { order_id: string }[]) onWay.add(d.order_id)
            }
            if (cancelled) return
            const next: Record<string, { pending: number; preparing: number; ready: number; services: number; way: number }> = {}
            const slot = (id: string) => next[id] || (next[id] = { pending: 0, preparing: 0, ready: 0, services: 0, way: 0 })
            for (const r of rows) {
                if (r.status === 'ready' && onWay.has(r.id)) slot(r.store_id).way += 1
                else slot(r.store_id)[r.status] += 1
            }
            for (const r of (svc || []) as { store_id: string }[]) slot(r.store_id).services += 1
            setStoreOrders(next)
        }
        load()
        const t = setInterval(() => { if (!document.hidden) void load() }, 15_000)
        return () => { cancelled = true; clearInterval(t) }
    }, [drawerOpen, storeIdsKey])

    // O que pede atenção em cada modo (as fichinhas dos cartões do menu): conversas não lidas da caixa de cada um e as notificações do perfil. Só carrega com o menu aberto.
    const [hubCounts, setHubCounts] = useState<{ rooms: Record<string, number>; notifs: number }>({ rooms: {}, notifs: 0 })
    useEffect(() => {
        if (!userId || !drawerOpen) return
        let cancelled = false
        const withUnread = (rows: unknown) => ((rows as { unread: number }[] | null) || []).reduce((a, r) => a + (r.unread > 0 ? 1 : 0), 0)
        const load = async () => {
            const rooms: Record<string, number> = {}
            const ids = storeIdsKey ? storeIdsKey.split(',') : []
            const [{ data: mine }, { data: notifs }] = await Promise.all([
                supabase.rpc('get_my_conversations', { p_scope: 'profile' }),
                supabase.rpc('get_my_notifications', { p_limit: 100 }),
            ])
            rooms.perfil = withUnread(mine)
            await Promise.all(ids.map(async (id) => {
                const { data } = await supabase.rpc('get_my_conversations', { p_scope: 'store', p_store: id })
                rooms[id] = withUnread(data)
            }))
            if (!cancelled) setHubCounts({ rooms, notifs: ((notifs as { read_at: string | null }[] | null) || []).filter((n) => !n.read_at).length })
        }
        void load()
        const t = setInterval(() => { if (!document.hidden) void load() }, 20_000)
        return () => { cancelled = true; clearInterval(t) }
    }, [userId, drawerOpen, storeIdsKey])

    // Fecha com ESC e trava a rolagem da página enquanto o menu está aberto
    useEffect(() => {
        if (!drawerOpen) return
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false) }
        window.addEventListener('keydown', onKey)
        const unlock = lockBodyScroll()
        return () => { window.removeEventListener('keydown', onKey); unlock() }
    }, [drawerOpen])
    // O topo responde ao modo escolhido no menu: loja (logo + nome), motorista (foto do carro + modelo e placa),
    // prestador (foto do perfil + "Modo prestador") ou o perfil de sempre.
    const activeStore = activeMode.startsWith('loja:') ? drawerData.stores.find((st) => `loja:${st.slug}` === activeMode) : undefined
    const activeVehicle = activeMode.startsWith('motorista:') ? drawerData.vehicles.find((v) => `motorista:${v.slug}` === activeMode) : undefined
    const computed: HeaderSnap = (() => {
        const base = { userId: userId || '', mode: activeMode, noRing: false, label: 'Meu perfil', icon: 'user' as const }
        if (activeStore) return { ...base, line1: 'Sua loja', line2: activeStore.name, image: activeStore.logo, noRing: true, label: 'Menu da loja', icon: 'store' as const }
        if (activeVehicle) return {
            ...base,
            line1: profileSlug ? `@${profileSlug}` : 'Motorista',
            line2: [activeVehicle.model].filter(Boolean).join(' · ') || (VEHICLE_LABEL[activeVehicle.kind] || 'Veículo'),
            image: activeVehicle.photo, noRing: true, label: 'Menu do motorista', icon: 'car' as const,
        }
        if (userId && activeMode === 'prestador' && drawerData.providerOn) {
            return { ...base, line1: profileSlug ? `@${profileSlug}` : 'Meu perfil', line2: 'Modo prestador', image: avatarUrl || null }
        }
        return { ...base, mode: 'perfil', line1: userId ? 'Bem-vindo de volta' : 'Você está como', line2: profileSlug ? `@${profileSlug}` : 'Visitante', image: avatarUrl || null }
    })()
    // Enquanto o banco não respondeu, usa o resumo guardado da última visita (se for da mesma pessoa)
    const useSnap = !dataLoaded && !!snap && (!userId || snap.userId === userId)
    const view = useSnap ? snap! : computed
    const iconFor = (k: HeaderSnap['icon']) => k === 'store' ? <StoreIcon size={22} /> : k === 'car' ? <Car size={22} /> : <User size={22} />
    const headerView = { line1: view.line1, line2: view.line2, image: view.image, noRing: view.noRing, label: view.label, modeIcon: iconFor(view.icon) }

    // Guarda o resumo pra próxima abertura do app (e pré-carrega a imagem)
    useEffect(() => {
        if (!dataLoaded || !userId) return
        try { localStorage.setItem('iuser_header_last', JSON.stringify(computed)) } catch { /* sem armazenamento */ }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dataLoaded, userId, computed.mode, computed.line1, computed.line2, computed.image])

    // Quem chega direto numa página de modo (link, voltar do navegador) fica com aquele modo selecionado no topo
    useEffect(() => {
        if (!dataLoaded || !userId) return
        const candidates = [
            'perfil',
            ...(drawerData.providerOn ? ['prestador'] : []),
            ...drawerData.stores.map((st) => `loja:${st.slug}`),
            ...drawerData.vehicles.map((v) => `motorista:${v.slug}`),
        ]
        const match = candidates.find((m) => modePath(m, drawerData) === pathname)
        if (match && match !== activeMode) {
            setActiveMode(match)
            try { localStorage.setItem(`iuser_mode_${userId}`, match) } catch { /* sem armazenamento */ }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dataLoaded, userId, pathname])

    // Página atual (a 3.0 serve /carrinho por /v3/carrinho e a home por /v3; o endereço visível é o canônico)
    const shellPath = (pathname || '').replace(/^\/v3(?=\/|$)/, '') || '/'
    // Ao ir para o carrinho, a página SOBE a partir da barra (cresce de baixo para cima) em vez de só aparecer
    const prevShellPath = useRef<string | null>(null)
    const [rising, setRising] = useState(false)
    useLayoutEffect(() => { // antes da pintura: a página nova nunca aparece inteira por um instante
        const prev = prevShellPath.current
        prevShellPath.current = shellPath
        // sobe da barra só ao ENTRAR na Atividade vindo de fora (trocar de subaba — conversas, pedidos, carrinho — não repete a animação)
        if (prev === null || isActivityPath(prev) || !isActivityPath(shellPath)) return
        setRising(true)
        const t = setTimeout(() => setRising(false), 750)
        return () => clearTimeout(t)
    }, [shellPath])
    // A barra acompanha o MODO: pessoa (Atividade · Conversas), loja (Painel · Pedidos · Conversas) ou motorista (Corridas · Entregas · Ganhos)
    const { kind: barKind, storeSlug: barStore } = barKindOf(activeMode, drawerData.stores.map((st) => st.slug))
    const barActive = activeBarKey(barKind, shellPath, barStore, abaParam)
    const onCartPage = shellPath.startsWith('/carrinho') || (shellPath === '/atividade' && abaParam === 'carrinho')   // a faixa não repete o carrinho na própria aba do carrinho
    // A barra de baixo só nas páginas "raiz"
    const forcedBar = useShellBar()   // a página do VEÍCULO (endereço dinâmico) pede a barra
    const barShown = (forcedBar || BAR_PATHS.includes(shellPath) || shellPath.startsWith('/painel-loja/') || shellPath.startsWith('/editar-loja/') || isOwnVehiclePage(shellPath, drawerData.vehicles.map((v) => v.slug))) && !((shellPath === '/conversas' || (shellPath === '/atividade' && abaParam === 'conversas')) && threadOpen)
    // 23/11/2026 (decisão do dono): com itens no carrinho a faixa aparece SEMPRE, em toda página com a barra (menos no próprio carrinho: onCartPage)
    const cartStrip = barShown && topCart > 0
    // Pedidos NOVOS da loja que a pessoa atende: no modo dessa loja, vêm antes das mensagens na ilha
    const storeNew = (() => {
        const modeSlug = activeMode.startsWith('loja:') ? activeMode.slice(5) : null
        const st = (modeSlug && drawerData.stores.find((x) => x.slug === modeSlug)) || drawerData.stores.find((x) => (storeOrders[x.id]?.pending || 0) + (storeOrders[x.id]?.services || 0) > 0)
        if (!st) return null
        return { products: storeOrders[st.id]?.pending || 0, services: storeOrders[st.id]?.services || 0, name: st.name, path: `/painel-loja/${encodeURIComponent(st.slug)}`, prefer: !!modeSlug && st.slug === modeSlug }
    })()
    // AVISOS (lib/toast): enquanto há uma mensagem a ilha vira o MENSAGEIRO dela (cor e símbolo do tipo, some sozinha; tocar dispensa) e depois volta ao que era
    const { msg: islandMsg, waiting: msgWaiting } = useIslandMessage()
    useEffect(() => {
        if (!islandMsg) return
        const t = setTimeout(() => toast.dismiss(islandMsg.id), msgWaiting > 0 ? Math.min(islandMsg.duration, 2400) : islandMsg.duration)
        return () => clearTimeout(t)
    }, [islandMsg?.id, msgWaiting > 0])   // eslint-disable-line react-hooks/exhaustive-deps
    const msgStyle = islandMsg ? toastStyle(islandMsg.kind) : null
    const live = useShellLive(userId, orderCounts, topUnread, chatPath, storeNew, { count: topCart, total: cartTotal })
    const openHub = () => { window.scrollTo({ top: 0 }); setPlayerFull(false); setDrawerOpen(true) }
    // Escolher um modo: marca como selecionado e abre a página dele (cada modo tem a sua)
    const selectMode = (mode: string) => {
        if (mode !== activeMode) {
            setActiveMode(mode)
            setModeTick((n) => n + 1)
            try { localStorage.setItem(`iuser_mode_${userId}`, mode) } catch { /* sem armazenamento */ }
        }
        const target = modePath(mode, drawerData)
        setDrawerOpen(false)
        if (pathname !== target) router.push(target)
    }
    // Pelo hub: fecha e vai
    const goAndClose = (path: string) => {
        setDrawerOpen(false)
        router.push(path)
    }

    // Sem ilha em cima: a página começa logo abaixo da área segura. Os avisos (toast) aparecem na FAIXA da barra de baixo; onde a barra não existe
    // (páginas de produto/loja/mapas, conversa aberta) ou o Percurso cobre a tela, a pílula do topo (IslandToastFallback) cuida deles.
    const compactLabel = useShellCompact()
    const compact = !!compactLabel
    const navH = 'calc(10px + env(safe-area-inset-top))'
    useEffect(() => (barShown && !compact ? registerIslandConsumer() : undefined), [barShown, compact])
    // A faixa da barra: o que está vivo além do carrinho e dos status (a corrida e os pedidos novos da loja)
    // + os PEDIDOS que EU fiz, em andamento (enviado → preparando → pronto/a caminho): ficam na faixa, na cor da etapa, até o pedido ser finalizado
    const orderExtras: BarExtra[] = orderStripItems(myOrders).map((o) => ({ key: o.key, label: o.label, text: o.text, color: o.color, path: o.path, icon: o.icon, step: o.step, steps: 4, counts: o.counts }))
    // o pedido PRIVADO de motorista só aparece na barra no modo motorista (nos outros modos ele fica no cartão do motorista, no menu Eu)
    const calledRides = useCalledPrivate(userId)
    const calledPrivate = { n: calledRides.n, path: calledRides.id ? `/aceitar-corridas?tab=privado&ride=${calledRides.id}` : '/aceitar-corridas?tab=privado' }
    // a faixa da loja: o que chegou por ÚLTIMO fica à ESQUERDA (pedidos e serviços pela hora em que o número subiu); depois os pedidos próprios
    const stampOf = (x: object): number => (x as { t?: number }).t ?? 0
    const storeParts = (live?.parts || []).filter((x) => x.key === 'store-p' || x.key === 'store-s').sort((a, b) => stampOf(b) - stampOf(a))
    // o pedido privado vale para a pessoa em qualquer modo que não seja o da loja (ele é da conta, não da loja)
    const otherParts = (live?.parts || []).filter((x) => x.key === 'ride' || (x.key === 'called' && barKind !== 'loja'))
    const toExtra = (x: { key?: string; text: string; color: string; path?: string; hot?: boolean }): BarExtra => ({ key: x.key as string, text: x.text, color: x.color, path: x.path || live!.path, hot: x.hot })
    const barExtras: BarExtra[] = [...storeParts.map(toExtra), ...orderExtras, ...otherParts.map(toExtra)]
    // A faixa de cima da barra (carrinho nas páginas de compra + status dos pedidos) ocupa espaço extra embaixo da página
    const stripShown = barShown && stripVisible({ onCartPage, cartExpanded: cartStrip, cartCount: topCart, extras: barExtras.length })
    // altura reservada embaixo da página: 1 ou 2 linhas da faixa, conforme o que aparece
    const stripH = stripHeightFor(barExtras, cartStrip && !onCartPage)

    // MINI-PLAYER: a última coisa vista/ouvida (música toca aqui de verdade; aula e flash levam de volta à página, que retoma de onde parou)
    const pItem = usePlayerStore((st) => st.item)
    const pPlaying = usePlayerStore((st) => st.playing)
    const pPos = usePlayerStore((st) => st.pos)
    const pDur = usePlayerStore((st) => st.dur)
    const pIndex = usePlayerStore((st) => st.qIndex)
    const pQueue = usePlayerStore((st) => st.queue)
    useEffect(() => { if (!pItem) setPlayerFull(false) }, [pItem])
    const barPlayer: BarPlayer | null = pItem && barShown && !miniHidden(pItem, shellPath) ? {
        kind: pItem.kind, title: pItem.title, sub: subtitleOf(pItem, pPlaying), cover: pItem.cover,
        playing: pPlaying, pos: pPos, dur: pDur,
        seekable: pItem.kind === 'musica', hasNext: pIndex + 1 < pQueue.length, hasPrev: pIndex > 0,
        openLabel: pItem.kind === 'musica' ? (pQueue.length > 1 ? 'Abrir o álbum' : 'Abrir a página da música') : pItem.kind === 'aula' ? 'Abrir a sala de aula' : 'Abrir o feed do Flash',
        onToggle: () => {
            if (pItem.kind === 'musica') usePlayerStore.getState().toggle()
            else { setPlayerFull(false); go(pItem.href) }   // aula e flash: a página retoma de onde parou
        },
        onNext: () => usePlayerStore.getState().next(),
        onPrev: () => usePlayerStore.getState().prev(),
        onSeek: (sec) => usePlayerStore.getState().seek(sec),
        onOpenPage: () => { setPlayerFull(false); go(pItem.href) },
        onClose: () => { usePlayerStore.getState().close(); setPlayerFull(false) },
        full: playerFull, onFull: setPlayerFull,
    } : null
    const playerShown = !!barPlayer

    const idle = headerView
    // 23/11/2026 (decisão do dono): a aba "Eu" mostra o NOME do modo — o primeiro nome da pessoa, a loja ou o veículo
    const barName = !userId ? null
        : activeStore ? activeStore.name
        : activeVehicle ? (activeVehicle.model || VEHICLE_LABEL[activeVehicle.kind] || 'Veículo')
        : (profileName?.trim().split(/\s+/)[0] || null)
    // O conteúdo do menu de modos (vive dentro da barra: BottomNavBar o faz crescer para cima)
    const hubInner = (
        <>
        <HubHeader
            title={userId ? 'Com qual modo você quer usar o iUser?' : 'Você está como visitante'}
            sub={userId && profileSlug ? `@${profileSlug}` : undefined}
            onClose={() => setDrawerOpen(false)}
        />
        <div className="overflow-y-auto overscroll-contain flex-1 min-h-0">
            {!userId && (
                <VisitorDrawerContent onGo={goAndClose} onClose={() => setDrawerOpen(false)} />
            )}
            {userId && (
                <MenuDrawerContent
                    data={drawerData}
                    active={activeMode}
                    storeOrders={storeOrders}
                    calledN={calledPrivate.n}
                    calledPath={calledPrivate.path}
                    slug={profileSlug}
                    avatarUrl={avatarUrl}
                    counts={{ rooms: hubCounts.rooms, cart: topCart, orders: orderCounts, notifs: hubCounts.notifs }}
                    onSelect={selectMode}
                    onGo={goAndClose}
                />
            )}
            <div className="px-3.5 pb-3.5 pt-1">
                <PwaDownloadLink />
            </div>
        </div>
        </>
    )
    const hubVars = {
        ['--hub-bg' as string]: colors.background,
        ['--hub-fg' as string]: colors.textPrimary,
        ['--hub-soft' as string]: `${colors.border}40`,
        ['--hub-panel' as string]: colors.surface,
        ['--hub-line' as string]: colors.border,
    } as React.CSSProperties


    // As abas da barra (Explorar + três do modo): para onde cada uma leva e o selo
    const ICON: Record<BarKey, ReactNode> = {
        home: <Search size={22} />, activity: <Package size={22} />,   // aba Itens = a caixa (19/11/2026; antes o sino da Atividade)
        panel: <LayoutDashboard size={22} />, orders: <ClipboardList size={22} />, chat: <MessageCircle size={22} />,
        rides: <Car size={22} />, deliveries: <Bike size={22} />, earnings: <Wallet size={22} />,
    }
    const barStoreId = barStore ? drawerData.stores.find((st) => st.slug === barStore)?.id : null
    const barStoreNew = barStoreId ? (storeOrders[barStoreId]?.pending || 0) + (storeOrders[barStoreId]?.services || 0) : 0
    const openTab = (key: BarKey) => {
        if (key !== barActive) { setPendingTab(key); startNavProgress() }   // a aba acende NA HORA e a barrinha do topo corre
        setDrawerOpen(false)   // tocar em outro ícone da barra fecha o menu Eu (19/11/2026)
        if (key === barActive) { window.scrollTo({ top: 0, behavior: 'smooth' }); return }   // tocar na aba da página em que já está volta ao topo
        if (key === 'activity') {
            // a aba Atividade leva ao que pede atenção (pedido em andamento, carrinho); senão, à última subaba usada
            let last: AtividadeAba | null = null
            try { last = localStorage.getItem(LAST_ABA_KEY) as AtividadeAba | null } catch { /* sem armazenamento */ }
            if (!userId) { go(topCart > 0 ? '/carrinho' : '/login'); return }   // visitante: só o carrinho existe sem conta
            go(smartPath({ orders: orderCounts, cart: topCart, last }))
            return
        }
        const path = barPathOf(key, barStore)
        if (path) go(path)
    }
    // O botão ATIVIDADE é o SININHO (mesmo tamanho e estilo dos outros ícones) com os selos EM CIMA, cada um na sua cor: pedidos em andamento (verde; roxo se há um pronto)
    // e itens no carrinho (laranja). As mensagens não lidas são o selo da aba Conversas. Tocar leva ao que pede atenção (smartAba).
    // um selo por STATUS (na cor do status, com a quantidade): pronto, em preparo, novo; e o carrinho
    const activityBadges = [
        { count: orderCounts.ready, color: ORDER_COLORS.pronto },
        { count: orderCounts.preparing, color: ORDER_COLORS.preparo },
        { count: orderCounts.pending, color: ORDER_COLORS.novo },
        { count: topCart, color: '#f97316' },
    ]
    useEffect(() => { setPendingTab(null) }, [pathname])
    // as páginas da barra já ficam pré-carregadas (o toque abre na hora)
    useEffect(() => {
        for (const def of barTabsFor(barKind)) { const p = barPathOf(def.key, barStore); if (p) try { router.prefetch(p) } catch { /* ok */ } }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [barKind, barStore])
    // modo loja: a aba Pedidos mostra, como a Atividade, um selo por status (prontos, em preparo, novos e serviços)
    const barStoreCounts = barStoreId ? (storeOrders[barStoreId] || { pending: 0, preparing: 0, ready: 0, services: 0, way: 0 }) : null
    // mesmas cores e ordem do funil do painel: novos → em preparo → prontos → a caminho do cliente; serviços por último
    const storeOrderBadges = barStoreCounts ? [
        { count: barStoreCounts.pending, color: ORDER_COLORS.novo },
        { count: barStoreCounts.preparing, color: '#ca8a04' },
        { count: barStoreCounts.ready, color: ORDER_COLORS.pronto },
        { count: barStoreCounts.way, color: '#3b82f6' },
        { count: barStoreCounts.services, color: SERVICE_COLOR },
    ] : undefined
    const barTabs: BarTab[] = barTabsFor(barKind).map((def) => {
        const badge = def.key === 'orders' ? { count: barStoreNew, color: '#22c55e' }
            : def.key === 'chat' ? { count: topUnread, color: '#16a34a' }
            : null
        const multi = def.key === 'orders' && storeOrderBadges ? storeOrderBadges : def.key === 'activity' && userId ? activityBadges : undefined
        return { key: def.key, label: def.label, icon: ICON[def.key], active: (pendingTab ?? barActive) === def.key, onClick: () => openTab(def.key), badge: multi ? 0 : (badge?.count || 0), badgeColor: badge?.color, badges: multi }
    })

    return (
        <>
        <style>{`
            @keyframes shellPop { 0% { transform: scale(0.55); opacity: 0.4 } 100% { transform: scale(1); opacity: 1 } }
            @keyframes shellRise { 0% { clip-path: inset(100% 0 0 0 round 36px); transform: translateY(46px); } 100% { clip-path: inset(0% 0 0 0 round 0px); transform: translateY(0); } }
            @media (prefers-reduced-motion: reduce) { .shell-rise-off { animation: none } }
        `}</style>
        <Suspense fallback={null}><ChatThreadWatcher onChange={(open, aba) => { setThreadOpen(open); setAbaParam(aba) }} /></Suspense>

        {/* A página: começa logo abaixo da área segura (a ilha do topo foi mesclada à barra de baixo); sem cartão deslizando (o menu virou o hub).
            SEM z-index: ele criava uma camada (z 2) que prendia TODA janela aberta de dentro de uma página (pedido, extrato, equipe...) ABAIXO da barra
            (z 40), que ficava por cima dos botões delas. Sem a camada, o z-50/z-[110] das janelas vale de verdade. */}
        <div
            className="relative"
            style={{
                background: colors.background,
                paddingTop: navH,
                minHeight: '100dvh',
                ['--shell-top' as string]: `calc(${navH} + var(--maintenance-h, 0px))`,   // + a faixa de manutenção, quando aparece (MaintenanceNotice)
                paddingBottom: barShown ? `calc(${SHELL_BOTTOM} + ${stripShown ? stripH : 0}px + ${playerShown ? PLAYER_H : 0}px)` : 40,
                ['--shell-bottom' as string]: barShown ? `calc(${SHELL_BOTTOM} + ${stripShown ? stripH : 0}px + ${playerShown ? PLAYER_H : 0}px)` : '0px',
                animation: rising ? 'shellRise 700ms cubic-bezier(0.22, 1, 0.36, 1)' : undefined,
            }}
        >
            <BarKindProvider kind={barKind} storeSlug={barStore}>
            <div className="max-w-5xl mx-auto px-4 pt-2">
                {children}
            </div>
            </BarKindProvider>
        </div>

        {/* BARRA de baixo: faixa de cima (carrinho nas páginas de compra + status dos pedidos) e seis botões iguais: carrinho, conversas, MODO ativo (abre o hub), radar, Social e lupa */}
        {barShown && (
            <BottomNavBar
                colors={colors}
                tabs={barTabs}
                cartCount={topCart}
                cartTotal={cartTotal}
                cartExpanded={cartStrip}
                onCartPage={onCartPage}
                mode={{ avatar: <ModeAvatar userId={userId} image={idle.image} noRing={true} modeIcon={idle.modeIcon} popToken={modeTick} colors={colors} size={28} />, kind: view.icon, label: idle.label, name: barName, onOpen: drawerOpen ? () => setDrawerOpen(false) : openHub }}
                hub={{ open: drawerOpen, label: 'Menu do iUser', vars: hubVars, children: hubInner }}
                player={barPlayer}
                onCart={() => { setDrawerOpen(false); go('/carrinho') }}
                message={islandMsg && msgStyle ? { id: islandMsg.id, text: islandMsg.text, description: islandMsg.description, icon: islandMsg.icon, glyph: msgStyle.glyph, color: msgStyle.color, action: islandMsg.action ? { label: islandMsg.action.label, onClick: islandMsg.action.onClick } : undefined } : null}
                extras={barExtras}
                customCard={islandMsg?.custom ? islandMsg.custom(islandMsg.id) : null}
                onDismiss={() => { if (islandMsg) toast.dismiss(islandMsg.id) }}
                onGo={(path) => { setDrawerOpen(false); go(path) }}
            />
        )}

        {/* o ÚNICO <audio> do app: a música continua tocando quando a pessoa troca de página */}
        <GlobalPlayerHost />

        {/* HUB: o menu de modos é a PRÓPRIA barra crescendo para cima (o conteúdo vive dentro dela, em BottomNavBar); aqui só fica o fundo escurecido, que fecha ao tocar */}
        <button aria-label="Fechar menu" aria-hidden={!drawerOpen} tabIndex={drawerOpen ? 0 : -1} onClick={() => { setDrawerOpen(false); setPlayerFull(false) }} className="fixed inset-0 z-[70] w-full h-full cursor-default" style={{ background: 'rgba(0,0,0,0.5)', opacity: drawerOpen || (playerFull && playerShown) ? 1 : 0, pointerEvents: drawerOpen || (playerFull && playerShown) ? 'auto' : 'none', visibility: drawerOpen || (playerFull && playerShown) ? 'visible' : 'hidden', transition: `opacity 350ms ease, visibility 0s linear ${drawerOpen || (playerFull && playerShown) ? 0 : 350}ms` }} />
        </>
    )
}
