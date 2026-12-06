// app/(main)/ProfileDashboard.tsx
'use client'

import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useFontStore } from '@/store/useFontStore'
import { Spinner } from '@/components/Spinner'
import { RatingStars } from '@/components/ratings/RatingStars'
import ColloriUser from '@/components/ColloriUser'
import { toast } from '@/lib/toast'
import { hexToRgb } from '@/lib/color'
import { Shimmer, SkeletonRegion } from '@/components/Skeleton'
import { useMyGraduation } from './MyGraduation'
import { commissionCardTheme } from './commissionCardTheme'
import { pickImageFile, isNativePlatform } from '@/lib/nativeCamera'
import {
    Settings,
    X,
    DollarSign,
    ShoppingCart,
    Package,
    Phone,
    User,
    Store,
    Heart,
    Star,
    AlertCircle,
    Check,
    BarChart3,
    ChevronLeft,
    ChevronRight,
    TrendingUp,
    Save,
    LogOut,
    PauseCircle,
    Play,
    Bell,
    Smartphone,
    Image as ImageIcon,
    Camera,
    Palette,
    ChevronUp,
    ChevronDown,
    UserPlus,
} from 'lucide-react'
import AtalhoCompromissosPessoal from '@/app/(main)/compromissos/AtalhoCompromissosPessoal'
import { ProfileInfo } from './ProfileInfo'
import PlanPromotions from './PlanPromotions'
import DashboardSection from './DashboardSection'
import ProfileVisitors from './ProfileVisitors'
import PublicationProfile from './ProfilePublication'
import ProfileServiceListing from './ProfileServiceListing'
import LastSeenSettings from './LastSeenSettings'
import ProfileNotification from './ProfileNotification'
import MyComments from './MyComments'
import ProfileLocationSettings from './ProfileLocationSettings'
import ProfileRadarVisibility from './ProfileRadarVisibility'
import ProfileLinkButtons from './ProfileLinkButtons'
import MyTasks from './MyTasks'
import StaffPickupCodes from './StaffPickupCodes'
import DeleteConfirmDialog from '@/components/DeleteConfirmDialog'
import AccountPauseDialog from '@/components/ProfileDashboard/AccountPauseDialog'
import { setAccountPaused } from '@/lib/accountPause'
import { callAdminApi } from '@/lib/callAdminApi'
import { usePersistedExpanded } from '@/hooks/usePersistedExpanded'
import { format, subDays, startOfDay, eachDayOfInterval, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subMonths, addMonths } from 'date-fns'
import { ptBR as ptBRLocale } from 'date-fns/locale'
import InvitedSummary from './InvitedSummary'
import { usePageLoadBar } from '@/hooks/usePageLoadBar'

// ===== GRADIENTE FIXO LARANJA-VERMELHO =====
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

// ===== STYLE PARA BOTÕES PILL =====
const pillButtonStyle = {
    padding: '0.5rem 1rem',
    borderRadius: '9999px',
    fontWeight: 700,
    fontSize: '0.75rem',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
    transition: 'all 0.2s ease',
    cursor: 'pointer',
    border: 'none',
    textDecoration: 'none',
}

const pillButtonFullStyle = {
    ...pillButtonStyle,
    flex: 1,
    padding: '0.75rem 1.25rem',
    fontSize: '0.875rem',
}

