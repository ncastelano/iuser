// Implementação da v4 (ProcurarServicoV4): antes morava na rota da versão antiga (src/app/(main)/procurar-servico/page.tsx); a rota antiga agora só reexporta.
// app/(main)/procurar-servico/page.tsx
'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import Header, { type Tab } from '@/components/Header'
import AnimatedBackgroundiUser from '@/components/AnimatedBackground'
import LoginAndRegister from '@/components/LoginAndRegister/LoginAndRegister'
import { toast } from '@/lib/toast'
import { Gift, Briefcase, MapPin, Building2, Eye, Trash2, Pencil, ClipboardCheck, CheckCircle2, Clock, History, HeartCrack, ArrowLeft, Search } from 'lucide-react'
import { useMyOrigin } from '@/hooks/useMyOrigin'
import ListFilters, { type SortOption, type CategoryOption } from '@/components/ListFilters'
import PhotoCollage from '@/components/PhotoCollage'
import { haversineKm } from '@/lib/mapboxRoute'
import { formatDistance } from '@/lib/radarNearest'
import { Spinner } from '@/components/Spinner'
import DriverDebtBanner from '@/components/DriverDebtBanner'
import { notifyServiceApplication } from '@/lib/notifyRideStatus'
import { trackServiceRequestView } from '@/lib/trackServiceRequestView'
import ServiceRequestShareButton from '@/components/ServiceRequestShareButton'
import ServiceRequestLocation from '@/components/ServiceRequestLocation'
import ServiceRequestViewDialog from '@/components/ServiceRequestViewDialog'
import ServiceRequestDetailsDialog from '@/components/ServiceRequestDetailsDialog'
import ServiceExchangePanel from '@/components/ServiceExchangePanel'
import { getServiceIcon } from '@/lib/serviceTypes'
import { useMyServiceApplications, type MyApplication } from '@/hooks/useMyServiceApplications'
import PlanAvatarRing from '@/components/PlanAvatarRing'
import {
    BoardItem,
    fetchOpenBoardItems,
    getItemAddress,
    getItemIcon,
    getItemLabel,
    getItemSearchHaystack,
    itemKey,
    relativeTime,
    notifyServiceRequestsChanged,
} from '@/lib/serviceBoard'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

// useSearchParams (?pedido=) exige Suspense no App Router.
export default function SerParceiroPage({ v4 = false }: { v4?: boolean } = {}) {
    return (
        <Suspense fallback={null}>
            <SerParceiroContent v4={v4} />
        </Suspense>
    )
}

