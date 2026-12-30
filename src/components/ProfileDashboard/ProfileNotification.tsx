// src/components/ProfileDashboard/ProfileNotification.tsx
//
// "Notificações do perfil": tudo o que acontece com o perfil — seguidor novo, curtida em publicação/serviço/produto,
// comentário (na publicação, no perfil, resposta ao seu comentário), curtida no seu comentário, visita ao perfil,
// quem entrou por um link seu e quem se cadastrou pelo seu convite. Os eventos são gravados por gatilhos do banco
// (profile_notifications); aqui só se lê, se marca como lido e se escuta o Realtime.
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
    Bell, Heart, MessageCircle, UserPlus, Eye, Link2, PartyPopper, CornerDownRight, CheckCheck, User,
    Briefcase, Clock, CheckCircle2, Star, Car, ShoppingBag, Bike, KeyRound, PackageCheck, CalendarDays, CalendarCheck, CalendarX, CalendarClock, Users, GraduationCap,
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { getAvatarUrl } from '@/lib/avatar'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Spinner } from '@/components/Spinner'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import PlanAvatarRing from '@/components/PlanAvatarRing'
import { useProfile } from '@/app/contexts/ProfileContext'
import DashboardSection from './DashboardSection'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

interface Notif {
    id: string
    kind: string
    ref_id: string | null
    meta: { title?: string; snippet?: string; slug?: string; owner_slug?: string; path?: string; rating?: number; role?: string; price?: number; store?: string; store_id?: string; date?: string; time?: string; flow?: string; text?: string }
    created_at: string
    read_at: string | null
    actor_id: string | null
    actor_name: string | null
    actor_slug: string | null
    actor_avatar: string | null
}

const PAGE_SIZE = 10
const PREVIEW_COUNT = 5

type Filter = 'all' | 'likes' | 'comments' | 'followers' | 'visits' | 'services' | 'agenda' | 'orders'

const FILTERS: { id: Filter; label: string; kinds: string[] | null }[] = [
    { id: 'all', label: 'Tudo', kinds: null },
    { id: 'likes', label: 'Curtidas', kinds: ['publication_like', 'service_like', 'product_like', 'comment_like'] },
    { id: 'comments', label: 'Comentários', kinds: ['publication_comment', 'profile_comment', 'comment_reply'] },
    { id: 'followers', label: 'Seguidores', kinds: ['follow', 'invite_signup'] },
    { id: 'visits', label: 'Visitas', kinds: ['profile_view', 'link_visit'] },
    { id: 'orders', label: 'Pedidos e entregas', kinds: ['order_new', 'digital_order_new', 'digital_access_released', 'order_accepted', 'order_ready', 'order_rejected', 'order_delivered', 'delivery_driver_assigned', 'delivery_driver_accepted', 'delivery_driver_arrived', 'delivery_picked_up', 'delivery_at_door', 'delivery_message', 'delivery_issue', 'delivery_order_ready', 'delivery_completed', 'delivery_done', 'delivery_driver_cancelled', 'delivery_cancelled', 'favorite_invite', 'favorite_accepted', 'favorite_declined', 'dues_update', 'dispute_update', 'moderation_update', 'order_waiting_store', 'order_store_timeout', 'order_customer_cancelled', 'delivery_driver_idle', 'delivery_driver_waiting', 'delivery_late', 'delivery_quit_blocked', 'store_reject_warning'] },
    { id: 'agenda', label: 'Agenda', kinds: ['appointment_new', 'appointment_confirmed', 'appointment_cancelled', 'appointment_changed'] },
    { id: 'services', label: 'Serviços', kinds: ['service_application', 'service_selected', 'service_completed', 'service_review', 'ride_application', 'ride_selected', 'ride_review', 'customer_review', 'ride_direct_call', 'ride_message', 'ride_direct_accepted', 'ride_direct_declined', 'ride_offer_new', 'ride_offer_declined', 'ride_offer_agreed', 'ride_offer_expired', 'ride_wait_requested', 'ride_wait_started', 'ride_wait_declined', 'ride_wait_ended'] },
]

