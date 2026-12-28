// src/components/owner/Store.tsx
'use client'

import { registrarVisita } from '@/lib/itemVisit'
import StoreHere from '@/components/checkin/StoreHere'
import { useReportStorePresence } from '@/modules/store-presence'
import { profileLabel } from '@/lib/profileDisplay'
import { notifyNewFollower } from '@/lib/notifyRideStatus'
import { useCallback, useEffect, useRef, useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { Spinner } from '@/components/Spinner'
import StoreSkeleton from '@/components/v3/StoreSkeleton'
import CreatePublicationDialog from '@/components/CreatePublicationDialog'
import { useProfile } from '@/app/contexts/ProfileContext'
import ChatContactButton from '@/components/ChatContactButton'
import { hexToRgb } from '@/lib/color'
import {
    AlertTriangle,
    ArrowLeft,
    Calendar,
    Search,
    Clock,
    Pencil,
    Star,
    X,
    Plus,
    Shield,
    Eye,
    ShoppingCart,
    Home,
    Store as StoreIcon,
    MapPin,
    MessageCircle,
    Megaphone,
    Trash2,
    AlertCircle,
    Info,
    Share2,
    Users,
    UserCheck,
    UserPlus,
    Camera,
    ChevronDown,
    ChevronsUpDown,
    CircleDollarSign,
    LayoutGrid,
    Rows3,
} from 'lucide-react'
import { RatingStars } from '@/components/ratings/RatingStars'
import { isStoreOpenNow, getStoreStatusText, getNextOpeningInfo, type BusinessHours } from '@/lib/storeHours'
import { toast } from '@/lib/toast'
import { getAvatarUrl } from '@/lib/avatar'
import { usePublicationsStore } from '@/store/usePublicationStore'
import StoreSchedule from '@/components/StoreSchedule'
import StoreOperatingDays from '@/components/StoreDashboard/StoreOperatingDays'
import { handleShareLink } from '@/lib/share'
import { Follows } from './Follows'
import StoreVipClubMember from './StoreVipClubMember'
import StoreHeaderV3 from '@/components/v3/StoreHeaderV3'
import StoreAgendaV3 from '@/components/v3/StoreAgendaV3'
import ReviewsV3 from '@/components/v3/ReviewsV3'
import { creatorPage, isCreatorModel, pageActions, parseStoreModel, type StoreModel } from '@/lib/storeModel'
import FeaturedHero from '@/components/digital/FeaturedHero'
import BookShelf from '@/components/digital/BookShelf'
import { sanitizeStoreLinks, type StoreLink } from '@/lib/storeLinks'
import EditProductDialog from '@/components/EditProductDialog'
import PlanAvatarRing from '@/components/PlanAvatarRing'
import { STORE_PUBLIC_SELECT } from '@/lib/publicColumns'
import { orderCategories } from '@/lib/categoryOrder'
import StoreFrame from '@/components/store/StoreFrame'
import StoreDigitalShelves from '@/components/digital/StoreDigitalShelves'
import { useDigitalHidden } from '@/lib/iosDigital'
import { loadDigitalShowcase, pickFeatured, type ShowcaseItem } from '@/modules/digital'
import PostpaidLimitText from '@/components/PostpaidLimitText'
import ReportButton from '@/components/moderation/ReportButton'
import AnunciarEntrada from '@/components/anuncio/AnunciarEntrada'

interface StoreProps {
    ownerSlug: string
    colors: any
    bgMode: string
    customBgUrl?: string | null
    loggedUserSlug?: string | null
    onOpenPublications?: (publications: any[], initialIndex: number, storeSlug: string) => void
    onDialogOpenChange?: (open: boolean) => void
    /** v3 = cabeçalho compacto, abas em cápsulas e produtos sem moldura (mesma lógica da v2) */
}

interface OwnerData {
    id: string
    // seguir loja = seguir o dono (follows aponta para profiles)
    follow_id?: string
    name: string
    slug: string
    type: 'store'
    avatar_url?: string | null
    business_hours?: BusinessHours | null
    description?: string | null
    address?: string | null
    whatsapp?: string | null
    show_whatsapp?: boolean
    instagram?: string | null
    youtube?: string | null
    facebook?: string | null
    x?: string | null
    links?: StoreLink[]
    store_model?: StoreModel
    /** nível da loja (moldura do logo; 0 = sem) */
    store_level?: number
    /** Quem vende (Decreto 7.962/2013; migration 082) */
    seller?: { profileSlug: string | null } | null
    view_count?: number
    ratings_avg?: number
    ratings_count?: number
    allow_scheduling?: boolean
    chat_enabled?: boolean
    location?: any
    /** a ordem das categorias escolhida pela loja (Editar loja → Catálogo); null = a de sempre */
    category_order?: string[] | null
}

type RatingRow = {
    id: string
    rating: number
    profile_id: string
    created_at: string
    comment?: string
    is_anonymous?: boolean
    profiles?: {
        id: string
        name: string | null
        avatar_url: string | null
        profileSlug?: string | null
    } | null
    products?: {
        name: string
    } | null
}

type Publication = {
    id: string
    name: string
    description?: string
    image_url: string | null
    slug: string
    store_id: string
    created_at: string
}

type TabType = 'products' | 'digital' | 'services' | 'reviews'   // 'reviews' só existe na 2.0; na 3.0 as avaliações abrem em um diálogo (toque na nota do cabeçalho)

export function Store({
    ownerSlug,
    colors,
    bgMode,
    customBgUrl,
    loggedUserSlug,
    onOpenPublications,
    onDialogOpenChange,
}: StoreProps) {
    const router = useRouter()
    const { userId: currentUserId } = useProfile()

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [owner, setOwner] = useState<OwnerData | null>(null)
    const [isOwnerRaw, setIsOwner] = useState(false)
    // "Ver como cliente": a dona vê a loja como o cliente vê (sem as ferramentas de dona). Não muda nada no banco.
    const [verComoCliente, setVerComoCliente] = useState(false)
    const isOwner = isOwnerRaw && !verComoCliente
    // "Agora na sua loja": avisa (sem identidade) que alguém está vendo a loja; a dona olhando não conta
    useReportStorePresence(owner?.id, 'loja', null, isOwner)
    // null enquanto carrega (evita mostrar "fechada" em um flash antes da
    // resposta chegar) — depois true/false conforme o dono tem assinatura
    // ativa do plano Loja/Combo. Diferente de isStoreOpen (que é sobre
    // horário de funcionamento): aqui é sobre mensalidade em dia.
    const [storeSubscriptionActive, setStoreSubscriptionActive] = useState<boolean | null>(null)
    const [followersCount, setFollowersCount] = useState(0)
    const [shareCount, setShareCount] = useState(0)
    const [showFollowers, setShowFollowers] = useState(false)
    const [isFollowing, setIsFollowing] = useState(false)
    const [totalVisitors, setTotalVisitors] = useState(0)
    const [products, setProducts] = useState<any[]>([])
    const [digitalItems, setDigitalItems] = useState<ShowcaseItem[]>([])     // os conteúdos digitais da loja (aba "Digitais"): só os que já têm conteúdo
    // iPhone: conteúdo digital não aparece (a App Store exige compra no app). Ver src/lib/iosDigital.ts
    const digitalHidden = useDigitalHidden()
    useEffect(() => { if (digitalHidden && digitalItems.length > 0) setDigitalItems([]) }, [digitalHidden, digitalItems])
    const [publications, setPublications] = useState<Publication[]>([])
    const [ratings, setRatings] = useState<RatingRow[]>([])
    const [imageUrl, setImageUrl] = useState<string | null>(null)
    const [mounted, setMounted] = useState(false)
    const [cartAnimating, setCartAnimating] = useState(false)
    const [activeTab, setActiveTab] = useState<TabType>('products')
    // vitrine: grade (como sempre) ou lista (uma linha por item, com foto à esquerda)
    const [vitrineModo, setVitrineModo] = useState<'grade' | 'lista'>('grade')
    const [searchQuery, setSearchQuery] = useState('')
    // Categorias recolhidas (para passar rápido pelos produtos/serviços); a chave leva a aba junto
    const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({})
    const [expandedDesc, setExpandedDesc] = useState(false)
    const DESC_LIMIT = 80
    const [showAllHours, setShowAllHours] = useState(false)
    const [showScheduleModal, setShowScheduleModal] = useState(false)
    const [showReviews, setShowReviews] = useState(false)           // 3.0: diálogo de avaliações
    const [scheduleProductId, setScheduleProductId] = useState<string | null>(null)
    // dia e horário escolhidos na agenda da página (abrem o agendador já preenchido)
    const [schedulePick, setSchedulePick] = useState<{ date: Date; time: string } | null>(null)
    const [showAgendaDialog, setShowAgendaDialog] = useState(false)
    const [agendaSaving, setAgendaSaving] = useState(false)
    const [chatSaving, setChatSaving] = useState(false)
    const [storeWhatsapp, setStoreWhatsapp] = useState<string | null>(null)

    // ===== MODAL DE DETALHES DO PRODUTO =====
    const [selectedProduct, setSelectedProduct] = useState<any | null>(null)
    const [showProductModal, setShowProductModal] = useState(false)

    // ===== DIÁLOGO DE EDIÇÃO DE PRODUTO (dono da loja) =====
    const [editingProductId, setEditingProductId] = useState<string | null>(null)

    // Avisa o componente pai (OwnerClientPage) quando algum dialog em tela
    // cheia está aberto, pra ele esconder os botões flutuantes ("Ver
    // Catálogo" / Home) que senão ficam por cima do dialog.
    useEffect(() => {
        onDialogOpenChange?.(showAllHours || showScheduleModal || showReviews || showAgendaDialog || showProductModal || showFollowers || !!editingProductId)
        return () => { onDialogOpenChange?.(false) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showAllHours, showScheduleModal, showReviews, showAgendaDialog, showProductModal, showFollowers, editingProductId])

    // States para Publicações
    const [isCreatingPublication, setIsCreatingPublication] = useState(false)
    const [pubLoading, setPubLoading] = useState(false)

    const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

    // ========== ESTILOS ==========
    const surfaceRgb = hexToRgb(colors.surface)
    const glassBg = 'rgba(255, 255, 255, 0.08)'

    const cardStyle = {
        background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: `1px solid ${colors.border}`,
        boxShadow: colors.shadow,
    }

    const primaryButtonStyle = {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.5rem',
        width: '100%',
        padding: '0.75rem 1.25rem',
        borderRadius: '1rem',
        fontSize: '0.875rem',
        fontWeight: 700,
        transition: 'all 0.2s ease',
        background: GRADIENT,
        color: '#ffffff',
        border: 'none',
        boxShadow: `0 4px 14px #f9731660`,
        cursor: 'pointer',
    }

    // ========== STATUS (DEFINIDO ANTES DOS CALLBACKS) ==========
    const isStoreOpen = useMemo(() => {
        if (!owner) return false
        return isStoreOpenNow(owner.business_hours)
    }, [owner])

    const statusText = useMemo(() => {
        if (!owner) return ''
        return getStoreStatusText(owner.business_hours)
    }, [owner])

    const nextAvailable = useMemo(() => {
        if (!owner?.business_hours) return null
        const next = getNextOpeningInfo(owner.business_hours)
        if (!next) return null
        return {
            day: next.dayLabel,
            open: next.time,
        }
    }, [owner?.business_hours])

    useEffect(() => {
        setMounted(true)
    }, [])

    useEffect(() => {
        if (!owner?.id) return
        const sessionId = sessionStorage.getItem('iuser_visit_session') || (() => {
            const id = crypto.randomUUID()
            sessionStorage.setItem('iuser_visit_session', id)
            return id
        })()
        // Visitante sem login precisa de um id próprio e estável neste aparelho;
        // sem ele, todos os visitantes anônimos viram "uma pessoa só".
        let anonymousId: string | null = null
        if (!currentUserId) {
            try {
                anonymousId = localStorage.getItem('iuser_anon_id')
                if (!anonymousId) {
                    anonymousId = crypto.randomUUID()
                    localStorage.setItem('iuser_anon_id', anonymousId)
                }
            } catch {
                anonymousId = null
            }
        }
        void registrarVisita('store', owner.id)
        fetch('/api/store/visit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                storeId: owner.id,
                sessionId,
                viewerId: currentUserId ?? null,
                anonymousId,
                deviceType: /Mobi/.test(navigator.userAgent) ? 'mobile' : 'desktop',
                referrer: document.referrer || null,
                userAgent: navigator.userAgent,
            }),
        })
            .catch(() => {})
    }, [owner?.id]) // eslint-disable-line react-hooks/exhaustive-deps

    // ========== PRODUTOS x SERVIÇOS ==========
    // A loja publica as duas coisas na mesma tabela (products.type = 'service' é serviço);
    // cada uma tem a própria aba, pra não ficarem misturadas.
    // digital COM conteúdo vai para a aba "Digitais"; digital ainda sem conteúdo (rascunho do dono) continua em "Produtos"
    const digitalIds = useMemo(() => new Set(digitalItems.map(d => d.id)), [digitalItems])
    const goods = useMemo(() => products.filter(p => p.type !== 'service' && !digitalIds.has(p.id) && !(digitalHidden && p.type === 'digital')), [products, digitalIds, digitalHidden])
    const services = useMemo(() => products.filter(p => p.type === 'service'), [products])
    // Modelo da loja (produtos / atendimento / mista / Studio / Conteúdo / Editora): define o botão central, a ordem das abas e se os serviços viram linhas
    const model = parseStoreModel(owner?.store_model)
    // loja de CRIADOR (Studio = música e vídeo, Conteúdo = audiolivros e podcasts, Editora = livros): a página abre nos conteúdos e, no Studio e no
    // Conteúdo, o topo é o DESTAQUE (a música/álbum/vídeo principal) no lugar do botão de comprar
    const creator = isCreatorModel(model) ? creatorPage(model) : null
    const featured = useMemo(() => (creator?.hero ? pickFeatured(digitalItems, creator.heroKinds) : null), [digitalItems, model])   // eslint-disable-line react-hooks/exhaustive-deps
    const reloadDigital = useCallback(() => { if (owner?.id) loadDigitalShowcase(100, undefined, owner.id).then(setDigitalItems).catch(() => {}) }, [owner?.id])
    // loja de criador, ou que só vende conteúdo digital, abre direto na aba de conteúdos (uma vez; depois a pessoa escolhe)
    const autoDigital = useRef(false)
    useEffect(() => {
        if (autoDigital.current || !owner) return
        if (creator) { autoDigital.current = true; setActiveTab('digital'); return }
        if (digitalItems.length === 0) return
        autoDigital.current = true
        if (goods.length === 0 && services.length === 0) setActiveTab('digital')
    }, [digitalItems, goods.length, services.length, owner, model])   // eslint-disable-line react-hooks/exhaustive-deps
    const actions = pageActions(model, !!owner?.allow_scheduling, goods.length > 0)
    // produtos e serviços na MESMA grade quando a loja tem os dois (sem abas); digital continua na própria aba
    const mistoNaGrade = !creator && goods.length > 0 && services.length > 0
    const catalogList = mistoNaGrade && activeTab !== 'digital' ? [...goods, ...services] : activeTab === 'services' ? services : goods
    // linhas (como lista) só quando é uma loja só de serviços
    const linhasDeServicos = activeTab === 'services' && !mistoNaGrade && (actions.serviceRows || goods.length === 0)
    // os botões do item (contato, valor, a combinar, agendar): o mesmo desenho na grade e na lista
    const renderBotoes = (product: any) => {
        const isHourly = product.price_type === 'hourly'
        const semValor = !!product.price_unset && !product.is_free
        if (semValor) {
            return (
                <span onClick={e => e.stopPropagation()} className="flex w-full [&>*]:w-full [&>*]:h-9 [&>*]:justify-center">
                    <ChatContactButton storeId={owner?.id} productId={product.id} colors={colors} variant="pill" label="Entrar em contato" />
                </span>
            )
        }
        return (
            <div className="flex gap-2">
                {(product.type === 'service') && !!owner?.allow_scheduling && !isOwner && (
                    <button
                        onClick={e => { e.stopPropagation(); setScheduleProductId(product.id); setShowScheduleModal(true) }}
                        className="flex-1 min-w-0 h-9 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 transition active:scale-95"
                        style={{ background: '#0d9488', color: '#fff' }}
                    >
                        <Calendar size={14} /> Agendar
                    </button>
                )}
                {product.type === 'service' && !((product.price || 0) > 0) ? (
                    <span className="flex-1 min-w-0 h-9 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 border-2" style={{ background: '#e5e7eb', borderColor: '#111', color: '#111' }}>
                        <CircleDollarSign size={14} /> A combinar
                    </span>
                ) : (
                    <span className="flex-1 min-w-0 h-9 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 whitespace-nowrap border-2" style={{ background: '#facc15', borderColor: '#111', color: '#111' }}>
                        <CircleDollarSign size={14} />
                        R$ {(product.price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        {isHourly && <span className="text-[10px] ml-0.5 opacity-80">/h</span>}
                    </span>
                )}
            </div>
        )
    }

    // Se a loja só tem serviços (nenhum produto), a aba de serviços já abre na frente
    const defaultTabPickedRef = useRef(false)
    useEffect(() => {
        if (loading || defaultTabPickedRef.current) return
        if (goods.length + services.length === 0) return // ainda carregando (ou loja vazia): espera
        defaultTabPickedRef.current = true
        if ((goods.length === 0 || actions.servicesFirst) && services.length > 0) setActiveTab('services')
    }, [loading, goods.length, services.length, actions.servicesFirst])

    // Veio de um cartão de loja (?produto=<id>): abre a aba certa, rola suave até o item (a "câmera" vai até ele) e o destaca
    const focusProductRef = useRef<string | null>(null)
    useEffect(() => {
        if (loading || products.length === 0) return
        let id: string | null = null
        try { id = new URLSearchParams(window.location.search).get('produto') } catch { /* sem window */ }
        if (!id || focusProductRef.current === id) return
        const target = products.find((p) => p.id === id)
        if (!target) return
        focusProductRef.current = id
        defaultTabPickedRef.current = true
        setSearchQuery('')
        setActiveTab(target.type === 'service' ? 'services' : 'products')
        const timers: ReturnType<typeof setTimeout>[] = []
        const tryFocus = (tries: number) => {
            const el = document.getElementById(`produto-${id}`)
            if (!el) { if (tries > 0) timers.push(setTimeout(() => tryFocus(tries - 1), 150)); return }
            el.scrollIntoView({ behavior: 'smooth', block: 'center' })
            // depois de chegar, um brilho laranja pulsa no item
            timers.push(setTimeout(() => {
                el.animate(
                    [
                        { boxShadow: '0 0 0 0 rgba(249,115,22,0)', transform: 'scale(1)', borderRadius: '16px' },
                        { boxShadow: '0 0 0 6px rgba(249,115,22,0.6)', transform: 'scale(1.04)', borderRadius: '16px' },
                        { boxShadow: '0 0 0 0 rgba(249,115,22,0)', transform: 'scale(1)', borderRadius: '16px' },
                    ],
                    { duration: 900, iterations: 3, easing: 'ease-in-out' },
                )
            }, 650))
        }
        // sem cleanup de propósito: se a lista de produtos atualizar no meio, a rolagem já agendada continua
        timers.push(setTimeout(() => tryFocus(12), 350))
    }, [loading, products])

    // Veio do bot do WhatsApp (?agendar=<id do serviço> ou ?agendar=1): abre a janela de agendar (já com o serviço escolhido)
    const openedScheduleFromLinkRef = useRef(false)
    useEffect(() => {
        if (loading || !owner || openedScheduleFromLinkRef.current || isOwner) return
        let v: string | null = null
        try { v = new URLSearchParams(window.location.search).get('agendar') } catch { /* sem window */ }
        if (!v) return
        openedScheduleFromLinkRef.current = true
        if (!owner.allow_scheduling) return
        setScheduleProductId(v !== '1' && products.some((p) => p.id === v) ? v : null)
        setShowScheduleModal(true)
    }, [loading, owner, isOwner, products])

    // ========== FILTRO ==========
    const filteredProducts = useMemo(() => {
        if (!searchQuery.trim()) return catalogList
        const query = searchQuery.toLowerCase()
        return catalogList.filter(p =>
            p.name?.toLowerCase().includes(query) ||
            p.description?.toLowerCase().includes(query)
        )
    }, [catalogList, searchQuery])

    // ========== GROUP PRODUCTS ==========
    const groupedProducts = useMemo(() => {
        const groups: Record<string, any[]> = {}
        filteredProducts.forEach(product => {
            const cat = product.category || 'Geral'
            if (!groups[cat]) groups[cat] = []
            groups[cat].push(product)
        })
        // a ordem que a loja escolheu (Editar loja → Catálogo) e, no resto, "Promoções" primeiro e as com mais itens (mesma ordem do catálogo)
        const names = orderCategories(Object.keys(groups), owner?.category_order, (n) => groups[n].length)
        return Object.fromEntries(names.map(n => [n, groups[n]])) as Record<string, any[]>
    }, [filteredProducts, owner?.category_order])

    // ========== RATINGS STATS ==========
    const ratingsStats = useMemo(() => {
        if (ratings.length === 0) return null
        const sum = ratings.reduce((acc, r) => acc + r.rating, 0)
        const avg = sum / ratings.length
        return { avg: avg.toFixed(1), count: ratings.length }
    }, [ratings])

    // avatar de quem avaliou (clicar leva ao perfil; avaliação anônima não leva a lugar nenhum) — usado na aba (2.0) e no diálogo (3.0)
    const renderReviewAvatar = (rating: any) => {
                                    const avatarUrl = getAvatarUrl(supabase, rating.profiles?.avatar_url)
                                    const avatarBox = (
                                        <PlanAvatarRing userId={rating.is_anonymous ? null : rating.profile_id} radius="999px">
                                            <div className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center shrink-0" style={{ background: `${colors.border}60` }}>
                                                {avatarUrl && !rating.is_anonymous ? (
                                                    <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                                                ) : (
                                                    <span className="font-black text-xs" style={{ color: '#f97316' }}>
                                                        {rating.is_anonymous ? '?' : (rating.profiles?.profileSlug || rating.profiles?.name || '?').slice(0, 1).toUpperCase()}
                                                    </span>
                                                )}
                                            </div>
                                        </PlanAvatarRing>
                                    )
                                    // clicar no avatar leva ao perfil de quem avaliou (avaliação anônima não leva a lugar nenhum)
                                    return !rating.is_anonymous && rating.profiles?.profileSlug
                                        ? <a href={`/${rating.profiles.profileSlug}`} aria-label={`Ver perfil de ${profileLabel(rating.profiles)}`} className="shrink-0">{avatarBox}</a>
                                        : avatarBox
                                }

    // ========== WHATSAPP ==========
    const whatsappLink = useMemo(() => {
        if (!owner?.whatsapp || owner.show_whatsapp === false) return null
        return `https://wa.me/${owner.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Olá! Vi sua loja no iUser e tenho interesse nos seus produtos/serviços.`)}`
    }, [owner])

    // ========== INSTAGRAM ==========
    const instagramLink = useMemo(() => {
        if (!owner?.instagram) return null
        const handle = owner.instagram.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/$/, '')
        return handle ? `https://instagram.com/${handle}` : null
    }, [owner])

    // ========== PUBLICATIONS ==========
    const getImageUrl = (path: string | null) => {
        if (!path) return null
        if (path.startsWith('http')) return path
        return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl
    }

    // ========== ABRIR PUBLICAÇÃO ==========
    // Navega pra página própria da publicação — mesmo comportamento de abrir
    // um link de produto, com URL de verdade (compartilhável e que sobrevive
    // a um recarregamento da página), em vez de só um overlay por cima desta.
    const handleOpenPub = useCallback((pub: Publication) => {
        const identifier = pub.slug || pub.id
        router.push(`/${ownerSlug}/${identifier}`)
    }, [ownerSlug, router])

    const loadPublications = useCallback(async (storeId: string) => {
        setPubLoading(true)
        try {
            const { data, error } = await supabase
                .from('products')
                .select('id, name, description, image_url, slug, created_at')
                .eq('store_id', storeId)
                .eq('listing_type', 'publication')
                .order('created_at', { ascending: false })

            if (!error && data) {
                setPublications(data as Publication[])
            }
        } catch (err) {
            console.error('[Store] Erro ao carregar publicações:', err)
        } finally {
            setPubLoading(false)
        }
    }, [])

    // Liga/desliga o chat: com ele ligado, a loja mostra o botão "Conversar" (igual ao do WhatsApp)
    const handleToggleChat = async (enable: boolean) => {
        if (!owner) return
        setChatSaving(true)
        const { error } = await supabase.from('stores').update({ chat_enabled: enable }).eq('id', owner.id)
        setChatSaving(false)
        if (error) { toast.error(error.message); return }
        setOwner(prev => prev ? { ...prev, chat_enabled: enable } : prev)
        toast.success(enable ? 'Chat ativado! Sua loja agora mostra o botão Conversar' : 'Chat desativado')
    }

    // Liga/desliga a agenda. A cobrança de ativação (pós-pago) é feita pelo
    // banco (trigger), então aqui só atualizamos e mostramos o erro se houver.
    const handleToggleAgenda = async (enable: boolean) => {
        if (!owner) return
        setAgendaSaving(true)
        const { error } = await supabase.from('stores').update({ allow_scheduling: enable }).eq('id', owner.id)
        setAgendaSaving(false)
        if (error) {
            toast.error(error.message)
            return
        }
        setOwner(prev => prev ? { ...prev, allow_scheduling: enable } : prev)
        setShowAgendaDialog(false)
        toast.success(enable ? 'Agenda ativada!' : 'Agenda desativada')
    }

    const handleDeletePublication = async (id: string) => {
        if (!confirm('Deletar esta publicação?')) return
        const { error } = await supabase.from('products').delete().eq('id', id)
        if (!error) {
            setPublications(prev => prev.filter(p => p.id !== id))
            toast.success('Publicação removida')
        } else {
            toast.error('Erro ao remover')
        }
    }

    // ========== MAPS ==========
    const openGoogleMaps = () => {
        if (!owner) return
        let url = ''
        if (owner.location) {
            try {
                let lat: number | null = null
                let lng: number | null = null
                if (typeof owner.location === 'string') {
                    const match = owner.location.match(/POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i)
                    if (match) {
                        lng = parseFloat(match[1])
                        lat = parseFloat(match[2])
                    }
                } else if (owner.location?.type === 'Point' && Array.isArray(owner.location?.coordinates)) {
                    lng = owner.location.coordinates[0]
                    lat = owner.location.coordinates[1]
                }
                if (lat !== null && lng !== null) {
                    url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
                }
            } catch (e) {
                console.error('Erro ao extrair coordenadas:', e)
            }
        }
        if (!url && owner.address) {
            url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(owner.address)}`
        }
        if (url) {
            window.open(url, '_blank')
        } else {
            toast.error('Localização não disponível')
        }
    }

    // ========== HANDLE PRODUCT CLICK ==========
    const handleProductClick = (product: any, e?: React.MouseEvent) => {
        // Se o clique veio de um botão de ação, não redireciona
        if (e?.target && (e.target as HTMLElement).closest('.product-action-button')) {
            return
        }

        const productIdentifier = product.slug || product.id

        if (!productIdentifier) {
            toast.error('Erro ao acessar este item')
            return
        }

        if (isOwner) {
            setEditingProductId(product.id)
            return
        }

        const isPublication = product.listing_type === 'publication'
        if (isPublication) {
            // Navega pra página própria da publicação — mesmo comportamento de
            // abrir um link de produto, com URL de verdade (compartilhável e
            // que sobrevive a um recarregamento da página).
            router.push(`/${ownerSlug}/${productIdentifier}`)
            return
        }

        // Se a loja estiver fechada, mostra o modal de detalhes
        if (!isStoreOpen) {
            setSelectedProduct(product)
            setShowProductModal(true)
            return
        }

        // Vai para a página do produto
        router.push(`/${ownerSlug}/${productIdentifier}`)
    }

    // ========== CARREGAR DADOS DA LOJA ==========
    const loadStoreData = useCallback(async () => {
        if (!ownerSlug) {
            setError('Parâmetro inválido')
            setLoading(false)
            return
        }

        setLoading(true)
        setError(null)

        try {
            const { data: store, error: storeError } = await supabase
                .from('stores')
                .select(STORE_PUBLIC_SELECT)
                .eq('storeSlug', ownerSlug)
                .maybeSingle()

            if (storeError || !store) {
                setError('Loja não encontrada')
                setLoading(false)
                return
            }

            const { data: ratingsData } = await supabase
                .from('product_reviews')
                .select('rating')
                .eq('store_id', store.id)

            let avg = 0
            let count = 0
            if (ratingsData && ratingsData.length > 0) {
                count = ratingsData.length
                avg = ratingsData.reduce((sum, r) => sum + r.rating, 0) / count
            }

            const logoUrl = store.logo_url
                ? supabase.storage.from('store-logos').getPublicUrl(store.logo_url).data.publicUrl
                : null

            // Telefone não vem na linha pública da loja: só por RPC, com login (loja ativa ou dono).
            let storeWhatsapp: string | null = null
            let storeInstagram = store.instagram
            if (currentUserId) {
                const { data: wa } = await supabase.rpc('get_store_whatsapp', { p_store: store.id })
                storeWhatsapp = (wa as string | null) || null
            }
            if (!storeInstagram && store.owner_id) {
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('instagram')
                    .eq('id', store.owner_id)
                    .single()
                storeInstagram = profile?.instagram
            }
            // quem vende aparece pelo perfil público dele (o nome e o documento não vão para a página)
            let sellerProfileSlug: string | null = null
            if (store.seller_name && store.owner_id) {
                const { data: dono } = await supabase.from('profiles').select('profileSlug').eq('id', store.owner_id).maybeSingle()
                sellerProfileSlug = dono?.profileSlug || null
            }

            const ownerData: OwnerData = {
                id: store.id,
                follow_id: store.owner_id,
                name: store.name,
                slug: store.storeSlug,
                type: 'store',
                avatar_url: logoUrl,
                business_hours: store.business_hours,
                description: store.description,
                address: store.address,
                whatsapp: storeWhatsapp,
                show_whatsapp: store.show_whatsapp ?? true,
                instagram: storeInstagram,
                youtube: store.youtube,
                facebook: store.facebook,
                x: store.x,
                links: sanitizeStoreLinks(store.links),
                store_model: parseStoreModel(store.store_model),
                store_level: Number(store.store_level) || 0,
                seller: store.seller_name ? { profileSlug: sellerProfileSlug } : null,
                category_order: Array.isArray(store.category_order) ? store.category_order : null,
                view_count: store.view_count || 0,
                ratings_avg: avg,
                ratings_count: count,
                allow_scheduling: store.allow_scheduling || false,
                chat_enabled: store.chat_enabled === true,
                location: store.location,
            }

            setOwner(ownerData)
            // total de VISITAS da página (stores.view_count: cada visita que passa do cooldown de 30 min)
            setTotalVisitors(store.view_count || 0)
            setShareCount(store.share_count || 0)
            setImageUrl(logoUrl)

            if (store.owner_id) {
                supabase
                    .rpc('store_has_active_subscription', { p_owner_id: store.owner_id })
                    .then(({ data }) => setStoreSubscriptionActive(!!data))
            }
            setStoreWhatsapp(storeWhatsapp)

            setIsOwner(currentUserId === store.owner_id)

            const { count: followers } = await supabase
                .from('follows')
                .select('*', { count: 'exact', head: true })
                .eq('following_id', store.owner_id)

            setFollowersCount(followers || 0)

            if (currentUserId) {
                const { data: followData } = await supabase
                    .from('follows')
                    .select('*')
                    .eq('follower_id', currentUserId)
                    .eq('following_id', store.owner_id)
                    .maybeSingle()
                setIsFollowing(!!followData)
            }

            const { data: productsData } = await supabase
                .from('products')
                .select('*')
                .eq('store_id', store.id)
                .eq('listing_type', 'sale')
                .order('created_at', { ascending: false })

            const mappedProducts = (productsData || []).map((product: any) => ({
                ...product,
                image_url: product.image_url
                    ? supabase.storage.from('product-images').getPublicUrl(product.image_url).data.publicUrl
                    : null,
            }))
            setProducts(mappedProducts)
            loadDigitalShowcase(100, undefined, store.id).then(setDigitalItems).catch(() => setDigitalItems([]))

            await loadPublications(store.id)

            const { data: storeRatings } = await supabase
                .from('product_reviews')
                .select('id, rating, comment, photo_path, is_anonymous, profile_id, created_at, products(name), profiles(id, name, avatar_url, "profileSlug")')
                .eq('store_id', store.id)
                .order('created_at', { ascending: false })

            if (storeRatings) {
                const rows = (storeRatings || []).map((r: any) => ({
                    ...r,
                    profiles: Array.isArray(r.profiles) ? r.profiles[0] : r.profiles,
                    products: Array.isArray(r.products) ? r.products[0] : r.products,
                })) as RatingRow[]
                setRatings(rows)
            }

        } catch (err: any) {
            console.error('Erro ao carregar loja:', err)
            setError(err.message || 'Erro ao carregar loja')
        } finally {
            setLoading(false)
        }
    }, [ownerSlug, loadPublications, currentUserId])

    useEffect(() => {
        loadStoreData()
    }, [loadStoreData])

    // ========== FOLLOW ==========
    const handleFollowToggle = async () => {
        if (!currentUserId || !owner) return
        if (isFollowing) {
            setIsFollowing(false)
            setFollowersCount(prev => prev - 1)
            const { error } = await supabase.from('follows').delete().eq('follower_id', currentUserId).eq('following_id', owner.follow_id ?? owner.id)
            if (error) {
                setIsFollowing(true)
                setFollowersCount(prev => prev + 1)
                toast.error('Erro ao deixar de seguir: ' + error.message)
            }
        } else {
            setIsFollowing(true)
            setFollowersCount(prev => prev + 1)
            const { error } = await supabase.from('follows').insert({ follower_id: currentUserId, following_id: owner.follow_id ?? owner.id })
            if (error) {
                setIsFollowing(false)
                setFollowersCount(prev => prev - 1)
                toast.error('Erro ao seguir: ' + error.message)
            } else {
                notifyNewFollower(owner.id)
            }
        }
    }

    const handleShareStore = async () => {
        if (!owner) return
        handleShareLink({
            title: owner.name,
            text: owner.description || `Confira a loja ${owner.name} no iUser!`
        })
        setShareCount(prev => prev + 1)
        const { data } = await supabase.rpc('increment_store_share_count', { store_id: owner.id })
        if (typeof data === 'number') setShareCount(data)
    }

    // ========== RENDER ==========
    if (loading) return <StoreSkeleton />

    if (error || !owner) {
        return (
            <div className="min-h-[400px] flex items-center justify-center px-4">
                <div className="flex flex-col items-center gap-4 max-w-sm text-center">
                    <AlertTriangle className="w-12 h-12" style={{ color: colors.accent }} />
                    <h2 className="text-2xl font-black" style={{ color: colors.textPrimary }}>
                        {error || 'Loja não encontrada'}
                    </h2>
                    <button
                        onClick={() => router.push('/')}
                        className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold transition hover:scale-105"
                        style={{ background: colors.accent, color: '#fff' }}
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Voltar ao início
                    </button>
                </div>
            </div>
        )
    }

    return (
        <div className="w-full px-4 md:px-6 py-4 md:max-w-3xl md:mx-auto flex flex-col gap-5">
            <style jsx global>{`
                @keyframes float {
                    0%, 100% { transform: translateY(0px) rotate(0deg); }
                    50% { transform: translateY(-15px) rotate(5deg); }
                }
                @keyframes pulse-glow-open {
                    0%, 100% { box-shadow: 0 8px 24px rgba(16, 185, 129, 0.4), 0 0 0 6px rgba(16, 185, 129, 0.1); }
                    50% { box-shadow: 0 8px 24px rgba(16, 185, 129, 0.6), 0 0 0 12px rgba(16, 185, 129, 0); }
                }
                @keyframes pulse-glow-closed {
                    0%, 100% { box-shadow: 0 8px 24px rgba(239, 68, 68, 0.4), 0 0 0 6px rgba(239, 68, 68, 0.1); }
                    50% { box-shadow: 0 8px 24px rgba(239, 68, 68, 0.6), 0 0 0 12px rgba(239, 68, 68, 0); }
                }
                @keyframes pulse-status {
                    0%, 100% { transform: scale(1); opacity: 1; }
                    50% { transform: scale(1.03); opacity: 0.85; }
                }
                .animate-pulse-glow-open {
                    animation: pulse-glow-open 2s ease-in-out infinite;
                }
                .animate-pulse-glow-closed {
                    animation: pulse-glow-closed 2s ease-in-out infinite;
                }
                .animate-pulse-status {
                    animation: pulse-status 2s ease-in-out infinite;
                }
                @keyframes slideDownAlert {
                    from {
                        opacity: 0;
                        transform: translateY(-20px) scale(0.95);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0) scale(1);
                    }
                }
                .animate-slide-down-alert {
                    animation: slideDownAlert 0.3s ease-out;
                }
                @keyframes fadeIn {
                    from { opacity: 0; transform: scale(0.95); }
                    to { opacity: 1; transform: scale(1); }
                }
                .animate-fade-in {
                    animation: fadeIn 0.2s ease-out;
                }
            `}</style>

            {showAgendaDialog && owner && isOwner && (
                <div
                    className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => !agendaSaving && setShowAgendaDialog(false)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-sm rounded-2xl p-5 space-y-4 shadow-xl"
                        style={{ background: colors.surface, border: `1px solid ${colors.border}` }}
                    >
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: GRADIENT, color: '#fff' }}>
                                <Calendar size={18} />
                            </div>
                            <h3 className="text-base font-black" style={{ color: colors.textPrimary }}>
                                {owner.allow_scheduling ? 'Agenda ativa' : 'Ativar agenda'}
                            </h3>
                        </div>

                        <p className="text-sm" style={{ color: colors.textSecondary }}>
                            A agenda é recomendada para lojas que precisam marcar compromisso, como barbearias, consultórios, clínicas, psicólogos e afins.
                        </p>

                        <div className="rounded-xl p-3 text-xs space-y-1" style={{ background: 'rgba(249,115,22,0.08)', border: '1px dashed #f97316', color: colors.textPrimary }}>
                            <p className="font-black" style={{ color: '#f97316' }}>Custo (só no plano Pós-pago)</p>
                            <p>• Ativar a agenda: valor único cobrado uma vez</p>
                            <p>• Cada pessoa que agendar na sua loja: valor por agendamento</p>
                            <p style={{ color: colors.textSecondary }}>
                                Os valores são somados à sua dívida do plano pós-pago e pagos via Pix quando ela chegar a <PostpaidLimitText /> — veja os valores atuais em Planos → Pós-pago.
                            </p>
                        </div>

                        <div className="flex gap-2">
                            <button
                                onClick={() => setShowAgendaDialog(false)}
                                disabled={agendaSaving}
                                className="flex-1 py-2.5 rounded-full text-sm font-bold border"
                                style={{ borderColor: colors.border, color: colors.textPrimary, background: 'transparent' }}
                            >
                                Cancelar
                            </button>
                            {owner.allow_scheduling ? (
                                <button
                                    onClick={() => handleToggleAgenda(false)}
                                    disabled={agendaSaving}
                                    className="flex-1 py-2.5 rounded-full text-sm font-bold disabled:opacity-60"
                                    style={{ background: '#ef4444', color: '#fff' }}
                                >
                                    {agendaSaving ? 'Salvando...' : 'Desativar agenda'}
                                </button>
                            ) : (
                                <button
                                    onClick={() => handleToggleAgenda(true)}
                                    disabled={agendaSaving}
                                    className="flex-1 py-2.5 rounded-full text-sm font-bold disabled:opacity-60"
                                    style={{ background: GRADIENT, color: '#fff', boxShadow: '0 4px 12px #f9731640' }}
                                >
                                    {agendaSaving ? 'Ativando...' : 'Ativar agenda'}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {showScheduleModal && owner && (
                <div
                    className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
                    // na 3.0 a janela começa abaixo da navbar (senão o topo, com o botão de voltar, ficava escondido atrás dela)
                    style={{ paddingTop: 'calc(var(--shell-top, 0px) + 1rem)' }}
                    onClick={() => { setShowScheduleModal(false); setScheduleProductId(null) }}
                >
                    <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md">
                        <StoreSchedule
                            storeId={owner.id}
                            storeName={owner.name}
                            storeSlug={owner.slug}
                            preselectProductId={scheduleProductId}
                            preselectDate={schedulePick?.date ?? null}
                            preselectTime={schedulePick?.time ?? null}
                            onClose={() => { setShowScheduleModal(false); setScheduleProductId(null); setSchedulePick(null) }}
                            onSuccess={() => {
                                loadStoreData()
                            }}
                        />
                    </div>
                </div>
            )}

            {/* ===== MODAL DE DETALHES DO PRODUTO ===== */}
            {showProductModal && selectedProduct && (
                <div
                    className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-md flex items-center justify-center p-4"
                    onClick={() => setShowProductModal(false)}
                >
                    <div
                        className="w-full max-w-md rounded-2xl p-6 animate-fade-in max-h-[90vh] overflow-y-auto"
                        style={{ background: colors.surface }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-black" style={{ color: colors.textPrimary }}>
                                Detalhes do Produto
                            </h3>
                            <button
                                onClick={() => setShowProductModal(false)}
                                className="p-1 rounded-full hover:bg-black/5 transition"
                                style={{ color: colors.textSecondary }}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* O que é o produto vem primeiro: a foto é só uma miniatura ao lado do nome e do preço */}
                        <div className="flex items-start gap-3">
                            <div className="w-20 h-20 flex-shrink-0 rounded-xl overflow-hidden" style={{ background: colors.accentLight }}>
                                {selectedProduct.image_url ? (
                                    <img src={selectedProduct.image_url} alt={selectedProduct.name} className="w-full h-full object-cover" />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center text-[10px] font-medium" style={{ color: colors.textSecondary }}>
                                        Sem imagem
                                    </div>
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <h4 className="text-xl font-black leading-tight" style={{ color: colors.textPrimary }}>
                                    {selectedProduct.name}
                                </h4>
                                <div className="mt-1">
                                    <span className="text-2xl font-extrabold" style={{ color: '#f97316' }}>
                                        {selectedProduct.type === 'service' && !((selectedProduct.price || 0) > 0) ? 'Valor a combinar' : `R$ ${(selectedProduct.price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                                    </span>
                                    {selectedProduct.price_type === 'hourly' && (selectedProduct.price || 0) > 0 && (
                                        <span className="text-sm ml-1 opacity-75" style={{ color: colors.textSecondary }}>/h</span>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Descrição */}
                        {selectedProduct.description && (
                            <div className="mt-3 p-3 rounded-xl" style={{ background: `${colors.surface}66`, border: `1px solid ${colors.border}` }}>
                                <p className="text-sm leading-relaxed font-bold" style={{ color: colors.textPrimary }}>
                                    {selectedProduct.description}
                                </p>
                            </div>
                        )}

                        {/* Info adicional */}
                        <div className="mt-4 space-y-2 text-xs" style={{ color: colors.textSecondary }}>
                            {selectedProduct.category && (
                                <div className="flex justify-between">
                                    <span>Categoria</span>
                                    <span className="font-normal" style={{ color: colors.textPrimary }}>{selectedProduct.category}</span>
                                </div>
                            )}
                            {selectedProduct.type && (
                                <div className="flex justify-between">
                                    <span>Tipo</span>
                                    <span className="font-normal" style={{ color: colors.textPrimary }}>
                                        {selectedProduct.type === 'physical' ? 'Produto' :
                                            selectedProduct.type === 'service' ? 'Serviço' : 'Digital'}
                                    </span>
                                </div>
                            )}
                            {selectedProduct.stock_quantity !== undefined && selectedProduct.stock_quantity !== null && (
                                <div className="flex justify-between">
                                    <span>Estoque</span>
                                    <span className="font-normal" style={{ color: colors.textPrimary }}>
                                        {selectedProduct.stock_quantity > 0 ? `${selectedProduct.stock_quantity} unidades` : 'Indisponível'}
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Status da loja */}
                        <div className="mt-4 p-3 rounded-xl text-center" style={{ background: 'rgba(239, 68, 68, 0.08)', border: `1px dashed #ef4444` }}>
                            <AlertCircle size={16} style={{ color: '#ef4444' }} className="inline mr-2" />
                            <span className="text-xs font-bold" style={{ color: '#ef4444' }}>
                                Loja fechada no momento
                            </span>
                            {nextAvailable && (
                                <span className="text-xs block mt-1" style={{ color: '#f97316' }}>
                                    Abre {nextAvailable.day} às {nextAvailable.open}
                                </span>
                            )}
                        </div>

                        {/* Botão fechar */}
                        <button
                            onClick={() => setShowProductModal(false)}
                            className="w-full mt-4 py-3 rounded-full font-black uppercase text-sm tracking-wider transition hover:scale-105 active:scale-95"
                            style={{ background: GRADIENT, color: '#ffffff' }}
                        >
                            Fechar
                        </button>
                    </div>
                </div>
            )}

            {/* ===== DIÁLOGO DE EDIÇÃO DE PRODUTO ===== */}
            {editingProductId && (
                <EditProductDialog
                    productId={editingProductId}
                    colors={colors}
                    onClose={() => setEditingProductId(null)}
                    onSaved={(updated) => {
                        setProducts(prev => prev.map(p => p.id === updated.id ? { ...p, ...updated } : p))
                        setEditingProductId(null)
                    }}
                    onDeleted={(id) => {
                        setProducts(prev => prev.filter(p => p.id !== id))
                        setEditingProductId(null)
                    }}
                />
            )}

            {/* ===== DONA: ver a loja como o cliente vê (e voltar) ===== */}
            {isOwnerRaw && owner && (verComoCliente ? (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5" style={{ background: '#1f2937', color: '#fff' }}>
                    <span className="text-[12px] font-bold leading-tight">Você está vendo como o cliente vê</span>
                    <button onClick={() => setVerComoCliente(false)} className="h-8 px-3.5 rounded-full text-[12px] font-black flex-shrink-0 active:scale-95" style={{ background: '#fff', color: '#111827' }}>Voltar</button>
                </div>
            ) : (
                <div className="mb-3 flex justify-end">
                    <button onClick={() => setVerComoCliente(true)} className="h-9 px-4 rounded-full text-[12px] font-black flex items-center gap-1.5 active:scale-95 transition" style={{ border: `1.5px solid ${colors.border}`, color: colors.textPrimary, background: colors.surface }}>
                        Ver como cliente
                    </button>
                </div>
            ))}

            {/* ===== CARD DA LOJA (CABEÇALHO) ===== */}
            {((
                <StoreHeaderV3 announceId={owner?.id}
                    colors={colors}
                    name={owner.name}
                    imageUrl={imageUrl}
                    level={owner.store_level || 0}
                    description={owner.description}
                    isOpen={isStoreOpen}
                    statusText={statusText}
                    nextOpen={nextAvailable}
                    hasHours={!!(owner.business_hours && Object.keys(owner.business_hours).length > 0)}
                    onOpenHours={() => setShowAllHours(true)}
                    address={owner.address}
                    onOpenMaps={openGoogleMaps}
                    rating={owner.ratings_avg || 0}
                    ratingsCount={owner.ratings_count || 0}
                    visitors={totalVisitors}
                    followers={followersCount}
                    onOpenFollowers={() => setShowFollowers(true)}
                    canFollow={!!currentUserId && currentUserId !== owner.id}
                    isFollowing={isFollowing}
                    onFollowToggle={handleFollowToggle}
                    onOpenCatalog={() => router.push(`/${ownerSlug}/catalogo`)}
                    onShare={handleShareStore}
                    onOpenReviews={() => setShowReviews(true)}
                    whatsappLink={whatsappLink}
                    links={owner.links ?? []}
                    allowScheduling={!!owner.allow_scheduling}
                    onOpenSchedule={() => { setScheduleProductId(null); setSchedulePick(null); setShowScheduleModal(true) }}
                    onBack={() => (window.history.length > 1 ? router.back() : router.push('/'))}
                    hereSlot={<StoreHere storeId={owner.id} colors={colors} />}
                    agendaSlot={creator?.hero && featured ? <FeaturedHero item={featured} ownerHint={isOwner} /> : owner.allow_scheduling && model !== 'products' && !isCreatorModel(model) ? (
                        <StoreAgendaV3
                            storeId={owner.id}
                            colors={colors}
                            durationMin={Math.max(15, Math.min(...services.map((sv: any) => Number(sv.duration_minutes) || 60), 60))}
                            onPick={(date, time) => { setScheduleProductId(null); setSchedulePick({ date, time }); setShowScheduleModal(true) }}
                            onSchedule={() => { setScheduleProductId(null); setSchedulePick(null); setShowScheduleModal(true) }}
                        />
                    ) : undefined}
                    showBuy={actions.buy}
                    showSchedule={actions.schedule}
                    productsSecondary={actions.productsSecondary}
                    model={model}
                    isOwner={isOwner}
                    seller={owner.seller}
                    chatEnabled={!!owner.chat_enabled}
                    chatSaving={chatSaving}
                    onToggleChat={() => handleToggleChat(!owner.chat_enabled)}
                    onOpenAgendaDialog={() => setShowAgendaDialog(true)}
                    contactSlot={owner.chat_enabled && !isOwner ? <ChatContactButton storeId={owner.id} colors={colors} variant="v3icon" label="Conversar" /> : undefined}
                    extraSlot={digitalHidden ? undefined : <StoreVipClubMember storeId={owner.id} userId={currentUserId} />}
                    ownerToolsSlot={isOwner && !isStoreOpen ? (
                        <StoreOperatingDays
                            storeId={owner.id}
                            onSaved={(config) => setOwner(prev => prev ? { ...prev, business_hours: config as any } : prev)}
                        />
                    ) : undefined}
                />
            ))}

            {/* ===== PUBLICAÇÕES (círculos estilo stories, acima das tabs) ===== */}
            {(publications.length > 0 || isOwner) && (
                <div>
                    <h3 className="text-[15px] font-black mb-3" style={{ color: colors.textPrimary }}>
                        Publicações
                    </h3>

                    {pubLoading ? (
                        <div className="flex gap-3.5 overflow-hidden py-1" aria-hidden>
                            {[0, 1, 2, 3].map((i) => (
                                <div key={i} className="flex flex-col gap-1.5 flex-shrink-0 w-[92px]">
                                    <span className="block w-[92px] h-[115px] rounded-2xl animate-pulse" style={{ background: colors.border }} />
                                    <span className="block w-16 h-2 rounded animate-pulse" style={{ background: colors.border }} />
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className={`flex items-start gap-3 overflow-x-auto pb-1 scrollbar-hide ${publications.length + (isOwner ? 1 : 0) <= 4 ? 'justify-center' : ''}`}>
                            {isOwner && (
                                <button
                                    onClick={() => router.push(`/flash?novo=1&loja=${owner?.id ?? ""}`)}
                                    className="flex flex-col gap-1.5 flex-shrink-0 w-[92px] text-left"
                                >
                                    <div
                                        className="w-[92px] h-[115px] rounded-2xl border-2 border-dashed flex items-center justify-center transition-all active:scale-95"
                                        style={{ borderColor: colors.border }}
                                    >
                                        <Plus size={22} style={{ color: '#f97316' }} />
                                    </div>
                                    <span className="text-[11px] font-semibold leading-tight" style={{ color: colors.textSecondary }}>
                                        Novo flash
                                    </span>
                                </button>
                            )}

                            {publications.map((pub) => {
                                const imgUrl = getImageUrl(pub.image_url)
                                return (
                                    <div key={pub.id} className="relative flex flex-col gap-1.5 flex-shrink-0 w-[92px]">
                                        <button onClick={() => handleOpenPub(pub)} className="w-[92px] h-[115px] rounded-2xl overflow-hidden transition active:scale-95" style={{ background: colors.surface, boxShadow: '0 1px 3px rgba(0,0,0,0.12)' }}>
                                            {imgUrl ? (
                                                <img src={imgUrl} className="w-full h-full object-cover" alt={pub.name} />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center">
                                                    <Megaphone size={22} style={{ color: '#f97316' }} />
                                                </div>
                                            )}
                                        </button>
                                        <span className="text-[11px] font-semibold leading-tight line-clamp-2 text-left" style={{ color: colors.textPrimary }}>
                                            {pub.name}
                                        </span>
                                        {isOwner && (
                                            <button
                                                onClick={() => handleDeletePublication(pub.id)}
                                                className="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center transition-all hover:scale-110"
                                                style={{ background: '#ef4444', color: '#fff', border: `2px solid ${colors.surface}` }}
                                                title="Excluir publicação"
                                            >
                                                <Trash2 size={10} />
                                            </button>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}

                </div>
            )}

            {isOwner && owner && (
                <CreatePublicationDialog
                    open={isCreatingPublication}
                    onClose={() => setIsCreatingPublication(false)}
                    storeId={owner.id}
                    storeWhatsapp={storeWhatsapp}
                    showWhatsapp={owner?.show_whatsapp !== false}
                    onCreated={() => loadPublications(owner.id)}
                />
            )}

            {/* ===== DESTAQUE (Studio / Conteúdo): no lugar do botão de comprar, a música/álbum/vídeo ou o audiolivro/podcast principal ===== */}
            

            {/* ===== TABS ===== */}
            <div className="flex p-1 gap-1 rounded-2xl" style={{ background: `${colors.border}40` }}>
                {(() => {
                    const productsTab = { id: 'products', label: 'Produtos', count: goods.length }
                    const servicesTab = { id: 'services', label: 'Serviços', count: services.length }
                    const digitalTab = { id: 'digital', label: creator?.tab || 'Digitais', count: digitalItems.length }
                    // Normal: Produtos, Serviços, Avaliações. Sem produtos, mas com serviços: Serviços vem na frente.
                    const digitalTabs = digitalItems.length > 0 || creator ? [digitalTab] : []     // "Digitais" só aparece se a loja tem conteúdo digital (loja de criador: sempre)
                    // loja de criador: os conteúdos primeiro; Produtos e Serviços só se existirem (a dona sempre vê Produtos, para poder cadastrar)
                    const catalogTabs = creator
                        ? [digitalTab, ...(goods.length > 0 || isOwner ? [productsTab] : []), ...(services.length > 0 ? [servicesTab] : [])]
                        : ((goods.length === 0 || actions.servicesFirst) && services.length > 0 ? [servicesTab, productsTab, ...digitalTabs] : [productsTab, ...digitalTabs, servicesTab])
                            // 23/11/2026 (decisão do dono): aba sem nada some para quem visita (a dona continua vendo, para cadastrar)
                            .filter((t) => t.id === 'digital' || t.count > 0 || isOwner)
                    // com produtos E serviços, a grade é uma só: sem abas de produto e serviço (só Digitais, se houver)
                    return (mistoNaGrade ? digitalTabs : catalogTabs)
                })().map(tab => {
                    const isActive = activeTab === tab.id
                    return (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as TabType)}
                            className="flex-1 h-10 rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-black transition active:scale-95"
                            style={{ background: isActive ? '#f97316' : 'transparent', color: isActive ? '#fff' : colors.textSecondary }}
                        >
                            <span>{tab.label}</span>
                            {tab.count > 0 && (
                                <span className="text-[10px] font-black px-1.5 py-px rounded-full" style={{ background: isActive ? 'rgba(255,255,255,0.25)' : `${colors.border}66` }}>{tab.count}</span>
                            )}
                        </button>
                    )
                })}
            </div>

            {/* ===== CONTEÚDO DAS TABS ===== */}
            <div className="space-y-4">
                {/* TAB PRODUTOS / SERVIÇOS (mesmo layout, listas separadas) */}
                {(activeTab === 'products' || activeTab === 'services') && (
                    <div className={('')} style={(undefined)}>
                        {/* v3: a aba já diz "Produtos"/"Serviços" e o cabeçalho já diz se está fechada: sem título repetido (só o botão do dono) */}
                        <div className={`flex items-center gap-2 ${((isOwner && storeSubscriptionActive !== false ? 'mb-3' : 'hidden'))}`}>
                            
                            
                            
                            {isOwner && storeSubscriptionActive !== false && (
                                <button
                                    onClick={() => router.push(`/${ownerSlug}/criar-produto${activeTab === 'services' ? '?type=service' : ''}`)}
                                    className="ml-auto flex items-center gap-1.5 h-8 px-3 rounded-full shadow-md hover:scale-105 transition-transform text-xs font-bold whitespace-nowrap"
                                    style={{ background: GRADIENT, color: '#ffffff' }}
                                >
                                    <Plus size={14} />
                                    {activeTab === 'services' ? 'Adicionar serviço' : 'Adicionar produto'}
                                </button>
                            )}
                        </div>

                        {/* v3: sem nada para buscar, não mostra a busca */}
                        {!((catalogList.length === 0)) && (
                        <div className={`flex items-center gap-2 ${('mb-3')}`}>
                            <div className="relative flex-1">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: colors.textSecondary }} />
                                <input
                                    type="text"
                                    placeholder={mistoNaGrade ? 'Buscar produtos e serviços...' : activeTab === 'services' ? 'Buscar serviços...' : 'Buscar produtos...'}
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    className="w-full rounded-xl py-2 pl-9 pr-3 text-sm border focus:outline-none focus:ring-2 transition-all"
                                    style={{
                                        background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                        borderColor: colors.border,
                                        color: colors.textPrimary,
                                        '--tw-ring-color': '#f97316',
                                    } as React.CSSProperties}
                                />
                            </div>
                            <button
                                onClick={() => setVitrineModo(vitrineModo === 'grade' ? 'lista' : 'grade')}
                                aria-label={vitrineModo === 'grade' ? 'Mudar para lista' : 'Mudar para grade'}
                                title={vitrineModo === 'grade' ? 'Mudar para lista' : 'Mudar para grade'}
                                className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition active:scale-95"
                                style={{ background: '#f97316', color: '#fff' }}
                            >
                                {vitrineModo === 'grade' ? <LayoutGrid size={18} /> : <Rows3 size={18} />}
                            </button>
                        </div>
                        )}

                        {storeSubscriptionActive === false ? (
                            <div className="py-8 text-center rounded-xl" style={{
                                background: 'rgba(239,68,68,0.08)',
                                border: `1px dashed #ef4444`,
                            }}>
                                <StoreIcon className="w-8 h-8 mx-auto mb-2" style={{ color: '#ef4444' }} />
                                <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                    Loja fechada — assinatura pendente
                                </p>
                                <p className="text-xs mt-1 max-w-xs mx-auto" style={{ color: colors.textSecondary }}>
                                    {isOwner
                                        ? 'Assine o plano Loja pra reabrir e voltar a vender.'
                                        : 'Essa loja está temporariamente indisponível pra vendas.'}
                                </p>
                                {isOwner && (
                                    <button
                                        onClick={() => router.push('/planos?plan=loja')}
                                        className="mt-3 w-full"
                                        style={primaryButtonStyle}
                                    >
                                        Assinar plano Loja
                                    </button>
                                )}
                            </div>
                        ) : filteredProducts.length === 0 ? (
                            isOwner ? (
                                <div className="py-8 text-center rounded-xl" style={{
                                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.3)`,
                                    border: `1px dashed ${colors.border}`,
                                }}>
                                    <StoreIcon className="w-8 h-8 mx-auto mb-2" style={{ color: colors.textSecondary }} />
                                    <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                        {activeTab === 'services' ? 'Você ainda não publicou serviços' : 'Sua loja está vazia'}
                                    </p>
                                    <button
                                        onClick={() => router.push(`/${ownerSlug}/criar-produto${activeTab === 'services' ? '?type=service' : ''}`)}
                                        className="mt-3 w-full"
                                        style={primaryButtonStyle}
                                    >
                                        <Plus size={16} /> {activeTab === 'services' ? 'Adicionar serviço' : 'Adicionar Produto'}
                                    </button>
                                </div>
                            ) : (catalogList.length === 0) ? (
                                <p className="py-3 text-[13px] font-bold" style={{ color: colors.textSecondary }}>
                                    {activeTab === 'services' ? 'Esta loja ainda não publicou serviços.' : 'Esta loja ainda não publicou produtos.'}
                                </p>
                            ) : (
                                <div className="py-8 text-center rounded-xl" style={{
                                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.3)`,
                                    border: `1px dashed ${colors.border}`,
                                }}>
                                    <Search className="w-8 h-8 mx-auto mb-2" style={{ color: colors.textSecondary }} />
                                    <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                        {activeTab === 'services' ? 'Nenhum serviço disponível' : 'Nenhum produto disponível'}
                                    </p>
                                    <p className="text-xs" style={{ color: colors.textSecondary }}>
                                        Esta loja ainda não publicou nada.
                                    </p>
                                </div>
                            )
                        ) : (
                            Object.entries(groupedProducts).map(([category, products], groupIndex, allGroups) => {
                                const catKey = `${activeTab}:${category}`
                                // buscando, tudo fica aberto (o resultado não pode ficar escondido)
                                const isCollapsed = !searchQuery.trim() && !!collapsedCats[catKey]
                                const allCollapsed = allGroups.every(([c]) => collapsedCats[`${activeTab}:${c}`])
                                return (
                                <div key={category} className="space-y-2 mt-3">
                                    {groupIndex === 0 && allGroups.length > 1 && !searchQuery.trim() && (
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-bold" style={{ color: colors.textSecondary }}>{allGroups.length} categorias</span>
                                            <button
                                                onClick={() => setCollapsedCats(Object.fromEntries(allGroups.map(([c]) => [`${activeTab}:${c}`, !allCollapsed])))}
                                                className="h-8 px-3 rounded-full text-[11px] font-black flex items-center gap-1 transition active:scale-95"
                                                style={{ background: `${colors.border}40`, color: colors.textPrimary }}
                                            >
                                                <ChevronsUpDown size={13} /> {allCollapsed ? 'Expandir todas' : 'Recolher todas'}
                                            </button>
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setCollapsedCats(prev => ({ ...prev, [catKey]: !prev[catKey] }))}
                                        aria-expanded={!isCollapsed}
                                        className="w-full flex items-center gap-2 text-left transition active:opacity-70"
                                    >
                                        <ChevronDown size={14} className="flex-shrink-0 transition-transform" style={{ color: colors.textSecondary, transform: isCollapsed ? 'rotate(-90deg)' : 'none' }} />
                                        <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>{category}</span>
                                        <span className="text-[10px] font-black px-1.5 py-px rounded-full" style={{ background: `${colors.border}55`, color: colors.textSecondary }}>{products.length}</span>
                                    </button>
                                    {!isCollapsed && (
                                    <div className={linhasDeServicos ? 'relative flex flex-col pl-5' : vitrineModo === 'lista' ? 'flex flex-col gap-3' : 'grid grid-cols-2 sm:grid-cols-3 gap-2'}>
                                        {/* 23/11/2026 (decisão do dono): serviços em LINHA DO TEMPO — um fio vertical com um ponto por serviço, compacto */}
                                        {linhasDeServicos && <span aria-hidden className="absolute left-[7px] top-3 bottom-3 w-[2px] rounded-full" style={{ background: `${colors.border}` }} />}
                                        {products.map(product => {
                                            const isHourly = product.price_type === 'hourly'
                                            if (vitrineModo === 'lista' && !linhasDeServicos) {
                                                return (
                                                    <div
                                                        key={product.id}
                                                        id={`produto-${product.id}`}
                                                        onClick={(e) => handleProductClick(product, e)}
                                                        className="flex gap-3 rounded-2xl p-2 cursor-pointer transition active:scale-[0.99]"
                                                        style={{ background: colors.surface, border: `1px solid ${colors.border}` }}
                                                    >
                                                        <div className="w-24 h-24 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: colors.accentLight }}>
                                                            {product.image_url ? <img src={product.image_url} className="w-full h-full object-cover" alt="" /> : <span className="text-[11px] font-medium" style={{ color: colors.textSecondary }}>Sem imagem</span>}
                                                        </div>
                                                        <div className="min-w-0 flex-1 flex flex-col gap-2 py-0.5">
                                                            <h4 className="text-[14px] font-black leading-snug line-clamp-2" style={{ color: colors.textPrimary }}>{product.name}</h4>
                                                            {product.description && <p className="text-[12px] leading-snug line-clamp-2" style={{ color: colors.textSecondary }}>{product.description}</p>}
                                                            <div className="mt-auto">{renderBotoes(product)}</div>
                                                        </div>
                                                    </div>
                                                )
                                            }
                                            const hasImage = !!product.image_url
                                            // sem valor: o mesmo card com foto, e o botão de chat no lugar do preço
                                            const semValor = !!product.price_unset && !product.is_free

                                            // v3, lojas de atendimento e mistas: serviços em LINHAS (foto pequena, nome, duração e preço, botão Agendar)
                                            if (linhasDeServicos) {
                                                return (
                                                    <div
                                                        key={product.id}
                                                        id={`produto-${product.id}`}
                                                        onClick={(e) => handleProductClick(product, e)}
                                                        className="relative flex items-center gap-3 py-2 cursor-pointer transition active:opacity-80"
                                                    >
                                                        <span aria-hidden className="absolute -left-5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full" style={{ background: colors.background, border: '3px solid #f97316' }} />
                                                        <div className="w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: `${colors.accentLight}` }}>
                                                            {hasImage ? <img src={product.image_url!} className="w-full h-full object-cover" alt="" /> : <span className="text-xl font-black" style={{ color: '#f97316' }}>{product.name.charAt(0).toUpperCase()}</span>}
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <h4 className="text-[14px] font-black leading-snug line-clamp-2" style={{ color: colors.textPrimary }}>{product.name}</h4>
                                                            {product.description && <p className="text-[12px] leading-snug mt-0.5 line-clamp-2" style={{ color: colors.textSecondary }}>{product.description}</p>}
                                                            <p className="text-[12px] mt-0.5 flex flex-wrap items-center gap-x-1.5" style={{ color: colors.textSecondary }}>
                                                                <span>{product.duration_minutes ? `${product.duration_minutes} min` : 'Duração a combinar'}</span><span>·</span>
                                                            <span className="font-black" style={{ color: '#f97316' }}>
                                                                {(product.price || 0) > 0 ? `R$ ${(product.price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : product.type === 'service' ? 'Valor a combinar' : 'Sem custo'}{isHourly && (product.price || 0) > 0 ? '/h' : ''}
                                                            </span>
                                                            </p>
                                                        </div>
                                                        {isOwner ? (
                                                            <button onClick={e => { e.stopPropagation(); setEditingProductId(product.id) }} className="h-9 px-4 rounded-full flex items-center gap-1.5 text-[12px] font-black flex-shrink-0" style={{ background: `${colors.border}40`, color: colors.textPrimary }}>
                                                                <Pencil size={12} /> Editar
                                                            </button>
                                                        ) : owner?.allow_scheduling ? (
                                                            <button onClick={e => { e.stopPropagation(); setScheduleProductId(product.id); setShowScheduleModal(true) }} className="h-9 px-4 rounded-full flex items-center gap-1.5 text-[12px] font-black flex-shrink-0 transition active:scale-95" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}>
                                                                <Calendar size={13} /> Agendar
                                                            </button>
                                                        ) : null}
                                                    </div>
                                                )
                                            }

                                            if (!hasImage && !semValor) {
                                                return (
                                                    <div
                                                        key={product.id}
                                                        id={`produto-${product.id}`}
                                                        onClick={(e) => handleProductClick(product, e)}
                                                        className="col-span-2 rounded-xl overflow-hidden border transition-all duration-300 hover:shadow-xl hover:-translate-y-1 cursor-pointer"
                                                        style={{
                                                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.3)`,
                                                            borderColor: colors.border,
                                                        }}
                                                    >
                                                        <div className="p-3 flex flex-col justify-center min-w-0">
                                                            <h4 className="text-xs font-bold line-clamp-1" style={{ color: colors.textPrimary }}>
                                                                {product.name}
                                                            </h4>
                                                            <p className="text-[10px] line-clamp-1 mt-0.5 opacity-75" style={{ color: colors.textSecondary }}>
                                                                {product.description || 'Sem descrição'}
                                                            </p>
                                                            <div className="mt-2 flex items-center">
                                                                <span className="text-sm font-extrabold" style={{ color: '#f97316' }}>
                                                                    R$ {(product.price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                                </span>
                                                                {isHourly && <span className="text-[10px] ml-1 opacity-75">/h</span>}
                                                            </div>
                                                            {isOwner && (
                                                                <div className="mt-1.5 flex items-center gap-1.5">
                                                                    <button
                                                                        onClick={e => { e.stopPropagation(); setEditingProductId(product.id) }}
                                                                        className="flex-1 min-w-0 h-7 rounded-full border flex items-center justify-center gap-1 text-[9px] font-bold truncate product-action-button"
                                                                        style={{ borderColor: colors.border, color: '#f97316' }}
                                                                    >
                                                                        <Pencil size={11} />
                                                                        Editar
                                                                    </button>
                                                                    <button
                                                                        onClick={e => { e.stopPropagation(); handleShareLink({ title: product.name, text: product.description || 'Confira no iUser!', url: `${window.location.origin}/${ownerSlug}/${product.slug || product.id}` }) }}
                                                                        className="flex-1 min-w-0 h-7 rounded-full border flex items-center justify-center gap-1 text-[9px] font-bold truncate product-action-button"
                                                                        style={{ borderColor: colors.border, color: colors.textSecondary }}
                                                                    >
                                                                        <Share2 size={11} />
                                                                        Compartilhar
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                )
                                            }

                                            return (
                                                <div
                                                    key={product.id}
                                                    id={`produto-${product.id}`}
                                                    onClick={(e) => handleProductClick(product, e)}
                                                    className={('relative cursor-pointer transition active:scale-[0.98]')}
                                                    style={(undefined)}
                                                >
                                                    <div className={`aspect-square relative overflow-hidden ${('rounded-2xl')}`} style={{ background: colors.accentLight }}>
                                                        {product.image_url ? (
                                                            <img src={product.image_url} className="w-full h-full object-cover" alt="" />
                                                        ) : (
                                                            <div className="w-full h-full flex items-center justify-center text-xs font-medium" style={{ color: colors.textSecondary }}>
                                                                Sem imagem
                                                            </div>
                                                        )}
                                                        {product.type && product.type !== 'physical' && (
                                                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[8px] font-black uppercase backdrop-blur-md"
                                                                style={{ background: 'rgba(0,0,0,0.3)', color: '#fff' }}>
                                                                {product.type === 'service' ? 'Serviço' : 'Digital'}
                                                            </span>
                                                        )}
                                                        {/* nome e valor DENTRO da imagem: o valor fica do lado direito do nome */}
                                                        <div className="absolute inset-x-0 bottom-0 px-3 pb-3 pt-10 flex flex-col gap-2" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.6), rgba(0,0,0,0))' }}>
                                                            <span className="text-[14px] font-black leading-tight line-clamp-2" style={{ color: '#fff' }}>{product.name}</span>
                                                            {renderBotoes(product)}
                                                        </div>
                                                    </div>
                                                    <div className={('pt-1.5 px-0.5')}>
                                                        {isOwner && (
                                                            <div className="mt-1.5 flex items-center gap-1.5">
                                                                <button
                                                                    onClick={e => { e.stopPropagation(); setEditingProductId(product.id) }}
                                                                    className="flex-1 min-w-0 h-7 rounded-full border flex items-center justify-center gap-1 text-[9px] font-bold truncate product-action-button"
                                                                    style={{ borderColor: colors.border, color: '#f97316' }}
                                                                >
                                                                    <Pencil size={11} />
                                                                    Editar
                                                                </button>
                                                                <button
                                                                    onClick={e => { e.stopPropagation(); handleShareLink({ title: product.name, text: product.description || 'Confira no iUser!', url: `${window.location.origin}/${ownerSlug}/${product.slug || product.id}` }) }}
                                                                    className="flex-1 min-w-0 h-7 rounded-full border flex items-center justify-center gap-1 text-[9px] font-bold truncate product-action-button"
                                                                    style={{ borderColor: colors.border, color: colors.textSecondary }}
                                                                >
                                                                    <Share2 size={11} />
                                                                    Compartilhar
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                                    )}
                                </div>
                                )
                            })
                        )}
                    </div>
                )}

                {/* TAB AVALIAÇÕES */}
                {/* TAB DIGITAIS: as prateleiras por tipo (cursos, músicas, audiolivros, filmes, e-books, programas) */}
                {activeTab === 'digital' && (
                    <div className={('')} style={(undefined)}>
                        {(() => {
                            const ownerCtl = isOwner && owner && creator?.hero ? { storeId: owner.id, heroKinds: creator.heroKinds, onChanged: reloadDigital } : undefined
                            if (digitalItems.length === 0) return (
                                <p className="text-[13px] text-center py-8" style={{ color: colors.textSecondary }}>
                                    {isOwner ? <>Nenhum conteúdo publicado ainda. <button onClick={() => router.push(`/${ownerSlug}/criar-produto`)} className="font-black underline" style={{ color: '#f97316' }}>Publicar o primeiro</button></> : 'Esta loja ainda não publicou conteúdos.'}
                                </p>
                            )
                            if (model === 'publisher') {
                                // Editora: a ESTANTE de livros primeiro (com prévia das páginas); o resto, se houver, em prateleiras embaixo
                                const books = digitalItems.filter((d) => d.kind === 'ebook' || d.kind === 'arquivo')
                                const rest = digitalItems.filter((d) => d.kind !== 'ebook' && d.kind !== 'arquivo')
                                return (
                                    <div className="space-y-6">
                                        {books.length > 0 && <BookShelf items={books} />}
                                        {rest.length > 0 && <StoreDigitalShelves items={rest} order={creator?.shelfOrder} />}
                                    </div>
                                )
                            }
                            return <StoreDigitalShelves items={digitalItems} order={creator?.shelfOrder} owner={ownerCtl} />
                        })()}
                    </div>
                )}

                
            </div>

            {/* ===== DIÁLOGO DE AVALIAÇÕES (3.0): abre ao tocar na nota do cabeçalho ===== */}
            {(showReviews) && (
                <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center" onClick={() => setShowReviews(false)}>
                    <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[88vh] flex flex-col" style={{ background: colors.surface }} onClick={e => e.stopPropagation()} role="dialog" aria-label="Avaliações da loja">
                        <div className="flex items-center gap-2 px-5 pt-4 pb-2 flex-shrink-0">
                            <Star size={17} style={{ color: '#f97316', fill: '#f97316' }} />
                            <h3 className="text-base font-black flex-1" style={{ color: colors.textPrimary }}>Avaliações{ratingsStats ? <span className="ml-2 text-xs font-bold" style={{ color: '#f97316' }}>{ratingsStats.avg.replace('.', ',')} ★ · {ratingsStats.count}</span> : null}</h3>
                            <button onClick={() => setShowReviews(false)} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center text-xl" style={{ color: colors.textSecondary, background: `${colors.border}40` }}>×</button>
                        </div>
                        <div className="overflow-y-auto px-5 pb-6">
                            <ReviewsV3 ratings={ratings as any} colors={colors} renderAvatar={renderReviewAvatar} />
                        </div>
                    </div>
                </div>
            )}

            {/* ===== MODAL DE HORÁRIOS ===== */}
            {showAllHours && owner.business_hours && (
                <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowAllHours(false)}>
                    <div className="w-full max-w-md rounded-3xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto" style={{ background: colors.surface }} onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-black" style={{ color: colors.textPrimary }}>Horários de Funcionamento</h3>
                            <button onClick={() => setShowAllHours(false)} className="text-2xl" style={{ color: colors.textSecondary }}>×</button>
                        </div>
                        <div className="space-y-2">
                            {[
                                { key: '1', label: 'Segunda-feira' },
                                { key: '2', label: 'Terça-feira' },
                                { key: '3', label: 'Quarta-feira' },
                                { key: '4', label: 'Quinta-feira' },
                                { key: '5', label: 'Sexta-feira' },
                                { key: '6', label: 'Sábado' },
                                { key: '0', label: 'Domingo' },
                            ].map(({ key, label }) => {
                                const weekly = (owner.business_hours as any)?.weekly
                                const dayConfig = weekly?.[key]
                                const todayKey = String(new Date().getDay())
                                const isToday = key === todayKey
                                return (
                                    <div
                                        key={key}
                                        className="flex items-center justify-between py-2 border-b last:border-0"
                                        style={{ borderColor: colors.border }}
                                    >
                                        <span
                                            className="text-sm font-bold"
                                            style={{ color: isToday ? '#f97316' : colors.textPrimary }}
                                        >
                                            {label}{isToday ? ' (hoje)' : ''}
                                        </span>
                                        {dayConfig?.isOpen && dayConfig.start && dayConfig.end ? (
                                            <span className="text-sm" style={{ color: colors.textSecondary }}>
                                                {dayConfig.start.slice(0, 5)} - {dayConfig.end.slice(0, 5)}
                                                {dayConfig.lunchStart && dayConfig.lunchEnd ? (
                                                    <span className="text-xs ml-2 opacity-70">
                                                        (almoço {dayConfig.lunchStart.slice(0, 5)}-{dayConfig.lunchEnd.slice(0, 5)})
                                                    </span>
                                                ) : null}
                                            </span>
                                        ) : (
                                            <span className="text-sm italic" style={{ color: colors.textSecondary }}>Fechado</span>
                                        )}
                                    </div>
                                )
                            })}
                            {((owner.business_hours as any)?.blocked_dates?.length > 0) && (
                                <div className="mt-4 pt-3 border-t" style={{ borderColor: colors.border }}>
                                    <p className="text-xs font-bold mb-2" style={{ color: colors.textSecondary }}>
                                        Datas fechadas:
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {(owner.business_hours as any).blocked_dates.map((d: string) => {
                                            const [y, mo, day] = d.split('-')
                                            return (
                                                <span
                                                    key={d}
                                                    className="px-2 py-0.5 rounded-full text-xs font-bold"
                                                    style={{ background: '#ef444420', color: '#ef4444' }}
                                                >
                                                    {day}/{mo}/{y}
                                                </span>
                                            )
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {showFollowers && owner && (
                <Follows
                    profileId={owner.id}
                    profileSlug={ownerSlug}
                    currentUserId={currentUserId}
                    colors={colors}
                    type="followers"
                    onClose={() => setShowFollowers(false)}
                />
            )}

            {/* 23/11/2026 (decisão do dono): "Denunciar loja" mora no RODAPÉ da página, bem no fim */}
            {!isOwner && owner && (
                <div className="mt-10 mb-4 flex justify-center">
                    <ReportButton type="store" id={owner.id} label="Denunciar loja" size={12} className="opacity-60" />
                </div>
            )}
        </div>
    )
}