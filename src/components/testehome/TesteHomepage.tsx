// Protótipo da NOVA homepage do iUser (29–30/11/2026): estilo Windows Phone / Nokia Lumia — blocos quadrados, cores chapadas, sem sombra,
// tipografia grande. Dados de EXEMPLO (nada lê o banco ainda). Layout (do desenho do dono):
//   · topo: fileira de perfis (quadrados)
//   · coluna PRETA: meu avatar + meus modos (Pessoa, Loja, Motorista)
//   · coluna AMARELA: o OUTDOOR do dia anterior (a coisa mais vista: loja, produto, vídeo, publicação...)
//   · abaixo: a LINHA DO TEMPO (branca, larga) — a história do iUser: quem entrou, loja nova, produto novo, publicações
//   · coluna LARANJA à direita: OUTDOOR PESSOAS
//   · rodapé: barra quadrada colada embaixo (avatar e modos), com os degraus de notificação
'use client'

import Link from 'next/link'
import { Fragment, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useChatUnread } from '@/hooks/useChatUnread'
import { useOrderStatusCounts } from '@/hooks/useOrderStatusCounts'
import { useCartStore, cartItemLineTotal } from '@/store/useCartStore'
import { getAvatarUrl } from '@/lib/avatar'
import { useTheme } from '@/app/contexts/theme'
import { fetchStoreCards } from '@/lib/storeCards'
import { loadProductCards, type ProductCard } from '@/app/(main)/inicio/sections/ProductShowcase'
import ListingRowCard from '@/components/ListingRowCard'
import { fetchHomePromotions, type PromotionShowcaseItem } from '@/modules/promotions'
import { loadDigitalShowcase, type ShowcaseItem } from '@/modules/digital'
import { loadFlashes, loadStorePublications } from '@/modules/people'
import type { FlashItem } from '@/modules/flash'
import ForumHomeCard from '@/components/forum/ForumHomeCard'
import { ShoppingBag, Radar, Users, Home as HomeIco, CircleDollarSign, Briefcase, UserPlus } from 'lucide-react'
import { proxyImageUrl } from '@/lib/imageProxy'
import { X, Zap, FileText, Wrench, Search as SearchIcon, Car as CarIcon, Home, Store as StoreIcon, MessageSquare as MsgIcon, Plus, Download, Heart, MessageSquare, Share2, Play, UserRound, Store, Car, Search, Package, LayoutDashboard, ClipboardList, Truck, Gauge } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const C = { black: '#0b0b0b', yellow: '#ffc20e', orange: '#ea7b00', white: '#ffffff', blue: '#0078d7', green: '#107c10', purple: '#5c2d91', teal: '#00b294', red: '#e81123', grey: '#6b6b6b' }

type Who = { name: string; slug: string; initials: string; color: string }
type Post = {
    id: string
    /** tipo da história: entrou (perfil novo), loja (loja nova), produto (produto novo), e os conteúdos compartilhados */
    kind: string
    category: string
    author: Who
    /** o dono do conteúdo que está sendo compartilhado (o primeiro autor); quando é a própria pessoa, some */
    origin?: Who
    title: string
    text?: string
    /** cor do bloco de mídia (no lugar de foto de verdade, enquanto é protótipo) */
    media: string[]
    /** foto real (URL resolvida), quando o conteúdo tem imagem */
    image?: string
    likes: number
    comments: number
    /** o link para onde toca (qualquer coisa pode ser linkada) */
    href: string
    /** quando aconteceu (ISO), para o registro de quem ficou online */
    at?: string
    /** "grátis" / "R$ 50,00" / "assistir" — o que a pessoa pode fazer com o conteúdo */
    action?: string
}

const outdoorDay = { title: 'Pizzaria Forno de Ouro', sub: 'loja · 3.240 visitas ontem', href: '/pizzaria-forno-de-ouro', color: 'linear-gradient(135deg, #ff8c00 0%, #e81123 100%)', kind: 'loja' as const }

// Outdoor PESSOAS: os perfis com mais pontos (get_outdoor 'pessoas'), de verdade do banco
type OutdoorPessoa = { id: string; slug: string; name: string; image: string | null; points: number; rank: number }

function Tile({ href, color, children, className = '', label }: { href: string; color: string; children: React.ReactNode; className?: string; label?: string }) {
    return (
        <Link href={href} aria-label={label} className={`relative block overflow-hidden text-white transition active:opacity-80 ${className}`} style={{ background: color }}>
            {children}
        </Link>
    )
}

function Badge({ n }: { n: number }) {
    if (!n) return null
    return <span className="absolute right-0 top-0 min-w-[22px] h-[22px] px-1 flex items-center justify-center text-[12px] font-black text-white" style={{ background: C.red }}>{n > 99 ? '99+' : n}</span>
}

// ===== NAVBAR DE TESTE: releitura da navbar da v3 (mesmas FUNÇÕES: carrinho, trocar de modo, notificações, abas que mudam com o modo),
// no desenho do Windows Phone (preta, quadrada, colada embaixo, sem sombra). Não é a navbar da v3: é um protótipo.
type Mode = 'pessoa' | 'loja' | 'motorista'
// atalhos do botão + (modo pessoa): cada um leva para uma tela que já existe
const PLUS_SHORTCUTS: { label: string; href: string; icon: LucideIcon; color: string }[] = [
    { label: 'Flash', href: '/flash?novo=1', icon: Zap, color: C.red },
    { label: 'Publicar', href: '/publicacoes', icon: FileText, color: C.teal },
    { label: 'Publicar serviço', href: '/meus-servicos', icon: Wrench, color: C.green },
    { label: 'Pedir serviço', href: '/solicitar-servico', icon: SearchIcon, color: C.blue },
    { label: 'Pedir motorista', href: '/pedir-motorista', icon: CarIcon, color: C.black },
    { label: 'Anunciar imóvel', href: '/anunciar-imovel', icon: Home, color: C.purple },
    { label: 'Criar loja', href: '/criar-loja', icon: StoreIcon, color: C.orange },
    { label: 'Comunidade', href: '/comunidade', icon: MsgIcon, color: C.yellow },
]

// quadrado da grade: foto (ou cor), nome e um detalhe embaixo
/** o último item de uma grade com número ÍMPAR ocupa as duas colunas (não sobra espaço vazio) */
const isLastOdd = (i: number, arr: unknown[]) => arr.length % 2 === 1 && i === arr.length - 1