const KIND_ICON: Record<string, { icon: typeof Bell; color: string }> = {
    follow: { icon: UserPlus, color: '#3b82f6' },
    invite_signup: { icon: PartyPopper, color: '#f97316' },
    group_invite: { icon: Users, color: '#8b5cf6' },
    profile_view: { icon: Eye, color: '#64748b' },
    link_visit: { icon: Link2, color: '#14b8a6' },
    publication_like: { icon: Heart, color: '#ef4444' },
    service_like: { icon: Heart, color: '#ef4444' },
    product_like: { icon: Heart, color: '#ef4444' },
    comment_like: { icon: Heart, color: '#ef4444' },
    publication_comment: { icon: MessageCircle, color: '#8b5cf6' },
    profile_comment: { icon: MessageCircle, color: '#8b5cf6' },
    comment_reply: { icon: CornerDownRight, color: '#8b5cf6' },
    service_application: { icon: Briefcase, color: '#f97316' },
    service_selected: { icon: CheckCircle2, color: '#22c55e' },
    service_completed: { icon: CheckCircle2, color: '#22c55e' },
    service_review: { icon: Star, color: '#eab308' },
    ride_application: { icon: Car, color: '#f97316' },
    ride_selected: { icon: CheckCircle2, color: '#22c55e' },
    ride_review: { icon: Star, color: '#eab308' },
    customer_review: { icon: Star, color: '#eab308' },
    order_new: { icon: ShoppingBag, color: '#22c55e' },
    digital_order_new: { icon: GraduationCap, color: '#7c3aed' },
    digital_access_released: { icon: GraduationCap, color: '#22c55e' },
    order_accepted: { icon: CheckCircle2, color: '#eab308' },
    order_ready: { icon: CheckCircle2, color: '#a855f7' },
    order_rejected: { icon: CalendarX, color: '#ef4444' },
    order_delivered: { icon: PartyPopper, color: '#3b82f6' },
    delivery_driver_assigned: { icon: Bike, color: '#f97316' },
    delivery_driver_accepted: { icon: Bike, color: '#f97316' },
    delivery_driver_arrived: { icon: KeyRound, color: '#22c55e' },
    delivery_picked_up: { icon: PackageCheck, color: '#3b82f6' },
    delivery_at_door: { icon: Bike, color: '#22c55e' },
    delivery_message: { icon: MessageCircle, color: '#0ea5e9' },
    delivery_issue: { icon: CalendarX, color: '#ef4444' },
    favorite_invite: { icon: Star, color: '#eab308' },
    favorite_accepted: { icon: Star, color: '#22c55e' },
    favorite_declined: { icon: Star, color: '#94a3b8' },
    dues_update: { icon: PackageCheck, color: '#22c55e' },
    dispute_update: { icon: CalendarX, color: '#f97316' },
    moderation_update: { icon: CalendarX, color: '#ef4444' },
    ride_offer_new: { icon: Car, color: '#f97316' },
    ride_offer_declined: { icon: CalendarX, color: '#ef4444' },
    ride_offer_agreed: { icon: CheckCircle2, color: '#22c55e' },
    ride_offer_expired: { icon: CalendarX, color: '#94a3b8' },
    ride_wait_requested: { icon: Clock, color: '#f97316' },
    ride_wait_started: { icon: Clock, color: '#3b82f6' },
    ride_wait_declined: { icon: CalendarX, color: '#ef4444' },
    ride_wait_ended: { icon: CheckCircle2, color: '#22c55e' },
    delivery_order_ready: { icon: PackageCheck, color: '#a855f7' },
    delivery_completed: { icon: CheckCircle2, color: '#22c55e' },
    delivery_done: { icon: CheckCircle2, color: '#3b82f6' },
    delivery_driver_cancelled: { icon: CalendarX, color: '#ef4444' },
    delivery_cancelled: { icon: CalendarX, color: '#ef4444' },
    order_waiting_store: { icon: Clock, color: '#f97316' },
    order_store_timeout: { icon: CalendarX, color: '#ef4444' },
    order_customer_cancelled: { icon: CalendarX, color: '#94a3b8' },
    delivery_driver_idle: { icon: Clock, color: '#ef4444' },
    delivery_driver_waiting: { icon: Clock, color: '#f59e0b' },
    delivery_late: { icon: Clock, color: '#ef4444' },
    delivery_quit_blocked: { icon: CalendarX, color: '#ef4444' },
    store_reject_warning: { icon: CalendarX, color: '#f59e0b' },
    appointment_new: { icon: CalendarDays, color: '#0ea5e9' },
    appointment_confirmed: { icon: CalendarCheck, color: '#22c55e' },
    appointment_cancelled: { icon: CalendarX, color: '#ef4444' },
    appointment_changed: { icon: CalendarClock, color: '#f59e0b' },
}

