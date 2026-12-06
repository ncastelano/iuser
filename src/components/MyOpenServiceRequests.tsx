// src/components/MyOpenServiceRequests.tsx
//
// "Seus pedidos em aberto": os pedidos de serviço que a própria pessoa fez,
// em cards com a foto do que ela pediu. Clicar abre o diálogo com os detalhes,
// edição, candidatos e quem viu o pedido.
'use client'

import { useCallback, useEffect, useState } from 'react'
import { MapPin, Eye, Users, Clock, CheckCircle2 } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import { getAvatarUrl } from '@/lib/avatar'
import { getServiceIcon, getServiceLabel, getRequestTitle } from '@/lib/serviceTypes'
import { askedAgo, SERVICE_REQUESTS_CHANGED } from '@/lib/serviceBoard'
import { HomeSubheading } from '@/app/(main)/inicio/sections/HomeSubheading'
import ServiceRequestDetailsDialog from '@/components/ServiceRequestDetailsDialog'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

function shortAddress(address: string): string {
    const firstPart = address.split(',')[0].trim()
    return firstPart.length > 30 ? firstPart.substring(0, 28) + '...' : firstPart
}

interface Candidate {
    id: string
    status: 'pending' | 'accepted' | 'rejected'
    name: string | null
    avatarUrl: string | undefined
    applicantId?: string
}

interface OpenRequest {
    id: string
    serviceType: string
    customIcon: string | null
    serviceLabel: string
    /** O que a pessoa escreveu (título do card) */
    title: string
    locationAddress: string
    createdAt: string
    viewCount: number
    photoUrl: string | null
    candidates: Candidate[]
}

interface MyOpenServiceRequestsProps {
    limit?: number
    title?: string
    // Quantos pedidos em aberto a pessoa tem (a home usa pra subir o card Serviços)
    onCountChange?: (count: number) => void
}