function GridTile({ img, title, sub, color, href, wide = false }: { img: string | null | undefined; title: string; sub?: string; color: string; href: string; wide?: boolean }) {
    const src = img ? (img.startsWith('http') ? proxyImageUrl(img) : img) : null
    return (
        <Link href={href} className={`relative block h-[104px] overflow-hidden text-white transition active:opacity-80 ${wide ? 'col-span-2' : ''}`} style={{ background: color }}>
            {src && <img src={src} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}
            <div className="absolute inset-x-0 bottom-0 p-2" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.75), rgba(0,0,0,0))' }}>
                <p className="text-[15px] font-black leading-tight line-clamp-2">{title}</p>
                {sub && <p className="text-[11px] font-bold opacity-90 truncate">{sub}</p>}
            </div>
        </Link>
    )
}

// "Preciso de" (os atalhos da v3, em quadrados do Windows Phone)
const NEEDS: { title: string; desc: string; href: string; color: string; icon: LucideIcon }[] = [
    { title: 'Comprar', desc: 'Lojas e produtos perto de você', href: '/comprar', color: '#2563eb', icon: ShoppingBag },
    { title: 'Contratar serviço', desc: 'Descreva o que você precisa', href: '/solicitar-servico', color: '#7c3aed', icon: Wrench },
    { title: 'Pedir motorista', desc: 'Corrida rápida, preço combinado', href: '/pedir-motorista', color: '#0d9488', icon: Car },
    { title: 'Ver ao redor', desc: 'Mapa com lojas, serviços e pessoas', href: '/radar', color: '#0891b2', icon: Radar },
    { title: 'Canal do Motorista', desc: 'Corridas abertas agora', href: '/canal-do-motorista', color: '#16a34a', icon: Car },
    { title: 'Social', desc: 'Flash, publicações e gente do iUser', href: '/social', color: '#f97316', icon: Users },
    { title: 'Flash', desc: 'Fotos, vídeos e textos rápidos', href: '/flash', color: '#ea580c', icon: Zap },
    { title: 'Buscar imóvel', desc: 'Casa, apartamento, salas e kitnets', href: '/imoveis', color: '#16a34a', icon: HomeIco },
    { title: 'Vender', desc: 'Mostre seu produto, serviço ou loja', href: '/meus-servicos', color: '#16a34a', icon: CircleDollarSign },
    { title: 'Fazer serviços', desc: 'Veja os pedidos e se inscreva', href: '/procurar-servico', color: '#ea580c', icon: Briefcase },
    { title: 'Anunciar imóvel', desc: 'Alugue sua casa, apto ou sala', href: '/anunciar-imovel', color: '#16a34a', icon: HomeIco },
    { title: 'Ser motorista', desc: 'Receba corridas na sua região', href: '/canal-do-motorista?aba=painel', color: '#ea580c', icon: Car },
    { title: 'Indicar e ganhar', desc: 'Convide e receba comissão', href: '/convite', color: '#7c3aed', icon: UserPlus },
]

const MODE_TABS: Record<Mode, { label: string; icon: LucideIcon; color: string }[]> = {
    pessoa: [{ label: 'Explorar', icon: Search, color: C.black }, { label: 'Itens', icon: Package, color: C.blue }, { label: 'Conversas', icon: MessageSquare, color: C.teal }],
    loja: [{ label: 'Painel', icon: LayoutDashboard, color: C.black }, { label: 'Pedidos', icon: ClipboardList, color: C.orange }, { label: 'Conversas', icon: MessageSquare, color: C.teal }],
    motorista: [{ label: 'Corridas', icon: Gauge, color: C.black }, { label: 'Entregas', icon: Truck, color: C.green }, { label: 'Conversas', icon: MessageSquare, color: C.teal }],
}

// Contagens REAIS (as mesmas que a v3 mostra nos selos)
type NavCounts = { novo: number; preparo: number; pronto: number; cart: number; cartTotal: number; chat: number; lojaNovo: number; lojaPreparo: number; lojaPronto: number; entregas: number }
const ORDER_NOVO = '#22c55e', ORDER_PREPARO = '#eab308', ORDER_PRONTO = '#a855f7', CART_COLOR = '#f97316', CHAT_COLOR = '#16a34a'

function badgesOf(label: string, c: NavCounts): { n: number; color: string }[] {
    if (label === 'Itens') return [{ n: c.pronto, color: ORDER_PRONTO }, { n: c.preparo, color: ORDER_PREPARO }, { n: c.novo, color: ORDER_NOVO }, { n: c.cart, color: CART_COLOR }]
    if (label === 'Pedidos') return [{ n: c.lojaPronto, color: ORDER_PRONTO }, { n: c.lojaPreparo, color: ORDER_PREPARO }, { n: c.lojaNovo, color: ORDER_NOVO }]
    if (label === 'Entregas') return [{ n: c.entregas, color: ORDER_NOVO }]
    if (label === 'Conversas') return [{ n: c.chat, color: CHAT_COLOR }]
    return []
}
type ModeInfo = { label: string; sub: string; color: string; href: string; icon: typeof UserRound }
const MODE_LABEL: Record<Mode, string> = { pessoa: 'Pessoa', loja: 'Loja', motorista: 'Motorista' }
const MODE_COLOR: Record<Mode, string> = { pessoa: C.blue, loja: C.orange, motorista: C.green }
const MODE_ICON: Record<Mode, typeof UserRound> = { pessoa: UserRound, loja: Store, motorista: Car }