function dayLabel(iso: string) {
    const d = new Date(iso)
    const now = new Date()
    const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
    const diff = Math.round((startOfDay(now) - startOfDay(d)) / 86400000)
    if (diff <= 0) return 'Hoje'
    if (diff === 1) return 'Ontem'
    const txt = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
    return txt.charAt(0).toUpperCase() + txt.slice(1)
}

// "há 5 minutos", "há 2 horas", "há 3 dias"
function timeLabel(iso: string) {
    return formatDistanceToNow(new Date(iso), { locale: ptBR, addSuffix: true }).replace('cerca de ', '').replace('em ', 'há ')
}

export default function ProfileNotification({ userId }: { userId: string }) {
    const { colors } = useTheme()
    const router = useRouter()
    const { profileSlug: mySlug } = useProfile()
    const [items, setItems] = useState<Notif[] | null>(null)
    const [filter, setFilter] = useState<Filter>('all')
    const [page, setPage] = useState(0)

    const load = useCallback(async () => {
        const { data } = await supabase.rpc('get_my_notifications', { p_limit: 100 })
        setItems((data as Notif[]) || [])
    }, [])

    useEffect(() => {
        load()
        const channel = supabase
            .channel(`profile-notifications-${userId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'profile_notifications', filter: `profile_id=eq.${userId}` }, () => load())
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [userId, load])

    const unread = useMemo(() => (items || []).filter((n) => !n.read_at).length, [items])

    const visible = useMemo(() => {
        const kinds = FILTERS.find((f) => f.id === filter)?.kinds
        return (items || []).filter((n) => !kinds || kinds.includes(n.kind))
    }, [items, filter])

    const markAllRead = async () => {
        await supabase.rpc('mark_notifications_read', { p_ids: null })
        setItems((prev) => (prev || []).map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })))
    }

    // "Corte · 15/10 às 14:00"
    const apptWhat = (n: Notif) => {
        const d = n.meta?.date ? String(n.meta.date).split('-').reverse().join('/') : ''
        const t = n.meta?.time ? ` às ${n.meta.time}` : ''
        return `${n.meta?.title ? `“${n.meta.title}”` : 'um compromisso'}${d ? ` · ${d}${t}` : ''}`
    }

    const nameOf = (n: Notif) => (n.actor_slug ? `@${n.actor_slug}` : n.actor_name || 'Um visitante')

    const textOf = (n: Notif): string => {
        const who = nameOf(n)
        const title = n.meta?.title ? `“${n.meta.title}”` : ''
        const snip = n.meta?.snippet ? `“${n.meta.snippet}”` : ''
        switch (n.kind) {
            case 'follow': return `${who} começou a seguir você`
            case 'invite_signup': return `${who} entrou no iUser pelo seu convite 🎉`
            case 'profile_view': return `${who} visitou seu perfil`
            case 'link_visit': return `${who} entrou por um link seu${n.meta?.path ? ` (${n.meta.path})` : ''}`
            case 'publication_like': return `${who} curtiu sua publicação ${title}`.trim()
            case 'service_like': return `${who} curtiu seu serviço ${title}`.trim()
            case 'product_like': return `${who} curtiu seu produto ${title}`.trim()
            case 'comment_like': return `${who} curtiu seu comentário ${snip}`.trim()
            case 'publication_comment': return `${who} comentou ${title ? `em ${title}` : 'na sua publicação'}: ${snip}`
            case 'profile_comment': return `${who} comentou no seu perfil: ${snip}`
            case 'comment_reply': return `${who} respondeu ao seu comentário: ${snip}`
            case 'service_application': return `${who} quer fazer o seu serviço ${title}`.trim()
            case 'service_selected': return `${who} escolheu você para o serviço ${title}`.trim()
            case 'service_completed': return `${who} marcou o serviço ${title} como feito — avalie como foi`.trim()
            case 'service_review': return `${who} avaliou você ${'⭐'.repeat(Math.max(1, Math.min(5, n.meta?.rating || 0)))}${n.meta?.snippet ? `: “${n.meta.snippet}”` : ''}`
            case 'ride_application': return `${who} quer fazer a sua corrida${n.meta?.price ? ` por R$ ${Number(n.meta.price).toFixed(2).replace('.', ',')}` : ''}`
            case 'ride_selected': return `${who} escolheu você para a corrida`
            case 'ride_review': return `${who} avaliou sua corrida ${'⭐'.repeat(Math.max(1, Math.min(5, n.meta?.rating || 0)))}${n.meta?.snippet ? `: “${n.meta.snippet}”` : ''}`
            case 'customer_review': return `${n.meta?.title ? `A loja ${n.meta.title}` : who} avaliou você ${'⭐'.repeat(Math.max(1, Math.min(5, n.meta?.rating || 0)))}${n.meta?.snippet ? `: “${n.meta.snippet}”` : ''}`
            case 'appointment_new': return n.meta?.flow === 'booking'
                ? `${who} agendou ${apptWhat(n)}${n.meta?.store ? ` em ${n.meta.store}` : ''}`
                : `${who} convidou você para ${apptWhat(n)}`
            case 'group_invite': return `${who} convidou você para o grupo ${title}`.trim()
            case 'appointment_confirmed': return `${who} confirmou ${apptWhat(n)}`
            case 'appointment_cancelled': return `${who} cancelou ${apptWhat(n)}`
            case 'appointment_changed': return `${who} mudou o horário de ${apptWhat(n)}`
            default: return n.meta?.text || who   // pedidos e entregas: o gatilho do banco já manda a frase pronta
        }
    }

    const hrefOf = (n: Notif): string | null => {
        if ((n.kind.startsWith('order_') || n.kind.startsWith('delivery_') || n.kind.startsWith('ride_offer_') || n.kind.startsWith('ride_wait_') || n.kind === 'store_reject_warning') && n.meta?.path) return n.meta.path
        if (n.meta?.owner_slug && n.meta?.slug && ['publication_like', 'service_like', 'product_like', 'publication_comment', 'comment_like', 'comment_reply'].includes(n.kind)) {
            return `/${n.meta.owner_slug}/${n.meta.slug}`
        }
        if (n.kind === 'link_visit' && n.meta?.path) return n.meta.path
        if (n.kind === 'group_invite') return '/conversas'
        // Quem pediu o serviço: abre direto o pedido (a tela "Contratar serviço" lê ?pedido=)
        const myRequest = n.ref_id ? `/solicitar-servico?pedido=${n.ref_id}` : '/solicitar-servico'
        if (n.kind === 'service_application') return myRequest
        if (n.kind === 'service_selected' || n.kind === 'service_completed') return '/procurar-servico?aba=inscrevi'
        if (n.kind === 'service_review') return n.meta?.role === 'owner' ? myRequest : '/procurar-servico?aba=inscrevi'
        if (n.kind === 'ride_application') return '/pedir-motorista'
        if (n.kind === 'ride_selected') return '/aceitar-corridas'
        if (n.kind === 'ride_review') return '/minhas-corridas'
        if (n.kind === 'customer_review') return '/pedidos'
        if (n.kind.startsWith('appointment_')) {
            // Quem é dono da loja abre direto a aba daquela loja: recebe o pedido de horário (booking/new) ou a resposta ao convite (invite/confirmed)
            const storeOwnerSide = (n.kind === 'appointment_new' && n.meta?.flow === 'booking') || (n.kind === 'appointment_confirmed' && n.meta?.flow === 'invite')
            return storeOwnerSide && n.meta?.store_id ? `/compromissos?tab=${n.meta.store_id}` : '/compromissos'
        }
        // Comentário (ou resposta/curtida de comentário) no MEU perfil: abre o meu perfil nos comentários, não o de quem comentou
        if (['profile_comment', 'comment_reply', 'comment_like'].includes(n.kind) && mySlug) return `/${mySlug}?aba=comentarios`
        if (n.actor_slug) return `/${n.actor_slug}`
        return null
    }

    const open = async (n: Notif) => {
        if (!n.read_at) {
            supabase.rpc('mark_notifications_read', { p_ids: [n.id] })
            setItems((prev) => (prev || []).map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)))
        }
        const href = hrefOf(n)
        if (href) router.push(href)
    }

    // 10 por vez, pra o cartão não ficar alto demais
    const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
    const safePage = Math.min(page, totalPages - 1)
    const pageRows = useMemo(() => visible.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE), [visible, safePage])

    // Agrupa por dia (só os da página atual)
    const groups = useMemo(() => {
        const out: { label: string; rows: Notif[] }[] = []
        for (const n of pageRows) {
            const label = dayLabel(n.created_at)
            const last = out[out.length - 1]
            if (last && last.label === label) last.rows.push(n)
            else out.push({ label, rows: [n] })
        }
        return out
    }, [pageRows])

    // Linha compacta: foto (ou o anônimo) com o selo do tipo, texto em até 2 linhas, hora e a bolinha de "novo"
    const renderRow = (n: Notif) => {
        const meta = KIND_ICON[n.kind] || { icon: Bell, color: colors.accent }
        const Icon = meta.icon
        const avatar = getAvatarUrl(supabase, n.actor_avatar)
        const clickable = !!hrefOf(n)
        return (
            <button
                key={n.id}
                onClick={() => open(n)}
                className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-left transition-colors ${clickable ? 'hover:bg-black/5' : 'cursor-default'}`}
                style={{ background: n.read_at ? 'transparent' : '#22c55e12' }}
            >
                <span className="relative flex-shrink-0">
                    {n.actor_id ? (
                        <PlanAvatarRing userId={n.actor_id} linkToProfile={false}>
                            {avatar ? (
                                <img src={avatar} alt="" className="w-9 h-9 rounded-full object-cover" />
                            ) : (
                                <span className="w-9 h-9 rounded-full flex items-center justify-center text-white text-sm font-black" style={{ background: GRADIENT }}>
                                    {(n.actor_slug || n.actor_name || '?').charAt(0).toUpperCase()}
                                </span>
                            )}
                        </PlanAvatarRing>
                    ) : (
                        <span className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: '#64748b26', color: '#64748b' }}><User size={17} /></span>
                    )}
                    <span className="absolute -bottom-1 -right-1 w-[18px] h-[18px] rounded-full flex items-center justify-center text-white" style={{ background: meta.color, border: `2px solid ${colors.surface}` }}>
                        <Icon size={10} />
                    </span>
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[13px] leading-snug break-words line-clamp-2" style={{ color: colors.textPrimary, fontWeight: n.read_at ? 500 : 800 }}>{textOf(n)}</span>
                </span>
                <span className="flex flex-col items-end gap-1 flex-shrink-0">
                    <span className="text-[10px] whitespace-nowrap" style={{ color: colors.textSecondary }}>{timeLabel(n.created_at).replace('há ', '')}</span>
                    {!n.read_at && <span className="w-2 h-2 rounded-full" style={{ background: '#22c55e' }} />}
                </span>
            </button>
        )
    }

    // As 5 mais recentes, visíveis mesmo com o cartão fechado
    const preview = useMemo(() => (items || []).slice(0, PREVIEW_COUNT), [items])

    return (
        <div data-keep-color>
        <DashboardSection
            storageKey="notificacoes-perfil"
            title="Notificações do perfil"
            collapsedContent={items !== null && preview.length > 0 ? (
                <>
                    {preview.map((n) => renderRow(n))}
                </>
            ) : undefined}
            collapsedSummary={unread > 0
                ? <span><b style={{ color: '#16a34a' }}>{unread}</b> {unread === 1 ? 'novidade' : 'novidades'} no seu perfil</span>
                : undefined}
        >
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {FILTERS.map((f) => (
                        <button
                            key={f.id}
                            onClick={() => { setFilter(f.id); setPage(0) }}
                            className="px-3.5 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all"
                            style={filter === f.id
                                ? { background: GRADIENT, color: '#fff', border: '1px solid transparent' }
                                : { background: 'transparent', color: colors.textPrimary, border: `1px solid ${colors.border}` }}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
                {unread > 0 && (
                    <button onClick={markAllRead} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black" style={{ color: colors.accent, border: `1px solid ${colors.accent}` }}>
                        <CheckCheck size={14} /> Marcar tudo como lido
                    </button>
                )}
            </div>

            {items === null ? (
                <div className="flex justify-center py-6"><Spinner size={22} color={colors.accent} /></div>
            ) : visible.length === 0 ? (
                <div className="py-8 flex flex-col items-center gap-2 text-center">
                    <span className="w-14 h-14 rounded-full flex items-center justify-center text-white" style={{ background: GRADIENT }}><Bell size={24} /></span>
                    <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Nada por aqui ainda</p>
                    <p className="text-xs max-w-xs" style={{ color: colors.textSecondary }}>
                        Quando alguém seguir, curtir, comentar ou visitar o seu perfil, você vê aqui na hora.
                    </p>
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {groups.map((g) => (
                        <div key={g.label} className="flex flex-col gap-0.5">
                            <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>{g.label}</p>
                            {g.rows.map((n) => renderRow(n))}
                        </div>
                    ))}
                    {totalPages > 1 && (
                        <div className="flex items-center justify-center gap-3 pt-1">
                            <button
                                onClick={() => setPage(Math.max(0, safePage - 1))}
                                disabled={safePage === 0}
                                aria-label="Página anterior"
                                className="w-9 h-9 rounded-full flex items-center justify-center text-white disabled:opacity-35 transition-transform active:scale-95"
                                style={{ background: GRADIENT }}
                            >
                                <ChevronLeft size={18} />
                            </button>
                            <span className="text-xs font-bold" style={{ color: colors.textPrimary }}>{safePage + 1} / {totalPages}</span>
                            <button
                                onClick={() => setPage(Math.min(totalPages - 1, safePage + 1))}
                                disabled={safePage >= totalPages - 1}
                                aria-label="Próxima página"
                                className="w-9 h-9 rounded-full flex items-center justify-center text-white disabled:opacity-35 transition-transform active:scale-95"
                                style={{ background: GRADIENT }}
                            >
                                <ChevronRight size={18} />
                            </button>
                        </div>
                    )}
                </div>
            )}
        </DashboardSection>
        </div>
    )
}
