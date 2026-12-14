// app/(main)/compromissos/CompromissosView.tsx
// Uma agenda (perfil ou loja) em /compromissos/<slug>. O dono do slug (perfil ou loja) é quem enxerga.
'use client'

import React, { useMemo, useState, useEffect, useCallback } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { hexToRgb } from '@/lib/color'
import {
    Search,
    X,
    ChevronLeft,
    ChevronRight,
    Clock3,
    Plus,
    Trash2,
    UserPlus,
    Settings,
    Users,
    Calendar,
    Store,
    Bell,
    UserCheck,
    ListChecks,
    CalendarClock,
    LayoutGrid,
    User,
    Lock,
    Home,
} from 'lucide-react'
import {
    useAppointments,
    useUpdateAppointmentStatus,
    useDeleteAppointment,
    type Appointment,
} from './dadosDoCompromisso'
import { supabase } from '@/lib/supabase/client'
import HorarioEDisponibilidade from './HorarioEDisponibilidade'
import AgendaHorarios from './AgendaHorarios'
import AgendaCard, { AgendaIconButton, AGENDA_DARK, AGENDA_GRID, AGENDA_GRID_SINGLE } from './AgendaCard'
import AnimatedBackgroundiUser from '@/components/AnimatedBackground'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import Header from '@/components/Header' // ajuste o caminho conforme necessário
import PlanAvatarRing from '@/components/PlanAvatarRing'
import { useProfilesById } from '@/hooks/useProfilesById'
import ShareAppointmentButton from '@/components/ShareAppointmentButton'
import AppointmentDepositPanel from '@/components/AppointmentDepositPanel'
import AppointmentReviewPanel from '@/components/appointments/AppointmentReviewPanel'
import ClientTrackRecord from '@/components/appointments/ClientTrackRecord'
import ServiceInvitationCard from '@/components/appointments/ServiceInvitationCard'
import { isServiceBooking } from '@/lib/appointmentReviews'
import { toast } from '@/lib/toast'
import AgendaDiaV3 from './AgendaDiaV3'
import ProfileAgendaToggle from './ProfileAgendaToggle'

type BgMode = 'animated' | 'black' | 'custom'

/* ===================================================
   Avatar adaptável
   =================================================== */
function AppointmentAvatar({ userId, ...props }: Parameters<typeof AppointmentAvatarBase>[0] & { userId?: string | null }) {
    return (
        <PlanAvatarRing userId={userId}>
            <AppointmentAvatarBase {...props} />
        </PlanAvatarRing>
    )
}

function AppointmentAvatarBase({
    url,
    name,
    type,
    size = 72,
    colors,
}: {
    url: string | null
    name: string
    type: 'store' | 'personal' | 'invite'
    size?: number
    colors: any
}) {
    const isValidImageUrl = (url: string | null): boolean => {
        if (!url) return false
        return url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/')
    }

    const gradient =
        type === 'store'
            ? `linear-gradient(135deg, ${colors.accent}, ${colors.accent}dd)`
            : type === 'invite'
                ? 'linear-gradient(135deg, #7c3aed, #a855f7)'
                : 'linear-gradient(135deg, #10b981, #34d399)'

    if (isValidImageUrl(url)) {
        return (
            <div
                style={{
                    position: 'relative',
                    width: size,
                    height: size,
                    borderRadius: '50%',
                    overflow: 'hidden',
                    flexShrink: 0,
                    boxShadow: colors.shadow,
                }}
            >
                <Image src={url!} alt={name} fill style={{ objectFit: 'cover' }} />
            </div>
        )
    }

    return (
        <div
            style={{
                width: size,
                height: size,
                borderRadius: '50%',
                background: gradient,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: '#fff',
                boxShadow: colors.shadow,
            }}
        >
            {type === 'store' ? (
                <Store size={size * 0.5} strokeWidth={1.5} />
            ) : type === 'invite' ? (
                <User size={size * 0.5} strokeWidth={1.5} />
            ) : (
                <Lock size={size * 0.5} strokeWidth={1.5} />
            )}
        </div>
    )
}

/* ===================================================
   Nome do remetente (convite)
   =================================================== */
function SenderName({ ownerSlug }: { ownerSlug: string }) {
    const [name, setName] = useState<string | null>(null)
    useEffect(() => {
        if (!ownerSlug) return
        supabase
            .from('profiles')
            .select('name')
            .eq('profileSlug', ownerSlug)
            .single()
            .then(({ data }) => {
                if (data) setName(data.name)
            })
    }, [ownerSlug])
    if (name) return <>{name}</>
    return <span style={{ opacity: 0.5 }}>@{ownerSlug}</span>
}

/* ===================================================
   Funções auxiliares
   =================================================== */
function formatTime(time: string) {
    if (!time) return ''
    return time.slice(0, 5)
}

function parseDate(dateStr: string): Date {
    const [y, m, d] = dateStr.split('-').map(Number)
    return new Date(y, m - 1, d)
}

function getTimeRemaining(dateStr: string, timeStr: string): string {
    const now = new Date()
    const targetDate = parseDate(dateStr)
    const [h, min] = timeStr.split(':').map(Number)
    targetDate.setHours(h, min, 0, 0)
    const diffMs = targetDate.getTime() - now.getTime()
    if (diffMs <= 0) return 'agora'
    const diffMin = Math.floor(diffMs / 60000)
    if (diffMin < 60) return `em ${diffMin}min`
    const diffH = Math.floor(diffMin / 60)
    if (diffH < 24) return `em ${diffH}h`
    const diffD = Math.floor(diffH / 24)
    if (diffD === 1) return 'amanhã'
    if (diffD < 7) return `em ${diffD} dias`
    return targetDate.toLocaleDateString('pt-BR')
}

function VisibilityBadge({ isPublic }: { isPublic: boolean }) {
    return (
        <span
            style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 10,
                backgroundColor: isPublic ? 'rgba(16,185,129,0.2)' : 'rgba(255,255,255,0.1)',
                color: isPublic ? '#10b981' : '#fff',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                whiteSpace: 'nowrap',
            }}
        >
            {isPublic ? 'Público' : 'Privado'}
        </span>
    )
}

/* ===================================================
   Página principal
   =================================================== */