function TesteNavBar({ mode, setMode, counts, modeInfo, signedIn }: { mode: Mode; setMode: (m: Mode) => void; counts: NavCounts; modeInfo: Record<Mode, ModeInfo>; signedIn: boolean }) {
    const cartCount = counts.cart
    const cartTotal = counts.cartTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    const [hub, setHub] = useState(false)
    const [plus, setPlus] = useState(false)
    const tabs = MODE_TABS[mode]
    const info = modeInfo[mode]
    return (
        <>
            {/* o menu de modos: sobe da barra, em quadrados */}
            {hub && (
                <div className="fixed inset-x-0 z-[60] bg-black/60" style={{ top: 0, bottom: 0 }} onClick={() => setHub(false)}>
                    <div className="absolute inset-x-0 bottom-0" style={{ background: C.black, paddingBottom: 'var(--staging-banner-h, 0px)' }} onClick={(e) => e.stopPropagation()}>
                        <p className="px-3 pt-3 pb-2 text-[12px] font-black uppercase tracking-wide text-white">Com qual modo você quer usar o iUser?</p>
                        <div className="grid grid-cols-3 gap-px">
                            {(Object.keys(modeInfo) as Mode[]).map((m) => {
                                const I = modeInfo[m]; const Icon = I.icon; const on = m === mode
                                return (
                                    <button key={m} onClick={() => { setMode(m); setHub(false) }} className="h-[96px] p-2 flex flex-col justify-between text-left text-white" style={{ background: I.color, outline: on ? '3px solid #fff' : 'none', outlineOffset: -3 }}>
                                        <Icon size={20} />
                                        <div><p className="text-[14px] font-black leading-none">{I.label}</p><p className="text-[10px] truncate opacity-90">{I.sub}</p></div>
                                    </button>
                                )
                            })}
                        </div>
                        {signedIn ? (
                            <Link href={info.href} className="block h-11 px-3 flex items-center text-[13px] font-black text-white" style={{ background: '#222' }}>Abrir o painel de {info.label.toLowerCase()}</Link>
                        ) : (
                            /* visitante: o mesmo menu da v3 (entrar, criar conta, criar loja, ser motorista) */
                            <>
                                <div className="px-3 pt-2 pb-3">
                                    <p className="text-[15px] font-black text-white">Você está como visitante</p>
                                    <p className="text-[12px] text-white opacity-80">Sem conta · crie a sua grátis, leva um minuto</p>
                                </div>
                                <Link href="/login" className="block px-3 py-3 text-white" style={{ background: '#222' }}>
                                    <p className="text-[14px] font-black">Entrar</p>
                                    <p className="text-[11px] opacity-80">Já tenho conta</p>
                                </Link>
                                <Link href="/cadastrar" className="block px-3 py-3 text-white" style={{ background: '#111' }}>
                                    <p className="text-[14px] font-black">Criar conta</p>
                                    <p className="text-[11px] opacity-80">Sem conta · crie a sua grátis, leva um minuto</p>
                                </Link>
                                <Link href="/criar-loja" className="block px-3 py-3 text-white" style={{ background: '#222' }}>
                                    <p className="text-[14px] font-black">Criar minha loja</p>
                                    <p className="text-[11px] opacity-80">Crie a conta e cadastre sua loja grátis</p>
                                </Link>
                                <Link href="/canal-do-motorista?aba=painel" className="block px-3 py-3 text-white" style={{ background: '#111' }}>
                                    <p className="text-[14px] font-black">Ser motorista</p>
                                    <p className="text-[11px] opacity-80">Crie a conta e cadastre seu veículo</p>
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            )}
            <nav className="shrink-0 relative z-50" style={{ background: C.black }}>
                {/* atalhos do +: a navbar cresce para cima e cobre o conteúdo de cima (como se estivesse expandindo) */}
                {mode === 'pessoa' && (
                    <div className="absolute left-0 right-0 bottom-full overflow-hidden transition-[max-height] duration-300 ease-out" style={{ maxHeight: plus ? 320 : 0, background: C.black }}>
                        <div className="grid grid-cols-4 gap-px" style={{ background: C.black }}>
                            {PLUS_SHORTCUTS.map((a) => (
                                <Link key={a.label} href={a.href} onClick={() => setPlus(false)} className="h-[78px] p-2 flex flex-col justify-between text-white transition active:opacity-80" style={{ background: C.black }}>
                                    <a.icon size={20} />
                                    <span className="text-[11px] font-black leading-tight">{a.label}</span>
                                </Link>
                            ))}
                        </div>
                    </div>
                )}
                {/* carrinho: aparece quando há itens (como a faixa da v3) */}
                {cartCount > 0 && (
                    <Link href="/carrinho" className="flex h-9 items-center justify-between px-3 text-white" style={{ background: C.black }}>
                        <span className="text-[13px] font-black">{cartCount} itens · {cartTotal}</span>
                        <span className="text-[13px] font-black">Ver ›</span>
                    </Link>
                )}
                <div className="flex h-[64px]">
                    {tabs.map((t, i) => (
                        <Fragment key={t.label}>
                            {/* o botão + de publicação: só no modo pessoa, entre Explorar/Itens e Conversas */}
                            {mode === 'pessoa' && i === 2 && (
                                <button onClick={() => setPlus((v) => !v)} aria-label={plus ? 'Fechar atalhos' : 'Publicar e atalhos'} aria-expanded={plus} className="flex-1 flex items-center justify-center text-white transition active:opacity-80" style={{ background: C.black }}>
                                    {plus ? <X size={30} strokeWidth={3} /> : <Plus size={30} strokeWidth={3} />}
                                </button>
                            )}
                            <Link href={i === 0 ? '/' : '/atividade'} className="relative flex-1 flex flex-col items-center justify-center gap-0.5 text-white" style={{ background: C.black }}>
                                <t.icon size={18} />
                                <span className="text-[11px] font-black leading-none">{t.label}</span>
                                {/* selos reais, em cores por tipo (como na v3): um por status */}
                                <span className="absolute top-0 right-0 flex">
                                    {badgesOf(t.label, counts).filter((b) => b.n > 0).map((b, k) => (
                                        <span key={k} className="min-w-[16px] h-[16px] px-0.5 flex items-center justify-center text-[10px] font-black text-white" style={{ background: b.color }}>{b.n > 99 ? '99+' : b.n}</span>
                                    ))}
                                </span>
                            </Link>
                        </Fragment>
                    ))}
                    {/* o modo: o quadrado do modo atual; toque abre a troca de modos */}
                    <button onClick={() => setHub((v) => !v)} aria-label="Trocar de modo" className="relative flex-1 flex flex-col items-center justify-center gap-0.5 text-white" style={{ background: C.black }}>
                        <info.icon size={18} />
                        <span className="text-[11px] font-black leading-none">Eu · {info.label}</span>
                    </button>
                </div>
            </nav>
        </>
    )
}

// A mídia do post: cores chapadas (quando há mais de uma, vira mosaico quadrado)
function Media({ post }: { post: Post }) {
    if (post.image) {
        return <div className="h-40 relative overflow-hidden" style={{ background: post.media[0] }}><img src={post.image} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" /></div>
    }
    if (post.kind === 'musica') {
        return (
            <div className="flex items-center gap-3 p-3" style={{ background: post.media[0] }}>
                <span className="w-12 h-12 flex items-center justify-center bg-white" style={{ color: C.black }}><Play size={22} fill={C.black} /></span>
                <div className="flex-1 min-w-0">
                    <div className="h-1 w-full bg-white/40"><div className="h-1 w-1/3 bg-white" /></div>
                    <p className="mt-1 text-[11px] font-bold">3:30</p>
                </div>
            </div>
        )
    }
    if (post.media.length === 1) {
        return <div className="h-40" style={{ background: post.media[0] }} />
    }
    const cols = post.media.length === 2 ? 2 : 2
    return (
        <div className="grid h-40 gap-px" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, background: TL_TONE.bg }}>
            {post.media.slice(0, 4).map((c, i) => <div key={i} style={{ background: c }} />)}
        </div>
    )
}