function SerParceiroContent({ v4 = false }: { v4?: boolean }) {
    const router = useRouter()
    const searchParams = useSearchParams()
    // Vem de "Quero fazer esse serviço" na home: foca o card desse pedido e
    // se inscreve sozinho 1s depois.
    const focusId = searchParams.get('pedido')
    const focusHandledRef = useRef(false)
    // Vem de tocar no card do pedido na home: só desliza até ele (sem se inscrever)
    const viewId = searchParams.get('ver')
    // Pedido aberto em tamanho grande (card tocado ou ?ver=<id>)
    const [viewJob, setViewJob] = useState<BoardItem | null>(null)
    const viewHandledRef = useRef(false)
    // Abas, no mesmo molde de /aceitar-corridas: Serviços disponíveis | Me inscrevi
    const [activeTab, setActiveTab] = useState<'disponiveis' | 'inscrevi'>(searchParams.get('aba') === 'inscrevi' ? 'inscrevi' : 'disponiveis')
    const { items: myApplications, reload: reloadMyApplications } = useMyServiceApplications()
    const [cancelingId, setCancelingId] = useState<string | null>(null)
    const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null)
    const [autoApplyingId, setAutoApplyingId] = useState<string | null>(null)
    const [detailsId, setDetailsId] = useState<string | null>(null)
    const { userId, avatarUrl, bgMode, customBgUrl, profileSlug, loading: profileLoading } = useProfile()
    const origin = useMyOrigin(userId)   // onde a pessoa está: serve para mostrar a distância de cada pedido
    const { colors } = useTheme()
    // v4: só o desenho muda (a lógica é a mesma)
    const claro4 = useTheme((s) => s.current) === 'claro-v4'

    const [loading, setLoading] = useState(true)
    const [showLogin, setShowLogin] = useState(false)
    const [jobs, setJobs] = useState<BoardItem[]>([])
    const [appliedKeys, setAppliedKeys] = useState<Set<string>>(new Set())
    const [applyingKey, setApplyingKey] = useState<string | null>(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [deletingKey, setDeletingKey] = useState<string | null>(null)

    const load = async () => {
        setLoading(true)

        // A lista em si é pública no banco, mas a tela só mostra os cards pra
        // quem tem o plano Prestador (abaixo) — contar visita é feito só
        // quando os cards realmente aparecem, em um efeito separado.
        const openJobs = await fetchOpenBoardItems()
        setJobs(openJobs)

        if (!userId) {
            setAppliedKeys(new Set())
            setLoading(false)
            return
        }

        const { data: myServiceApplications } = await supabase
            .from('service_applications')
            .select('service_request_id')
            .eq('applicant_id', userId)

        const applied = new Set<string>()
        for (const a of myServiceApplications || []) applied.add(`service:${a.service_request_id}`)
        setAppliedKeys(applied)

        setLoading(false)
    }

    useEffect(() => {
        if (profileLoading) return
        load()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profileLoading, userId])

    // Pedidos novos aparecem sozinhos (a cada 10 s, com a aba aberta), sem piscar a tela: só troca a lista se algo mudou
    const trackedViewsRef = useRef<Set<string>>(new Set())
    useEffect(() => {
        if (profileLoading) return
        const id = setInterval(async () => {
            if (document.hidden) return
            try {
                const fresh = await fetchOpenBoardItems()
                setJobs((prev) => (prev.map((j) => j.id).join('|') === fresh.map((j) => j.id).join('|') ? prev : fresh))
            } catch { /* falha de rede: tenta de novo no próximo ciclo */ }
        }, 10000)
        return () => clearInterval(id)
    }, [profileLoading])

    // Conta visita quando os cards aparecem na tela (qualquer pessoa vê a lista, com ou sem
    // plano) e só pra quem não é o dono do pedido.
    useEffect(() => {
        if (loading || profileLoading || jobs.length === 0) return
        for (const job of jobs) {
            if (job.requester_id !== userId && !trackedViewsRef.current.has(job.id)) {
                trackedViewsRef.current.add(job.id)
                trackServiceRequestView(job.id)
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jobs, loading, profileLoading])

    const handleLoginSuccess = () => {
        setShowLogin(false)
        load()
    }

    const handleApply = async (item: BoardItem) => {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            setShowLogin(true)
            return
        }

        // Qualquer pessoa logada pode se inscrever (o login só é pedido aqui, ao tocar em Inscrever-se)
        const key = itemKey(item)
        setApplyingKey(key)
        try {
            const { error } = await supabase.from('service_applications').insert({ service_request_id: item.id, applicant_id: user.id })
            if (error) throw error
            setAppliedKeys((prev) => new Set(prev).add(key))
            notifyServiceApplication(item.id)
            toast.success('Inscrição enviada! Acompanhe em "Me inscrevi".')
            notifyServiceRequestsChanged()
            setActiveTab('inscrevi')
        } catch (err: any) {
            if (err.code === '42501' || err.code === 'PGRST301') {
                toast.error('Não foi possível se inscrever agora. Se você tem uma dívida do Pós-pago, quite para continuar.')
            } else {
                toast.error('Erro ao se inscrever: ' + (err.message || 'tente novamente'))
            }
        } finally {
            setApplyingKey(null)
        }
    }

    const handleDelete = async (item: BoardItem) => {
        if (!confirm('Tem certeza que deseja excluir este pedido? Esta ação não pode ser desfeita.')) return
        const key = itemKey(item)
        setDeletingKey(key)
        try {
            const { error } = await supabase.from('service_requests').delete().eq('id', item.id)
            if (error) throw error
            setJobs((prev) => prev.filter((j) => j.id !== item.id))
            toast.success('Pedido excluído')
        } catch (err: any) {
            toast.error('Erro ao excluir: ' + (err.message || 'tente novamente'))
        } finally {
            setDeletingKey(null)
        }
    }

    // ===== VER O PEDIDO (?ver=<id>): movimento suave até o card, sem inscrição =====
    useEffect(() => {
        if (!viewId || viewHandledRef.current || loading) return
        const el = document.getElementById(`job-card-${viewId}`)
        if (!el) { if (jobs.length > 0) viewHandledRef.current = true; return }
        viewHandledRef.current = true
        // O cartão acabou de entrar na tela: começa do topo e desliza até ele — e abre o pedido em tamanho grande
        window.scrollTo({ top: 0 })
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250)
        const target = jobs.find((j) => j.id === viewId)
        if (target) setViewJob(target)
    }, [viewId, loading, jobs])

    // ===== FOCO + INSCRIÇÃO AUTOMÁTICA (?pedido=<id>) =====
    useEffect(() => {
        if (!focusId || focusHandledRef.current || loading || profileLoading) return
        if (!userId) {
            // Visitante: só leva até o pedido. O login aparece quando tocar em Inscrever-se.
            focusHandledRef.current = true
            window.scrollTo({ top: 0 })
            setTimeout(() => document.getElementById(`job-card-${focusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250)
            return
        }
        const job = jobs.find((j) => j.id === focusId)
        focusHandledRef.current = true
        if (!job) {
            toast.info('Esse pedido não está mais disponível.')
            return
        }
        // Espera o card entrar no DOM antes de rolar até ele.
        setTimeout(() => {
            document.getElementById(`job-card-${job.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }, 50)
        if (job.requester_id === userId) {
            toast.info('Esse pedido é seu.')
            return
        }
        if (appliedKeys.has(itemKey(job))) {
            toast.info('Você já se inscreveu nesse serviço.')
            setActiveTab('inscrevi')
            setViewJob(job)   // quem abre o link do pedido quer ver os detalhes dele
            setTimeout(() => {
                document.getElementById(`application-card-${job.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }, 200)
            return
        }
        setAutoApplyingId(job.id)
        // Sem cleanup de propósito: o efeito já foi "consumido" (focusHandledRef),
        // então se as dependências mudarem no meio do segundo a inscrição
        // não pode ser cancelada.
        setTimeout(async () => {
            await handleApply(job)
            setAutoApplyingId(null)
        }, 1000)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focusId, loading, profileLoading, userId, jobs])

    // "Me inscrevi": tocar no card abre o pedido inteiro (fotos, descrição, onde). Busca o pedido completo; se não der, monta com o que o card já tem.
    const openApplication = async (app: MyApplication) => {
        const requester = { name: app.requesterName, profileSlug: app.requesterSlug, avatarUrl: app.requesterAvatarUrl }
        const { data } = await supabase.from('service_requests')
            .select('id, requester_id, service_type, custom_service, custom_icon, location_address, location_needs_access, location_access_notes, description, photo_urls, created_at, view_count')
            .eq('id', app.requestId).maybeSingle()
        setViewJob({
            kind: 'service', requester,
            ...(data || {
                id: app.requestId, requester_id: app.requesterId || '', service_type: app.serviceType, custom_service: null, location_address: app.locationAddress,
                location_needs_access: false, location_access_notes: null, description: app.description, photo_urls: app.photoUrl ? [app.photoUrl] : [],
                created_at: app.appliedAt, view_count: 0,
            }),
        } as BoardItem)
    }

    // Editar um pedido meu abre o mesmo componente de "Seus pedidos em aberto" (editar, candidatos, visitantes...)
    const openEdit = (item: BoardItem) => setDetailsId(item.id)

    // Quem já se inscreveu sai da lista e passa pra aba "Me inscrevi"
    const availableJobs = useMemo(() => jobs.filter((j) => !appliedKeys.has(itemKey(j))), [jobs, appliedKeys])

    // Filtros de UMA linha: tipo do serviço + ordenação. O tipo é o próprio nome do serviço pedido (pintor, cabeleireiro...)
    const [typeFilter, setTypeFilter] = useState('todas')
    const [sort, setSort] = useState<'recentes' | 'antigos' | 'perto' | 'vistos'>('recentes')
    const sorts: SortOption[] = [
        { id: 'perto', label: origin ? 'Mais perto de mim' : 'Mais perto (defina seu local)', short: 'Perto', icon: MapPin },
        { id: 'recentes', label: 'Mais recentes', short: 'Recentes', icon: Clock },
        { id: 'antigos', label: 'Mais antigos', short: 'Antigos', icon: History },
        { id: 'vistos', label: 'Mais vistos', short: 'Vistos', icon: Eye },
    ]
    const typeOptions = useMemo<CategoryOption[]>(() => {
        const seen = new Map<string, CategoryOption>()
        for (const j of availableJobs) {
            const label = getItemLabel(j)
            if (!seen.has(label)) seen.set(label, { slug: label, label, icon: getItemIcon(j), color: '#f97316' })
        }
        return [...seen.values()]
    }, [availableJobs])
    const typeCounts = useMemo(() => {
        const c: Record<string, number> = {}
        for (const j of availableJobs) { const l = getItemLabel(j); c[l] = (c[l] || 0) + 1 }
        return c
    }, [availableJobs])
    const distOf = (j: BoardItem) => (origin && j.approx_lat != null && j.approx_lng != null ? haversineKm([origin.lng, origin.lat], [Number(j.approx_lng), Number(j.approx_lat)]) : Infinity)

    const filteredJobs = useMemo(() => {
        const query = searchQuery.trim().toLowerCase()
        let list = availableJobs
        if (typeFilter !== 'todas') list = list.filter((j) => getItemLabel(j) === typeFilter)
        if (query) list = list.filter((job) => getItemSearchHaystack(job).includes(query))
        const by = [...list]
        if (sort === 'perto') by.sort((a, b) => distOf(a) - distOf(b))
        else if (sort === 'vistos') by.sort((a, b) => (b.view_count || 0) - (a.view_count || 0))
        else if (sort === 'antigos') by.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        else by.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        return by
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [availableJobs, searchQuery, typeFilter, sort, origin])

    const activeApplications = myApplications.filter((a) => a.status !== 'rejected')

    const headerTabs: Tab[] = [
        {
            id: 'disponiveis',
            label: 'Disponíveis',
            icon: Briefcase,
            onClick: () => setActiveTab('disponiveis'),
            isActive: activeTab === 'disponiveis',
            badge: availableJobs.length > 0 ? { count: availableJobs.length } : null,
        },
        {
            id: 'inscrevi',
            label: 'Me inscrevi',
            icon: ClipboardCheck,
            onClick: () => setActiveTab('inscrevi'),
            isActive: activeTab === 'inscrevi',
            badge: activeApplications.length > 0 ? { count: activeApplications.length } : null,
        },
    ]

    const cancelApplication = async (applicationId: string) => {
        setCancelingId(applicationId)
        try {
            const { data, error } = await supabase.from('service_applications').delete().eq('id', applicationId).select('id')
            if (error) throw error
            if (!data || data.length === 0) {
                toast.error('Não foi possível cancelar a inscrição.')
                return
            }
            toast.success('Inscrição cancelada')
            setConfirmCancelId(null)
            load()
            notifyServiceRequestsChanged()
        } catch (err: any) {
            toast.error('Erro ao cancelar: ' + (err.message || 'tente novamente'))
        } finally {
            setCancelingId(null)
        }
    }

    return (
        <div className="relative min-h-dvh" style={{ background: colors.background }}>
            <div className="fixed inset-0 z-0">
                <AnimatedBackgroundiUser bgMode={bgMode} customBgUrl={customBgUrl} />
            </div>

            <main className="relative z-10 min-h-dvh">
                {v4 ? (
                    <div className="px-4 md:px-6 pt-2 max-w-lg mx-auto flex flex-col gap-3">
                        <div className="flex items-center gap-3">
                            <button type="button" onClick={() => router.push('/')} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: claro4 ? '#f4f5f7' : '#161a20', color: colors.textPrimary }}>
                                <ArrowLeft size={20} />
                            </button>
                            <p className="text-[18px] font-black" style={{ color: colors.textPrimary }}>Serviços disponíveis</p>
                        </div>
                        {!loading && !showLogin && (
                            <label className="flex items-center gap-2 h-12 rounded-full px-4" style={{ background: claro4 ? '#f4f5f7' : '#161a20' }}>
                                <Search size={16} style={{ color: colors.textSecondary }} />
                                <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Procurar serviço, motorista, pintor..." className="flex-1 bg-transparent outline-none text-[14px] font-semibold" style={{ color: colors.textPrimary }} />
                            </label>
                        )}
                        <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                            {headerTabs.map((tab) => (
                                <button key={tab.id} type="button" onClick={tab.onClick} className="h-10 px-4 rounded-full text-[13px] font-black whitespace-nowrap transition"
                                    style={tab.isActive ? { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' } : { background: claro4 ? '#f4f5f7' : '#161a20', color: colors.textPrimary }}>
                                    {tab.label}{tab.badge ? <span className="ml-1.5 opacity-80">{tab.badge.count}</span> : null}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                <Header
                    title="Serviços disponíveis"
                    showBack={true}
                    onBack={() => router.push('/')}
                    showSearch={!loading && !showLogin}
                    searchPlaceholder="Procurar serviço, motorista, pintor..."
                    searchValue={searchQuery}
                    onSearch={setSearchQuery}
                    tabs={headerTabs}
                />
                )}

                <section className="px-4 md:px-6 mt-4 pb-24 max-w-lg mx-auto">
                    {loading && (
                        <div className="flex justify-center py-10">
                            <Spinner size={24} color={colors.textSecondary} />
                        </div>
                    )}

                    {!loading && showLogin && (
                        <LoginAndRegister onLoginSuccess={handleLoginSuccess} />
                    )}

                    {!loading && !showLogin && (
                    <>
                    {userId && <DriverDebtBanner userId={userId} />}
                    {activeTab === 'disponiveis' && availableJobs.length === 0 && (
                        <div
                            className="rounded-2xl p-6 text-center"
                            style={{ background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: colors.shadow }}
                        >
                            <p className="text-sm" style={{ color: colors.textSecondary }}>
                                {jobs.length > 0 ? 'Você já se inscreveu em todos os pedidos abertos. Veja em "Me inscrevi".' : 'Nenhum pedido aberto no momento.'}
                            </p>
                        </div>
                    )}

                    {activeTab === 'disponiveis' && !loading && !showLogin && availableJobs.length > 0 && (
                        <div className="mb-3">
                            <ListFilters
                                sorts={sorts} sort={sort} onSort={(id) => setSort(id as typeof sort)}
                                sortFirst options={typeOptions} counts={typeCounts} category={typeFilter} onCategory={setTypeFilter} allLabel="Todos os serviços"
                            />
                        </div>
                    )}

                    {activeTab === 'disponiveis' && !loading && !showLogin && availableJobs.length > 0 && filteredJobs.length === 0 && (
                        <div
                            className="rounded-2xl p-6 text-center"
                            style={{ background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: colors.shadow }}
                        >
                            <p className="text-sm" style={{ color: colors.textSecondary }}>
                                {searchQuery.trim() ? <>Nenhum pedido encontrado para "{searchQuery}".</> : 'Nenhum pedido com esse filtro.'}
                            </p>
                        </div>
                    )}

                    {activeTab === 'disponiveis' && !loading && !showLogin && filteredJobs.length > 0 && (
                        <div className="flex flex-col gap-3">
                            {filteredJobs.map((job) => {
                                const Icon = getItemIcon(job)
                                const label = getItemLabel(job)
                                const key = itemKey(job)
                                const applied = appliedKeys.has(key)
                                const isMine = job.requester_id === userId
                                const fullText = (job.description || '').trim()
                                const km = !isMine && origin && job.approx_lat != null && job.approx_lng != null ? haversineKm([origin.lng, origin.lat], [Number(job.approx_lng), Number(job.approx_lat)]) : null
                                const requesterName = (job.requester?.profileSlug ? `@${job.requester.profileSlug}` : job.requester?.name || 'Alguém')
                                return (
                                    <div
                                        data-imp={job.id}
                                        key={key}
                                        id={`job-card-${job.id}`}
                                        // Tocar no card (fora dos botões) abre o pedido em tamanho grande e já conta a visita
                                        onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a, input, textarea')) setViewJob(job) }}
                                        className={v4 ? 'p-4 mb-3 rounded-3xl scroll-mt-32 flex cursor-pointer' : 'py-4 scroll-mt-32 flex cursor-pointer'}
                                        style={v4
                                            ? { background: focusId === job.id ? '#f9731620' : (claro4 ? '#f4f5f7' : '#161a20') }
                                            : {
                                                borderBottom: `1px solid ${colors.border}50`,
                                                background: focusId === job.id ? `${colors.accent}10` : undefined,
                                            }}
                                    >
                                        {/* O foco é o que a pessoa ESCREVEU (inteiro, em letra grande); em volta: quem pediu, as etiquetas e o botão. Sem foto nem ícone ao lado. */}
                                        <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <PlanAvatarRing userId={job.requester_id}>
                                                    {job.requester?.avatarUrl ? (
                                                        <img src={job.requester.avatarUrl} className="w-5 h-5 rounded-full object-cover flex-shrink-0" alt="" />
                                                    ) : (
                                                        <div className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 text-[9px] font-black" style={{ background: GRADIENT, color: '#fff' }}>
                                                            {requesterName.charAt(0).toUpperCase()}
                                                        </div>
                                                    )}
                                                </PlanAvatarRing>
                                                <span className="text-[11px] font-bold truncate" style={{ color: colors.textSecondary }}>{requesterName}</span>
                                                {(job.requester?.tipsGiven || 0) > 0 && (
                                                    <span className="flex-shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black" style={{ background: '#f59e0b22', color: '#b45309' }} title="Já reconheceu o trabalho de profissionais com gorjeta">
                                                        <Gift size={9} /> Dá gorjeta
                                                    </span>
                                                )}
                                                <span className="flex items-center gap-1.5 flex-shrink-0 ml-auto text-[10px]" style={{ color: colors.textSecondary }}>
                                                    <Eye size={10} />{job.view_count}
                                                    <span>· {relativeTime(job.created_at)}</span>
                                                </span>
                                            </div>

                                            <div className="flex items-start gap-3">
                                                <p className={`${fullText.length <= 90 && !fullText.includes('\n') ? 'text-xl font-black' : 'text-base font-bold'} flex-1 min-w-0 leading-snug whitespace-pre-wrap break-words`} style={{ color: colors.textPrimary }}>
                                                    {fullText || label}
                                                </p>
                                                {/* Miniatura da foto (pequena): tocar abre o card de detalhes, onde a foto amplia com zoom */}
                                                {job.photo_urls.length > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setViewJob(job)}
                                                        aria-label={`Ver ${job.photo_urls.length === 1 ? 'a foto' : `as ${job.photo_urls.length} fotos`} do pedido`}
                                                        className="flex-shrink-0 active:scale-95 transition"
                                                        style={{ border: `1px solid ${colors.border}`, borderRadius: 18 }}
                                                    >
                                                        <PhotoCollage photos={job.photo_urls} size={80} />
                                                    </button>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black" style={{ background: `${colors.accent}18`, color: colors.accent }}><Icon size={12} /> {label}</span>
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold min-w-0 max-w-full" style={{ background: `${colors.border}30`, color: colors.textPrimary }}>
                                                    <MapPin size={12} className="flex-shrink-0" />
                                                    <span className="truncate">{getItemAddress(job)}</span>
                                                    {km != null && <span className="flex-shrink-0 font-black" style={{ color: colors.accent }}>· {formatDistance(km)}</span>}
                                                </span>
                                            </div>
                                            {job.location_needs_access && (
                                                <span className="flex items-center gap-1 text-[11px]" style={{ color: colors.textSecondary }}>
                                                    <Building2 size={11} className="flex-shrink-0" />
                                                    Condomínio fechado{job.location_access_notes ? ` — ${job.location_access_notes}` : ''}
                                                </span>
                                            )}

                                            {isMine ? (
                                                <div className="flex items-center gap-2 mt-auto pt-1">
                                                    <div
                                                        className="flex-1 py-2 rounded-full text-[11px] font-black uppercase tracking-wider text-center"
                                                        style={{ background: `${colors.accent}15`, color: colors.accent }}
                                                    >
                                                        Seu pedido
                                                    </div>
                                                    <ServiceRequestShareButton item={job} />
                                                    <button
                                                        onClick={() => openEdit(job)}
                                                        aria-label="Editar pedido"
                                                        className="h-8 px-3 rounded-full flex items-center justify-center gap-1 flex-shrink-0 text-[11px] font-black uppercase"
                                                        style={{ background: `${colors.accent}15`, color: colors.accent }}
                                                    >
                                                        <Pencil size={12} />
                                                        Editar
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(job)}
                                                        disabled={deletingKey === key}
                                                        aria-label="Excluir pedido"
                                                        className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 disabled:opacity-50"
                                                        style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}
                                                    >
                                                        {deletingKey === key ? <Spinner size={14} /> : <Trash2 size={13} />}
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className={'mt-1 flex items-center gap-2'}>
                                                <button
                                                    onClick={() => handleApply(job)}
                                                    disabled={applied || applyingKey === key || autoApplyingId === job.id}
                                                    className={'h-9 px-6 rounded-full text-[13px] font-black transition active:scale-95 disabled:opacity-70 flex items-center justify-center gap-2'}
                                                    style={
                                                        applied
                                                            ? { background: `${colors.border}30`, color: colors.textSecondary, border: 'none' }
                                                            : { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }
                                                    }
                                                >
                                                    {autoApplyingId === job.id && !applied ? (
                                                        <><Spinner size={14} />Inscrevendo você...</>
                                                    ) : applyingKey === key ? (
                                                        <Spinner size={14} />
                                                    ) : applied ? (
                                                        'Inscrição enviada'
                                                    ) : (
                                                        <>Inscrever-se</>
                                                    )}
                                                </button>
                                                <ServiceRequestShareButton item={job} size={36} />
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}

                    {/* ===== ABA: ME INSCREVI ===== */}
                    {activeTab === 'inscrevi' && myApplications.length === 0 && (
                        <div className="rounded-2xl p-6 text-center" style={{ background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: colors.shadow }}>
                            <p className="text-sm" style={{ color: colors.textSecondary }}>
                                Você ainda não se inscreveu em nenhum serviço. Veja os pedidos em "Serviços disponíveis".
                            </p>
                        </div>
                    )}

                    {activeTab === 'inscrevi' && myApplications.length > 0 && (
                        <div className="flex flex-col gap-3">
                            {myApplications.map((app) => {
                                const AppIcon = getServiceIcon(app.serviceType)
                                return (
                                    <div
                                        key={app.applicationId}
                                        id={`application-card-${app.requestId}`}
                                        onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a, input, textarea, [data-no-open]')) void openApplication(app) }}
                                        className="rounded-2xl p-4 scroll-mt-32 cursor-pointer"
                                        style={{
                                            background: colors.surface,
                                            border: `1px solid ${app.status === 'accepted' ? '#22c55e' : focusId === app.requestId ? colors.accent : colors.border}`,
                                            boxShadow: colors.shadow,
                                            opacity: app.status === 'rejected' ? 0.75 : 1,
                                        }}
                                    >
                                        <div className="flex items-center gap-2 mb-3">
                                            <PlanAvatarRing userId={app.requesterId}>
                                                {app.requesterAvatarUrl ? (
                                                    <img src={app.requesterAvatarUrl} className="w-7 h-7 rounded-full object-cover flex-shrink-0" alt="" />
                                                ) : (
                                                    <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-black" style={{ background: GRADIENT, color: '#fff' }}>
                                                        {(app.requesterName || '?').charAt(0).toUpperCase()}
                                                    </div>
                                                )}
                                            </PlanAvatarRing>
                                            <span className="text-xs font-bold truncate" style={{ color: colors.textPrimary }}>
                                                {app.requesterSlug ? `@${app.requesterSlug} procura` : app.requesterName ? `${app.requesterName.split(' ')[0]} procura` : 'Alguém procura'}
                                            </span>
                                            <span className="text-[10px] ml-auto flex-shrink-0" style={{ color: colors.textSecondary }}>
                                                inscrito {relativeTime(app.appliedAt)}
                                            </span>
                                        </div>

                                        <div className="flex items-start gap-3">
                                            <div className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 overflow-hidden" style={{ background: app.photoUrl ? colors.border : GRADIENT, color: '#fff' }}>
                                                {app.photoUrl ? <img src={app.photoUrl} alt="" className="w-full h-full object-cover" /> : <AppIcon size={22} />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <span className="text-sm font-black" style={{ color: colors.textPrimary }}>{app.serviceLabel}</span>
                                                <span className="flex items-center gap-1 text-xs mt-0.5" style={{ color: colors.textSecondary }}>
                                                    <MapPin size={11} className="flex-shrink-0" />
                                                    {app.locationAddress.split(',')[0]}
                                                </span>
                                                {app.description && <p className="text-xs mt-1.5 line-clamp-2" style={{ color: colors.textSecondary }}>{app.description}</p>}
                                            </div>
                                        </div>

                                        <div className="mt-3" data-no-open>
                                            {app.status === 'accepted' ? (
                                                <div>
                                                    <div className="flex items-center gap-2 rounded-xl px-3 py-2.5" style={{ background: '#22c55e18' }}>
                                                        <CheckCircle2 size={16} color="#22c55e" className="flex-shrink-0" />
                                                        <span className="text-sm font-bold" style={{ color: '#16a34a' }}>
                                                            {app.completedAt
                                                                ? 'Serviço feito! Avalie quem te contratou.'
                                                                : `Você foi escolhido! Combine os detalhes com ${app.requesterSlug ? `@${app.requesterSlug}` : 'quem pediu'}.`}
                                                        </span>
                                                    </div>
                                                    <ServiceRequestLocation requestId={app.requestId} />
                                                    {app.requesterId && (
                                                        <ServiceExchangePanel
                                                            applicationId={app.applicationId}
                                                            role="provider"
                                                            counterpartId={app.requesterId}
                                                            counterpartSlug={app.requesterSlug}
                                                            serviceTitle={app.description?.slice(0, 60) || app.serviceLabel}
                                                            onChanged={reloadMyApplications}
                                                        />
                                                    )}
                                                </div>
                                            ) : app.status === 'rejected' ? (
                                                <div className="flex items-center gap-2 rounded-xl px-3 py-2.5" style={{ background: `${colors.border}30` }}>
                                                    <HeartCrack size={16} className="flex-shrink-0" style={{ color: colors.textSecondary }} />
                                                    <span className="text-sm font-bold" style={{ color: colors.textSecondary }}>Não foi dessa vez</span>
                                                </div>
                                            ) : confirmCancelId === app.applicationId ? (
                                                <div className="flex items-center gap-2">
                                                    <span className="text-xs flex-1" style={{ color: colors.textSecondary }}>Cancelar sua inscrição?</span>
                                                    <button onClick={() => setConfirmCancelId(null)} className="px-3 py-2 rounded-full text-[11px] font-black uppercase" style={{ background: `${colors.border}30`, color: colors.textPrimary }}>Voltar</button>
                                                    <button onClick={() => cancelApplication(app.applicationId)} disabled={cancelingId === app.applicationId} className="px-3 py-2 rounded-full text-[11px] font-black uppercase flex items-center gap-1.5 disabled:opacity-60" style={{ background: '#ef4444', color: '#fff' }}>
                                                        {cancelingId === app.applicationId && <Spinner size={12} />}
                                                        Cancelar
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-2">
                                                    <div className="flex items-center gap-2 rounded-xl px-3 py-2.5 flex-1" style={{ background: `${colors.accent}15` }}>
                                                        <Clock size={15} className="flex-shrink-0" style={{ color: colors.accent }} />
                                                        <span className="text-xs font-bold leading-tight" style={{ color: colors.accent }}>Inscrição enviada. Esperando a resposta.</span>
                                                    </div>
                                                    <button onClick={() => setConfirmCancelId(app.applicationId)} aria-label="Cancelar inscrição" className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                    </>
                    )}
                </section>

                {/* ===== EDITAR O PRÓPRIO PEDIDO ===== */}
            </main>
        
            {detailsId && (
                <ServiceRequestDetailsDialog
                    requestId={detailsId}
                    onClose={() => { setDetailsId(null); load() }}
                />
            )}

            {viewJob && (
                <ServiceRequestViewDialog
                    item={viewJob}
                    isMine={viewJob.requester_id === userId}
                    applied={appliedKeys.has(itemKey(viewJob))}
                    onApply={() => { const j = viewJob; setViewJob(null); handleApply(j) }}
                    onClose={() => setViewJob(null)}
                    origin={origin ?? null}
                />
            )}
        </div>
    )
}