export default function ProfileDashboard({
    profileSlug,
    avatarUrl,
    hideVersionSwitch = false,
}: {
    profileSlug: string | null
    avatarUrl?: string | null
    /** Na interface 3.0 o seletor de versão fica no menu lateral, não aqui */
    hideVersionSwitch?: boolean
}) {
    const router = useRouter()
    const { colors, current: currentTheme, setTheme } = useTheme()
    const { bgMode, customBgUrl, setBgMode, setCustomBgUrl } = useProfile()
    const { fontSize, setFontSize } = useFontStore()
    const surfaceRgb = hexToRgb(colors.surface)
    const graduation = useMyGraduation()   // a cor do cartão Convidados iUser = a do cartão de Comissões
    const [profile, setProfile] = useState<any>(null)
    const [loading, setLoading] = useState(true)
    usePageLoadBar(loading)
    const [initialLoadDone, setInitialLoadDone] = useState(false)

    // ?secao=notificacoes (o sininho da barra da 3.0): rola até as notificações assim que o perfil carrega e de novo quando o conteúdo de cima termina de abrir (a altura muda)
    useEffect(() => {
        const secao = new URLSearchParams(window.location.search).get('secao')
        const target = secao === 'notificacoes' ? 'notificacoes-do-perfil' : null
        if (!profile?.id || !target) return
        const go = () => document.getElementById(target)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
        const timers = [setTimeout(go, 400), setTimeout(go, 1600)]
        return () => timers.forEach(clearTimeout)
    }, [profile?.id])

    const [orders, setOrders] = useState<any[]>([])
    const [metrics, setMetrics] = useState({
        daily: { spent: 0, orders: 0 },
        total: { spent: 0, orders: 0, stores: 0 },
    })

    // Cache para dados de gastos
    const [spendingCache, setSpendingCache] = useState<Map<string, { data: { date: string; amount: number }[]; total: number; label: string }>>(new Map())
    const [dailySpendingData, setDailySpendingData] = useState<{ date: string; amount: number }[]>([])
    const [spendingPeriod, setSpendingPeriod] = useState<'week' | 'month'>('week')
    const [isFinanceiroExpanded, setIsFinanceiroExpanded] = usePersistedExpanded('financeiro', true)
    const [isRecentViewsExpanded, setIsRecentViewsExpanded] = usePersistedExpanded('produtosVisualizados', true)
    const [currentDate, setCurrentDate] = useState(new Date())
    const [totalPeriodSpent, setTotalPeriodSpent] = useState(0)
    // Gasto da semana atual (domingo a sábado, igual ao gráfico) — resumo da seção fechada
    const [weekSpent, setWeekSpent] = useState(0)
    const [periodLabel, setPeriodLabel] = useState('')
    const [isLoadingChart, setIsLoadingChart] = useState(false)

    const [favoriteStores, setFavoriteStores] = useState<any[]>([])
    const [favoriteStoresNotOwned, setFavoriteStoresNotOwned] = useState<any[]>([])
    const [recentViews, setRecentViews] = useState<any[]>([])
    const [reviews, setReviews] = useState<any[]>([])
    const [upcomingSchedules, setUpcomingSchedules] = useState<any[]>([])

    // ===== TIMESTAMPS DE ATIVIDADE POR SEÇÃO (pra ordenar do mais novo pro mais antigo) =====
    const [sectionTimestamps, setSectionTimestamps] = useState<Record<string, string>>({})
    const markSectionUpdated = useCallback((key: string) => (iso: string) => {
        setSectionTimestamps(prev => (prev[key] === iso ? prev : { ...prev, [key]: iso }))
    }, [])
    const onAgendaUpdate = useMemo(() => markSectionUpdated('agenda'), [markSectionUpdated])
    const onPublicacoesUpdate = useMemo(() => markSectionUpdated('publicacoes'), [markSectionUpdated])
    const onVisitantesUpdate = useMemo(() => markSectionUpdated('visitantes'), [markSectionUpdated])

    // Estado para o aviso de WhatsApp
    const [showWhatsAppAlert, setShowWhatsAppAlert] = useState(true)
    const [whatsAppInput, setWhatsAppInput] = useState('')
    const [savingWhatsApp, setSavingWhatsApp] = useState(false)

    // Tab controle
    const [activeTab, setActiveTab] = useState<'compras' | 'favoritas' | 'avaliacoes'>('compras')

    // ===== CONFIGURAÇÕES (tema, plano de fundo, whatsapp, fonte) =====
    const [cfgWhatsapp, setCfgWhatsapp] = useState('')
    const [cfgUseWhatsapp, setCfgUseWhatsapp] = useState(true)
    const [cfgSaving, setCfgSaving] = useState(false)
    const [cfgUploadingBg, setCfgUploadingBg] = useState(false)
    const cfgFileInputRef = useRef<HTMLInputElement>(null)
    const cfgSectionRef = useRef<HTMLDivElement>(null)
    const cfgInitializedRef = useRef(false)

    const intervalRef = useRef<any>(null)
    const loadTimeoutRef = useRef<NodeJS.Timeout | null>(null)
    const isMounted = useRef(true)

    // Função para salvar WhatsApp
    const handleSaveWhatsApp = async () => {
        if (!profile || !profileSlug) return

        const cleanPhone = whatsAppInput.replace(/\s/g, '').replace(/[()\-]/g, '')

        if (cleanPhone.length < 10) {
            toast.error('Digite um número de telefone válido (mínimo 10 dígitos)')
            return
        }

        setSavingWhatsApp(true)
        try {
            const { error } = await supabase
                .from('profiles')
                .update({ whatsapp: cleanPhone })
                .eq('id', profile.id)

            if (error) throw error

            setProfile({ ...profile, whatsapp: cleanPhone })
            setShowWhatsAppAlert(false)
            toast.success('WhatsApp adicionado com sucesso! 🎉')
            // Recarregar sem mostrar loading
            loadDashboardData(false)
        } catch (error: any) {
            toast.error('Erro ao salvar WhatsApp: ' + error.message)
        } finally {
            setSavingWhatsApp(false)
        }
    }

    // ===== INICIALIZAR CONFIGURAÇÕES A PARTIR DO PERFIL CARREGADO =====
    useEffect(() => {
        if (!profile || cfgInitializedRef.current) return
        cfgInitializedRef.current = true

        if (profile.whatsapp) {
            setCfgWhatsapp(profile.whatsapp)
            setCfgUseWhatsapp(true)
        } else {
            setCfgUseWhatsapp(false)
        }
        if (profile.app_theme) setTheme(profile.app_theme)
        if (profile.font_size) setFontSize(profile.font_size)
    }, [profile, setTheme, setFontSize])

    const handleCfgSave = async () => {
        setCfgSaving(true)
        const normalizedWhatsapp = cfgUseWhatsapp ? cfgWhatsapp.replace(/[^\d+]/g, '').trim() : null
        try {
            const { error } = await supabase
                .from('profiles')
                .update({
                    whatsapp: normalizedWhatsapp || null,
                    background_mode: bgMode,
                    background_image_url: bgMode === 'custom' ? customBgUrl : null,
                    app_theme: currentTheme,
                    font_size: fontSize,
                })
                .eq('id', profile.id)

            if (error) throw error
            toast.success('Configurações salvas com sucesso!')
            setProfile({ ...profile, whatsapp: normalizedWhatsapp || null })
        } catch (error: any) {
            toast.error('Erro ao salvar: ' + error.message)
        } finally {
            setCfgSaving(false)
        }
    }

    const [showDeleteAccount, setShowDeleteAccount] = useState(false)
    // Pausar conta: some para os outros (ver migration 20261130000220). Só a própria pessoa pausa/despausa.
    const [showPauseAccount, setShowPauseAccount] = useState(false)
    const [pauseBusy, setPauseBusy] = useState(false)
    const accountPaused = profile?.is_active === false

    const handleAccountPause = async (paused: boolean) => {
        setPauseBusy(true)
        try {
            await setAccountPaused(paused)
            setProfile((prev: any) => ({ ...prev, is_active: !paused }))
            setShowPauseAccount(false)
            toast.success(paused ? 'Conta pausada. Seu perfil está oculto até você despausar.' : 'Conta despausada. Seu perfil voltou a aparecer.')
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Não foi possível atualizar sua conta.')
        } finally {
            setPauseBusy(false)
        }
    }

    const handleDeleteAccount = async (password: string) => {
        await callAdminApi('/api/account/delete', { password })
        await supabase.auth.signOut()
        window.location.href = '/'
    }

    const handleCfgLogout = async () => {
        await supabase.auth.signOut()
        router.replace('/')
        setTimeout(() => { window.location.href = '/' }, 100)
    }

    const uploadCfgBgFile = async (file: File) => {
        setCfgUploadingBg(true)
        try {
            const fileExt = file.name.split('.').pop()
            const fileName = `bg-${Date.now()}.${fileExt}`
            const { error: uploadError } = await supabase.storage
                .from('backgrounds')
                .upload(fileName, file, { upsert: true })

            if (uploadError) throw uploadError

            const { data } = supabase.storage.from('backgrounds').getPublicUrl(fileName)
            setCustomBgUrl(data.publicUrl)
        } catch (err: any) {
            toast.error('Erro ao enviar imagem: ' + err.message)
        } finally {
            setCfgUploadingBg(false)
            if (cfgFileInputRef.current) cfgFileInputRef.current.value = ''
        }
    }

    const handleCfgBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        uploadCfgBgFile(file)
    }

    const handleCfgBgButtonClick = async () => {
        if (isNativePlatform()) {
            const file = await pickImageFile('bg')
            if (file) uploadCfgBgFile(file)
        } else {
            cfgFileInputRef.current?.click()
        }
    }

    // Função para gerar chave de cache
    const getCacheKey = (period: 'week' | 'month', date: Date) => {
        if (period === 'week') {
            const weekStart = startOfWeek(date, { weekStartsOn: 0 })
            return `week_${format(weekStart, 'yyyy-MM-dd')}`
        } else {
            return `month_${format(date, 'yyyy-MM')}`
        }
    }

    // Função para buscar dados de gastos com cache
    const fetchSpendingData = useCallback(async (period: 'week' | 'month', date: Date, forceRefresh = false) => {
        if (!profile?.id) return null

        const cacheKey = getCacheKey(period, date)

        // Verificar cache
        if (!forceRefresh && spendingCache.has(cacheKey)) {
            const cached = spendingCache.get(cacheKey)!
            return cached
        }

        let startDate: Date
        let endDate: Date
        let label: string

        if (period === 'week') {
            const weekStart = startOfWeek(date, { weekStartsOn: 0 })
            const weekEnd = endOfWeek(date, { weekStartsOn: 0 })
            startDate = weekStart
            endDate = weekEnd
            label = `Semana de ${format(weekStart, 'dd/MM')} a ${format(weekEnd, 'dd/MM')}`
        } else {
            const monthStart = startOfMonth(date)
            const monthEnd = endOfMonth(date)
            startDate = monthStart
            endDate = monthEnd
            label = format(date, 'MMMM/yyyy', { locale: ptBRLocale })
        }

        const startISO = startDate.toISOString()
        const endISO = endDate.toISOString()

        const { data: dailySpending } = await supabase
            .from('orders')
            .select('created_at, total_amount')
            .eq('buyer_id', profile.id)
            .eq('status', 'paid')
            .gte('created_at', startISO)
            .lte('created_at', endISO)

        const dayMap = new Map<string, number>()
        let periodTotal = 0
        dailySpending?.forEach(order => {
            const day = format(new Date(order.created_at), 'yyyy-MM-dd')
            const amount = Number(order.total_amount) || 0
            dayMap.set(day, (dayMap.get(day) || 0) + amount)
            periodTotal += amount
        })

        const dateRange = eachDayOfInterval({ start: startDate, end: endDate })
        const chartData = dateRange.map(date => {
            const key = format(date, 'yyyy-MM-dd')
            return {
                date: format(date, 'dd/MM'),
                amount: dayMap.get(key) || 0,
            }
        })

        const result = { data: chartData, total: periodTotal, label }

        // Salvar no cache
        setSpendingCache(prev => new Map(prev).set(cacheKey, result))

        return result
    }, [profile?.id, spendingCache])

    // ===== FUNÇÃO PRINCIPAL DE CARREGAMENTO =====
    const loadDashboardData = useCallback(async (showLoading = true) => {
        if (!profileSlug) {
            setLoading(false)
            return
        }

        // Evitar carregamentos duplicados
        if (loadTimeoutRef.current) {
            clearTimeout(loadTimeoutRef.current)
        }

        if (showLoading) {
            setLoading(true)
        }

        try {
            const { data: profileData, error: profileError } = await supabase
                .from('my_profile')
                .select('*')
                .ilike('profileSlug', profileSlug)
                .maybeSingle()

            if (profileError || !profileData) {
                toast.error('Perfil não encontrado')
                setLoading(false)
                return
            }

            const finalAvatarUrl = avatarUrl || (profileData.avatar_url
                ? supabase.storage.from('avatars').getPublicUrl(profileData.avatar_url).data.publicUrl
                : null)

            setProfile({ ...profileData, avatar_url: finalAvatarUrl })

            if (profileData.whatsapp) {
                setShowWhatsAppAlert(false)
            } else {
                setShowWhatsAppAlert(true)
            }

            const profileId = profileData.id

            // Buscar lojas do usuário
            const { data: userStores } = await supabase
                .from('stores')
                .select('storeSlug')
                .eq('owner_id', profileId)

            const userStoreSlugs = new Set(userStores?.map(s => s.storeSlug) || [])

            // Buscar pedidos
            const { data: ordersData } = await supabase
                .from('orders')
                .select(`
                    id,
                    checkout_id,
                    store_id,
                    total_amount,
                    delivery_fee,
                    delivery_option,
                    payment_method,
                    delivery_address,
                    status,
                    created_at,
                    stores:store_id (
                        name,
                        storeSlug,
                        logo_url
                    ),
                    order_items (
                        id,
                        product_id,
                        product_name,
                        quantity,
                        unit_price,
                        total_price
                    )
                `)
                .eq('buyer_id', profileId)
                .order('created_at', { ascending: false })
                .limit(50)

            if (ordersData) {
                const formattedOrders = ordersData.map((order: any) => {
                    const items = order.order_items || []
                    const subtotal = items.reduce((acc: number, i: any) => acc + Number(i.total_price || 0), 0)
                    const deliveryFee = Number(order.delivery_fee || 0)

                    const storeData = Array.isArray(order.stores) ? order.stores[0] : order.stores

                    let storeLogo = null
                    if (storeData?.logo_url) {
                        storeLogo = supabase.storage.from('store-logos').getPublicUrl(storeData.logo_url).data.publicUrl
                    }

                    return {
                        id: order.id,
                        checkout_id: order.checkout_id,
                        store_name: storeData?.name || 'Loja',
                        store_slug: storeData?.storeSlug || '',
                        store_logo: storeLogo,
                        created_at: order.created_at,
                        status: order.status,
                        delivery_address: order.delivery_address,
                        items,
                        subtotal,
                        deliveryFee,
                        totalPrice: Number(order.total_amount || subtotal + deliveryFee),
                    }
                })

                setOrders(formattedOrders)

                const todayStart = startOfDay(new Date()).toISOString()
                const dailyOrders = formattedOrders.filter((o: any) =>
                    new Date(o.created_at).getTime() >= new Date(todayStart).getTime() &&
                    o.status === 'paid'
                )
                const dailySpent = dailyOrders.reduce((acc: number, o: any) => acc + o.totalPrice, 0)

                const paidOrders = formattedOrders.filter((o: any) => o.status === 'paid')
                const totalSpent = paidOrders.reduce((acc: number, o: any) => acc + o.totalPrice, 0)
                const uniqueStores = new Set(paidOrders.map((o: any) => o.store_slug)).size

                const weekStartMs = startOfWeek(new Date(), { weekStartsOn: 0 }).getTime()
                setWeekSpent(formattedOrders
                    .filter((o: any) => o.status === 'paid' && new Date(o.created_at).getTime() >= weekStartMs)
                    .reduce((acc: number, o: any) => acc + o.totalPrice, 0))

                setMetrics(prev => ({
                    ...prev,
                    daily: { spent: dailySpent, orders: dailyOrders.length },
                    total: { spent: totalSpent, orders: paidOrders.length, stores: uniqueStores },
                }))

                const storeCounts = new Map<string, number>()
                ordersData.forEach((order: any) => {
                    const storeData = Array.isArray(order.stores) ? order.stores[0] : order.stores
                    if (storeData) {
                        const key = storeData.storeSlug
                        storeCounts.set(key, (storeCounts.get(key) || 0) + 1)
                    }
                })

                if (storeCounts.size > 0) {
                    const sortedStores = Array.from(storeCounts.entries())
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 10)

                    const favoriteStoresData = sortedStores.map(([slug, count]) => {
                        const order = ordersData.find((o: any) => {
                            const storeData = Array.isArray(o.stores) ? o.stores[0] : o.stores
                            return storeData?.storeSlug === slug
                        })

                        const storeData = order ? (Array.isArray(order.stores) ? order.stores[0] : order.stores) : null

                        let logoUrl = null
                        if (storeData?.logo_url) {
                            logoUrl = supabase.storage.from('store-logos').getPublicUrl(storeData.logo_url).data.publicUrl
                        }

                        const isOwned = userStoreSlugs.has(slug)

                        return {
                            name: storeData?.name || slug,
                            slug: slug,
                            logo_url: logoUrl,
                            orderCount: count,
                            isOwned,
                        }
                    })

                    setFavoriteStores(favoriteStoresData)
                    setFavoriteStoresNotOwned(favoriteStoresData.filter(s => !s.isOwned))
                }
            }

            // Buscar visualizações
            const { data: viewsData } = await supabase
                .from('product_views')
                .select(`
                    product_id,
                    created_at,
                    products:product_id (
                        name,
                        price,
                        image_url,
                        slug,
                        stores:store_id (
                            name,
                            storeSlug
                        )
                    )
                `)
                .eq('profile_id', profileId)
                .order('created_at', { ascending: false })
                .limit(10)

            if (viewsData) {
                const recentViewsData = viewsData.map((v: any) => {
                    const productData = Array.isArray(v.products) ? v.products[0] : v.products
                    const storeData = productData?.stores
                    const storeInfo = Array.isArray(storeData) ? storeData[0] : storeData

                    return {
                        product_name: productData?.name || 'Produto',
                        product_slug: productData?.slug || '',
                        price: productData?.price || 0,
                        image_url: productData?.image_url
                            ? supabase.storage.from('product-images').getPublicUrl(productData.image_url).data.publicUrl
                            : null,
                        store_name: storeInfo?.name || 'Loja',
                        store_slug: storeInfo?.storeSlug || '',
                        viewed_at: v.created_at,
                    }
                })
                setRecentViews(recentViewsData)
            }

            // Buscar avaliações
            const { data: reviewsData } = await supabase
                .from('product_reviews')
                .select(`
                    id,
                    rating,
                    comment,
                    created_at,
                    products:product_id (
                        name,
                        slug,
                        stores:store_id (
                            name,
                            storeSlug
                        )
                    )
                `)
                .eq('profile_id', profileId)
                .order('created_at', { ascending: false })
                .limit(10)

            if (reviewsData) {
                const formattedReviews = reviewsData.map((r: any) => {
                    const productData = Array.isArray(r.products) ? r.products[0] : r.products
                    const storeData = productData?.stores
                    const storeInfo = Array.isArray(storeData) ? storeData[0] : storeData

                    return {
                        id: r.id,
                        rating: r.rating,
                        comment: r.comment,
                        product_name: productData?.name || 'Produto',
                        product_slug: productData?.slug || '',
                        store_name: storeInfo?.name || 'Loja',
                        store_slug: storeInfo?.storeSlug || '',
                        created_at: r.created_at,
                    }
                })
                setReviews(formattedReviews)
            }

            // Buscar agendamentos
            const now = new Date().toISOString()
            const { data: schedulesData } = await supabase
                .from('schedules')
                .select(`
                    id,
                    store_id,
                    schedule_date,
                    schedule_time,
                    service_type,
                    notes,
                    status,
                    stores:store_id (
                        name,
                        storeSlug,
                        logo_url
                    )
                `)
                .eq('profile_id', profileId)
                .gte('schedule_date', now.split('T')[0])
                .order('schedule_date', { ascending: true })
                .limit(10)

            if (schedulesData) {
                const formattedSchedules = schedulesData.map((s: any) => {
                    const storeData = Array.isArray(s.stores) ? s.stores[0] : s.stores

                    let storeLogo = null
                    if (storeData?.logo_url) {
                        storeLogo = supabase.storage.from('store-logos').getPublicUrl(storeData.logo_url).data.publicUrl
                    }

                    return {
                        id: s.id,
                        store_name: storeData?.name || 'Loja',
                        store_slug: storeData?.storeSlug || '',
                        store_logo: storeLogo,
                        date: s.schedule_date,
                        time: s.schedule_time,
                        service_type: s.service_type,
                        notes: s.notes,
                        status: s.status,
                    }
                })
                setUpcomingSchedules(formattedSchedules)
            }

            // Carregar dados do gráfico
            setIsLoadingChart(true)
            const weekData = await fetchSpendingData('week', new Date(), false)
            const monthData = await fetchSpendingData('month', new Date(), false)

            if (spendingPeriod === 'week' && weekData) {
                setDailySpendingData(weekData.data)
                setTotalPeriodSpent(weekData.total)
                setPeriodLabel(weekData.label)
            } else if (spendingPeriod === 'month' && monthData) {
                setDailySpendingData(monthData.data)
                setTotalPeriodSpent(monthData.total)
                setPeriodLabel(monthData.label)
            }
            setIsLoadingChart(false)

            setInitialLoadDone(true)
        } catch (error) {
            console.error('Erro ao carregar dashboard:', error)
            toast.error('Erro ao carregar dados do perfil')
        } finally {
            if (showLoading) {
                setLoading(false)
            }
        }
    }, [profileSlug, avatarUrl, spendingPeriod, fetchSpendingData])

    // ===== CARREGAMENTO INICIAL =====
    useEffect(() => {
        if (!profileSlug) return

        // Limpar timeout anterior
        if (loadTimeoutRef.current) {
            clearTimeout(loadTimeoutRef.current)
        }

        loadTimeoutRef.current = setTimeout(() => {
            loadDashboardData(true)
        }, 100)

        return () => {
            if (loadTimeoutRef.current) {
                clearTimeout(loadTimeoutRef.current)
            }
        }
    }, [profileSlug]) // Apenas quando o profileSlug mudar

    // ===== ATUALIZAR GRÁFICO QUANDO PERÍODO MUDAR =====
    useEffect(() => {
        if (!profile?.id || !initialLoadDone) return

        if (loadTimeoutRef.current) {
            clearTimeout(loadTimeoutRef.current)
        }

        loadTimeoutRef.current = setTimeout(() => {
            const updateChartData = async () => {
                setIsLoadingChart(true)
                const data = await fetchSpendingData(spendingPeriod, currentDate, false)
                if (data) {
                    setDailySpendingData(data.data)
                    setTotalPeriodSpent(data.total)
                    setPeriodLabel(data.label)
                }
                setIsLoadingChart(false)
            }
            updateChartData()
        }, 200)

        return () => {
            if (loadTimeoutRef.current) {
                clearTimeout(loadTimeoutRef.current)
            }
        }
    }, [spendingPeriod, currentDate, profile?.id, initialLoadDone, fetchSpendingData])

    // ===== CANAL DO SUPABASE =====
    useEffect(() => {
        if (!profile?.id || !initialLoadDone) return

        const ordersChannel = supabase
            .channel(`painel-orders-${profile.id}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'orders', filter: `buyer_id=eq.${profile.id}` },
                () => {
                    // Recarregar sem mostrar loading
                    loadDashboardData(false)
                }
            )
            .subscribe()

        return () => {
            supabase.removeChannel(ordersChannel)
            if (intervalRef.current) {
                clearInterval(intervalRef.current)
            }
        }
    }, [profile?.id, initialLoadDone, loadDashboardData])

    // ===== NAVEGAÇÃO =====
    const goToPublicProfile = () => {
        if (profileSlug) {
            router.push(`/${profileSlug}`)
        }
    }

    const formatStatus = (status: string) => {
        const statusMap: Record<string, { label: string; color: string }> = {
            pending: { label: 'Pendente', color: '#16a34a' },
            preparing: { label: 'Preparando', color: '#f59e0b' },
            ready: { label: 'Pronto', color: '#8b5cf6' },
            in_transit: { label: 'Em trânsito', color: '#06b6d4' },
            delivered: { label: 'Entregue', color: '#22c55e' },
            paid: { label: 'Finalizado', color: '#3b82f6' },
            cancelled: { label: 'Cancelado', color: '#ef4444' },
        }
        return statusMap[status] || { label: status, color: '#6b7280' }
    }

    // Calcular máximo para o gráfico
    const maxAmount = Math.max(...dailySpendingData.map(d => d.amount), 1)

    // Filtrar apenas dias com gastos
    const daysWithSpending = dailySpendingData.filter(d => d.amount > 0)

    // Função para agrupar dados em semanas para o mês
    const getWeeklyDataWithSpending = () => {
        const allWeeks: { week: string; days: { date: string; amount: number }[] }[] = []
        for (let i = 0; i < dailySpendingData.length; i += 7) {
            const weekData = dailySpendingData.slice(i, i + 7)
            if (weekData.length > 0) {
                const weekLabel = `${weekData[0]?.date || ''} - ${weekData[weekData.length - 1]?.date || ''}`
                allWeeks.push({ week: weekLabel, days: weekData })
            }
        }
        return allWeeks.filter(week => week.days.some(d => d.amount > 0))
    }

    // Navegação entre semanas/meses
    const navigatePeriod = (direction: 'prev' | 'next') => {
        setCurrentDate(prev => {
            if (spendingPeriod === 'week') {
                return direction === 'prev' ? subDays(prev, 7) : addMonths(prev, 7)
            } else {
                return direction === 'prev' ? subMonths(prev, 1) : addMonths(prev, 1)
            }
        })
    }

    // Mudar período
    const handlePeriodChange = (period: 'week' | 'month') => {
        setSpendingPeriod(period)
        setCurrentDate(new Date())
    }

    // Timestamp de atividade do bloco financeiro (gastos/compras/avaliações) — já vem ordenado por created_at desc
    const financeiroTimestamp = useMemo(() => {
        const stamps = [orders[0]?.created_at, reviews[0]?.created_at].filter(Boolean) as string[]
        return stamps.sort().reverse()[0]
    }, [orders, reviews])

    // Pedidos ainda nao finalizados (nao chegaram em 'paid' nem foram cancelados)
    const activeOrders = useMemo(
        () => orders.filter((o: any) => o.status !== 'paid' && o.status !== 'cancelled'),
        [orders]
    )

    // ESQUELETO enquanto o perfil carrega (22/11/2026; 23/11: no lugar da rodinha "Carregando perfil...", que aparecia antes dele)
    if (!profile || (loading && !initialLoadDone)) {
        if (!loading && !profile) return null
        const box = { background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`, border: `1px solid ${colors.border}` }
        return (
            <SkeletonRegion label="Carregando o painel do perfil" className="w-full px-4 md:px-6 pb-28 mt-3 flex flex-col gap-4">
                <div className="rounded-2xl p-4 flex items-center gap-3" style={box}>
                    <Shimmer className="w-16 h-16 rounded-full flex-shrink-0" />
                    <div className="flex-1 flex flex-col gap-2"><Shimmer className="h-4 w-2/3 rounded-full" /><Shimmer className="h-3 w-1/3 rounded-full" /></div>
                </div>
                <div className="grid grid-cols-2 gap-2"><Shimmer className="h-11 rounded-full" /><Shimmer className="h-11 rounded-full" /></div>
                {[0, 1, 2].map((i) => (
                    <div key={i} className="rounded-2xl p-4 flex flex-col gap-3" style={box}>
                        <Shimmer className="h-4 w-1/3 rounded-full" />
                        <div className="flex gap-2.5">{[0, 1, 2].map((j) => <Shimmer key={j} className="h-16 flex-1 rounded-2xl" />)}</div>
                    </div>
                ))}
            </SkeletonRegion>
        )
    }

    // ===== BLOCOS ORDENÁVEIS (Gastos até Visitantes) =====

    const financeiroNode = (
        <div className="mb-6">
            {/* Um card só: Gastos + Pedidos em andamento + Compras/Favoritas/Avaliações ficam todos aqui dentro, abrindo e fechando juntos */}
            <div
                className="rounded-2xl"
                style={{
                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
                    backdropFilter: 'blur(12px)',
                    border: `1px solid ${colors.border}`,
                    boxShadow: colors.shadow,
                }}
            >
                <button
                    onClick={() => setIsFinanceiroExpanded(!isFinanceiroExpanded)}
                    className="w-full p-4 flex items-center justify-between gap-3 text-left"
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
                >
                    <div className="min-w-0">
                        <h3 className="text-sm font-black" style={{ color: colors.textPrimary }}>
                            Compras do perfil
                        </h3>
                        {!isFinanceiroExpanded && (
                            <p className="text-[11px] mt-0.5" style={{ color: colors.textSecondary }}>
                                Hoje <strong style={{ color: '#f97316' }}>R$ {metrics.daily.spent.toFixed(2).replace('.', ',')}</strong>
                                {' · '}Esta semana <strong style={{ color: '#10b981' }}>R$ {weekSpent.toFixed(2).replace('.', ',')}</strong>
                            </p>
                        )}
                    </div>
                    {isFinanceiroExpanded ? (
                        <ChevronUp size={18} style={{ color: colors.textSecondary }} className="flex-shrink-0" />
                    ) : (
                        <ChevronDown size={18} style={{ color: colors.textSecondary }} className="flex-shrink-0" />
                    )}
                </button>

                {isFinanceiroExpanded && (
                <div className="px-5 pb-5 pt-5 flex flex-col gap-5 border-t" style={{ borderColor: colors.border }}>
                    <div>
                    {/* Gastos Hoje - Destaque */}
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-3">
                            <div
                                className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                                style={{
                                    background: GRADIENT,
                                    color: '#ffffff',
                                }}
                            >
                                <DollarSign size={16} />
                            </div>
                            <div>
                                <p className="text-[8px]" style={{ color: colors.textSecondary }}>Gastos Hoje</p>
                                <p className="text-lg font-black" style={{ color: '#f97316' }}>
                                    R$ {metrics.daily.spent.toFixed(2)}
                                </p>
                            </div>
                        </div>
                        <div className="text-right">
                            <p className="text-[8px]" style={{ color: colors.textSecondary }}>
                                {spendingPeriod === 'week' ? 'Esta semana' : 'Este mês'}
                            </p>
                            <p className="text-sm font-black" style={{ color: '#10b981' }}>
                                R$ {totalPeriodSpent.toFixed(2)}
                            </p>
                        </div>
                    </div>

                    {/* Gráfico de gastos diários */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                                <div className="flex gap-1 bg-black/10 rounded-full p-0.5">
                                    <button
                                        onClick={() => handlePeriodChange('week')}
                                        style={{
                                            ...pillButtonStyle,
                                            padding: '0.2rem 0.6rem',
                                            fontSize: '0.6rem',
                                            background: spendingPeriod === 'week' ? GRADIENT : 'transparent',
                                            color: spendingPeriod === 'week' ? '#ffffff' : colors.textSecondary,
                                        }}
                                        className="hover:scale-105 transition-transform"
                                    >
                                        Semana
                                    </button>
                                    <button
                                        onClick={() => handlePeriodChange('month')}
                                        style={{
                                            ...pillButtonStyle,
                                            padding: '0.2rem 0.6rem',
                                            fontSize: '0.6rem',
                                            background: spendingPeriod === 'month' ? GRADIENT : 'transparent',
                                            color: spendingPeriod === 'month' ? '#ffffff' : colors.textSecondary,
                                        }}
                                        className="hover:scale-105 transition-transform"
                                    >
                                        Mês
                                    </button>
                                </div>
                            </div>
                            <div className="flex items-center gap-1">
                                <button
                                    onClick={() => navigatePeriod('prev')}
                                    className="p-0.5 rounded-full hover:bg-white/10 transition-colors"
                                    style={{ color: colors.textSecondary }}
                                >
                                    <ChevronLeft size={12} />
                                </button>
                                <span className="text-[8px] font-medium px-1" style={{ color: colors.textSecondary }}>
                                    {periodLabel}
                                </span>
                                <button
                                    onClick={() => navigatePeriod('next')}
                                    className="p-0.5 rounded-full hover:bg-white/10 transition-colors"
                                    style={{ color: colors.textSecondary }}
                                >
                                    <ChevronRight size={12} />
                                </button>
                            </div>
                        </div>

                        {isLoadingChart ? (
                            <div className="flex justify-center py-6">
                                <div className="w-6 h-6 border-2 border-orange-200 border-t-orange-500 rounded-full animate-spin" />
                            </div>
                        ) : daysWithSpending.length === 0 ? (
                            <div className="py-6 text-center">
                                <TrendingUp size={24} style={{ color: colors.textSecondary, margin: '0 auto 8px' }} />
                                <p className="text-xs" style={{ color: colors.textSecondary }}>
                                    Nenhum gasto neste período
                                </p>
                            </div>
                        ) : spendingPeriod === 'week' ? (
                            <div className="flex items-end gap-2 h-14">
                                {daysWithSpending.map((item, idx) => {
                                    const height = (item.amount / maxAmount) * 100
                                    return (
                                        <div key={idx} className="flex-1 flex flex-col items-center">
                                            <div
                                                className="w-full rounded-t transition-all duration-300"
                                                style={{
                                                    height: `${Math.max(height, 4)}%`,
                                                    background: GRADIENT,
                                                    minHeight: '8px',
                                                    borderRadius: '4px 4px 0 0',
                                                }}
                                            />
                                            <span className="text-[6px] mt-0.5 font-medium" style={{ color: colors.textSecondary }}>
                                                {item.date}
                                            </span>
                                            <span className="text-[7px] font-bold" style={{ color: '#f97316' }}>
                                                R${item.amount.toFixed(0)}
                                            </span>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : (
                            <div className="space-y-3 max-h-48 overflow-y-auto pr-1">
                                {getWeeklyDataWithSpending().map((week, weekIdx) => {
                                    const weekDaysWithSpending = week.days.filter(d => d.amount > 0)
                                    if (weekDaysWithSpending.length === 0) return null
                                    return (
                                        <div key={weekIdx}>
                                            <p className="text-[7px] font-bold mb-1" style={{ color: colors.textSecondary }}>
                                                Semana {weekIdx + 1}: {week.week}
                                            </p>
                                            <div className="flex items-end gap-2">
                                                {weekDaysWithSpending.map((day, dayIdx) => {
                                                    const height = (day.amount / maxAmount) * 100
                                                    return (
                                                        <div key={dayIdx} className="flex-1 flex flex-col items-center">
                                                            <div
                                                                className="w-full rounded-t transition-all duration-300"
                                                                style={{
                                                                    height: `${Math.max(height, 4)}%`,
                                                                    background: GRADIENT,
                                                                    minHeight: '8px',
                                                                    borderRadius: '4px 4px 0 0',
                                                                }}
                                                            />
                                                            <span className="text-[5px] mt-0.5 font-medium" style={{ color: colors.textSecondary }}>
                                                                {day.date}
                                                            </span>
                                                            <span className="text-[6px] font-bold" style={{ color: '#f97316' }}>
                                                                R${day.amount.toFixed(0)}
                                                            </span>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                    </div>

            {activeOrders.length > 0 && (
                <div className="border-t pt-5" style={{ borderColor: colors.border }}>
                    <div>
                        <div className="flex items-center gap-2 mb-3">
                            <div>
                                <h3 className="text-sm font-black" style={{ color: colors.textPrimary }}>
                                    Pedidos
                                </h3>
                                <p className="text-[10px]" style={{ color: colors.textSecondary }}>
                                    Em andamento
                                </p>
                            </div>
                        </div>

                        <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-hide">
                            {activeOrders.map((order: any) => {
                                const status = formatStatus(order.status)
                                return (
                                    <div
                                        key={order.checkout_id}
                                        onClick={() => router.push(`/${profileSlug}/${order.store_slug}`)}
                                        className="text-left rounded-2xl p-3 flex-shrink-0 w-44 cursor-pointer hover:scale-[1.02] transition-transform"
                                        style={{
                                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.35)`,
                                            border: `1px solid ${colors.border}`,
                                        }}
                                    >
                                        <div className="flex items-center gap-2">
                                            <div className="w-7 h-7 rounded-full overflow-hidden bg-gray-200 flex-shrink-0">
                                                {order.store_logo ? (
                                                    <img src={order.store_logo} className="w-full h-full object-cover" alt="" />
                                                ) : (
                                                    <div className="w-full h-full flex items-center justify-center text-[10px] font-bold">
                                                        {order.store_name?.charAt(0)}
                                                    </div>
                                                )}
                                            </div>
                                            <span className="text-xs font-black truncate flex-1" style={{ color: colors.textPrimary }}>
                                                {order.store_name}
                                            </span>
                                        </div>
                                        <p className="text-[10px] mt-1.5" style={{ color: colors.textSecondary }}>
                                            {order.items?.length || 0} itens · R$ {order.totalPrice.toFixed(2)}
                                        </p>
                                        <span
                                            className="inline-block mt-1.5 px-2 py-0.5 rounded-full text-[8px] font-bold"
                                            style={{ background: `${status.color}20`, color: status.color }}
                                        >
                                            {status.label}
                                        </span>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </div>
            )}

            <div className="border-t pt-5" style={{ borderColor: colors.border }}>
                <div>
                    {/* Tabs Header */}
                    <div className="flex border-b" style={{ borderColor: colors.border }}>
                        <button
                            onClick={() => setActiveTab('compras')}
                            className="flex-1 py-2.5 text-[10px] font-bold transition-all relative"
                            style={{
                                color: activeTab === 'compras' ? '#f97316' : colors.textSecondary,
                            }}
                        >
                            <div className="flex items-center justify-center gap-1.5">
                                <Package size={14} />
                                Compras
                                {orders.length > 0 && (
                                    <span
                                        className="px-1.5 py-0.5 rounded-full text-[8px]"
                                        style={{
                                            background: '#f9731620',
                                            color: '#f97316',
                                        }}
                                    >
                                        {orders.length}
                                    </span>
                                )}
                            </div>
                            {activeTab === 'compras' && (
                                <div
                                    className="absolute bottom-0 left-0 right-0 h-0.5"
                                    style={{ background: GRADIENT }}
                                />
                            )}
                        </button>
                        <button
                            onClick={() => setActiveTab('favoritas')}
                            className="flex-1 py-2.5 text-[10px] font-bold transition-all relative"
                            style={{
                                color: activeTab === 'favoritas' ? '#f97316' : colors.textSecondary,
                            }}
                        >
                            <div className="flex items-center justify-center gap-1.5">
                                <Heart size={14} />
                                Favoritas
                                {favoriteStoresNotOwned.length > 0 && (
                                    <span
                                        className="px-1.5 py-0.5 rounded-full text-[8px]"
                                        style={{
                                            background: '#22c55e20',
                                            color: '#22c55e',
                                        }}
                                    >
                                        {favoriteStoresNotOwned.length}
                                    </span>
                                )}
                            </div>
                            {activeTab === 'favoritas' && (
                                <div
                                    className="absolute bottom-0 left-0 right-0 h-0.5"
                                    style={{ background: GRADIENT }}
                                />
                            )}
                        </button>
                        <button
                            onClick={() => setActiveTab('avaliacoes')}
                            className="flex-1 py-2.5 text-[10px] font-bold transition-all relative"
                            style={{
                                color: activeTab === 'avaliacoes' ? '#f97316' : colors.textSecondary,
                            }}
                        >
                            <div className="flex items-center justify-center gap-1.5">
                                <Star size={14} />
                                Avaliações
                                {reviews.length > 0 && (
                                    <span
                                        className="px-1.5 py-0.5 rounded-full text-[8px]"
                                        style={{
                                            background: '#f59e0b20',
                                            color: '#f59e0b',
                                        }}
                                    >
                                        {reviews.length}
                                    </span>
                                )}
                            </div>
                            {activeTab === 'avaliacoes' && (
                                <div
                                    className="absolute bottom-0 left-0 right-0 h-0.5"
                                    style={{ background: GRADIENT }}
                                />
                            )}
                        </button>
                    </div>

                    {/* Conteúdo da Tab */}
                    <div className="pt-4">
                        {activeTab === 'compras' ? (
                            orders.length === 0 ? (
                                <div className="py-8 text-center">
                                    <ShoppingCart size={32} style={{ color: colors.textSecondary, margin: '0 auto 8px' }} />
                                    <p className="text-sm" style={{ color: colors.textSecondary }}>
                                        Nenhuma compra ainda
                                    </p>
                                    <p className="text-xs" style={{ color: colors.textSecondary }}>
                                        Suas compras aparecerão aqui
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2 max-h-64 overflow-y-auto">
                                    {orders.slice(0, 10).map((order: any) => {
                                        const status = formatStatus(order.status)
                                        return (
                                            <div
                                                key={order.checkout_id}
                                                className="flex items-center justify-between p-2 rounded-xl cursor-pointer hover:bg-white/5 transition-colors"
                                                style={{
                                                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.2)`,
                                                    border: `1px solid ${colors.border}`,
                                                }}
                                                onClick={() => router.push(`/${profileSlug}/${order.store_slug}`)}
                                            >
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <div className="w-8 h-8 rounded-full overflow-hidden bg-gray-200 flex-shrink-0">
                                                        {order.store_logo ? (
                                                            <img src={order.store_logo} className="w-full h-full object-cover" alt="" />
                                                        ) : (
                                                            <div className="w-full h-full flex items-center justify-center text-xs font-bold">
                                                                {order.store_name?.charAt(0)}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-bold truncate" style={{ color: colors.textPrimary }}>
                                                            {order.store_name}
                                                        </p>
                                                        <p className="text-[10px]" style={{ color: colors.textSecondary }}>
                                                            {order.items?.length || 0} itens • R$ {order.totalPrice.toFixed(2)}
                                                        </p>
                                                    </div>
                                                </div>
                                                <span
                                                    className="px-2 py-0.5 rounded-full text-[8px] font-bold flex-shrink-0"
                                                    style={{ background: `${status.color}20`, color: status.color }}
                                                >
                                                    {status.label}
                                                </span>
                                            </div>
                                        )
                                    })}
                                </div>
                            )
                        ) : activeTab === 'favoritas' ? (
                            favoriteStoresNotOwned.length === 0 ? (
                                <div className="py-8 text-center">
                                    <Heart size={32} style={{ color: colors.textSecondary, margin: '0 auto 8px' }} />
                                    <p className="text-sm" style={{ color: colors.textSecondary }}>
                                        Nenhuma loja favorita
                                    </p>
                                    <p className="text-xs" style={{ color: colors.textSecondary }}>
                                        Suas lojas favoritas aparecerão aqui
                                    </p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-3 gap-3">
                                    {favoriteStoresNotOwned.map((store: any, idx: number) => (
                                        <div
                                            key={idx}
                                            className="text-center cursor-pointer hover:scale-105 transition-transform p-2 rounded-xl"
                                            style={{
                                                background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.2)`,
                                                border: `1px solid ${colors.border}`,
                                            }}
                                            onClick={() => router.push(`/${profileSlug}/${store.slug}`)}
                                        >
                                            <div className="w-14 h-14 rounded-full overflow-hidden bg-gray-200 mx-auto mb-1 relative">
                                                {store.logo_url ? (
                                                    <img src={store.logo_url} className="w-full h-full object-cover" alt="" />
                                                ) : (
                                                    <div className="w-full h-full flex items-center justify-center text-xl font-bold">
                                                        {store.name?.charAt(0)}
                                                    </div>
                                                )}
                                            </div>
                                            <p className="text-[10px] font-bold truncate" style={{ color: colors.textPrimary }}>
                                                {store.name}
                                            </p>
                                            <p className="text-[8px]" style={{ color: colors.textSecondary }}>
                                                {store.orderCount} pedidos
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )
                        ) : (
                            reviews.length === 0 ? (
                                <div className="py-8 text-center">
                                    <Star size={32} style={{ color: colors.textSecondary, margin: '0 auto 8px' }} />
                                    <p className="text-sm" style={{ color: colors.textSecondary }}>
                                        Nenhuma avaliação ainda
                                    </p>
                                    <p className="text-xs" style={{ color: colors.textSecondary }}>
                                        Suas avaliações aparecerão aqui
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2 max-h-64 overflow-y-auto">
                                    {reviews.map((review: any) => (
                                        <div
                                            key={review.id}
                                            className="p-2 rounded-xl"
                                            style={{
                                                background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.2)`,
                                                border: `1px solid ${colors.border}`,
                                            }}
                                        >
                                            <div className="flex items-center justify-between">
                                                <p className="text-xs font-bold truncate" style={{ color: colors.textPrimary }}>
                                                    {review.product_name}
                                                </p>
                                                <RatingStars value={review.rating} size={10} />
                                            </div>
                                            <p className="text-[10px]" style={{ color: colors.textSecondary }}>
                                                {review.store_name}
                                            </p>
                                            {review.comment && (
                                                <p className="text-[10px] mt-0.5" style={{ color: colors.textPrimary }}>
                                                    "{review.comment}"
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )
                        )}
                    </div>
                </div>
            </div>
                </div>
                )}
            </div>
        </div>
    )
    const agendaNode = (
        <AtalhoCompromissosPessoal
            profileSlug={profileSlug}
            profileId={profile.id}
            userAvatarUrl={profile.avatar_url}
            onLatestUpdate={onAgendaUpdate}
        />
    )
    const publicacoesNode = (
        <>
            <PublicationProfile
                profileId={profile.id}
                profileSlug={profileSlug || ''}
                onLatestUpdate={onPublicacoesUpdate}
            />
            <ProfileServiceListing profileId={profile.id} profileSlug={profileSlug || ''} />
        </>
    )
    // Comissões, graduação e rede moram na página Convidados iUser (/convidados) desde 16/11/2026: aqui fica só o atalho
    // as MESMAS cores do cartão de Comissões (a graduação da pessoa → laranja/vermelho do iUser)
    const convidadosTheme = commissionCardTheme(graduation.data?.level)
    const indicacoesNode = (
        <>
        <InvitedSummary userId={profile.id} />
        <button onClick={() => router.push('/convidados')} className="mb-6 w-full rounded-2xl p-4 flex items-center gap-3 text-left transition active:scale-[0.99]"
            style={{ background: convidadosTheme.background, boxShadow: `0 14px 34px ${convidadosTheme.shadow}` }}>
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 text-white" style={{ background: 'rgba(255,255,255,0.18)' }}><UserPlus size={20} /></span>
            <span className="min-w-0 flex-1 text-white">
                <span className="block text-[15px] font-black leading-tight">Convidados iUser</span>
                <span className="block text-[12px] leading-snug text-white/85">Seu link de convite, a sua rede, comissões e saque</span>
            </span>
            <ChevronRight size={20} className="text-white flex-shrink-0" />
        </button>
        </>
    )
    const visitantesNode = <ProfileVisitors key={profile.id} profileId={profile.id} onLatestUpdate={onVisitantesUpdate} />

    const sortableSections = [
        // "Compras do perfil" (financeiroNode) SAIU em 19/11/2026: é o Histórico em Itens. A Agenda fica fixa entre Visitantes e Notificações.
        { key: 'publicacoes', node: publicacoesNode, ts: sectionTimestamps.publicacoes },
        { key: 'indicacoes', node: indicacoesNode, ts: sectionTimestamps.indicacoes },
    ].sort((a, b) => (b.ts || '1970-01-01').localeCompare(a.ts || '1970-01-01'))

    return (
        <div className="w-full px-4 md:px-6 pb-28">
            {/* ===== Informações do Perfil — no topo (mesmo design de "Informações da Loja") ===== */}
            <div className="mt-3 mb-6">
                <ProfileInfo
                    profile={{
                        id: profile.id,
                        name: profile.name,
                        profileSlug: profile.profileSlug || profileSlug,
                        avatar_url: profile.avatar_url,
                        description: profile.description,
                    }}
                    onProfileUpdate={(updates) => setProfile((prev: any) => ({ ...prev, ...updates }))}
                />
            </div>

            {/* ===== ATALHOS DO PERFIL — logo abaixo das informações ===== */}
            <div className="mb-6 flex flex-col gap-4">
                <ProfileLinkButtons profileSlug={profile.profileSlug || profileSlug || ''} />
            </div>

            {/* ===== Convite pra interface 3.0 — só na 2.0 (na 3.0 a troca fica no menu lateral) ===== */}
            {!hideVersionSwitch && (
                <div className="mb-6">
                </div>
            )}

            {/* ===== VISITANTES DO PERFIL — logo abaixo dos botões ===== */}
            {visitantesNode}

            {/* ===== AGENDA — entre Visitantes e Notificações (19/11/2026) ===== */}
            {agendaNode}

            {/* ===== NOTIFICAÇÕES DO PERFIL — tudo o que acontece com o perfil (o sininho da barra da 3.0 leva aqui: ?secao=notificacoes) ===== */}
            <div id="notificacoes-do-perfil" className="mb-6" style={{ scrollMarginTop: 'calc(var(--shell-top, 0px) + 12px)' }}>
                <ProfileNotification userId={profile.id} />
            </div>

            {/* ===== MEUS COMENTÁRIOS — os que a pessoa fez nas publicações, pra poder apagar ===== */}
            <div className="mb-6">
                <MyComments userId={profile.id} />
            </div>

            {/* ===== TAREFAS — só aparece pra quem é funcionário vinculado a alguma loja ===== */}
            <StaffPickupCodes />
            <MyTasks />

            {/* ===== CARD DE AVISO - WHATSAPP ===== */}
            {showWhatsAppAlert && (
                <div className="mb-6 mt-4">
                    <div
                        className="rounded-2xl p-4 flex flex-col gap-3 relative"
                        style={{
                            background: `rgba(255, 165, 0, 0.08)`,
                            backdropFilter: 'blur(12px)',
                            border: `2px solid #f97316`,
                            boxShadow: `0 4px 20px rgba(249, 115, 22, 0.15)`,
                        }}
                    >
                        <div className="flex items-start gap-3">
                            <div
                                className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                                style={{
                                    background: 'linear-gradient(135deg, #f97316, #dc2626)',
                                    color: '#ffffff',
                                }}
                            >
                                <AlertCircle size={16} />
                            </div>
                            <div className="flex-1">
                                <h4 className="text-sm font-black" style={{ color: '#f97316' }}>
                                    Adicione seu WhatsApp
                                </h4>
                                <p className="text-xs" style={{ color: colors.textSecondary }}>
                                    Receba pedidos e notificações diretamente
                                </p>
                            </div>
                        </div>

                        <div className="flex gap-2">
                            <div className="flex-1 relative">
                                <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                <input
                                    type="tel"
                                    className="w-full pl-8 pr-3 py-2 rounded-xl text-sm transition-all focus:outline-none focus:ring-2"
                                    style={{
                                        background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                        border: `2px solid ${colors.border}`,
                                        color: colors.textPrimary,
                                        '--tw-ring-color': '#f97316',
                                    } as React.CSSProperties}
                                    placeholder="(00) 00000-0000"
                                    value={whatsAppInput}
                                    onChange={(e) => setWhatsAppInput(e.target.value)}
                                    disabled={savingWhatsApp}
                                />
                            </div>
                            <button
                                onClick={handleSaveWhatsApp}
                                disabled={savingWhatsApp || !whatsAppInput.trim()}
                                className="px-4 py-2 rounded-xl font-bold text-sm transition-all hover:scale-[1.02] disabled:opacity-50"
                                style={{
                                    background: 'linear-gradient(135deg, #f97316, #dc2626)',
                                    color: '#ffffff',
                                    boxShadow: `0 4px 12px #f9731640`,
                                }}
                            >
                                {savingWhatsApp ? <Spinner size={16} /> : 'Salvar'}
                            </button>
                        </div>

                        <button
                            onClick={() => setShowWhatsAppAlert(false)}
                            className="absolute top-2 right-2 p-1 rounded-full hover:bg-white/10 transition-colors"
                            style={{ color: colors.textSecondary }}
                        >
                            <X size={16} />
                        </button>
                    </div>
                </div>
            )}


            {/* ===== BLOCOS ORDENADOS PELA ATIVIDADE MAIS RECENTE ===== */}
            {sortableSections.map((section) => (
                <div key={section.key}>{section.node}</div>
            ))}

            {/* ===== Produtos Visualizados ===== */}
            {recentViews.length > 0 && (
                <div className="mb-6">
                    <div
                        className="rounded-2xl p-5"
                        style={{
                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
                            backdropFilter: 'blur(12px)',
                            border: `1px solid ${colors.border}`,
                            boxShadow: colors.shadow,
                        }}
                    >
                        <button
                            onClick={() => setIsRecentViewsExpanded(!isRecentViewsExpanded)}
                            className="w-full flex items-center justify-between gap-2 mb-3 text-left"
                            style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
                        >
                            <div className="flex items-center gap-2">
                                <h3 className="text-sm font-black" style={{ color: colors.textPrimary }}>
                                    Vistos Recentemente
                                </h3>
                            </div>
                            {isRecentViewsExpanded ? (
                                <ChevronUp size={18} style={{ color: colors.textSecondary }} className="flex-shrink-0" />
                            ) : (
                                <ChevronDown size={18} style={{ color: colors.textSecondary }} className="flex-shrink-0" />
                            )}
                        </button>

                        {isRecentViewsExpanded && (
                        <div className="flex gap-2 overflow-x-auto pb-1">
                            {recentViews.map((view: any, idx: number) => (
                                <div
                                    key={idx}
                                    className="flex-shrink-0 w-28 rounded-xl p-2 cursor-pointer hover:scale-105 transition-transform"
                                    style={{
                                        background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.3)`,
                                        border: `1px solid ${colors.border}`,
                                    }}
                                    onClick={() => router.push(`/${profileSlug}/${view.store_slug}/${view.product_slug}`)}
                                >
                                    <div className="w-full h-16 rounded-lg overflow-hidden bg-gray-100 mb-1">
                                        {view.image_url ? (
                                            <img src={view.image_url} className="w-full h-full object-cover" alt="" />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center text-xl">📦</div>
                                        )}
                                    </div>
                                    <p className="text-[9px] font-bold truncate" style={{ color: colors.textPrimary }}>
                                        {view.product_name}
                                    </p>
                                    <p className="text-[8px]" style={{ color: colors.textSecondary }}>
                                        R$ {Number(view.price).toFixed(2)}
                                    </p>
                                </div>
                            ))}
                        </div>
                        )}
                    </div>
                </div>
            )}

            {/* ===== Agendamentos Futuros ===== */}
            {upcomingSchedules.length > 0 && (
                <div className="mb-6">
                    <div
                        className="rounded-2xl p-5"
                        style={{
                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
                            backdropFilter: 'blur(12px)',
                            border: `1px solid ${colors.border}`,
                            boxShadow: colors.shadow,
                        }}
                    >
                        <div className="flex items-center gap-2 mb-3">
                            <h3 className="text-sm font-black" style={{ color: colors.textPrimary }}>
                                Próximos Agendamentos
                            </h3>
                        </div>

                        <div className="space-y-2">
                            {upcomingSchedules.slice(0, 5).map((schedule: any) => (
                                <div
                                    key={schedule.id}
                                    className="flex items-center gap-2 p-2 rounded-xl cursor-pointer hover:bg-white/5 transition-colors"
                                    style={{
                                        background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.2)`,
                                        border: `1px solid ${colors.border}`,
                                    }}
                                    onClick={() => router.push(`/${profileSlug}/${schedule.store_slug}`)}
                                >
                                    <div className="w-8 h-8 rounded-full overflow-hidden bg-gray-200 flex-shrink-0">
                                        {schedule.store_logo ? (
                                            <img src={schedule.store_logo} className="w-full h-full object-cover" alt="" />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center text-xs font-bold">
                                                {schedule.store_name?.charAt(0)}
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs font-bold truncate" style={{ color: colors.textPrimary }}>
                                            {schedule.store_name}
                                        </p>
                                        <p className="text-[9px]" style={{ color: colors.textSecondary }}>
                                            {new Date(schedule.date).toLocaleDateString('pt-BR')} às {schedule.time}
                                        </p>
                                    </div>
                                    <span
                                        className="px-2 py-0.5 rounded-full text-[8px] font-bold"
                                        style={{
                                            background: schedule.status === 'confirmed' ? '#22c55e20' : '#f59e0b20',
                                            color: schedule.status === 'confirmed' ? '#22c55e' : '#f59e0b',
                                        }}
                                    >
                                        {schedule.status === 'confirmed' ? '✓' : '⏳'}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* ===== CONFIGURAÇÕES: cada função com a sua própria seção que abre e fecha (tema, plano de fundo, whatsapp, fonte, conta) ===== */}
            <div ref={cfgSectionRef} className="mb-6 mt-4 space-y-4">
                <DashboardSection storageKey="config-tema" title="Tema do iUser" subtitle="Escolha o tema que combina com você">
                    <ColloriUser />
                </DashboardSection>

                <DashboardSection storageKey="config-fundo" title="Plano de Fundo" subtitle="Escolha o visual do app">
                            <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                                {([
                                    { mode: 'black' as const, label: 'Sem Imagem', icon: Palette },
                                    { mode: 'custom' as const, label: 'Sua Imagem', icon: Camera },
                                ]).map(opt => {
                                    const isSelected = bgMode === opt.mode
                                    return (
                                        <button
                                            key={opt.mode}
                                            onClick={() => setBgMode(opt.mode)}
                                            className={`relative flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all hover:scale-105 active:scale-95 ${isSelected ? 'text-white shadow-md' : ''}`}
                                            style={{
                                                background: isSelected ? GRADIENT : 'transparent',
                                                border: `1px solid ${isSelected ? 'transparent' : colors.border}`,
                                                color: isSelected ? '#ffffff' : colors.textSecondary,
                                                boxShadow: isSelected ? `0 4px 12px #f9731640` : 'none',
                                            }}
                                        >
                                            {isSelected && (
                                                <div
                                                    className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center"
                                                    style={{ background: '#10b981' }}
                                                >
                                                    <Check size={8} color="#ffffff" />
                                                </div>
                                            )}
                                            <opt.icon size={14} />
                                            <span>{opt.label}</span>
                                        </button>
                                    )
                                })}
                            </div>
                        {/* Upload de imagem de fundo personalizada */}
                        {bgMode === 'custom' && (
                            <div
                                className="rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4"
                                style={{
                                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                    border: `1px solid ${colors.border}`,
                                }}
                            >
                                <div className="flex items-center gap-4 flex-1">
                                    <div
                                        className="w-14 h-14 rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden"
                                        style={{ background: GRADIENT, color: '#ffffff', boxShadow: `0 4px 12px #f9731640` }}
                                    >
                                        {customBgUrl ? (
                                            <img src={customBgUrl} className="w-full h-full object-cover" alt="Background" />
                                        ) : (
                                            <ImageIcon className="w-7 h-7" />
                                        )}
                                    </div>
                                    <div className="flex-1">
                                        <h3 className="text-lg font-black" style={{ color: colors.textPrimary }}>
                                            {customBgUrl ? 'Imagem personalizada' : 'Nenhuma imagem selecionada'}
                                        </h3>
                                        <p className="text-sm mt-1" style={{ color: colors.textSecondary }}>
                                            {customBgUrl ? 'Clique em "Trocar" para alterar a imagem' : 'Escolha uma imagem para o fundo do app'}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex gap-2 flex-shrink-0">
                                    <input type="file" ref={cfgFileInputRef} onChange={handleCfgBgUpload} accept="image/*" style={{ display: 'none' }} />
                                    <button
                                        onClick={handleCfgBgButtonClick}
                                        disabled={cfgUploadingBg}
                                        className="px-6 py-3 rounded-full font-bold text-sm flex items-center gap-2 transition-all hover:scale-105 active:scale-95 shadow-lg disabled:opacity-50"
                                        style={{ background: GRADIENT, color: '#ffffff', boxShadow: `0 4px 14px #f9731660` }}
                                    >
                                        {cfgUploadingBg ? (
                                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        ) : (
                                            <Camera size={16} />
                                        )}
                                        {customBgUrl ? 'Trocar' : 'Escolher'}
                                    </button>
                                    {customBgUrl && (
                                        <button
                                            onClick={() => setCustomBgUrl(null)}
                                            className="px-6 py-3 rounded-full font-bold text-sm flex items-center gap-2 transition-all hover:scale-105 active:scale-95"
                                            style={{ background: '#ef4444', color: '#ffffff', boxShadow: `0 4px 14px #ef444460` }}
                                        >
                                            <span>Remover</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                </DashboardSection>

                {profile?.id && <ProfileRadarVisibility profileId={profile.id} />}
                {profile?.id && <ProfileLocationSettings profileId={profile.id} />}
                {profile?.id && <LastSeenSettings userId={profile.id} />}

                <DashboardSection storageKey="config-chat" title="Conversas" subtitle={`Receba mensagens pelo iUser · ${profile?.chat_enabled ? 'Ligado' : 'Desligado'}`}>
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>Receber conversas pelo iUser</p>
                            <p className="text-xs mt-0.5" style={{ color: colors.textSecondary }}>
                                {profile?.chat_enabled
                                    ? 'Seu perfil mostra o botão Conversar. As conversas ficam em Conversas, no ícone ao lado do carrinho.'
                                    : 'Ligue para as pessoas poderem te chamar por mensagem pelo seu perfil.'}
                            </p>
                        </div>
                        <button
                            onClick={async () => {
                                const next = !profile?.chat_enabled
                                const { error } = await supabase.from('profiles').update({ chat_enabled: next }).eq('id', profile.id)
                                if (error) { toast.error('Erro ao salvar: ' + error.message); return }
                                setProfile((prev: any) => ({ ...prev, chat_enabled: next }))
                                toast.success(next ? 'Chat ligado: seu perfil agora mostra o botão Conversar' : 'Chat desligado')
                            }}
                            aria-label="Receber conversas pelo iUser"
                            className={`relative w-12 h-6 rounded-full transition-all flex-shrink-0 ${profile?.chat_enabled ? 'bg-orange-500' : 'bg-gray-600'}`}
                        >
                            <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-all ${profile?.chat_enabled ? 'right-0.5' : 'left-0.5'}`} />
                        </button>
                    </div>
                </DashboardSection>

                <DashboardSection storageKey="config-whatsapp" title="WhatsApp" subtitle={`Receba notificações em tempo real · ${cfgUseWhatsapp ? 'Ativo' : 'Inativo'}`}>
                    <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>Receber notificações no WhatsApp</p>
                                <button
                                    onClick={() => setCfgUseWhatsapp(!cfgUseWhatsapp)}
                                    className={`relative w-12 h-6 rounded-full transition-all ${cfgUseWhatsapp ? 'bg-green-500' : 'bg-gray-600'}`}
                                >
                                    <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-all ${cfgUseWhatsapp ? 'right-0.5' : 'left-0.5'}`} />
                                </button>
                    </div>
                        {cfgUseWhatsapp ? (
                            <div
                                className="rounded-2xl p-6"
                                style={{
                                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.3)`,
                                    border: `1px solid ${colors.border}`,
                                }}
                            >
                                <div className="flex flex-col gap-4">
                                    <div>
                                        <label className="block text-xs font-black uppercase tracking-wider mb-2" style={{ color: colors.textSecondary }}>
                                            Seu número com DDD
                                        </label>
                                        <input
                                            type="tel"
                                            placeholder="(00) 00000-0000"
                                            value={cfgWhatsapp}
                                            onChange={(e) => setCfgWhatsapp(e.target.value)}
                                            className="w-full px-5 py-4 rounded-full placeholder:text-gray-400 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                                            style={{ background: colors.background, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                        />
                                        <p className="text-[10px] mt-2" style={{ color: colors.textSecondary }}>
                                            Exemplo: (11) 99999-9999
                                        </p>
                                    </div>
                                    <div className="rounded-xl p-4 border" style={{ background: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.2)' }}>
                                        <p className="text-[10px] font-bold text-green-600 uppercase tracking-wider flex items-center gap-2">
                                            <Bell className="w-4 h-4" />
                                            ✨ Receba alertas no celular
                                        </p>
                                        <p className="text-xs mt-1 leading-relaxed" style={{ color: colors.textSecondary }}>
                                            Quando um cliente comprar na sua loja, você receberá os detalhes do pedido diretamente no WhatsApp.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div
                                className="rounded-2xl p-6"
                                style={{
                                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.2)`,
                                    border: `1px dashed ${colors.border}`,
                                }}
                            >
                                <div className="flex items-center gap-4">
                                    <Bell className="w-10 h-10" style={{ color: colors.textSecondary }} />
                                    <div>
                                        <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                            Notificações apenas no app
                                        </p>
                                        <p className="text-xs" style={{ color: colors.textSecondary }}>
                                            Você verá os pedidos na aba Painel
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}
                </DashboardSection>

                <DashboardSection storageKey="config-fonte" title="Tamanho da Fonte" subtitle="Para melhor leitura">
                            <p className="text-xs" style={{ color: colors.textSecondary }}>
                                Aumente ou diminua o tamanho dos textos em todo o aplicativo.
                            </p>

                            <div className="flex gap-3">
                                <button
                                    onClick={() => setFontSize('normal')}
                                    className={`flex-1 py-3 rounded-full font-black uppercase text-[10px] tracking-wider transition-all hover:scale-105 active:scale-95 ${fontSize === 'normal' ? 'text-white shadow-md' : ''}`}
                                    style={fontSize === 'normal' ? { background: GRADIENT, color: '#ffffff', boxShadow: `0 4px 12px #f9731640` } : { background: 'transparent', border: `1px solid ${colors.border}`, color: colors.textSecondary }}
                                >
                                    Padrão
                                </button>
                                <button
                                    onClick={() => setFontSize('large')}
                                    className={`flex-1 py-3 rounded-full font-black uppercase text-[11px] tracking-wider transition-all hover:scale-105 active:scale-95 ${fontSize === 'large' ? 'text-white shadow-md' : ''}`}
                                    style={fontSize === 'large' ? { background: GRADIENT, color: '#ffffff', boxShadow: `0 4px 12px #f9731640` } : { background: 'transparent', border: `1px solid ${colors.border}`, color: colors.textSecondary }}
                                >
                                    Grande
                                </button>
                                <button
                                    onClick={() => setFontSize('extra-large')}
                                    className={`flex-1 py-3 rounded-full font-black uppercase text-[12px] tracking-wider transition-all hover:scale-105 active:scale-95 ${fontSize === 'extra-large' ? 'text-white shadow-md' : ''}`}
                                    style={fontSize === 'extra-large' ? { background: GRADIENT, color: '#ffffff', boxShadow: `0 4px 12px #f9731640` } : { background: 'transparent', border: `1px solid ${colors.border}`, color: colors.textSecondary }}
                                >
                                    Enorme
                                </button>
                            </div>

                            <div className="mt-2 p-4 rounded-2xl border" style={{ background: colors.background, borderColor: colors.border }}>
                                <p
                                    style={{ color: colors.textPrimary }}
                                    className={`${fontSize === 'normal' ? 'text-sm' : fontSize === 'large' ? 'text-base' : 'text-lg'}`}
                                >
                                    🔤 Exemplo de texto com esta fonte
                                </p>
                            </div>
                </DashboardSection>

                        <button
                            onClick={handleCfgSave}
                            disabled={cfgSaving}
                            style={{
                                ...pillButtonFullStyle,
                                background: GRADIENT,
                                color: '#ffffff',
                                boxShadow: `0 4px 14px #f9731660`,
                                opacity: cfgSaving ? 0.6 : 1,
                                width: '100%',
                            }}
                            className="hover:scale-105 transition-transform active:scale-95"
                        >
                            {cfgSaving ? (
                                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            ) : (
                                <>
                                    <Save className="w-5 h-5" />
                                    Salvar Configurações
                                </>
                            )}
                        </button>

                {/* Meu plano */}
                <PlanPromotions profileId={profile.id} />

                {/* Conta: no fim da página */}
                <DashboardSection storageKey="config-conta" title="Conta" subtitle="Sair, pausar ou excluir sua conta">
                        {accountPaused && (
                            <div
                                className="rounded-2xl p-3 text-xs font-bold"
                                style={{ background: '#f59e0b1a', border: '1px solid #f59e0b60', color: colors.textPrimary }}
                            >
                                Sua conta está pausada. Seu perfil não aparece para ninguém, mas você continua logado e pode despausar quando quiser.
                            </div>
                        )}

                        {accountPaused ? (
                            <button
                                onClick={() => handleAccountPause(false)}
                                disabled={pauseBusy}
                                style={{
                                    ...pillButtonFullStyle,
                                    background: GRADIENT,
                                    color: '#ffffff',
                                    boxShadow: `0 4px 14px #f9731660`,
                                    width: '100%',
                                }}
                                className="hover:scale-105 transition-transform active:scale-95 disabled:opacity-60"
                            >
                                <Play className="w-5 h-5" />
                                {pauseBusy ? 'Despausando...' : 'Despausar conta'}
                            </button>
                        ) : (
                            <button
                                onClick={() => setShowPauseAccount(true)}
                                style={{
                                    ...pillButtonFullStyle,
                                    background: 'transparent',
                                    color: '#f59e0b',
                                    border: '1px solid #f59e0b60',
                                    width: '100%',
                                }}
                                className="hover:scale-105 transition-transform active:scale-95"
                            >
                                <PauseCircle className="w-5 h-5" />
                                Pausar conta
                            </button>
                        )}

                        {showPauseAccount && (
                            <AccountPauseDialog
                                onConfirm={() => handleAccountPause(true)}
                                onClose={() => setShowPauseAccount(false)}
                            />
                        )}

                        <button
                            onClick={handleCfgLogout}
                            style={{
                                ...pillButtonFullStyle,
                                background: GRADIENT,
                                color: '#ffffff',
                                boxShadow: `0 4px 14px #f9731660`,
                                width: '100%',
                            }}
                            className="hover:scale-105 transition-transform active:scale-95"
                        >
                            <LogOut className="w-5 h-5" />
                            Sair da Conta
                        </button>

                        <button
                            onClick={() => setShowDeleteAccount(true)}
                            style={{
                                ...pillButtonFullStyle,
                                background: 'transparent',
                                color: '#ef4444',
                                border: '1px solid #ef444460',
                                width: '100%',
                            }}
                            className="hover:scale-105 transition-transform active:scale-95"
                        >
                            Excluir conta
                        </button>

                        {showDeleteAccount && (
                            <DeleteConfirmDialog
                                title="Excluir conta"
                                description="Isso apaga sua conta, suas lojas, pedidos e tudo o que está ligado a você, e cancela suas assinaturas. Não dá pra desfazer."
                                confirmLabel="Excluir conta"
                                onConfirm={handleDeleteAccount}
                                onClose={() => setShowDeleteAccount(false)}
                            />
                        )}
                </DashboardSection>


            </div>
        </div>
    )
}