// cores da linha do tempo: normal (fundo branco, letra preta) ou invertida (fundo preto, letra branca)
const TL_NORMAL = { bg: '#ffffff', ink: '#0b0b0b', sub: '#6b6b6b', body: '#333333', line: '#e5e5e5', rule: '#0b0b0b' }
const TL_INVERT = { bg: '#0b0b0b', ink: '#ffffff', sub: '#a3a3a3', body: '#dddddd', line: '#333333', rule: '#ffffff' }
const TL_TONE = TL_INVERT
const TimelineTheme = createContext(TL_NORMAL)

function PostCard({ post }: { post: Post }) {
    const T = useContext(TimelineTheme)
    const [liked, setLiked] = useState(false)
    const shared = !!post.origin && post.origin.slug !== post.author.slug
    return (
        <article className="border-b-2" style={{ borderColor: T.rule }}>
            {/* cabeçalho: quem está compartilhando (esq.) e o DONO do conteúdo (dir., quando é compartilhado) */}
            <div className="flex items-stretch">
                <Link href={`/${post.author.slug}`} className="flex items-center gap-2 p-2 flex-1 min-w-0">
                    <span className="w-12 h-12 flex-shrink-0 flex items-center justify-center text-white font-black" style={{ background: post.author.color }}>{post.author.initials}</span>
                    <div className="min-w-0">
                        <p className="text-[11px] font-black uppercase tracking-wide" style={{ color: post.author.color }}>{post.category}</p>
                        <p className="text-[15px] font-black leading-tight truncate" style={{ color: T.ink }}>{post.author.name}</p>
                        <p className="text-[11px] truncate" style={{ color: T.sub }}>@{post.author.slug}</p>
                    </div>
                </Link>
                {shared && post.origin && (
                    <Link href={`/${post.origin.slug}`} className="flex items-center gap-2 p-2 justify-end text-right min-w-0 max-w-[45%]">
                        <div className="min-w-0">
                            <p className="text-[11px] font-black uppercase tracking-wide" style={{ color: T.sub }}>Original de</p>
                            <p className="text-[13px] font-black leading-tight truncate" style={{ color: C.blue }}>{post.origin.name}</p>
                            <p className="text-[11px] truncate" style={{ color: T.sub }}>@{post.origin.slug}</p>
                        </div>
                        <span className="w-10 h-10 flex-shrink-0 flex items-center justify-center text-white font-black text-sm" style={{ background: post.origin.color }}>{post.origin.initials}</span>
                    </Link>
                )}
            </div>

            <Link href={post.href} className="block">
                <Media post={post} />
                <div className="p-3">
                    <h3 className="text-[20px] font-black leading-tight" style={{ color: T.ink }}>{post.title}</h3>
                    {post.text && <p className="mt-1 text-[14px] leading-snug" style={{ color: T.body }}>{post.text}</p>}
                    {post.action && (
                        <span className="mt-3 inline-flex h-9 px-4 items-center text-[13px] font-black" style={{ background: T.ink, color: T.bg }}>{post.action}</span>
                    )}
                </div>
            </Link>

            {/* ações: quadradas, sem contorno */}
            <div className="flex items-stretch border-t" style={{ borderColor: T.line }}>
                <button onClick={() => setLiked((v) => !v)} className="flex-1 h-11 flex items-center justify-center gap-1 text-[13px] font-bold" style={{ color: liked ? C.red : T.ink }} aria-label="Curtir">
                    <Heart size={18} fill={liked ? C.red : 'none'} /> {post.likes + (liked ? 1 : 0)}
                </button>
                <Link href={post.href} className="flex-1 h-11 flex items-center justify-center gap-1 text-[13px] font-bold" style={{ color: T.ink }} aria-label="Comentários">
                    <MessageSquare size={18} /> {post.comments}
                </Link>
                <button className="flex-1 h-11 flex items-center justify-center" style={{ color: T.ink }} aria-label="Compartilhar"><Share2 size={18} /></button>
                <button className="flex-1 h-11 flex items-center justify-center" style={{ color: T.ink }} aria-label="Salvar / baixar"><Download size={18} /></button>
            </div>
        </article>
    )
}

// O que foi mais visto (ranking de visibilidade do banco: get_most_viewed). Mistura tudo: loja, produto, pessoa, comunidade...
type Ranked = { item_type: string; item_id: string; name: string; image: string | null; href: string; visits: number; impressions: number; score: number }
const RANK_COLOR: Record<string, string> = { product: C.orange, store: C.green, profile: C.purple, rental: C.blue, community: C.teal, flash: C.red, service_request: C.grey }
const RANK_BUCKET: Record<string, string> = { product: 'product-images', store: 'store-logos', profile: 'avatars' }

function rankImage(r: Ranked): string | undefined {
    if (!r.image) return undefined
    if (r.image.startsWith('http')) return proxyImageUrl(r.image)
    if (r.item_type === 'profile') return getAvatarUrl(supabase, r.image)
    const bucket = RANK_BUCKET[r.item_type]
    return bucket ? supabase.storage.from(bucket).getPublicUrl(r.image).data.publicUrl : undefined
}

type TimelineRow = { kind: string; id: string; title: string | null; body: string | null; image: string | null; author_name: string | null; author_slug: string | null; author_image: string | null; href: string; created_at: string; likes: number; comments: number }
const TIMELINE_KIND: Record<string, { category: string; color: string; action?: string }> = {
    entrou: { category: 'Novo no iUser', color: C.purple, action: 'Ver perfil' },
    loja: { category: 'Loja criada', color: C.orange, action: 'Ver loja' },
    produto: { category: 'Produto novo', color: C.orange, action: 'Ver produto' },
    servico: { category: 'Serviço novo', color: C.teal, action: 'Ver serviço' },
    publicacao: { category: 'Publicação', color: C.teal, action: 'Ver' },
    flash: { category: 'Flash', color: C.red, action: 'Ver flash' },
    imovel: { category: 'Imóvel para alugar', color: C.blue, action: 'Ver imóvel' },
    motorista_online: { category: 'Motorista online', color: C.green, action: 'Ver motorista' },
    pessoa_online: { category: 'Pessoa online', color: C.purple, action: 'Ver perfil' },
    loja_online: { category: 'Loja online', color: C.orange, action: 'Ver loja' },
}
const initialsOf = (name: string) => (name || '?').split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()