export default function MyOpenServiceRequests({ limit = 5, title, onCountChange }: MyOpenServiceRequestsProps) {
    const { colors } = useTheme()
    const { userId, loading: profileLoading } = useProfile()
    const [loading, setLoading] = useState(true)
    const [requests, setRequests] = useState<OpenRequest[]>([])
    const [openId, setOpenId] = useState<string | null>(null)

    const load = useCallback(async () => {
        if (!userId) {
            setRequests([])
            setLoading(false)
            return
        }

        const { data: myRequests } = await supabase
            .from('service_requests')
            .select('id, service_type, custom_service, custom_icon, description, location_address, created_at, view_count, photo_urls')
            .eq('requester_id', userId)
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(limit)

        if (!myRequests || myRequests.length === 0) {
            setRequests([])
            setLoading(false)
            return
        }

        const { data: applications } = await supabase
            .from('service_applications')
            .select('id, service_request_id, applicant_id, status')
            .in('service_request_id', myRequests.map((r) => r.id))

        const applicantIds = Array.from(new Set((applications || []).map((a) => a.applicant_id)))
        let profilesById = new Map<string, { name: string | null; avatar_url: string | null }>()
        if (applicantIds.length > 0) {
            const { data: profiles } = await supabase.from('profiles').select('id, name, avatar_url').in('id', applicantIds)
            profilesById = new Map((profiles || []).map((p) => [p.id, p]))
        }

        setRequests(myRequests.map((r) => ({
            id: r.id,
            serviceType: r.service_type,
            customIcon: r.custom_icon || null,
            serviceLabel: getServiceLabel(r.service_type, r.custom_service),
            title: getRequestTitle(r.description, r.service_type, r.custom_service),
            locationAddress: r.location_address,
            createdAt: r.created_at,
            viewCount: r.view_count || 0,
            photoUrl: r.photo_urls?.[0] || null,
            candidates: (applications || [])
                .filter((a) => a.service_request_id === r.id)
                .map((a) => {
                    const p = profilesById.get(a.applicant_id)
                    return { id: a.id, status: a.status, name: p?.name || null, avatarUrl: getAvatarUrl(supabase, p?.avatar_url), applicantId: a.applicant_id }
                }),
        })))
        setLoading(false)
    }, [userId, limit])

    useEffect(() => {
        if (profileLoading) return
        load()
        window.addEventListener(SERVICE_REQUESTS_CHANGED, load)
        return () => window.removeEventListener(SERVICE_REQUESTS_CHANGED, load)
    }, [profileLoading, load])

    useEffect(() => {
        if (!loading) onCountChange?.(requests.length)
    }, [loading, requests.length, onCountChange])

    if (loading || requests.length === 0) return null

    return (
        <div>
            {title && (
                <HomeSubheading title={title} subtitle="Toque em um pedido para ver os detalhes, editar ou escolher quem vai fazer" />
            )}
            {/* O padding (com margem negativa pra não mexer no layout) dá folga pro brilho da borda, pra sombra e pro
                zoom do hover — sem isso o overflow da rolagem cortava as bordas do card nos quatro lados */}
            <div className="flex gap-3 overflow-x-auto px-2 -mx-2 pt-3 pb-4 -mt-3 -mb-3 snap-x scroll-pl-2 scroll-pr-2">
                {requests.map((r) => {
                    const Icon = getServiceIcon(r.serviceType, r.customIcon)
                    const hired = r.candidates.find((c) => c.status === 'accepted')
                    const waiting = r.candidates.filter((c) => c.status === 'pending')
                    return (
                        <div
                            key={r.id}
                            onClick={() => setOpenId(r.id)}
                            className={`snap-start flex-shrink-0 w-64 rounded-3xl overflow-hidden flex flex-col cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.99] ${hired ? 'hired-pulse-border' : ''}`}
                            style={hired
                                ? { background: colors.surface }
                                : { background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: colors.shadow }}
                        >
                            {/* Capa de tamanho padrão: a foto aparece INTEIRA (object-contain), qualquer que seja
                                a proporção dela, sobre uma cópia desfocada da própria foto pra não ficar faixa vazia */}
                            <div className="relative h-36 w-full overflow-hidden" style={{ background: r.photoUrl ? '#0b1220' : GRADIENT }}>
                                {r.photoUrl ? (
                                    <>
                                        <img src={r.photoUrl} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover scale-125 blur-xl opacity-60" loading="lazy" />
                                        <img src={r.photoUrl} alt={r.title} className="relative w-full h-full object-contain" loading="lazy" />
                                    </>
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center">
                                        <Icon size={44} color="rgba(255,255,255,0.85)" />
                                    </div>
                                )}
                                <span className="absolute right-2.5 top-2.5 flex items-center gap-1 text-[10px] font-bold text-white px-2 py-1 rounded-full" style={{ background: 'rgba(0,0,0,0.5)' }}>
                                    <Eye size={11} />
                                    {r.viewCount}
                                </span>
                            </div>

                            <div className="p-3.5 flex flex-col gap-2">
                                <p className="text-sm font-black leading-snug" title={r.title} style={{ color: colors.textPrimary, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                    {r.title}
                                </p>
                                <span className="self-start flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: `${colors.accent}15`, color: colors.accent }}>
                                    <Icon size={11} />
                                    {r.serviceLabel}
                                </span>
                                <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: colors.textSecondary }}>
                                    <span className="flex items-center gap-1 min-w-0">
                                        <MapPin size={11} className="flex-shrink-0" />
                                        <span className="truncate">{shortAddress(r.locationAddress)}</span>
                                    </span>
                                    <span className="flex items-center gap-1 flex-shrink-0">
                                        <Clock size={11} />
                                        {askedAgo(r.createdAt).replace('pediu ', '')}
                                    </span>
                                </div>

                                {/* Como está o pedido, em palavras */}
                                {hired ? (
                                    <div className="flex items-center gap-2 rounded-xl px-2.5 py-2" style={{ background: '#22c55e18' }}>
                                        <CheckCircle2 size={15} color="#22c55e" className="flex-shrink-0" />
                                        <span className="text-xs font-bold truncate" style={{ color: '#16a34a' }}>
                                            {hired.name ? `${hired.name.split(' ')[0]} vai fazer` : 'Profissional contratado'}
                                        </span>
                                    </div>
                                ) : waiting.length > 0 ? (
                                    <div className="flex items-center gap-2 rounded-xl px-2.5 py-2" style={{ background: `${colors.accent}15` }}>
                                        <div className="flex -space-x-2 flex-shrink-0">
                                            {waiting.slice(0, 3).map((c) => (
                                                c.avatarUrl ? (
                                                    <img key={c.id} src={c.avatarUrl} className="w-6 h-6 rounded-full object-cover" style={{ border: `2px solid ${colors.surface}` }} alt="" />
                                                ) : (
                                                    <span key={c.id} className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: GRADIENT, border: `2px solid ${colors.surface}` }}>
                                                        <Users size={11} color="#fff" />
                                                    </span>
                                                )
                                            ))}
                                        </div>
                                        <span className="text-xs font-bold leading-tight" style={{ color: colors.accent }}>
                                            {waiting.length} {waiting.length === 1 ? 'profissional quer' : 'profissionais querem'} fazer. Escolha!
                                        </span>
                                    </div>
                                ) : (
                                    <div className="rounded-xl px-2.5 py-2 text-xs leading-snug" style={{ background: `${colors.border}30`, color: colors.textSecondary }}>
                                        Esperando os profissionais verem seu pedido. Avisamos quando alguém quiser fazer.
                                    </div>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>

            {openId && <ServiceRequestDetailsDialog requestId={openId} onClose={() => { setOpenId(null); load() }} />}
        </div>
    )
}