export default function CompromissosView({ agendaSlug }: { agendaSlug: string }) {
    const router = useRouter()
    const hoje = new Date()
    const { colors } = useTheme()
    const { userId } = useProfile()

    // Movida para antes do uso

    const { appointments, loading, error, refetch } = useAppointments()
    // Foto/nome ATUAIS de todo mundo que aparece nos cards (a cópia salva no agendamento fica velha)
    const people = useProfilesById(appointments.flatMap((a) => [a.customer_id, a.owner_id, a.provider_profile_id]))
    const { updateStatus } = useUpdateAppointmentStatus()
    const { deleteAppointment } = useDeleteAppointment()

    const [selectedDate, setSelectedDate] = useState<Date>(hoje)
    const [calendarOpen, setCalendarOpen] = useState(false)
    const [calendarMonth, setCalendarMonth] = useState(hoje.getMonth())
    const [calendarYear, setCalendarYear] = useState(hoje.getFullYear())
    const [showPendentesModal, setShowPendentesModal] = useState(false)
    const [showPendingInNext, setShowPendingInNext] = useState(true)

    const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)
    // o selo do detalhe acompanha o banco (ex.: o dono marcou "serviço feito" e a lista foi recarregada)
    useEffect(() => {
        setSelectedAppointment((cur) => {
            if (!cur) return cur
            const fresh = appointments.find((x) => x.id === cur.id)
            return fresh && fresh.status !== cur.status ? fresh : cur
        })
    }, [appointments])
    const [detailModalOpen, setDetailModalOpen] = useState(false)
    const [inviteSlugDetail, setInviteSlugDetail] = useState('')
    const [searchedProfileDetail, setSearchedProfileDetail] = useState<any>(null)
    const [searchingDetail, setSearchingDetail] = useState(false)
    const [allowGuestInvites, setAllowGuestInvites] = useState(false)
    const [participants, setParticipants] = useState<any[]>([])

    const [acceptedSearch, setAcceptedSearch] = useState('')

    const [userAvatarUrl, setUserAvatarUrl] = useState<string | null>(null)
    const [userProfileSlug, setUserProfileSlug] = useState<string | null>(null)

    const [myStores, setMyStores] = useState<any[]>([])
    const [profileLoaded, setProfileLoaded] = useState(false)
    const [storesLoaded, setStoresLoaded] = useState(false)
    const [activeTab, setActiveTab] = useState<string>('pessoal')
    const [profileAgendaOn, setProfileAgendaOn] = useState(false)

    const [showSettingsModal, setShowSettingsModal] = useState(false)
    const [horariosKey, setHorariosKey] = useState(0)

    // Cada aba do cabeçalho é uma SEÇÃO desta agenda (convites/pendentes, próximos, hoje, aceitos/confirmados, horários)
    type SectionId = 'convites' | 'pendentes' | 'hoje' | 'aceitos' | 'horarios'
    const [section, setSection] = useState<SectionId | null>(null)
    const [acceptedFilter, setAcceptedFilter] = useState<'todos' | 'proximos' | 'passados'>('todos')
    const [pastLimit, setPastLimit] = useState(6)


    // Estados do fundo dinâmico
    const [bgMode, setBgMode] = useState<BgMode>('black')
    const [customBgUrl, setCustomBgUrl] = useState<string | null>(null)

    // A agenda aberta vem da URL: /compromissos/<slug do perfil> ou /compromissos/<slug da loja>.
    // No perfil, ?aba=clientes abre direto "Quem agendou comigo".
    const [agendaMissing, setAgendaMissing] = useState(false)
    useEffect(() => {
        if (!profileLoaded || !storesLoaded) return
        if (userProfileSlug && agendaSlug === userProfileSlug) {
            const aba = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('aba') : null
            setActiveTab(aba === 'clientes' ? 'agenda-perfil' : 'pessoal')
            setAgendaMissing(false)
            return
        }
        const store = myStores.find((st) => st.storeSlug === agendaSlug)
        if (store) {
            setActiveTab(store.id)
            setAgendaMissing(false)
            return
        }
        setAgendaMissing(true)
    }, [agendaSlug, profileLoaded, storesLoaded, userProfileSlug, myStores])

    useEffect(() => {
        if (!userId) return
        supabase
            .from('profiles')
            .select('avatar_url, profileSlug, background_mode, background_image_url, allow_scheduling')
            .eq('id', userId)
            .single()
            .then(({ data }) => {
                if (data) {
                    if (data.avatar_url) setUserAvatarUrl(data.avatar_url)
                    if (data.profileSlug) setUserProfileSlug(data.profileSlug)
                    setProfileAgendaOn(data.allow_scheduling === true)
                    if (data.background_mode) setBgMode(data.background_mode)
                    if (data.background_image_url) setCustomBgUrl(data.background_image_url)
                }
                setProfileLoaded(true)
            })
        supabase
            .from('stores')
            .select('id, name, storeSlug, logo_url')
            .eq('owner_id', userId)
            .neq('name', 'Meus compromissos')
            .then(({ data }) => {
                if (data) setMyStores(data)
                setStoresLoaded(true)
            })
    }, [userId])

    function formatDate(date: Date) {
        const year = date.getFullYear()
        const month = String(date.getMonth() + 1).padStart(2, '0')
        const day = String(date.getDate()).padStart(2, '0')
        return `${year}-${month}-${day}`
    }

    // Agendamento feito por outra pessoa na agenda de perfil de quem está logado:
    // sem loja, direção 'outgoing' e cliente diferente do prestador.
    // Agendamento de loja entra aqui só se quem atende marcou "mostrar na minha agenda pessoal" (show_on_profile_agenda).
    // Compromisso pessoal de quem atende (sem loja) continua só 'outgoing'; de loja, vale a escolha do dono (qualquer direção).
    const isProfileBooking = (a: Appointment) =>
        (a.store_id ? !!a.show_on_profile_agenda : a.direction === 'outgoing') && a.provider_profile_id === userId && a.customer_id !== userId

    const filteredAppointments = useMemo(() => {
        if (!userId) return []
        if (activeTab === 'pessoal') {
            return appointments.filter((a) => a.customer_id === userId)
        }
        if (activeTab === 'agenda-perfil') {
            // Agendamentos que outras pessoas fizeram na MINHA agenda de perfil.
            return appointments.filter((a) => isProfileBooking(a))
        }
        return appointments.filter((a) => String(a.store_id) === String(activeTab))
    }, [appointments, userId, activeTab])

    function countEventsOnDate(dateStr: string) {
        return filteredAppointments.filter((a) => a.date === dateStr).length
    }

    const selectedDateStr = formatDate(selectedDate)
    const eventosDoDia = useMemo(() => {
        return filteredAppointments.filter((a) => a.date === selectedDateStr)
    }, [filteredAppointments, selectedDateStr])

    const convitesRecebidos = useMemo(() => {
        if (activeTab !== 'pessoal') return []
        return filteredAppointments.filter(
            (a) => a.direction === 'incoming' && a.status === 'pending'
        )
    }, [filteredAppointments, activeTab])

    const pendentesEnviados = useMemo(() => {
        if (activeTab !== 'pessoal') return []
        return appointments.filter(
            (a) =>
                a.owner_id === userId &&
                a.direction === 'incoming' &&
                a.status === 'pending'
        )
    }, [appointments, userId, activeTab])

    const aceitos = useMemo(() => {
        if (activeTab !== 'pessoal') return []
        return filteredAppointments.filter(
            (a) => a.direction === 'incoming' && a.status === 'confirmed'
        )
    }, [filteredAppointments, activeTab])

    const pendentesLoja = useMemo(() => {
        if (activeTab === 'pessoal') return []
        return filteredAppointments.filter((a) => a.status === 'pending')
    }, [filteredAppointments, activeTab])

    const confirmadosLoja = useMemo(() => {
        if (activeTab === 'pessoal') return []
        return filteredAppointments.filter((a) => a.status === 'confirmed')
    }, [filteredAppointments, activeTab])

    const proximosCompromissos = useMemo(() => {
        const now = new Date()
        const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate())
        const futuros = filteredAppointments.filter((a: Appointment) => {
            const appointmentDate = parseDate(a.date)
            if (appointmentDate < todayDate) return false
            if (appointmentDate.getTime() === todayDate.getTime()) {
                const [h, m] = a.time.split(':').map(Number)
                const appointmentDateTime = new Date(
                    appointmentDate.getFullYear(),
                    appointmentDate.getMonth(),
                    appointmentDate.getDate(),
                    h, m, 0, 0
                )
                if (appointmentDateTime < now) return false
            }
            if (!showPendingInNext && a.status === 'pending') return false
            return true
        })
        futuros.sort((a: Appointment, b: Appointment) => {
            const da = parseDate(a.date)
            const [aH, aM] = a.time.split(':').map(Number)
            da.setHours(aH, aM, 0, 0)
            const db = parseDate(b.date)
            const [bH, bM] = b.time.split(':').map(Number)
            db.setHours(bH, bM, 0, 0)
            return da.getTime() - db.getTime()
        })
        return futuros
    }, [filteredAppointments, showPendingInNext])

    const diasSemana = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
    const diasHorizontais = useMemo(() => {
        const base = new Date(selectedDate)
        const start = new Date(base)
        start.setDate(base.getDate() - base.getDay())
        return Array.from({ length: 7 }).map((_, index) => {
            const date = new Date(start)
            date.setDate(start.getDate() + index)
            const dateStr = formatDate(date)
            const count = countEventsOnDate(dateStr)
            return { date, dia: diasSemana[date.getDay()], numero: date.getDate(), count }
        })
    }, [selectedDate, filteredAppointments])

    const meses = [
        'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
        'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
    ]

    const diasDoMes = new Date(calendarYear, calendarMonth + 1, 0).getDate()
    const primeiroDia = new Date(calendarYear, calendarMonth, 1).getDay()
    const eventosDoMes = useMemo(() => {
        return filteredAppointments.filter((a: Appointment) => {
            const [ano, mes] = a.date.split('-').map(Number)
            return ano === calendarYear && mes === calendarMonth + 1
        })
    }, [filteredAppointments, calendarYear, calendarMonth])

    const listaAceitos = activeTab === 'pessoal' ? aceitos : confirmadosLoja

    const aceitarCompromisso = useCallback(async (appointmentId: string) => {
        const success = await updateStatus(appointmentId, 'confirmed')
        if (success) refetch()
    }, [updateStatus, refetch])

    const recusarCompromisso = useCallback(async (appointmentId: string) => {
        const success = await updateStatus(appointmentId, 'cancelled')
        if (success) refetch()
    }, [updateStatus, refetch])

    const handleDelete = useCallback(async (appointmentId: string) => {
        if (!confirm('Deseja realmente excluir este compromisso?')) return
        const success = await deleteAppointment(appointmentId)
        if (success) refetch()
    }, [deleteAppointment, refetch])

    // Compartilhar este agendamento: público = qualquer um abre o link; privado = só quem participa (logado)
    const shareBtn = (a: Appointment, size = 30) => (
        <ShareAppointmentButton
            appointmentId={a.id}
            isPublic={a.is_public}
            title={a.service_name}
            dateLabel={`${a.date.split('-').reverse().join('/')} às ${formatTime(a.time)}`}
            size={size}
        />
    )

    // Só quem é o cliente ou o dono do compromisso pode excluir (é a regra do banco); aí o botão aparece.
    const canDelete = (a: Appointment) => !!userId && (a.customer_id === userId || a.owner_id === userId)
    const trashBtn = (a: Appointment, size = 30) => canDelete(a) ? (
        <button
            title="Excluir compromisso"
            aria-label="Excluir compromisso"
            onClick={(e) => { e.stopPropagation(); handleDelete(a.id) }}
            style={{ width: size, height: size, borderRadius: '50%', background: 'rgba(239,68,68,0.15)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
        >
            <Trash2 size={Math.round(size * 0.5)} color="#ef4444" />
        </button>
    ) : null

    // Cartão compacto (mesmo desenho dos atalhos dos dashboards). Tudo já aparece aberto, sem "expandir".
    const renderCard = (
        a: Appointment,
        o: { accept?: boolean; highlight?: string; subtitle?: React.ReactNode; dark?: boolean } = {},
    ) => {
        const type = getAvatarType(a)
        const isToday = a.date === formatDate(new Date())
        const dateLabel = isToday ? 'Hoje' : parseDate(a.date).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
        const when = new Date(`${a.date}T${a.time}`)
        const answerable = !!o.accept && a.status === 'pending'
        const personInvite = isPersonInvite(a, type)
        const subtitle = o.subtitle ?? (
            type === 'store' ? <><Store size={11} /> {a.store_name}</>
                : type === 'invite' ? (activeTab !== 'pessoal' ? <><User size={11} /> {personName(a)}</> : <><Users size={11} /> {inviteLine(a)}</>)
                    : <><Lock size={11} /> Compromisso pessoal</>
        )
        return (
            <AgendaCard
                key={a.id}
                palette={o.dark ? { ...AGENDA_DARK, accent: colors.accent } : colors}
                avatar={
                    <AppointmentAvatar
                        userId={getAvatarOwnerId(a, type)}
                        url={getAvatarUrl(a, type)}
                        name={type === 'store' ? a.store_name || 'Loja' : type === 'invite' ? 'Convite' : 'Pessoal'}
                        type={type}
                        size={44}
                        colors={colors}
                    />
                }
                dateLabel={dateLabel}
                status={a.status}
                statusLabel={personInvite && a.status === 'confirmed' ? 'Aceito' : undefined}
                isPast={!isNaN(when.getTime()) && when.getTime() < Date.now()}
                title={cardTitle(a, type)}
                durationMin={a.duration_minutes}
                subtitle={subtitle}
                isPublic={personInvite ? undefined : a.is_public}
                time={formatTime(a.time)}
                badge={o.highlight ?? (a.deposit_status === 'awaiting' ? (a.owner_id === userId ? 'Aguardando entrada' : 'Pagar entrada') : a.deposit_status === 'reported' ? (a.owner_id === userId ? 'Conferir Pix' : 'Entrada informada') : (answerable ? 'Novo' : undefined))}
                highlight={!!o.highlight}
                onClick={() => openDetailModal(a)}
                actions={
                    <>
                        {shareBtn(a, 26)}
                        {answerable ? (
                            <>
                                <AgendaIconButton kind="accept" onClick={() => aceitarCompromisso(a.id)} />
                                <AgendaIconButton kind="decline" onClick={() => recusarCompromisso(a.id)} />
                            </>
                        ) : trashBtn(a, 26)}
                    </>
                }
            />
        )
    }

    const openDetailModal = async (appointment: Appointment) => {
        setSelectedAppointment(appointment)
        setAllowGuestInvites(false)
        setInviteSlugDetail('')
        setSearchedProfileDetail(null)
        setDetailModalOpen(true)

        if (userId) {
            let query = supabase
                .from('appointments')
                .select('customer_id, customer_slug, status, direction, is_public')
                .eq('date', appointment.date)
                .eq('time', appointment.time)
            if (appointment.store_id) {
                query = query.eq('store_id', appointment.store_id)
            } else {
                query = query.eq('provider_profile_id', appointment.provider_profile_id ?? null)
            }
            const { data } = await query
            if (data) {
                const enriched = await Promise.all(
                    data.map(async (p) => {
                        const { data: profile } = await supabase
                            .from('profiles')
                            .select('name, profileSlug, avatar_url')
                            .eq('profileSlug', p.customer_slug)
                            .maybeSingle()
                        return { ...p, profile }
                    })
                )
                setParticipants(enriched)
            }
        }
    }

    const searchProfileForDetail = async () => {
        if (!inviteSlugDetail.trim()) return
        setSearchingDetail(true)
        setSearchedProfileDetail(null)
        const { data, error } = await supabase
            .from('profiles')
            .select('id, name, profileSlug, avatar_url')
            .eq('profileSlug', inviteSlugDetail.trim())
            .maybeSingle()
        if (error || !data) toast.error('Perfil não encontrado.')
        else setSearchedProfileDetail(data)
        setSearchingDetail(false)
    }

    const addInviteToAppointment = async () => {
        if (!selectedAppointment || !searchedProfileDetail || !userId) return
        const convite = {
            store_id: selectedAppointment.store_id,
            store_slug: selectedAppointment.store_slug,
            store_name: selectedAppointment.store_name,
            store_logo_url: selectedAppointment.store_logo_url,
            customer_id: searchedProfileDetail.id,
            customer_slug: searchedProfileDetail.profileSlug,
            customer_avatar_url: searchedProfileDetail.avatar_url || '',
            owner_id: userId,
            owner_slug: selectedAppointment.owner_slug,
            provider_profile_id: selectedAppointment.provider_profile_id ?? null,
            date: selectedAppointment.date,
            time: selectedAppointment.time,
            service_name: selectedAppointment.service_name,
            service_type: 'service',
            people_count: 1,
            status: 'pending',
            direction: 'incoming',
        }
        const { error } = await supabase.from('appointments').insert(convite)
        if (error) toast.error(`Erro ao convidar: ${error.message}`)
        else {
            toast.success(`Convite enviado para ${searchedProfileDetail.name}!`)
            setSearchedProfileDetail(null)
            setInviteSlugDetail('')
            refetch()
            openDetailModal(selectedAppointment)
        }
    }

    const getPublicUrl = (path: string | null | undefined, bucket: 'store-logos' | 'avatars'): string | null => {
        if (!path) return null
        if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('/')) return path
        const { data } = supabase.storage.from(bucket).getPublicUrl(path)
        return data?.publicUrl || null
    }

    const hasProfileBookings = appointments.some((a) => isProfileBooking(a))
    const showProfileAgendaToggle = profileAgendaOn || hasProfileBookings

    const isClientSide = activeTab !== 'pessoal' // loja ou "quem agendou comigo": pendentes/confirmados
    const activeStore = activeTab !== 'pessoal' && activeTab !== 'agenda-perfil' ? myStores.find((st) => st.id === activeTab) : null
    // agenda de LOJA dentro da casca da 3.0: um dia por vez, em linha do tempo
    const storeV3 = !!activeStore
    const todayStr = formatDate(new Date())
    const isSelectedToday = selectedDateStr === todayStr

    // A URL guarda a aba de perfil (?aba=clientes) e a seção (?secao=aceitos)
    const agendaUrl = (opts: { aba?: string | null; secao?: string | null }) => {
        const q = new URLSearchParams()
        if (opts.aba) q.set('aba', opts.aba)
        if (opts.secao) q.set('secao', opts.secao)
        const qs = q.toString()
        return `/compromissos/${agendaSlug}${qs ? `?${qs}` : ''}`
    }
    const selectSection = (id: SectionId) => {
        setSection(id)
        router.replace(agendaUrl({ aba: activeTab === 'agenda-perfil' ? 'clientes' : null, secao: id }), { scroll: false })
    }

    // Convites (perfil) e Pendentes (loja/clientes) são a mesma aba de "o que espera sua resposta": só existe
    // enquanto há algo pra responder; sem nada, a agenda abre em Hoje.
    const waitingCount = isClientSide ? pendentesLoja.length : convitesRecebidos.length
    const waitingId: SectionId = isClientSide ? 'pendentes' : 'convites'
    const effectiveSection: SectionId | null = section === null
        ? null
        : (section === 'convites' || section === 'pendentes')
            ? (waitingCount > 0 ? waitingId : 'hoje')
            : section

    // Abre direto na seção do link (?secao=) ou, se não tiver, em Convites/Pendentes quando há algo esperando resposta
    // e em Hoje quando não há.
    useEffect(() => {
        if (section !== null || loading || !profileLoaded || !storesLoaded || agendaMissing) return
        const fromUrl = new URLSearchParams(window.location.search).get('secao')
        if (fromUrl === 'proximos') { setSection('hoje'); return } // links antigos: os próximos agora vivem em Hoje
        if (fromUrl && ['convites', 'pendentes', 'hoje', 'aceitos', 'horarios'].includes(fromUrl)) {
            setSection(fromUrl as SectionId)
            return
        }
        setSection(waitingCount > 0 ? waitingId : 'hoje')
    }, [section, loading, profileLoaded, storesLoaded, agendaMissing, waitingCount, waitingId])

    // Próximos = o que vem depois; o dia que já aparece na agenda do dia não repete
    const proximosDepois = proximosCompromissos.filter((a) => a.date !== selectedDateStr)

    const sectionTabs: { id: SectionId; label: string; icon: any; count: number; attention?: boolean }[] = [
        ...(waitingCount > 0
            ? [{ id: waitingId, label: isClientSide ? 'Pendentes' : 'Convites', icon: Bell, count: waitingCount, attention: true }]
            : []),
        { id: 'hoje', label: storeV3 ? 'Agenda' : 'Hoje', icon: Clock3, count: filteredAppointments.filter((a) => a.date === todayStr).length },
        { id: 'aceitos', label: isClientSide ? 'Confirmados' : 'Aceitos', icon: UserCheck, count: listaAceitos.length },
        { id: 'horarios', label: 'Horários', icon: CalendarClock, count: 0 },
    ]


    // Quem aparece no card: nas agendas de loja e de clientes, o CLIENTE; em "Meus compromissos", a outra pessoa
    // (quem me convidou / quem eu convidei) — ou nenhuma, se for compromisso só meu ou numa loja (aí vai o logo).
    const personIdOf = (a: Appointment): string | null => {
        if (activeTab !== 'pessoal') return a.customer_id || null
        if (a.store_id) return null
        if (a.owner_id && a.owner_id !== userId) return a.owner_id
        if (a.provider_profile_id && a.provider_profile_id !== userId) return a.provider_profile_id
        return null
    }

    const getAvatarType = (appointment: Appointment): 'store' | 'personal' | 'invite' => {
        if (activeTab !== 'pessoal') return 'invite'
        if (appointment.store_id) return 'store'
        return personIdOf(appointment) ? 'invite' : 'personal'
    }

    const getAvatarUrl = (appointment: Appointment, type: 'store' | 'personal' | 'invite'): string | null => {
        if (type === 'store') return getPublicUrl(appointment.store_logo_url, 'store-logos')
        if (type === 'invite') {
            const id = personIdOf(appointment)
            return (id && people.get(id)?.avatarUrl) || null
        }
        return getPublicUrl(userAvatarUrl, 'avatars')
    }

    // Convite entre duas pessoas (sem loja/prestador): o card diz "Você e Fulano" em vez de só "Convite".
    const isPersonInvite = (a: Appointment, type: 'store' | 'personal' | 'invite') =>
        type === 'invite' && !a.store_id && activeTab === 'pessoal'
    // Nome da pessoa do card (atual); cai pro @ se o perfil ainda não carregou
    const personName = (a: Appointment) => {
        const id = personIdOf(a)
        const info = id ? people.get(id) : null
        return info?.name || (id === a.customer_id ? a.customer_slug : a.owner_slug) || ''
    }
    const inviteReason = (a: Appointment) => {
        const t = (a.service_name || '').trim()
        return ['', 'convite', 'compromisso'].includes(t.toLowerCase()) ? null : t
    }
    const cardTitle = (a: Appointment, type: 'store' | 'personal' | 'invite'): React.ReactNode =>
        isPersonInvite(a, type) ? <>Você e {(personName(a) || '').trim().split(' ')[0] || 'convidado'}</> : a.service_name
    const inviteLine = (a: Appointment) => {
        const reason = inviteReason(a)
        return reason ? `Motivo: ${reason}` : 'Encontro marcado entre vocês dois'
    }

    // Quem aparece na foto: a outra pessoa (convite), você (pessoal) ou ninguém (loja) — pra borda do avatar.
    const getAvatarOwnerId = (appointment: Appointment, type: 'store' | 'personal' | 'invite'): string | null => {
        if (type === 'store') return null
        if (type === 'invite') return personIdOf(appointment)
        return userId || null
    }

    // Estilos do tema
    const cardStyle = {
        background: `rgba(${hexToRgb(colors.surface).r}, ${hexToRgb(colors.surface).g}, ${hexToRgb(colors.surface).b}, 0.6)`,
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: `1px solid ${colors.border}`,
        boxShadow: colors.shadow,
        borderRadius: 24,
    }

    return (
        <main style={{ minHeight: '100vh', background: colors.background, paddingBottom: 120, position: 'relative' }}>
            <AnimatedBackgroundiUser bgMode={bgMode} customBgUrl={customBgUrl} />
            {loading || !profileLoaded || !storesLoaded ? (
                <div className="min-h-screen flex items-center justify-center relative z-10">
                    <p style={{ color: colors.textSecondary }}>Carregando agenda...</p>
                </div>
            ) : error ? (
                <div className="min-h-screen flex items-center justify-center flex-col gap-4 relative z-10">
                    <p className="text-red-400">Erro ao carregar: {error}</p>
                    <button onClick={refetch} className="text-purple-400 underline">Tentar novamente</button>
                </div>
            ) : agendaMissing ? (
                <div className="min-h-screen flex items-center justify-center flex-col gap-4 relative z-10 px-6 text-center">
                    <Calendar size={40} color={colors.textSecondary} />
                    <p style={{ color: colors.textPrimary, fontWeight: 800, fontSize: 20 }}>Agenda não encontrada</p>
                    <p style={{ color: colors.textSecondary, maxWidth: 360 }}>
                        Só o dono do perfil ou da loja enxerga <b>/compromissos/{agendaSlug}</b>. Você pode abrir a sua própria agenda.
                    </p>
                    <button
                        onClick={() => router.push(userProfileSlug ? `/compromissos/${userProfileSlug}` : '/')}
                        style={{ background: colors.accent, color: colors.accentText, border: 'none', borderRadius: 16, padding: '12px 24px', fontWeight: 800, cursor: 'pointer' }}
                    >
                        Ir para a minha agenda
                    </button>
                </div>
            ) : (
                <div className="relative z-10">
                    <Header
                        title={activeStore ? `Compromissos · ${activeStore.name}` : 'Compromissos'}
                        showBack={true}
                        onBack={() => router.back()}
                        tabs={sectionTabs.map((t) => ({
                            id: t.id,
                            label: t.label,
                            icon: t.icon,
                            onClick: () => selectSection(t.id),
                            isActive: effectiveSection === t.id,
                            badge: t.count > 0 ? { count: t.count, color: t.attention ? '#f97316' : '#64748b' } : null,
                        }))}
                        showSearch={false}
                    />

                    <div style={{ padding: '20px 20px 0', display: 'flex', flexDirection: 'column', gap: 28 }}>
                        {/* PERFIL: alterna entre os meus compromissos e quem agendou comigo (agenda de prestador) */}
                        {showProfileAgendaToggle && (activeTab === 'pessoal' || activeTab === 'agenda-perfil') && (
                            <div style={{ display: 'flex', gap: 6, padding: 4, borderRadius: 18, background: `${colors.border}40` }}>
                                {([
                                    { id: 'pessoal', label: 'Meus compromissos' },
                                    { id: 'agenda-perfil', label: 'Quem agendou comigo' },
                                ] as const).map((opt) => (
                                    <button
                                        key={opt.id}
                                        onClick={() => {
                                            setActiveTab(opt.id)
                                            router.replace(agendaUrl({ aba: opt.id === 'agenda-perfil' ? 'clientes' : null, secao: section }), { scroll: false })
                                        }}
                                        style={{
                                            flex: 1, border: 'none', borderRadius: 14, padding: '10px 12px', cursor: 'pointer', fontWeight: 800, fontSize: 14,
                                            background: activeTab === opt.id ? colors.accent : 'transparent',
                                            color: activeTab === opt.id ? colors.accentText : colors.textSecondary,
                                        }}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* HORÁRIOS E DISPONIBILIDADE desta agenda (perfil ou loja) */}
                        {effectiveSection === 'horarios' && userId && (() => {
                            const store = activeTab !== 'pessoal' && activeTab !== 'agenda-perfil' ? myStores.find((st) => st.id === activeTab) : null
                            if (activeTab !== 'pessoal' && activeTab !== 'agenda-perfil' && !store) return null
                            return (
                                <AgendaHorarios
                                    scope={store ? { kind: 'store', id: store.id, name: store.name } : { kind: 'profile', id: userId }}
                                    colors={colors}
                                    refreshKey={horariosKey}
                                    onEdit={() => setShowSettingsModal(true)}
                                />
                            )
                        })()}

                        {/* CONVITES (apenas na agenda do perfil) */}
                        {activeTab === 'pessoal' && effectiveSection === 'convites' && (
                            <section>
                                <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, color: colors.textPrimary }}>
                                    <Bell size={22} color={colors.accent} /> Convites
                                </h2>
                                {convitesRecebidos.length === 0 ? (
                                    <div style={{ ...cardStyle, padding: 20, color: colors.textSecondary }}>Nenhum convite pendente.</div>
                                ) : (
                                    <div style={AGENDA_GRID}>
                                        {convitesRecebidos.map((convite) => renderCard(convite, {
                                            accept: true,
                                            subtitle: <><User size={11} /> <SenderName ownerSlug={convite.owner_slug} /> convidou você</>,
                                        }))}
                                    </div>
                                )}
                            </section>
                        )}

                        {/* HOJE: faixa da semana, calendário e a agenda do dia */}
                        {effectiveSection === 'hoje' && (
                        <>
                        <section>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                <h2 style={{ fontWeight: 700, fontSize: 20, display: 'flex', alignItems: 'center', gap: 6, color: colors.textPrimary }}>
                                    <LayoutGrid size={20} color={colors.accent} /> {meses[selectedDate.getMonth()]} {selectedDate.getFullYear()}
                                </h2>
                                <button onClick={() => setCalendarOpen(true)} style={{
                                    background: colors.accent,
                                    color: colors.accentText,
                                    border: 'none',
                                    borderRadius: 14,
                                    padding: '10px 16px',
                                    cursor: 'pointer',
                                    fontWeight: 600,
                                    fontSize: 14,
                                    boxShadow: `0 4px 15px ${colors.accent}40`,
                                }}>
                                    Ver calendário
                                </button>
                            </div>
                            <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
                                {diasHorizontais.map((item) => {
                                    const ativo = item.date.toDateString() === selectedDate.toDateString()
                                    return (
                                        <button key={item.numero} onClick={() => setSelectedDate(item.date)} style={{
                                            minWidth: 72, border: 'none',
                                            background: ativo ? colors.accent : `rgba(${hexToRgb(colors.surface).r}, ${hexToRgb(colors.surface).g}, ${hexToRgb(colors.surface).b}, 0.6)`,
                                            color: ativo ? colors.accentText : colors.textPrimary,
                                            borderRadius: 20, padding: 14,
                                            boxShadow: ativo ? `0 8px 20px ${colors.accent}40` : colors.shadow,
                                            cursor: 'pointer', position: 'relative', transition: 'all 0.2s',
                                            backdropFilter: 'blur(10px)',
                                        }}>
                                            <p style={{ fontSize: 12, fontWeight: 600 }}>{formatDate(item.date) === todayStr ? 'HOJE' : item.dia}</p>
                                            <h3 style={{ fontSize: 22, fontWeight: 800 }}>{item.numero}</h3>
                                            {item.count > 0 && <div style={{ position: 'absolute', top: 6, right: 6, background: colors.accent, color: colors.accentText, width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, boxShadow: `0 2px 6px ${colors.accent}80` }}>{item.count}</div>}
                                        </button>
                                    )
                                })}
                            </div>
                        </section>

                        {/* CALENDÁRIO POPUP */}
                        {calendarOpen && (
                            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 999, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
                                <div style={{ width: '100%', maxWidth: 500, background: colors.background, borderRadius: 28, padding: 24, maxHeight: '85vh', overflowY: 'auto', color: colors.textPrimary, backdropFilter: 'blur(20px)', border: `1px solid ${colors.border}` }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                                        <h2 style={{ fontSize: 22, fontWeight: 800 }}>Calendário</h2>
                                        <button onClick={() => setCalendarOpen(false)} style={{ border: 'none', background: 'rgba(255,255,255,0.1)', width: 38, height: 38, borderRadius: '50%', cursor: 'pointer', color: colors.textPrimary }}>✕</button>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                                        <button onClick={() => { if (calendarYear > 2026) setCalendarYear((prev) => prev - 1) }} style={{ background: 'transparent', border: 'none', color: colors.textPrimary, cursor: 'pointer' }}>«</button>
                                        <button onClick={() => { if (calendarMonth === 0) { setCalendarMonth(11); setCalendarYear((prev) => prev - 1) } else setCalendarMonth((prev) => prev - 1) }} style={{ background: 'transparent', border: 'none', color: colors.textPrimary, cursor: 'pointer' }}><ChevronLeft /></button>
                                        <strong>{meses[calendarMonth]} {calendarYear}</strong>
                                        <button onClick={() => { if (calendarMonth === 11) { setCalendarMonth(0); setCalendarYear((prev) => prev + 1) } else setCalendarMonth((prev) => prev + 1) }} style={{ background: 'transparent', border: 'none', color: colors.textPrimary, cursor: 'pointer' }}><ChevronRight /></button>
                                        <button onClick={() => { if (calendarYear < 2028) setCalendarYear((prev) => prev + 1) }} style={{ background: 'transparent', border: 'none', color: colors.textPrimary, cursor: 'pointer' }}>»</button>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 8, marginBottom: 12 }}>
                                        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((dia, idx) => (
                                            <div key={`${dia}-${idx}`} style={{ textAlign: 'center', fontWeight: 700 }}>{dia}</div>
                                        ))}
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 8 }}>
                                        {Array.from({ length: primeiroDia }).map((_, index) => <div key={`empty-${index}`} />)}
                                        {Array.from({ length: diasDoMes }).map((_, index) => {
                                            const dia = index + 1
                                            const date = new Date(calendarYear, calendarMonth, dia)
                                            const dateStr = formatDate(date)
                                            const count = countEventsOnDate(dateStr)
                                            const ativo = date.toDateString() === selectedDate.toDateString()
                                            return (
                                                <button
                                                    key={`day-${dia}`}
                                                    onClick={() => { setSelectedDate(date); setCalendarOpen(false) }}
                                                    style={{
                                                        height: 42,
                                                        border: 'none',
                                                        borderRadius: 12,
                                                        background: ativo ? colors.accent : 'rgba(255,255,255,0.1)',
                                                        color: colors.textPrimary,
                                                        cursor: 'pointer',
                                                        position: 'relative',
                                                    }}
                                                >
                                                    {dia}
                                                    {count > 0 && (
                                                        <div style={{ position: 'absolute', top: -4, right: -4, background: colors.accent, color: colors.accentText, width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, boxShadow: `0 2px 6px ${colors.accent}80` }}>
                                                            {count}
                                                        </div>
                                                    )}
                                                </button>
                                            )
                                        })}
                                    </div>
                                    <div style={{ marginTop: 24 }}>
                                        <h3 style={{ fontWeight: 700, fontSize: 18, marginBottom: 12, color: colors.textPrimary }}>Agendamentos de {meses[calendarMonth]} {calendarYear}</h3>
                                        {eventosDoMes.length === 0 ? <p style={{ color: colors.textSecondary, textAlign: 'center' }}>Nenhum agendamento neste mês</p> : <div style={AGENDA_GRID_SINGLE}>{eventosDoMes.map((evento) => renderCard(evento))}</div>}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* AGENDA DO DIA — na loja da 3.0, a LINHA DO TEMPO de um dia (desenho do laboratório) */}
                        {storeV3 && activeStore ? (
                            <>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <button onClick={() => router.push(`/editar-loja/${encodeURIComponent(activeStore.storeSlug)}?secao=regras`)} style={{ flex: 1, height: 40, borderRadius: 999, border: `1px solid ${colors.border}`, background: 'transparent', color: colors.textPrimary, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>⚙ Regras da agenda</button>
                                <button onClick={() => selectSection('horarios')} style={{ flex: 1, height: 40, borderRadius: 999, border: `1px solid ${colors.border}`, background: 'transparent', color: colors.textPrimary, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>Horários</button>
                            </div>
                            <AgendaDiaV3 storeId={activeStore.id} date={selectedDate} appts={eventosDoDia} renderCard={(a) => renderCard(a, { accept: true })} onNovo={() => router.push('/compromissos/agendar')} />
                            </>
                        ) : (
                        <>
                        <section>
                            <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 12, color: colors.textPrimary, display: 'flex', alignItems: 'center', gap: 6 }}>
                                <Clock3 size={22} color={colors.accent} /> {isSelectedToday ? 'Hoje' : selectedDate.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}{isSelectedToday ? ` • ${selectedDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })}` : ''}
                            </h2>
                            {eventosDoDia.length === 0 ? (
                                <div style={{ ...cardStyle, padding: 24, textAlign: 'center', color: colors.textSecondary }}>{isSelectedToday ? 'Nada marcado para hoje.' : 'Nenhum agendamento para este dia.'}</div>
                            ) : (
                                <div style={AGENDA_GRID}>
                                    {eventosDoDia.map((evento) => renderCard(evento))}
                                </div>
                            )}
                        </section>

                        </>
                        )}

                        {!storeV3 && (
                        <>
                        {/* PRÓXIMOS COMPROMISSOS (agora dentro de Hoje) */}
                        <section>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                                <h2 style={{ fontWeight: 800, fontSize: 22, color: colors.textPrimary, display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <ListChecks size={22} color={colors.accent} /> {isSelectedToday ? 'Depois de hoje' : 'Próximos compromissos'}
                                </h2>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <span style={{ fontSize: 13, color: colors.textSecondary, fontWeight: 600 }}>Mostrar pendentes</span>
                                    <label style={{ position: 'relative', display: 'inline-block', width: 44, height: 24 }}>
                                        <input type="checkbox" checked={showPendingInNext} onChange={(e) => setShowPendingInNext(e.target.checked)} style={{ opacity: 0, width: 0, height: 0 }} />
                                        <span style={{ position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: showPendingInNext ? colors.accent : '#475569', borderRadius: 24, transition: '0.3s' }}>
                                            <span style={{ position: 'absolute', height: 18, width: 18, left: showPendingInNext ? 23 : 3, bottom: 3, backgroundColor: 'white', transition: '0.3s', borderRadius: '50%' }} />
                                        </span>
                                    </label>
                                </div>
                            </div>
                            {proximosDepois.length === 0 ? (
                                <div style={{ ...cardStyle, padding: 28, textAlign: 'center', color: colors.textSecondary }}>
                                    Nenhum compromisso à frente.
                                </div>
                            ) : (
                                <div style={AGENDA_GRID}>
                                    {proximosDepois.map((comp, idx) => renderCard(comp, {
                                        highlight: idx === 0 ? `Próximo · ${getTimeRemaining(comp.date, comp.time)}` : undefined,
                                    }))}
                                </div>
                            )}
                        </section>
                        </>
                        )}
                        </>
                        )}

                        {/* PENDENTES DA LOJA */}
                        {isClientSide && effectiveSection === 'pendentes' && (
                            <section>
                                <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, color: colors.textPrimary }}>
                                    <Bell size={22} color="#f97316" /> Pendentes
                                </h2>
                                {pendentesLoja.length === 0 ? (
                                    <div style={{ ...cardStyle, padding: 20, color: colors.textSecondary }}>Nenhum agendamento pendente.</div>
                                ) : (
                                    <div style={AGENDA_GRID}>
                                        {/* Serviço agendado = CONVITE DE SERVIÇO: um cartão por cliente, com os horários que ele pediu e o histórico dele */}
                                        {(() => {
                                            const services = pendentesLoja.filter(isServiceBooking)
                                            const byClient = new Map<string, Appointment[]>()
                                            for (const a of services) byClient.set(a.customer_id, [...(byClient.get(a.customer_id) || []), a])
                                            const palette = { textPrimary: colors.textPrimary, textSecondary: colors.textSecondary, surface: colors.surface, border: colors.border, accent: colors.accent }
                                            return (
                                                <>
                                                    {[...byClient.entries()].map(([clientId, list]) => {
                                                        const first = list[0]
                                                        return (
                                                            <ServiceInvitationCard
                                                                key={clientId}
                                                                client={{ id: clientId, slug: first.customer_slug, name: personName(first), avatarUrl: getPublicUrl(first.customer_avatar_url, 'avatars') }}
                                                                slots={[...list].sort((x, y) => `${x.date}T${x.time}`.localeCompare(`${y.date}T${y.time}`)).map((a) => ({ id: a.id, date: a.date, time: a.time, duration_minutes: a.duration_minutes, service_name: a.service_name, deposit_status: a.deposit_status, deposit_amount: a.deposit_amount }))}
                                                                palette={palette}
                                                                onAccept={aceitarCompromisso}
                                                                onDecline={recusarCompromisso}
                                                                onOpen={(id) => { const a = list.find((x) => x.id === id); if (a) openDetailModal(a) }}
                                                            />
                                                        )
                                                    })}
                                                    {pendentesLoja.filter((a) => !isServiceBooking(a)).map((agendamento) => renderCard(agendamento, { accept: true }))}
                                                </>
                                            )
                                        })()}
                                    </div>
                                )}
                            </section>
                        )}

                        {/* ACEITOS / CONFIRMADOS: busca, filtro e grupos por período */}
                        {effectiveSection === 'aceitos' && (() => {
                            const now = Date.now()
                            const whenOf = (a: Appointment) => new Date(`${a.date}T${a.time}`).getTime()
                            const isPastA = (a: Appointment) => whenOf(a) < now
                            const q = acceptedSearch.trim().toLowerCase()
                            const matches = (a: Appointment) =>
                                !q || [a.service_name, a.store_name, personName(a), a.customer_slug, a.owner_slug].some((v) => (v || '').toLowerCase().includes(q))
                            const found = listaAceitos.filter(matches)
                            const upcoming = found.filter((a) => !isPastA(a)).sort((x, y) => whenOf(x) - whenOf(y))
                            const past = found.filter(isPastA).sort((x, y) => whenOf(y) - whenOf(x))
                            const totalUpcoming = listaAceitos.filter((a) => !isPastA(a)).length
                            const totalPast = listaAceitos.length - totalUpcoming

                            const today0 = new Date(); today0.setHours(0, 0, 0, 0)
                            // Agrupa por DIA: Hoje, Amanhã, Ontem, Anteontem e, nos outros, "Quarta, 9 de setembro"
                            const dayLabel = (date: string) => {
                                const d = Math.round((parseDate(date).getTime() - today0.getTime()) / 86400000)
                                if (d === 0) return 'Hoje'
                                if (d === 1) return 'Amanhã'
                                if (d === -1) return 'Ontem'
                                if (d === -2) return 'Anteontem'
                                const dt = parseDate(date)
                                const txt = dt.toLocaleDateString('pt-BR', {
                                    weekday: 'long', day: 'numeric', month: 'long',
                                    ...(dt.getFullYear() !== today0.getFullYear() ? { year: 'numeric' as const } : {}),
                                })
                                return txt.charAt(0).toUpperCase() + txt.slice(1)
                            }
                            const groupByDay = (items: Appointment[]) => {
                                const map = new Map<string, Appointment[]>()
                                items.forEach((a) => map.set(a.date, [...(map.get(a.date) || []), a]))
                                return Array.from(map.entries()).map(([date, list]) => ({ key: date, label: dayLabel(date), items: list }))
                            }
                            const groups = groupByDay(upcoming)
                            const showUpcoming = acceptedFilter !== 'passados'
                            const showPast = acceptedFilter !== 'proximos'
                            const pastShown = past.slice(0, pastLimit)
                            const pastGroups = groupByDay(pastShown)
                            const nothing = (showUpcoming ? upcoming.length : 0) + (showPast ? past.length : 0) === 0

                            const chip = (id: 'todos' | 'proximos' | 'passados', label: string, count: number) => (
                                <button
                                    key={id}
                                    onClick={() => setAcceptedFilter(id)}
                                    style={{
                                        border: 'none', cursor: 'pointer', borderRadius: 999, padding: '6px 12px', fontSize: 13, fontWeight: 800,
                                        background: acceptedFilter === id ? colors.accent : `${colors.border}55`,
                                        color: acceptedFilter === id ? colors.accentText : colors.textSecondary,
                                    }}
                                >
                                    {label} <span style={{ opacity: 0.8 }}>{count}</span>
                                </button>
                            )
                            const groupTitle = (label: string, count: number) => (
                                <h3 style={{ fontWeight: 800, fontSize: 14, color: colors.textSecondary, margin: '4px 0 8px', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                                    {label} <span style={{ opacity: 0.7 }}>· {count}</span>
                                </h3>
                            )

                            return (
                                <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                                    <div>
                                        <h2 style={{ fontWeight: 800, fontSize: 22, display: 'flex', alignItems: 'center', gap: 8, color: colors.textPrimary }}>
                                            <UserCheck size={22} color={colors.accent} /> {isClientSide ? 'Confirmados' : 'Aceitos'}
                                        </h2>
                                        <p style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>
                                            {isClientSide ? 'Agendamentos que você confirmou' : 'Convites que você aceitou'} · {listaAceitos.length} no total
                                        </p>
                                    </div>

                                    {listaAceitos.length === 0 ? (
                                        <div style={{ ...cardStyle, padding: 24, textAlign: 'center', color: colors.textSecondary }}>
                                            {isClientSide ? 'Nenhum agendamento confirmado ainda.' : 'Nenhum convite aceito ainda.'}
                                        </div>
                                    ) : (
                                        <>
                                            <div style={{ position: 'relative' }}>
                                                <Search size={16} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: colors.textSecondary }} />
                                                <input
                                                    type="text"
                                                    value={acceptedSearch}
                                                    onChange={(e) => setAcceptedSearch(e.target.value)}
                                                    placeholder={isClientSide ? 'Buscar por cliente ou serviço' : 'Buscar por pessoa ou assunto'}
                                                    style={{ width: '100%', padding: '11px 14px 11px 38px', borderRadius: 14, border: `1px solid ${colors.border}`, background: colors.surface, color: colors.textPrimary, fontSize: 14, outline: 'none' }}
                                                />
                                            </div>

                                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                                {chip('todos', 'Todos', listaAceitos.length)}
                                                {chip('proximos', 'Próximos', totalUpcoming)}
                                                {chip('passados', 'Passados', totalPast)}
                                            </div>

                                            {nothing ? (
                                                <div style={{ ...cardStyle, padding: 20, textAlign: 'center', color: colors.textSecondary }}>Nada encontrado.</div>
                                            ) : (
                                                <>
                                                    {showUpcoming && groups.length > 0 && showPast && past.length > 0 && (
                                                        <h3 style={{ fontWeight: 900, fontSize: 15, color: colors.textPrimary, margin: '0 0 2px' }}>Próximos</h3>
                                                    )}
                                                    {showUpcoming && groups.map((g) => (
                                                        <div key={g.key}>
                                                            {groupTitle(g.label, g.items.length)}
                                                            <div style={AGENDA_GRID}>{g.items.map((a) => renderCard(a))}</div>
                                                        </div>
                                                    ))}
                                                    {showPast && past.length > 0 && (
                                                        <div>
                                                            <h3 style={{ fontWeight: 900, fontSize: 15, color: colors.textPrimary, margin: '8px 0 2px' }}>Passados</h3>
                                                            {pastGroups.map((g) => (
                                                                <div key={g.key}>
                                                                    {groupTitle(g.label, g.items.length)}
                                                                    <div style={AGENDA_GRID}>{g.items.map((a) => renderCard(a))}</div>
                                                                </div>
                                                            ))}
                                                            {past.length > pastShown.length && (
                                                                <button
                                                                    onClick={() => setPastLimit((n) => n + 12)}
                                                                    style={{ marginTop: 10, width: '100%', border: `1px dashed ${colors.border}`, background: 'transparent', color: colors.accent, borderRadius: 14, padding: '10px 14px', fontWeight: 800, cursor: 'pointer' }}
                                                                >
                                                                    Mostrar mais ({past.length - pastShown.length})
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </>
                                    )}
                                </section>
                            )
                        })()}
                    </div>

                    {/* MODAL DE PENDENTES (convites enviados) */}
                    {showPendentesModal && activeTab === 'pessoal' && (
                        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 999, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
                            <div style={{ width: '100%', maxWidth: 500, background: '#1e1e2e', borderRadius: 28, padding: 24, maxHeight: '85vh', overflowY: 'auto', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', backdropFilter: 'blur(20px)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                                    <h2 style={{ fontSize: 22, fontWeight: 800 }}>Convites Pendentes</h2>
                                    <button onClick={() => setShowPendentesModal(false)} style={{ border: 'none', background: 'rgba(255,255,255,0.1)', width: 38, height: 38, borderRadius: '50%', cursor: 'pointer', color: '#fff' }}>✕</button>
                                </div>
                                {pendentesEnviados.length === 0 ? <p style={{ color: '#94a3b8', textAlign: 'center' }}>Nenhum convite enviado pendente.</p> : pendentesEnviados.map((convite) => {
                                    const avatarType = getAvatarType(convite)
                                    const avatarUrl = getAvatarUrl(convite, avatarType)
                                    return (
                                        <div key={convite.id} style={{ background: 'rgba(255,255,255,0.06)', borderRadius: 20, padding: 16, marginBottom: 12, display: 'flex', gap: 16, alignItems: 'center', border: '1px solid rgba(255,255,255,0.1)' }}>
                                            <AppointmentAvatar userId={getAvatarOwnerId(convite, avatarType === 'store' ? 'store' : 'invite')} url={avatarUrl} name={avatarType === 'store' ? convite.store_name || 'Loja' : 'Convite'} type={avatarType === 'store' ? 'store' : 'invite'} size={56} colors={colors} />
                                            <div style={{ flex: 1 }}>
                                                <h4 style={{ fontWeight: 800, fontSize: 16 }}>{convite.service_name}</h4>
                                                <p style={{ color: '#94a3b8', marginTop: 2 }}>Você convidou @{convite.customer_slug}</p>
                                                <div style={{ display: 'flex', gap: 12, marginTop: 8, alignItems: 'center', color: '#94a3b8' }}>
                                                    <Clock3 size={14} />
                                                    <span>{convite.date.split('-').reverse().join('/')} • {formatTime(convite.time)}</span>
                                                </div>
                                            </div>
                                            <button onClick={() => { handleDelete(convite.id); setShowPendentesModal(false) }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444' }}><Trash2 size={20} /></button>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    {/* MODAL DE DETALHES */}
                    {detailModalOpen && selectedAppointment && (
                        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
                            <div style={{ width: '100%', maxWidth: 500, background: '#1e1e2e', borderRadius: 28, padding: 24, maxHeight: '85vh', overflowY: 'auto', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', backdropFilter: 'blur(20px)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                                    <h2 style={{ fontSize: 22, fontWeight: 800, color: '#fff' }}>Detalhes</h2>
                                    <button onClick={() => setDetailModalOpen(false)} style={{ border: 'none', background: 'rgba(255,255,255,0.1)', width: 38, height: 38, borderRadius: '50%', cursor: 'pointer', color: '#fff' }}>✕</button>
                                </div>
                                <div style={{ display: 'flex', gap: 16, marginBottom: 24, alignItems: 'center' }}>
                                    <AppointmentAvatar
                                        userId={getAvatarOwnerId(selectedAppointment, getAvatarType(selectedAppointment))}
                                        url={getAvatarUrl(selectedAppointment, getAvatarType(selectedAppointment))}
                                        name={!selectedAppointment.store_id ? (selectedAppointment.direction ? 'Convite' : 'Pessoal') : selectedAppointment.store_name || 'Loja'}
                                        type={getAvatarType(selectedAppointment)}
                                        size={64}
                                        colors={colors}
                                    />
                                    <div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <h3 style={{ fontWeight: 800, fontSize: 20, color: '#fff' }}>{selectedAppointment.service_name}</h3>
                                            {selectedAppointment.is_public !== undefined && <VisibilityBadge isPublic={selectedAppointment.is_public} />}
                                        </div>
                                        <p style={{ color: '#94a3b8', fontSize: 14, display: 'flex', alignItems: 'center', gap: 4 }}>
                                            {!selectedAppointment.store_id ? (selectedAppointment.direction ? <><User size={14} /> Convite</> : <><Lock size={14} /> Compromisso pessoal</>) : <><Store size={14} /> {selectedAppointment.store_name}</>}
                                        </p>
                                        <div style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 14, color: '#94a3b8' }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Calendar size={14} /> {new Date(selectedAppointment.date).toLocaleDateString('pt-BR')}</span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Clock3 size={14} /> {formatTime(selectedAppointment.time)}</span>
                                        </div>
                                        {/* agendamento de LOJA: quem atende escolhe se ele aparece na agenda pessoal (14/12/2026) */}
                                        {selectedAppointment.store_id && selectedAppointment.provider_profile_id === userId && selectedAppointment.customer_id !== userId && (
                                            <div style={{ marginTop: 10 }}>
                                                <ProfileAgendaToggle
                                                    key={selectedAppointment.id}
                                                    appointmentId={selectedAppointment.id}
                                                    initial={!!selectedAppointment.show_on_profile_agenda}
                                                    onChanged={() => refetch()}
                                                />
                                            </div>
                                        )}
                                        <span style={{ marginTop: 8, display: 'inline-block', padding: '4px 12px', borderRadius: 12, background: selectedAppointment.status === 'confirmed' || selectedAppointment.status === 'completed' ? 'rgba(16,185,129,0.2)' : selectedAppointment.status === 'cancelled' ? 'rgba(239,68,68,0.2)' : 'rgba(234,179,8,0.2)', color: selectedAppointment.status === 'confirmed' || selectedAppointment.status === 'completed' ? '#10b981' : selectedAppointment.status === 'cancelled' ? '#f87171' : '#facc15', fontWeight: 700, fontSize: 12 }}>
                                            {selectedAppointment.status === 'confirmed' ? 'Confirmado' : selectedAppointment.status === 'completed' ? 'Serviço feito' : selectedAppointment.status === 'cancelled' ? 'Cancelado' : 'Pendente'}
                                        </span>
                                    </div>
                                </div>
                                {selectedAppointment.store_id && selectedAppointment.deposit_status && selectedAppointment.deposit_status !== 'none' && (
                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 20, marginBottom: 20 }}>
                                        <AppointmentDepositPanel
                                            appointmentId={selectedAppointment.id}
                                            role={selectedAppointment.owner_id === userId ? 'owner' : 'customer'}
                                            palette={{ textPrimary: '#fff', textSecondary: '#94a3b8', surface: 'rgba(255,255,255,0.1)', border: '#94a3b8', accent: colors.accent }}
                                            onChanged={() => { refetch(); setDetailModalOpen(false) }}
                                        />
                                    </div>
                                )}
                                {isServiceBooking(selectedAppointment) && (selectedAppointment.status === 'confirmed' || selectedAppointment.status === 'completed') && (() => {
                                    const pal = { textPrimary: '#fff', textSecondary: '#94a3b8', surface: 'rgba(255,255,255,0.06)', border: '#94a3b8', accent: colors.accent }
                                    return (
                                        <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 20, marginBottom: 20 }}>
                                            <AppointmentReviewPanel
                                                appointmentId={selectedAppointment.id}
                                                palette={pal}
                                                onChanged={() => { refetch(); setSelectedAppointment({ ...selectedAppointment }) }}
                                            />
                                        </div>
                                    )
                                })()}
                                {isServiceBooking(selectedAppointment) && selectedAppointment.customer_id !== userId && (selectedAppointment.owner_id === userId || selectedAppointment.provider_profile_id === userId) && (
                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 20, marginBottom: 20 }}>
                                        <h4 style={{ fontWeight: 700, fontSize: 16, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8, color: '#10b981' }}>Histórico do cliente</h4>
                                        <ClientTrackRecord clientId={selectedAppointment.customer_id} palette={{ textPrimary: '#fff', textSecondary: '#94a3b8', surface: 'rgba(255,255,255,0.06)', border: '#94a3b8', accent: colors.accent }} />
                                    </div>
                                )}
                                <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 20, marginBottom: 20 }}>
                                    <h4 style={{ fontWeight: 700, fontSize: 16, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, color: '#a78bfa' }}><Users size={18} /> Participantes</h4>
                                    {participants.length === 0 ? <p style={{ color: '#94a3b8', fontSize: 14 }}>Nenhum participante encontrado.</p> : (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            {participants.map((p, i) => (
                                                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', background: 'rgba(255,255,255,0.06)', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)' }}>
                                                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: '#fff', fontSize: 14 }}>
                                                        {p.profile?.name?.charAt(0)?.toUpperCase() || p.customer_slug?.charAt(0)?.toUpperCase() || '?'}
                                                    </div>
                                                    <div style={{ flex: 1 }}>
                                                        <p style={{ fontWeight: 600, fontSize: 14, color: '#fff' }}>{p.profile?.name || p.customer_slug}</p>
                                                        <p style={{ fontSize: 12, color: '#94a3b8' }}>@{p.customer_slug}</p>
                                                    </div>
                                                    <span style={{ fontSize: 12, fontWeight: 700, color: p.status === 'confirmed' ? '#10b981' : '#facc15' }}>
                                                        {p.status === 'confirmed' ? 'Confirmado' : 'Pendente'}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 20, marginBottom: 20 }}>
                                    <ShareAppointmentButton
                                        appointmentId={selectedAppointment.id}
                                        isPublic={selectedAppointment.is_public}
                                        title={selectedAppointment.service_name}
                                        dateLabel={`${selectedAppointment.date.split('-').reverse().join('/')} às ${formatTime(selectedAppointment.time)}`}
                                        variant="pill"
                                    />
                                    <p style={{ color: '#94a3b8', fontSize: 12, marginTop: 8 }}>
                                        {selectedAppointment.is_public ? 'Público: qualquer pessoa com o link consegue ver.' : 'Privado: só quem participa consegue abrir o link (e precisa entrar na conta).'}
                                    </p>
                                </div>
                                {canDelete(selectedAppointment) && (
                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 20, marginBottom: 20 }}>
                                        <button
                                            onClick={async () => {
                                                if (!confirm('Deseja realmente excluir este compromisso?')) return
                                                if (await deleteAppointment(selectedAppointment.id)) { setDetailModalOpen(false); refetch() }
                                            }}
                                            style={{ width: '100%', background: 'rgba(239,68,68,0.15)', color: '#f87171', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 14, padding: '12px 16px', fontWeight: 700, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                                        >
                                            <Trash2 size={16} /> Excluir este compromisso
                                        </button>
                                    </div>
                                )}
                                <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 20 }}>
                                    <h4 style={{ fontWeight: 700, fontSize: 16, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8, color: '#a78bfa' }}><UserPlus size={18} /> Convidar mais pessoas</h4>
                                    <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                                        <input type="text" value={inviteSlugDetail} onChange={(e) => { setInviteSlugDetail(e.target.value); setSearchedProfileDetail(null) }} placeholder="Digite o @usuario" style={{ flex: 1, padding: '12px 16px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.2)', fontSize: 14, outline: 'none', background: 'rgba(255,255,255,0.1)', color: '#fff' }} onKeyDown={(e) => e.key === 'Enter' && searchProfileForDetail()} />
                                        <button onClick={searchProfileForDetail} disabled={searchingDetail || !inviteSlugDetail.trim()} style={{ background: '#7c3aed', color: '#fff', border: 'none', borderRadius: 14, padding: '0 18px', fontWeight: 700, cursor: 'pointer' }}><Search size={16} /></button>
                                    </div>
                                    {searchedProfileDetail && (
                                        <div style={{ background: 'rgba(255,255,255,0.06)', borderRadius: 16, padding: 12, display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, border: '1px solid rgba(255,255,255,0.1)' }}>
                                            <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: '#fff' }}>{searchedProfileDetail.name?.charAt(0)?.toUpperCase() || '?'}</div>
                                            <div style={{ flex: 1 }}>
                                                <p style={{ fontWeight: 700, fontSize: 14, color: '#fff' }}>{searchedProfileDetail.name}</p>
                                                <p style={{ color: '#a78bfa', fontSize: 12 }}>@{searchedProfileDetail.profileSlug}</p>
                                            </div>
                                            <button onClick={() => { setSearchedProfileDetail(null); setInviteSlugDetail('') }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8' }}><X size={16} /></button>
                                            <button onClick={addInviteToAppointment} style={{ background: '#10b981', color: '#fff', border: 'none', borderRadius: 12, padding: '8px 16px', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Convidar</button>
                                        </div>
                                    )}
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#94a3b8' }}><Settings size={18} /><span style={{ fontSize: 14 }}>Permitir que convidados adicionem pessoas</span></div>
                                        <label style={{ position: 'relative', display: 'inline-block', width: 48, height: 26 }}>
                                            <input type="checkbox" checked={allowGuestInvites} onChange={(e) => setAllowGuestInvites(e.target.checked)} style={{ opacity: 0, width: 0, height: 0 }} />
                                            <span style={{ position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: allowGuestInvites ? '#7c3aed' : '#475569', borderRadius: 26, transition: '0.3s' }}>
                                                <span style={{ position: 'absolute', height: 20, width: 20, left: allowGuestInvites ? 24 : 3, bottom: 3, backgroundColor: 'white', transition: '0.3s', borderRadius: '50%' }} />
                                            </span>
                                        </label>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* MODAL DE HORÁRIOS */}
                    {userId && (
                        <HorarioEDisponibilidade
                            isOpen={showSettingsModal}
                            onClose={() => setShowSettingsModal(false)}
                            userId={userId}
                            activeTab={activeTab === 'agenda-perfil' ? 'pessoal' : activeTab}
                            onSaved={() => { refetch(); setHorariosKey((k) => k + 1) }}
                        />
                    )}

                    {/* Botões flutuantes: Agendar + Home */}
                    <div style={{ position: 'fixed', bottom: 32, right: 24, display: 'flex', gap: 12, zIndex: 998 }}>

                        <button
                            onClick={() => router.push('/compromissos/agendar')}
                            style={{
                                background: `linear-gradient(135deg, ${colors.accent}, ${colors.accent}dd)`,
                                color: colors.accentText,
                                border: 'none',
                                borderRadius: 32,
                                padding: '16px 28px',
                                fontWeight: 800,
                                fontSize: 18,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 10,
                                boxShadow: `0 12px 40px ${colors.accent}80`,
                                cursor: 'pointer',
                                transition: 'transform 0.2s',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
                            onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                        >
                            <Plus size={24} /> Agendar
                        </button>
                        <button
                            onClick={() => router.push('/')}
                            className="w-14 h-14 rounded-full flex items-center justify-center shadow-2xl transition-transform duration-200 hover:scale-110 active:scale-95"
                            style={{
                                background: `linear-gradient(135deg, ${colors.accent}, ${colors.accent}dd)`,
                                color: colors.accentText,
                                border: `2px solid ${colors.border}`,
                                boxShadow: `0 8px 24px ${colors.accent}60`,
                            }}
                            aria-label="Voltar ao início"
                        >
                            <Home size={24} />
                        </button>
                    </div>
                </div>
            )}
        </main>
    )
}