function timelineImage(r: TimelineRow): string | undefined {
    if (r.kind === 'entrou') return r.author_image ? getAvatarUrl(supabase, r.author_image) : undefined
    if (!r.image) return undefined
    if (r.image.startsWith('http')) return proxyImageUrl(r.image)
    if (r.kind === 'produto' || r.kind === 'publicacao') return supabase.storage.from('product-images').getPublicUrl(r.image).data.publicUrl
    if (r.kind === 'loja') return supabase.storage.from('store-logos').getPublicUrl(r.image).data.publicUrl
    return undefined
}

// minutos/horas desde um momento (texto curto, como no registro)
function agoText(iso?: string): string {
    if (!iso) return ''
    const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
    if (m < 1) return 'agora'
    if (m < 60) return `há ${m} min`
    const h = Math.round(m / 60)
    return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`
}

// Itens da linha do tempo: pessoas que ficaram online em sequência viram UM bloco (o registro)
type TimelineItem = { type: 'post'; post: Post } | { type: 'online'; id: string; people: Post[] }
function groupOnline(list: Post[]): TimelineItem[] {
    // todas as pessoas que ficaram online viram UM bloco, no lugar do mais recente (a lista já vem do mais novo)
    const people = list.filter((p) => p.kind === 'pessoa_online')
    const out: TimelineItem[] = []
    let placed = false
    for (const p of list) {
        if (p.kind === 'pessoa_online') {
            if (!placed && people.length) { out.push({ type: 'online', id: 'online-block', people }); placed = true }
            continue
        }
        out.push({ type: 'post', post: p })
    }
    return out
}

// Cartão de QUEM FICOU ONLINE: desenho do Patrocinado. Mostra UMA pessoa por vez: a última que ficou online
// que a pessoa AINDA NÃO VIU. Abrir o perfil dela marca como vista; na próxima atualização aparece a seguinte.
function OnlineCard({ people, seen, onSeen }: { people: Post[]; seen: string[]; onSeen: (id: string) => void }) {
    const pick = people.find((p) => !seen.includes(p.id)) ?? people[0]
    if (!pick) return null
    return (
        <div className="relative w-full overflow-hidden" style={{ height: 190, background: 'linear-gradient(135deg, #5c2d91 0%, #0078d7 100%)' }}>
            <Link href={pick.href} onClick={() => onSeen(pick.id)} aria-label={`${pick.author.name} ficou online`} className="absolute inset-0 transition active:opacity-80">
                <div className="h-full p-3 flex flex-col justify-between">
                    <p className="text-[11px] font-black uppercase tracking-wide" style={{ color: C.white }}>Ficou online</p>
                    <div>
                        <p className="text-[26px] font-black leading-tight truncate" style={{ color: C.white }}>{pick.author.name}</p>
                        <p className="text-[12px] font-bold" style={{ color: C.white }}>@{pick.author.slug} · {agoText(pick.at)}</p>
                    </div>
                    <span className="inline-flex self-start h-8 px-3 items-center text-[12px] font-black text-white" style={{ background: C.black }}>Ver perfil</span>
                </div>
            </Link>
            <Link href="/todas-as-pessoas" className="absolute top-3 right-3 h-7 px-2 flex items-center text-[11px] font-black" style={{ background: C.white, color: C.black }}>Todas</Link>
        </div>
    )
}

function timelinePost(r: TimelineRow): Post {
    const k = TIMELINE_KIND[r.kind] ?? { category: r.kind, color: C.black }
    const name = r.author_name || 'iUser'
    const title = r.kind === 'loja_online' ? `${r.title || name} ficou online` : r.title || (r.kind === 'entrou' ? `${name} entrou no iUser` : r.kind === 'motorista_online' ? `${name} ficou online para corridas` : r.kind === 'pessoa_online' ? `${name} ficou online` : r.kind === 'loja_online' ? `${name} ficou online` : r.kind === 'flash' ? `Flash de ${name}` : name)
    return {
        id: `${r.kind}-${r.id}`,
        kind: r.kind,
        category: k.category,
        author: { name, slug: r.author_slug || '', initials: initialsOf(name), color: k.color },
        title,
        text: r.body || undefined,
        media: [k.color],
        image: timelineImage(r),
        likes: Number(r.likes) || 0,
        comments: Number(r.comments) || 0,
        href: r.href,
        at: r.created_at,
        action: k.action,
    }
}

export default function TesteHomepage() {
    const [mode, setMode] = useState<Mode>('pessoa')
    const [sponsorInfo, setSponsorInfo] = useState(false)
    // ranking de ONTEM; se ainda não há dados de ontem (primeiro dia), mostra o de hoje e avisa
    const [rank, setRank] = useState<{ rows: Ranked[]; today: boolean } | null>(null)
    const [pessoas, setPessoas] = useState<OutdoorPessoa[] | null>(null)
    useEffect(() => {
        let alive = true
        supabase.rpc('get_outdoor', { p_kind: 'pessoas', p_limit: 12 }).then(({ data }) => {
            if (alive) setPessoas((data as OutdoorPessoa[] | null) ?? [])
        })
        ;(async () => {
            const { data } = await supabase.rpc('get_most_viewed', { p_limit: 12 })
            let rows = (data as Ranked[] | null) ?? []
            let today = false
            if (rows.length === 0) {
                const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Porto_Velho' })
                const r2 = await supabase.rpc('get_most_viewed', { p_day: hoje, p_limit: 12 })
                rows = (r2.data as Ranked[] | null) ?? []
                today = true
            }
            if (alive) setRank({ rows, today })
        })()
        return () => { alive = false }
    }, [])
    const { userId, profileSlug, profileName } = useProfile()
    const [timeline, setTimeline] = useState<Post[] | null>(null)
    const [store, setStore] = useState<{ name: string; slug: string } | null>(null)
    const [vehicle, setVehicle] = useState<{ model: string | null; kind: string | null } | null>(null)
    const [refreshing, setRefreshing] = useState(false)
    const { colors } = useTheme()
    const [stores, setStores] = useState<any[] | null>(null)
    const [products, setProducts] = useState<ProductCard[] | null>(null)
    const [promos, setPromos] = useState<PromotionShowcaseItem[] | null>(null)
    const [digital, setDigital] = useState<ShowcaseItem[] | null>(null)
    const [flashes, setFlashes] = useState<FlashItem[] | null>(null)
    const [storePubs, setStorePubs] = useState<any[] | null>(null)
    useEffect(() => {
        let alive = true
        fetchStoreCards({ limit: 10 }).then((rows) => { if (alive) setStores(rows as any[]) }, () => { if (alive) setStores([]) })
        loadProductCards().then((rows) => { if (alive) setProducts(rows.slice(0, 8)) }, () => { if (alive) setProducts([]) })
        fetchHomePromotions(12).then((r) => { if (alive) setPromos(r) }, () => { if (alive) setPromos([]) })
        loadDigitalShowcase(12).then((r) => { if (alive) setDigital(r) }, () => { if (alive) setDigital([]) })
        loadFlashes(12, 'all').then((r) => { if (alive) setFlashes(r) }, () => { if (alive) setFlashes([]) })
        loadStorePublications(8).then((r) => { if (alive) setStorePubs(r) }, () => { if (alive) setStorePubs([]) })
        return () => { alive = false }
    }, [])
    // quem ficou online e já foi visto neste aparelho (o cartão pula essas)
    const [seenOnline, setSeenOnline] = useState<string[]>([])
    useEffect(() => {
        try { setSeenOnline(JSON.parse(window.localStorage.getItem('iuser_online_seen') || '[]')) } catch { /* sem armazenamento */ }
    }, [])
    const markSeen = useCallback((id: string) => {
        setSeenOnline((prev) => {
            const next = [id, ...prev.filter((x) => x !== id)].slice(0, 300)
            try { window.localStorage.setItem('iuser_online_seen', JSON.stringify(next)) } catch { /* ignora */ }
            return next
        })
    }, [])
    const [pull, setPull] = useState(0)
    const pullStart = useRef<number | null>(null)
    const loadTimeline = useCallback(async () => {
        const { data } = await supabase.rpc('get_home_timeline', { p_limit: 60 })
        setTimeline(((data as TimelineRow[] | null) ?? []).map(timelinePost))
    }, [])
    useEffect(() => { void loadTimeline() }, [loadTimeline])
    // puxar para baixo no topo da linha do tempo atualiza a lista
    const doRefresh = async () => {
        setRefreshing(true)
        try { await loadTimeline() } finally { setRefreshing(false); setPull(0) }
    }
    const onPullStart = (e: React.TouchEvent<HTMLElement>) => {
        pullStart.current = e.currentTarget.scrollTop <= 0 ? e.touches[0].clientY : null
    }
    const onPullMove = (e: React.TouchEvent<HTMLElement>) => {
        if (pullStart.current === null || refreshing) return
        const d = e.touches[0].clientY - pullStart.current
        setPull(d > 0 ? Math.min(d, 110) : 0)
    }
    const onPullEnd = () => {
        const go = pull >= 70 && !refreshing
        pullStart.current = null
        if (go) void doRefresh(); else setPull(0)
    }
    const chatUnread = useChatUnread(userId)
    const oc = useOrderStatusCounts(userId)
    const cartMap = useCartStore((st) => st.itemsByStore)
    const [cartReady, setCartReady] = useState(false)
    useEffect(() => setCartReady(true), [])
    const [loja, setLoja] = useState({ novo: 0, preparo: 0, pronto: 0 })
    const [entregas, setEntregas] = useState(0)
    useEffect(() => {
        if (!userId) return
        let alive = true
        ;(async () => {
            // pedidos das lojas que a pessoa é dona (o banco deixa a dona ler)
            const { data: stores } = await supabase.from('stores').select('id, name, storeSlug').eq('owner_id', userId)
            const ids = (stores || []).map((x) => x.id as string)
            if (alive) setStore(stores && stores[0] ? { name: stores[0].name as string, slug: stores[0].storeSlug as string } : null)
            // veículo de motorista (o mais recente)
            const { data: veh } = await supabase.from('driver_vehicles').select('car_model, vehicle_kind').eq('driver_id', userId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
            if (alive) setVehicle(veh ? { model: (veh.car_model as string) ?? null, kind: (veh.vehicle_kind as string) ?? null } : null)
            if (ids.length && alive) {
                const { data: ords } = await supabase.from('orders').select('status').in('store_id', ids).in('status', ['pending', 'preparing', 'ready'])
                const n = (st: string) => (ords || []).filter((o) => o.status === st).length
                setLoja({ novo: n('pending'), preparo: n('preparing'), pronto: n('ready') })
            }
            // entregas de loja que o motorista está fazendo agora
            const { count } = await supabase.from('ride_requests').select('id', { count: 'exact', head: true }).eq('driver_id', userId).not('order_id', 'is', null).not('status', 'in', '(completed,cancelled)')
            if (alive) setEntregas(count || 0)
        })()
        return () => { alive = false }
    }, [userId])
    const cartItems = cartReady ? Object.values(cartMap).reduce((a, items) => a + items.reduce((n, i) => n + i.quantity, 0), 0) : 0
    const cartValue = cartReady ? Object.values(cartMap).reduce((a, items) => a + items.reduce((n, i) => n + cartItemLineTotal(i), 0), 0) : 0
    const modeInfo: Record<Mode, ModeInfo> = {
        pessoa: { label: MODE_LABEL.pessoa, sub: userId ? (profileName || (profileSlug ? `@${profileSlug}` : 'Meu perfil')) : 'Entrar', color: MODE_COLOR.pessoa, href: userId && profileSlug ? `/${profileSlug}` : '/login', icon: MODE_ICON.pessoa },
        loja: { label: MODE_LABEL.loja, sub: store ? store.name : 'Criar minha loja', color: MODE_COLOR.loja, href: store ? `/painel-loja/${store.slug}` : '/criar-loja', icon: MODE_ICON.loja },
        motorista: { label: MODE_LABEL.motorista, sub: vehicle ? (vehicle.model || 'Meu veículo') : 'Ser motorista', color: MODE_COLOR.motorista, href: vehicle ? '/canal-do-motorista' : '/painel-motorista', icon: MODE_ICON.motorista },
    }
    const counts: NavCounts = {
        novo: oc.pending, preparo: oc.preparing, pronto: oc.ready,
        cart: cartItems, cartTotal: cartValue, chat: chatUnread,
        lojaNovo: loja.novo, lojaPreparo: loja.preparo, lojaPronto: loja.pronto,
        entregas,
    }
    return (
        // UMA COLUNA: outdoor amarelo no alto; embaixo dele, timeline (esquerda) e outdoor pessoas (direita); a navbar no fim da coluna
        <div className="flex flex-col h-[100dvh] overflow-hidden" style={{ background: C.white, paddingBottom: 'var(--staging-banner-h, 0px)' }}>
            {/* faixa de perfis */}
            <div className="shrink-0 flex gap-0 overflow-x-auto p-0" style={{ scrollbarWidth: 'none', background: C.yellow }}>
                {rank === null ? (
                    <div className="h-[68px] w-full flex items-center px-2 text-[12px] font-black" style={{ color: C.black }}>Carregando o mais visto…</div>
                ) : rank.rows.length === 0 ? (
                    <div className="h-[68px] w-full flex items-center px-2 text-[12px] font-black" style={{ color: C.black }}>Ainda sem visualizações para o ranking.</div>
                ) : rank.rows.map((r) => {
                    const img = rankImage(r)
                    const initials = (r.name || '?').split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
                    return (
                        <Link key={`${r.item_type}-${r.item_id}`} href={r.href} className="relative w-[96px] h-[96px] flex-shrink-0 overflow-hidden flex items-center justify-center text-white text-[22px] font-black" style={{ background: RANK_COLOR[r.item_type] ?? C.black }} aria-label={`${r.name}: ${r.visits} visitas`} title={r.name}>
                            {img ? <img src={img} alt="" className="absolute inset-0 w-full h-full object-cover" /> : initials}
                        </Link>
                    )
                })}
            </div>

            {/* MEIO: timeline (rola sozinha) à esquerda e outdoor pessoas à direita */}
            <div className="flex flex-1 min-h-0">
                <section className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden" style={{ scrollbarWidth: 'none' }} onTouchStart={onPullStart} onTouchMove={onPullMove} onTouchEnd={onPullEnd}>
                    {/* indicador de puxar para atualizar */}
                    {(pull > 0 || refreshing) && (
                        <div className="flex items-center justify-center text-[11px] font-black transition-all" style={{ height: refreshing ? 36 : Math.round(pull * 0.5), background: C.yellow, color: C.black, overflow: 'hidden' }}>
                            {refreshing ? 'Atualizando…' : pull >= 70 ? 'Solte para atualizar' : 'Puxe para atualizar'}
                        </div>
                    )}
            {/* OUTDOOR AMARELO: a coisa mais vista de ontem (no alto da coluna) */}
            <Tile href={outdoorDay.href} color={outdoorDay.color} className="flex flex-col h-[190px] w-full" label={outdoorDay.title}>
                        <div className="flex-1 p-3 flex flex-col justify-between">
                            <p className="text-[11px] font-black uppercase tracking-wide" style={{ color: C.black }}>Patrocinado</p>
                            <div>
                                <p className="text-[26px] font-black leading-tight" style={{ color: C.white }}>{outdoorDay.title}</p>
                                <p className="text-[12px] font-bold" style={{ color: C.white }}>{outdoorDay.sub}</p>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="inline-flex h-8 px-3 items-center text-[12px] font-black text-white" style={{ background: C.black }}>Abrir</span>
                                {/* os 3 pontinhos: mostram como funciona o patrocinado (sem abrir o link) */}
                                <span role="button" aria-label="Como funciona o patrocinado" className="relative h-8 w-10 flex items-center justify-center font-black text-[18px]" style={{ background: C.black, color: C.white }}
                                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSponsorInfo((v) => !v) }}>
                                    ⋯
                                </span>
                            </div>
                            {sponsorInfo && (
                                <div className="absolute right-2 bottom-12 z-10 w-[220px] p-3 text-[12px] font-bold" style={{ background: C.black, color: C.white }}
                                    onClick={(e) => { e.preventDefault(); e.stopPropagation() }}>
                                    <p className="text-[13px] font-black">Como funciona o patrocinado</p>
                                    <p className="mt-1 opacity-80">As regras de quem aparece aqui serão definidas depois.</p>
                                    <button className="mt-2 h-7 px-2 text-[11px] font-black" style={{ background: C.white, color: C.black }} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSponsorInfo(false) }}>Fechar</button>
                                </div>
                            )}
                        </div>
                    </Tile>

                    {/* PRECISO DE: os atalhos da v3, em quadrados coloridos */}
                    <div className="px-3 pt-4 pb-2 flex items-center justify-between">
                        <h2 className="text-[20px] font-black" style={{ color: C.black }}>Preciso de</h2>
                    </div>
                    <div className="grid grid-cols-2 gap-px" style={{ background: C.white }}>
                        {NEEDS.map((n, i, arr) => {
                            const Icon = n.icon
                            const live = n.title === 'Comprar' && counts.cart > 0
                            return (
                                <Link key={n.title} href={n.href} className={`relative h-[104px] p-2.5 flex flex-col justify-between text-white transition active:opacity-80 ${isLastOdd(i, arr) ? 'col-span-2' : ''}`} style={{ background: n.color }}>
                                    <Icon size={20} />
                                    <div>
                                        <p className="text-[15px] font-black leading-tight">{n.title}</p>
                                        <p className="text-[10.5px] leading-snug opacity-90">{live ? `${counts.cart} itens no carrinho` : n.desc}</p>
                                    </div>
                                </Link>
                            )
                        })}
                    </div>

                    {/* PROMOÇÕES e DIGITAIS: as faixas da v3 */}
                    <div className="px-3 pt-3 pb-1"><h2 className="text-[20px] font-black" style={{ color: C.black }}>Promoções das lojas</h2></div>
                    <div className="pb-1">
                        {promos === null ? <p className="text-[12px] font-black" style={{ color: C.grey }}>Carregando…</p>
                            : promos.length === 0 ? null
                            : <div className="grid grid-cols-2 gap-px">{promos.map((p, i, arr) => (
                                <GridTile wide={isLastOdd(i, arr)} key={p.id} img={p.image_url} title={p.name} sub={`-${p.discount_pct}% · ${p.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`} color={C.orange} href={`/${(p as any).store_slug}/${p.slug}`} />
                            ))}</div>}
                    </div>

                    <div className="px-3 pt-2 pb-1"><h2 className="text-[20px] font-black" style={{ color: C.black }}>Conteúdos digitais</h2></div>
                    <div className="pb-1">
                        {digital === null ? <p className="text-[12px] font-black" style={{ color: C.grey }}>Carregando…</p>
                            : digital.length === 0 ? null
                            : <div className="grid grid-cols-2 gap-px">{digital.map((d, i, arr) => (
                                <GridTile wide={isLastOdd(i, arr)} key={d.id} img={d.imageUrl} title={d.name} sub={d.storeName} color={C.purple} href={`/${d.storeSlug}/${d.slug}`} />
                            ))}</div>}
                    </div>

                    {/* LOJAS para conhecer */}
                    <div className="px-3 pt-3 pb-1"><h2 className="text-[20px] font-black" style={{ color: C.black }}>Lojas para conhecer</h2></div>
                    <div className="grid grid-cols-2 gap-px">
                        {stores === null ? <p className="text-[12px] font-black col-span-2" style={{ color: C.grey }}>Carregando lojas…</p>
                            : stores.length === 0 ? <p className="text-[12px] font-black col-span-2" style={{ color: C.grey }}>Nenhuma loja ainda.</p>
                            : stores.map((st, i, arr) => (
                                <GridTile wide={isLastOdd(i, arr)} key={st.id} img={st.logo_url} title={st.name} sub={st.category || ''} color={C.blue} href={`/${st.storeSlug}`} />
                            ))}
                    </div>

                    {/* PRODUTOS em destaque */}
                    <div className="px-3 pt-2 pb-1"><h2 className="text-[20px] font-black" style={{ color: C.black }}>Produtos em destaque</h2></div>
                    <div className="grid grid-cols-2 gap-px">
                        {products === null ? <p className="text-[12px] font-black col-span-2" style={{ color: C.grey }}>Carregando produtos…</p>
                            : products.map((p, i, arr) => (
                                <GridTile wide={isLastOdd(i, arr)} key={p.id} img={p.imageUrl || p.storeLogoUrl} title={p.name} sub={(p.price ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} color={C.orange}
                                    href={p.storeSlug && p.slug ? `/${p.storeSlug}/${p.slug}` : `/${p.profileSlug || p.storeSlug}/${p.slug || p.id}`} />
                            ))}
                    </div>

                    {/* FLASH, PUBLICAÇÕES e FÓRUM: as seções do Social e o cartão do fórum */}
                    <div className="px-3 pt-2 pb-3 flex flex-col gap-3">
                        <div className="pt-2 flex items-end justify-between">
                            <div>
                                <h2 className="text-[20px] font-black" style={{ color: C.black }}>Flash</h2>
                                <p className="text-[12px] font-bold" style={{ color: C.grey }}>Fotos, vídeos e textos rápidos das pessoas</p>
                            </div>
                            <Link href="/flash" className="h-8 px-3 flex items-center text-[12px] font-black text-white" style={{ background: C.black }}>Abrir</Link>
                        </div>
                        <div className="grid grid-cols-5 gap-px">
                            {[['Perto de você', 'perto'], ['Em alta', 'em-alta'], ['Novos', 'novos'], ['Serviços', 'servicos'], ['Lojas', 'lojas']].map(([label, slug]) => (
                                <Link key={slug} href={`/flash?filtro=${slug}`} className="h-12 p-1 flex items-center justify-center text-center text-[10px] font-black leading-tight text-white" style={{ background: C.black }}>{label}</Link>
                            ))}
                        </div>
                        <div className="grid grid-cols-2 gap-px">
                            {flashes === null ? <p className="text-[12px] font-black col-span-2" style={{ color: C.grey }}>Carregando…</p>
                                : flashes.filter((f) => f.kind !== 'publication').slice(0, 4).map((f, i, arr) => (
                                    <Link key={f.id} href={`/flash?de=${f.id}`} className={`h-[104px] p-2 flex flex-col justify-between text-white ${isLastOdd(i, arr) ? 'col-span-2' : ''}`} style={{ background: C.black }}>
                                        <div>
                                            <p className="text-[13px] font-black leading-tight truncate">{f.authorName}</p>
                                            <p className="text-[12px] leading-snug line-clamp-3 mt-1">{f.content}</p>
                                        </div>
                                        <p className="text-[10.5px] font-bold opacity-80">{f.likeCount} curtidas · {agoText(f.createdAt)}</p>
                                    </Link>
                                ))}
                        </div>
                        <div className="pt-2"><h2 className="text-[20px] font-black" style={{ color: C.black }}>Publicações das pessoas</h2></div>
                        <div className="grid grid-cols-2 gap-3">
                            {flashes === null ? null
                                : flashes.filter((f) => f.kind === 'publication').slice(0, 6).map((f, i, arr) => (
                                    <GridTile wide={isLastOdd(i, arr)} key={f.id} img={f.mediaUrl?.startsWith('http') ? f.mediaUrl : null} title={f.title || f.content || f.authorName} sub={f.authorName} color={C.teal} href={f.link ? `/${f.authorSlug}/${f.link}` : `/flash?de=${f.id}`} />
                                ))}
                        </div>
                        <div className="pt-2"><h2 className="text-[20px] font-black" style={{ color: C.black }}>Publicações das lojas</h2></div>
                        <div className="grid grid-cols-2 gap-3">
                            {storePubs === null ? null
                                : storePubs.slice(0, 6).map((pb: any, i, arr) => (
                                    <GridTile wide={isLastOdd(i, arr)} key={pb.id} img={pb.image_url ?? null} title={pb.name} sub={pb.stores?.name ?? ''} color={C.green} href={`/publicacoes/${pb.slug}`} />
                                ))}
                        </div>
                        <ForumHomeCard />
                    </div>

                    <TimelineTheme.Provider value={TL_INVERT}>
                    <div style={{ background: TL_INVERT.bg }}>
                    <div className="flex items-center justify-between px-3 py-2">
                        <h2 className="text-[20px] font-black" style={{ color: TL_INVERT.ink }}>Linha do tempo</h2>
                        <span className="text-[11px] font-bold" style={{ color: TL_INVERT.sub }}>o que está acontecendo</span>
                    </div>
                    {timeline === null ? (
                        <p className="px-3 py-6 text-[13px] font-black" style={{ color: TL_INVERT.sub }}>Carregando a linha do tempo…</p>
                    ) : timeline.length === 0 ? (
                        <p className="px-3 py-6 text-[13px] font-black" style={{ color: TL_INVERT.sub }}>Ainda sem movimento por aqui.</p>
                    ) : groupOnline(timeline).map((item) => item.type === 'online'
                        ? <OnlineCard key={item.id} people={item.people} seen={seenOnline} onSeen={markSeen} />
                        : <PostCard key={item.post.id} post={item.post} />)}
                    </div>
                    </TimelineTheme.Provider>
                </section>
            </div>

            {/* NAVBAR: no fim da coluna, sem ficar por cima do conteúdo */}
            <TesteNavBar mode={mode} setMode={setMode} counts={counts} modeInfo={modeInfo} signedIn={!!userId} />
        </div>
    )
}
