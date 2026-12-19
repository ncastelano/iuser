// versions/shared/screens/RideTrackingPanel.tsx (painel de acompanhamento do /pedir-motorista)
'use client'

import { notifyRideChanged } from '@/lib/rideEvents'
import { RideWaitBox } from '@/components/ride/RideWaitBox'
import { useCallback, useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import { supabase } from '@/lib/supabase/client'
import { useTheme, type ThemeColors } from '@/app/contexts/theme'
import { toast } from '@/lib/toast'
import { shortAddress } from '@/lib/serviceBoard'
import { getAvatarUrl } from '@/lib/avatar'
import { Spinner } from '@/components/Spinner'
import { Check, X, MapPin, Search, CheckCircle2, XCircle, Car, CalendarClock, Clock, Store, MessageSquare, Share2, Bike, Motorbike } from 'lucide-react'
import { fetchRoute, haversineKm, trimRouteFrom } from '@/lib/mapboxRoute'
import { DRIVER_SERVICE_OPTIONS } from '@/lib/driverServices'
import RideChat from '@/components/RideChat'
import { kindForRideType, VEHICLE_TYPE_LABELS, type VehicleType } from '@/lib/rideVehicle'
import { notifyRideStatus } from '@/lib/notifyRideStatus'
import { playNotificationSound } from '@/lib/rideAlertSound'
import { handleShareLink } from '@/lib/share'
import { speak } from '@/lib/voiceNavigation'
import PlanAvatarRing from '@/components/PlanAvatarRing'
import CandidateNegotiation from '@/components/negotiation/CandidateNegotiation'
import CarAmenities from '@/components/ride/CarAmenities'
import RideDriverPix from '@/components/ride/RideDriverPix'
import { loadOffers, type PriceOffer } from '@/modules/negotiation'
import { DEFAULT_MIN_PER_MINUTE, platformFloor } from '@/modules/negotiation/domain'
import { useRideMinimum } from '@/hooks/useRideMinimum'
import { useRouter } from 'next/navigation'
import PedidoEstadoV4, { type CandidatoV4 } from '@/v4/pedido/PedidoEstadoV4'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const TRIP_ROUTE_COLOR = '#ef4444'

// Rumo e "frente da rua" — os mesmos do mapa de navegação do motorista (aceitar-corridas/mapa)
const toDeg = (r: number) => (r * 180) / Math.PI
function computeBearing(from: [number, number], to: [number, number]): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180
    const lat1 = toRad(from[1]), lat2 = toRad(to[1]), dLng = toRad(to[0] - from[0])
    const y = Math.sin(dLng) * Math.cos(lat2)
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
    return toDeg(Math.atan2(y, x))
}
function smoothBearing(prev: number | null, raw: number, alpha: number): number {
    if (prev == null) return raw
    const toRad = (deg: number) => (deg * Math.PI) / 180
    const x = (1 - alpha) * Math.cos(toRad(prev)) + alpha * Math.cos(toRad(raw))
    const y = (1 - alpha) * Math.sin(toRad(prev)) + alpha * Math.sin(toRad(raw))
    return toDeg(Math.atan2(y, x))
}
const AHEAD_METERS = 110
function aheadBearing(pos: [number, number], coords: [number, number][]): number | null {
    if (coords.length < 2) return null
    let nearest = 0, best = Infinity
    for (let i = 0; i < coords.length; i++) {
        const d = haversineKm(pos, coords[i])
        if (d < best) { best = d; nearest = i }
    }
    let acc = 0, j = nearest
    while (j < coords.length - 1 && acc < AHEAD_METERS) { acc += haversineKm(coords[j], coords[j + 1]) * 1000; j++ }
    if (haversineKm(pos, coords[j]) * 1000 < 15) return null
    return computeBearing(pos, coords[j])
}
// Alto contraste entre si, e nenhuma perto do vermelho/rosa/roxo (o
// vermelho já é do trajeto partida → chegada, e rosa/roxo confundem com ele).
const CANDIDATE_COLORS = ['#eab308', '#3b82f6', '#06b6d4', '#14b8a6', '#84cc16']

type RideStatus = 'pending' | 'accepted' | 'completed' | 'cancelled'

function formatScheduledFor(iso: string): string {
    return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function formatClockTime(date: Date): string {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

interface RideRow {
    id: string
    origin_address: string
    destination_address: string
    origin_complement: string | null
    destination_complement: string | null
    status: RideStatus
    driver_id: string | null
    vehicle_type: VehicleType
    created_at: string
    scheduled_for: string | null
    origin_lat: number | null
    origin_lng: number | null
    destination_lat: number | null
    destination_lng: number | null
    duration_min: number | null
    distance_km: number | null
    driver_en_route: boolean
    driver_arrived_at: string | null
    ride_started_at: string | null
    extra_task_minutes: number | null
    extra_task_fee: number | null
    extra_task_description: string | null
    share_token: string
    passenger_offer: number | null
    agreed_price: number | null
    payment_method: string | null
}

interface CandidateStore {
    name: string
    logoUrl: string | undefined
    slug: string | null
    products: { id: string; name: string; imageUrl: string | undefined; price: number | null }[]
}

interface Candidate {
    applicationId: string
    applicantId: string
    status: 'pending' | 'accepted' | 'rejected'
    proposedPrice: number | null
    /** os valores a mais que o motorista mandou (até 2): o passageiro escolhe entre eles e o principal */
    altPrices: number[]
    name: string | null
    profileSlug: string | null
    avatarUrl: string | undefined
    lat: number | null
    lng: number | null
    etaMin: number | null
    etaDistanceKm: number | null
    routeCoords: [number, number][] | null
    carModel: string | null
    carColor: string | null
    carPlate: string | null
    carPhotoUrl: string | undefined
    services: string[]
    seats: number | null
    babySeat: boolean
    ratingAvg: number | null
    ratingCount: number
    lastComment: string | null
    store: CandidateStore | null
}

// Mesma ficha do candidato (foto, carro, placa, avaliação, lojinha) —
// depois de aceito ele é só um "candidato aceito", os dados já foram
// buscados junto dos outros candidatos em load().
type DriverInfo = Candidate

interface RideTrackingPanelProps {
    rideId: string
    onExit: () => void
    map?: mapboxgl.Map | null
    mapReady?: boolean
    // Avisa a página (dona do mapa) qual foi o último enquadramento, pra ela
    // conseguir reaplicar sozinha (sem animação) sempre que o card embaixo
    // mudar de altura e encolher/esticar a área visível do mapa em cima.
    onFitBounds?: (bounds: mapboxgl.LngLatBounds, padding: { top: number; bottom: number; left: number; right: number }) => void
    /** v3: cartões de candidatos em linha (compactos) */
    compact?: boolean
    /** v4 (/homepage/pedir-motorista): o mesmo acompanhamento num card compacto, reto, com a borda de status no topo */
    v4?: boolean
    /** avisa a tela do status da corrida (a v3 mantém os motoristas ativos no mapa enquanto ela está pendente) */
    onRideStatus?: (status: string | null) => void
}

export default function RideTrackingPanel({ rideId, onExit, map, mapReady, onFitBounds, compact = false, onRideStatus, v4 = false }: RideTrackingPanelProps) {
    const { colors } = useTheme()
    const router = useRouter()
    const [loading, setLoading] = useState(true)
    const [ride, setRide] = useState<RideRow | null>(null)
    const rideStatusForPage = ride?.status ?? null
    useEffect(() => { onRideStatus?.(rideStatusForPage); return () => onRideStatus?.(null) }, [rideStatusForPage, onRideStatus])
    const [candidates, setCandidates] = useState<Candidate[]>([])
    // pagando por Pix: quais candidatos têm a chave cadastrada (só sim/não; a chave só aparece depois de escolher)
    const [pixApplicants, setPixApplicants] = useState<Set<string> | null>(null)
    // propostas de cada motorista (histórico da negociação); as de agora definem o que a tela mostra
    const [offers, setOffers] = useState<PriceOffer[]>([])
    const minPerMinute = useRideMinimum()
    // o mínimo da corrida NUNCA pode ficar em zero: enquanto o mínimo por minuto carrega, vale o padrão da plataforma
    const tripMinAmount = platformFloor(ride?.duration_min ?? null, minPerMinute ?? DEFAULT_MIN_PER_MINUTE, undefined, ride?.distance_km ?? null)
    const [tripRouteCoords, setTripRouteCoords] = useState<[number, number][] | null>(null)
    const [driver, setDriver] = useState<DriverInfo | null>(null)
    const [decidingId, setDecidingId] = useState<string | null>(null)
    const [cancelling, setCancelling] = useState(false)
    const [driverLiveCoords, setDriverLiveCoords] = useState<[number, number] | null>(null)
    const driverMarkerRef = useRef<mapboxgl.Marker | null>(null)
    const knownCandidateIds = useRef<Set<string>>(new Set())
    const firstLoad = useRef(true)

    const load = useCallback(async () => {
        const { data: rideRow } = await supabase
            .from('ride_requests')
            .select('id, origin_address, destination_address, origin_complement, destination_complement, status, driver_id, vehicle_type, created_at, scheduled_for, origin_lat, origin_lng, destination_lat, destination_lng, duration_min, distance_km, driver_en_route, driver_arrived_at, ride_started_at, extra_task_minutes, extra_task_fee, extra_task_description, share_token, passenger_offer, agreed_price, payment_method')
            .eq('id', rideId)
            .single()

        if (!rideRow) {
            setLoading(false)
            return
        }
        setRide(rideRow)

        // Trajeto partida → chegada, calculado uma única vez (não muda por
        // candidato) e reaproveitado tanto pra desenhar o percurso da
        // corrida sozinho quanto emendado na rota completa de cada um.
        if (rideRow.origin_lat != null && rideRow.origin_lng != null && rideRow.destination_lat != null && rideRow.destination_lng != null) {
            fetchRoute([rideRow.origin_lng, rideRow.origin_lat], [rideRow.destination_lng, rideRow.destination_lat])
                .then((route) => setTripRouteCoords(route.coords))
        }

        const { data: applications } = await supabase
            .from('ride_applications')
            .select('id, applicant_id, status, proposed_price, alt_prices')
            .eq('ride_request_id', rideId)
            .order('created_at', { ascending: true })

        const applicantIds = Array.from(new Set((applications || []).map((a) => a.applicant_id)))
        const idsToFetch = Array.from(new Set([...applicantIds, ...(rideRow.driver_id ? [rideRow.driver_id] : [])]))

        let profilesById = new Map<string, { name: string | null; profileSlug: string | null; avatar_url: string | null; store_lat: number | null; store_lng: number | null }>()
        if (idsToFetch.length > 0) {
            const [{ data: profiles }, { data: locs }] = await Promise.all([
                supabase.from('profiles').select('id, name, profileSlug, avatar_url').in('id', idsToFetch),
                // Posição APROXIMADA (~1 km) de quem se candidatou à MINHA corrida; o endereço salvo de cada um é privado
                supabase.rpc('get_ride_applicant_locations', { p_ride: rideId }),
            ])
            const locById = new Map(((locs as { profile_id: string; lat: number; lng: number }[]) || []).map((l) => [l.profile_id, l]))
            profilesById = new Map((profiles || []).map((p) => [p.id, { ...p, store_lat: locById.get(p.id)?.lat ?? null, store_lng: locById.get(p.id)?.lng ?? null }]))
        }

        // Ficha do carro (modelo, cor, foto, serviços) — pública, pro
        // passageiro comparar os candidatos além do preço.
        const vehiclesById = new Map<string, { car_model: string | null; car_color: string | null; car_plate: string | null; car_photo_url: string | null; services: string[]; passenger_capacity?: number | null; has_baby_seat?: boolean | null }>()
        if (idsToFetch.length > 0) {
            const { data: vehicles } = await supabase
                .from('driver_vehicles')
                .select('driver_id, vehicle_kind, car_model, car_color, car_plate, car_photo_url, services, passenger_capacity, has_baby_seat')
                .in('driver_id', idsToFetch)
            // Motorista pode ter vários veículos — prefere o que atende essa corrida.
            const rideKind = kindForRideType(rideRow.vehicle_type)
            for (const v of vehicles || []) {
                if (!vehiclesById.has(v.driver_id) || v.vehicle_kind === rideKind) vehiclesById.set(v.driver_id, v)
            }
        }

        // Avaliações recebidas — média, quantidade e o comentário mais recente.
        const ratingsById = new Map<string, { avg: number; count: number; lastComment: string | null }>()
        if (idsToFetch.length > 0) {
            const { data: reviewRows } = await supabase
                .from('ride_reviews')
                .select('reviewee_id, rating, comment, created_at')
                .in('reviewee_id', idsToFetch)
                .order('created_at', { ascending: false })
            const grouped = new Map<string, { rating: number; comment: string | null }[]>()
            for (const r of reviewRows || []) {
                const arr = grouped.get(r.reviewee_id) || []
                arr.push({ rating: r.rating, comment: r.comment })
                grouped.set(r.reviewee_id, arr)
            }
            for (const [id, arr] of grouped) {
                ratingsById.set(id, {
                    avg: arr.reduce((s, x) => s + x.rating, 0) / arr.length,
                    count: arr.length,
                    lastComment: arr.find((x) => x.comment)?.comment || null,
                })
            }
        }

        // "Loja embutida" — se o candidato tem uma loja, mostra a logo e os
        // 3 produtos mais recentes dela no card.
        const storesByOwnerId = new Map<string, { id: string; name: string; logo_url: string | null; storeSlug: string | null }>()
        if (idsToFetch.length > 0) {
            const { data: stores } = await supabase
                .from('stores')
                .select('id, owner_id, name, logo_url, storeSlug')
                .in('owner_id', idsToFetch)
                .order('created_at', { ascending: true })
            // Se o candidato tiver mais de uma loja, fica sempre com a mais antiga.
            for (const s of stores || []) {
                if (!storesByOwnerId.has(s.owner_id)) storesByOwnerId.set(s.owner_id, s)
            }
        }
        const storeIds = Array.from(storesByOwnerId.values()).map((s) => s.id)
        const productsByStoreId = new Map<string, { id: string; name: string; image_url: string | null; price: number | null }[]>()
        if (storeIds.length > 0) {
            const { data: products } = await supabase
                .from('products')
                .select('id, store_id, name, image_url, price')
                .in('store_id', storeIds)
                .order('created_at', { ascending: false })
            for (const prod of products || []) {
                const arr = productsByStoreId.get(prod.store_id) || []
                if (arr.length < 3) arr.push(prod)
                productsByStoreId.set(prod.store_id, arr)
            }
        }

        const nextCandidates: Candidate[] = await Promise.all((applications || []).map(async (a) => {
            const p = profilesById.get(a.applicant_id)
            const vehicle = vehiclesById.get(a.applicant_id)
            const rating = ratingsById.get(a.applicant_id)
            const store = storesByOwnerId.get(a.applicant_id)

            // Aproximação: tempo/distância da localização salva do motorista
            // (Definir local) até o ponto de partida — ajuda a comparar
            // candidatos além do preço, mas não é uma posição ao vivo.
            let etaMin: number | null = null
            let etaDistanceKm: number | null = null
            let routeCoords: [number, number][] | null = null
            if (p?.store_lat != null && p?.store_lng != null && rideRow.origin_lat != null && rideRow.origin_lng != null) {
                const route = await fetchRoute([p.store_lng, p.store_lat], [rideRow.origin_lng, rideRow.origin_lat])
                etaMin = route.durationMin
                etaDistanceKm = route.distanceKm
                routeCoords = route.coords
            }

            const storeProducts = store ? (productsByStoreId.get(store.id) || []) : []

            return {
                applicationId: a.id,
                applicantId: a.applicant_id,
                status: a.status,
                proposedPrice: a.proposed_price,
                altPrices: ((a as { alt_prices?: number[] | null }).alt_prices || []).map(Number),
                name: p?.name || null,
                profileSlug: p?.profileSlug || null,
                avatarUrl: getAvatarUrl(supabase, p?.avatar_url),
                lat: p?.store_lat ?? null,
                lng: p?.store_lng ?? null,
                etaMin,
                etaDistanceKm,
                routeCoords,
                carModel: vehicle?.car_model || null,
                carColor: vehicle?.car_color || null,
                carPlate: vehicle?.car_plate || null,
                carPhotoUrl: vehicle?.car_photo_url ? supabase.storage.from('driver-car-photos').getPublicUrl(vehicle.car_photo_url).data.publicUrl : undefined,
                services: vehicle?.services || [],
                seats: vehicle?.passenger_capacity ?? null,
                babySeat: !!vehicle?.has_baby_seat,
                ratingAvg: rating?.avg ?? null,
                ratingCount: rating?.count ?? 0,
                lastComment: rating?.lastComment ?? null,
                store: store ? {
                    name: store.name,
                    logoUrl: store.logo_url ? supabase.storage.from('store-logos').getPublicUrl(store.logo_url).data.publicUrl : undefined,
                    slug: store.storeSlug,
                    products: storeProducts.map((prod) => ({
                        id: prod.id,
                        name: prod.name,
                        imageUrl: prod.image_url ? supabase.storage.from('product-images').getPublicUrl(prod.image_url).data.publicUrl : undefined,
                        price: prod.price,
                    })),
                } : null,
            }
        }))

        // Notifica sobre candidaturas novas desde a última carga (não na primeira).
        if (!firstLoad.current) {
            for (const c of nextCandidates) {
                if (!knownCandidateIds.current.has(c.applicationId)) {
                    toast.info('Um motorista se candidatou ao seu pedido!', {
                        description: c.proposedPrice != null ? `${[c.carModel, c.carColor].filter(Boolean).join(' · ') || 'Motorista'} · R$ ${c.proposedPrice.toFixed(2).replace('.', ',')}${c.altPrices.length ? ` (ou mais ${c.altPrices.length} valor${c.altPrices.length > 1 ? 'es' : ''})` : ''}` : undefined,
                    })
                }
            }
        }
        knownCandidateIds.current = new Set(nextCandidates.map((c) => c.applicationId))
        firstLoad.current = false

        setCandidates(nextCandidates)
        void loadOffers(nextCandidates.map((c) => c.applicationId)).then(setOffers)

        if (rideRow.driver_id) {
            // O motorista aceito é sempre um dos candidatos (aceitar exige
            // ter se candidatado antes) — reaproveita a ficha já montada
            // acima em vez de buscar tudo de novo.
            const accepted = nextCandidates.find((c) => c.applicantId === rideRow.driver_id)
            if (accepted) {
                setDriver(accepted)
            } else {
                const p = profilesById.get(rideRow.driver_id)
                const vehicle = vehiclesById.get(rideRow.driver_id)
                setDriver({
                    applicationId: '', applicantId: rideRow.driver_id, status: 'accepted', proposedPrice: null, altPrices: [],
                    name: p?.name || null, profileSlug: p?.profileSlug || null, avatarUrl: getAvatarUrl(supabase, p?.avatar_url),
                    lat: null, lng: null, etaMin: null, etaDistanceKm: null, routeCoords: null,
                    carModel: vehicle?.car_model || null, carColor: vehicle?.car_color || null, carPlate: vehicle?.car_plate || null,
                    carPhotoUrl: vehicle?.car_photo_url ? supabase.storage.from('driver-car-photos').getPublicUrl(vehicle.car_photo_url).data.publicUrl : undefined,
                    services: vehicle?.services || [], seats: vehicle?.passenger_capacity ?? null, babySeat: !!vehicle?.has_baby_seat, ratingAvg: null, ratingCount: 0, lastComment: null, store: null,
                })
            }
        } else {
            setDriver(null)
        }

        setLoading(false)
    }, [rideId])

    useEffect(() => {
        load()
    }, [load])

    // Reforço além do tempo real: se a conexão de tempo real cair ou perder
    // um evento (acontece, sobretudo com o app em segundo plano no celular),
    // essa varredura periódica garante que um candidato novo apareça de
    // qualquer forma — mesmo padrão já usado em /aceitar-corridas.
    useEffect(() => {
        const poll = setInterval(load, 15000)
        return () => clearInterval(poll)
    }, [load])

    const lastStageRef = useRef({ enRoute: false, arrived: false, started: false })
    // Estado atual como ponto de partida: não toca som pelo que já tinha acontecido antes de abrir a tela.
    useEffect(() => {
        if (!ride) return
        lastStageRef.current = { enRoute: !!ride.driver_en_route, arrived: !!ride.driver_arrived_at, started: !!ride.ride_started_at }
    }, [ride?.id, ride?.driver_en_route, ride?.driver_arrived_at, ride?.ride_started_at])

    // ===== TEMPO REAL: candidaturas novas/alteradas e mudança de status do pedido =====
    useEffect(() => {
        const channel = supabase
            .channel(`ride-tracking-${rideId}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'ride_applications', filter: `ride_request_id=eq.${rideId}` },
                () => load()
            )
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'ride_requests', filter: `id=eq.${rideId}` },
                (payload) => {
                    const prevStatus = (payload.old as { status?: RideStatus } | null)?.status
                    const row = payload.new as { status?: RideStatus; driver_en_route?: boolean; driver_arrived_at?: string | null; ride_started_at?: string | null } | null
                    const newStatus = row?.status
                    if (newStatus && newStatus !== prevStatus) {
                        if (newStatus === 'accepted') { toast.success('Motorista escolhido! Ele está a caminho.'); playNotificationSound('default'); if (!row?.driver_en_route && !row?.driver_arrived_at) speak('Motorista aceito. Aguardando ele sair para te buscar.') }
                        if (newStatus === 'completed') { toast.success('Corrida concluída!'); playNotificationSound('completed'); speak('Corrida concluída. Obrigado por usar o iUser!') }
                        if (newStatus === 'cancelled') { toast.info('Pedido cancelado.'); playNotificationSound('default'); speak('Pedido cancelado.') }
                    }
                    // Etapas do motorista (som e voz só na mudança, não a cada atualização) —
                    // o cliente ouve exatamente o que está acontecendo, sem precisar olhar a tela.
                    const last = lastStageRef.current
                    if (row) {
                        if (row.ride_started_at && !last.started) { playNotificationSound('default'); speak('Corrida em andamento. Aproveite a viagem!') }
                        else if (row.driver_arrived_at && !last.arrived) { toast.success('O motorista chegou ao local!'); playNotificationSound('arrived'); speak('Motorista chegou! Confira a placa e a cor do carro antes de entrar.') }
                        else if (row.driver_en_route && !last.enRoute && !row.driver_arrived_at) { toast.info('O motorista saiu e está a caminho.'); playNotificationSound('default'); speak('Motorista a caminho. Ele já saiu para te buscar.') }
                        lastStageRef.current = { enRoute: !!row.driver_en_route, arrived: !!row.driver_arrived_at, started: !!row.ride_started_at }
                    }
                    load()
                }
            )
            .subscribe()

        return () => {
            supabase.removeChannel(channel)
        }
    }, [rideId, load])

    // ===== MAPA: uma única rota partida → chegada (vermelha), mais a conexão
    // de cada candidato até a partida, cada uma na sua própria cor =====
    const candidateMarkersRef = useRef<mapboxgl.Marker[]>([])
    const candidateLayerIdsRef = useRef<string[]>([])

    useEffect(() => {
        // `map.style` só some depois de `map.remove()` — pode acontecer entre
        // um render e o cleanup deste efeito (ex.: StrictMode remontando o
        // mapa da página, ou este painel desmontando bem na hora em que a
        // página também está trocando de mapa). Sem essa checagem, getLayer/
        // getSource explodem tentando ler propriedade de style undefined.
        if (!map || !mapReady || !ride || !map.style) return

        // Limpeza defensiva: some pelo ESTILO do mapa, não só pelo que o ref
        // acha que adicionou — se uma execução anterior travou no meio (ex.:
        // addSource com id duplicado lançando erro e abortando o forEach),
        // camadas/rotas de candidatos antigos ficariam presas no mapa pra
        // sempre. Isso garante começar de uma folha realmente limpa sempre.
        const staleIds = (map.getStyle()?.layers || [])
            .map((l) => l.id)
            .filter((id) => id === 'my-trip-route' || id.startsWith('candidate-route-'))
        staleIds.forEach((id) => {
            if (map.getLayer(id)) map.removeLayer(id)
            if (map.getSource(id)) map.removeSource(id)
        })
        candidateMarkersRef.current.forEach((m) => m.remove())
        candidateMarkersRef.current = []
        candidateLayerIdsRef.current = []

        const bounds = new mapboxgl.LngLatBounds()
        if (ride.origin_lat != null && ride.origin_lng != null) bounds.extend([ride.origin_lng, ride.origin_lat])
        if (ride.destination_lat != null && ride.destination_lng != null) bounds.extend([ride.destination_lng, ride.destination_lat])

        // Meu trajeto (partida → chegada) — uma rota só, sempre visível
        // enquanto existir. Sem alternativas, sem repetir por candidato.
        if (tripRouteCoords) {
            map.addSource('my-trip-route', {
                type: 'geojson',
                data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: tripRouteCoords } },
            })
            map.addLayer({
                id: 'my-trip-route',
                type: 'line',
                source: 'my-trip-route',
                // a rota inteira some quando a corrida começa (o trajeto que fica é o verde, encolhendo): nasce já escondida nesse caso
                layout: { 'line-join': 'round', 'line-cap': 'round', visibility: ride.ride_started_at ? 'none' : 'visible' },
                paint: { 'line-color': TRIP_ROUTE_COLOR, 'line-width': 5, 'line-opacity': 0.9 },
            })
            candidateLayerIdsRef.current.push('my-trip-route')
            tripRouteCoords.forEach((coord) => bounds.extend(coord as [number, number]))
        }

        // Conexão de cada candidato até a partida — só a perna dele, sem
        // repetir o trajeto partida → chegada (que já está desenhado acima).
        if (ride.status === 'pending') {
            const visible = candidates.filter(
                (c) => c.status === 'pending' && c.lat != null && c.lng != null && c.routeCoords
            )

            visible.forEach((c, i) => {
                const color = CANDIDATE_COLORS[i % CANDIDATE_COLORS.length]
                const layerId = `candidate-route-${c.applicationId}`

                map.addSource(layerId, {
                    type: 'geojson',
                    data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c.routeCoords! } },
                })
                map.addLayer({
                    id: layerId,
                    type: 'line',
                    source: layerId,
                    layout: { 'line-join': 'round', 'line-cap': 'round' },
                    paint: { 'line-color': color, 'line-width': 4, 'line-opacity': 0.9, 'line-dasharray': [2, 1.5] },
                })
                candidateLayerIdsRef.current.push(layerId)

                // antes de escolher, o passageiro vê o CARRO e o valor, não quem é (como na 99)
                const firstName = c.carModel || 'Motorista'
                const priceText = c.proposedPrice != null ? `R$ ${c.proposedPrice.toFixed(2)}` : '—'
                const etaText = c.etaMin != null ? `${Math.max(1, Math.round(c.etaMin))} min` : ''

                const el = document.createElement('div')
                el.style.cssText = 'display:flex;flex-direction:column;align-items:center;'
                el.innerHTML = `
                    <div style="background:${color};color:#fff;font-size:9px;font-weight:800;padding:3px 8px;border-radius:9999px;margin-bottom:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);text-align:center;line-height:1.3;">
                        <div>${firstName}</div>
                        <div style="font-weight:600;opacity:0.9;">${priceText}${etaText ? ' · ' + etaText : ''}</div>
                    </div>
                    <div style="width:32px;height:32px;border-radius:50%;background:${color};border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>
                `
                const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat([c.lng!, c.lat!]).addTo(map)
                candidateMarkersRef.current.push(marker)

                bounds.extend([c.lng!, c.lat!])
            })
        }

        // com a corrida aceita e a câmera seguindo o carro, não reenquadra tudo a cada atualização
        if (!bounds.isEmpty() && !(followCarRef.current && ride?.status === 'accepted')) {
            // O mapa agora tem sua própria área (a página divide a tela
            // entre mapa em cima e card embaixo, sem sobreposição), então a
            // margem só precisa ser um respiro normal — nada de reservar
            // espaço pro card, que não fica mais por cima do mapa.
            const padding = { top: 70, bottom: 40, left: 40, right: 40 }
            map.fitBounds(bounds, { padding, duration: 500 })
            onFitBounds?.(bounds, padding)
        }

        return () => {
            candidateMarkersRef.current.forEach((m) => m.remove())
            candidateMarkersRef.current = []
            if (map.style) {
                candidateLayerIdsRef.current.forEach((id) => {
                    if (map.getLayer(id)) map.removeLayer(id)
                    if (map.getSource(id)) map.removeSource(id)
                })
            }
            candidateLayerIdsRef.current = []
        }
    }, [map, mapReady, candidates, ride, tripRouteCoords])

    // ===== LOCALIZAÇÃO AO VIVO DO MOTORISTA ACEITO =====
    // Lida de driver_pricing (preenchida por /aceitar-corridas quando o
    // motorista ativa "Sincronização para motorista"). Realtime com
    // fallback de polling, mesmo padrão usado no resto do app.
    const rideStatus = ride?.status
    const rideDriverId = ride?.driver_id
    useEffect(() => {
        if (rideStatus !== 'accepted' || !rideDriverId) {
            setDriverLiveCoords(null)
            return
        }

        const fetchLive = async () => {
            const { data } = await supabase
                .from('driver_pricing')
                .select('live_lat, live_lng')
                .eq('driver_id', rideDriverId)
                .maybeSingle()
            if (data?.live_lat != null && data?.live_lng != null) {
                setDriverLiveCoords([data.live_lng, data.live_lat])
            }
        }
        fetchLive()

        const channel = supabase
            .channel(`driver-live-${rideDriverId}`)
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'driver_pricing', filter: `driver_id=eq.${rideDriverId}` },
                (payload) => {
                    const row = payload.new as { live_lat?: number | null; live_lng?: number | null }
                    if (row.live_lat != null && row.live_lng != null) setDriverLiveCoords([row.live_lng, row.live_lat])
                }
            )
            .subscribe()

        const poll = setInterval(fetchLive, 8000)

        return () => {
            supabase.removeChannel(channel)
            clearInterval(poll)
        }
    }, [rideStatus, rideDriverId])

    // ROTA AO VIVO do motorista até o próximo ponto (embarque antes de começar; destino depois), refeita a cada ~15 s ou quando o carro andou
    // 120 m. Dela saem o tempo e os horários de chegada (que mudam quando o carro para) e a linha que o passageiro vê no mapa.
    const [liveRoute, setLiveRoute] = useState<{ coords: [number, number][]; toNextMin: number } | null>(null)
    const liveRouteAtRef = useRef(0)
    const liveRouteFromRef = useRef<[number, number] | null>(null)
    useEffect(() => {
        if (!driverLiveCoords || !ride || ride.status !== 'accepted' || ride.origin_lat == null || ride.origin_lng == null || ride.destination_lat == null || ride.destination_lng == null) {
            setLiveRoute(null)
            return
        }
        const started = !!ride.ride_started_at
        const target: [number, number] = started ? [ride.destination_lng, ride.destination_lat] : [ride.origin_lng, ride.origin_lat]
        const from = liveRouteFromRef.current
        const movedM = from ? haversineKm(from, driverLiveCoords) * 1000 : Infinity
        const due = Date.now() - liveRouteAtRef.current > 15000 || movedM > 120
        if (!due) return
        liveRouteAtRef.current = Date.now()
        liveRouteFromRef.current = driverLiveCoords
        fetchRoute(driverLiveCoords, target)
            .then((r) => setLiveRoute({ coords: r.coords, toNextMin: r.durationMin }))
            .catch(() => {})
    }, [driverLiveCoords, ride])

    // a linha da rota ao vivo no mapa do passageiro (tracejada, azul): atualiza sem recriar o mapa
    useEffect(() => {
        if (!map || !mapReady) return
        const id = 'live-driver-route'
        // com a corrida começando, o trajeto vermelho inteiro sai do mapa: fica só o que falta (verde, encolhendo)
        if (map.getLayer('my-trip-route')) map.setLayoutProperty('my-trip-route', 'visibility', liveRoute && ride?.ride_started_at ? 'none' : 'visible')
        if (!liveRoute) {
            if (map.getLayer(id)) map.removeLayer(id)
            if (map.getSource(id)) map.removeSource(id)
            return
        }
        const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: liveRoute.coords } }
        const src = map.getSource(id)
        if (src) { (src as unknown as { setData: (d: unknown) => void }).setData(data); return }
        map.addSource(id, { type: 'geojson', data })
        map.addLayer({ id, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#16a34a', 'line-width': 6 } })
    }, [map, mapReady, liveRoute, ride?.ride_started_at])

    // a linha acompanha o carro a CADA posição nova (sem esperar a nova busca): o que já ficou para trás some
    useEffect(() => {
        if (!map || !mapReady || !liveRoute || !driverLiveCoords) return
        const src = map.getSource('live-driver-route') as unknown as { setData?: (d: unknown) => void } | undefined
        if (!src?.setData) return
        src.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trimRouteFrom(liveRoute.coords, driverLiveCoords) } })
    }, [map, mapReady, liveRoute, driverLiveCoords])

    // VOCÊ: o marcador é o seu GPS (só no seu aparelho, nunca é enviado) quando a permissão de localização já foi dada;
    // sem permissão ou sem sinal, fica no ponto de partida, com o nome "Local de partida".
    const [myGps, setMyGps] = useState<[number, number] | null>(null)
    useEffect(() => {
        if (!ride || ride.status !== 'accepted' || typeof navigator === 'undefined' || !navigator.geolocation) return
        let watchId: number | null = null
        let alive = true
        const start = () => {
            watchId = navigator.geolocation.watchPosition(
                (pos) => { if (alive) setMyGps([pos.coords.longitude, pos.coords.latitude]) },
                () => { if (alive) setMyGps(null) },
                { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
            )
        }
        // só liga o GPS se a permissão já foi dada (nunca pede de surpresa numa tela de acompanhamento)
        navigator.permissions?.query({ name: 'geolocation' as PermissionName })
            .then((st) => { if (st.state === 'granted') start() })
            .catch(() => {})
        return () => { alive = false; if (watchId != null) navigator.geolocation.clearWatch(watchId) }
    }, [ride?.status])

    const youMarkerRef = useRef<mapboxgl.Marker | null>(null)
    const youLabelRef = useRef<HTMLDivElement | null>(null)
    useEffect(() => {
        if (!map || !mapReady || !ride || ride.origin_lat == null || ride.origin_lng == null || ride.status !== 'accepted') {
            youMarkerRef.current?.remove(); youMarkerRef.current = null
            return
        }
        const at: [number, number] = myGps ?? [ride.origin_lng, ride.origin_lat]
        const label = myGps ? 'Você' : 'Local de partida'
        if (youMarkerRef.current) {
            youMarkerRef.current.setLngLat(at)
            if (youLabelRef.current) youLabelRef.current.textContent = label
            return
        }
        const el = document.createElement('div')
        el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;"><div data-label style="background:#16a34a;color:#fff;font-size:9px;font-weight:800;padding:2px 8px;border-radius:9999px;margin-bottom:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.35);">${label}</div><div style="width:16px;height:16px;border-radius:50%;background:#16a34a;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4);"></div></div>`
        youLabelRef.current = el.querySelector('[data-label]') as HTMLDivElement
        youMarkerRef.current = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(at).addTo(map)
    }, [map, mapReady, ride?.status, ride?.origin_lat, ride?.origin_lng, myGps])
    useEffect(() => () => { youMarkerRef.current?.remove(); youMarkerRef.current = null }, [])

    // CÂMERA QUE SEGUE O CARRO (como no mapa do motorista): fica no carro, inclinada e virada para a rota à frente.
    // Arrastar o mapa solta a câmera; o botão "Centralizado / Recentralizar" liga de novo.
    const [followCar, setFollowCar] = useState(true)
    const followCarRef = useRef(true)
    const bearingRef = useRef<number | null>(null)
    useEffect(() => { followCarRef.current = followCar }, [followCar])
    useEffect(() => {
        if (!map || !mapReady) return
        const off = () => setFollowCar(false)
        map.on('dragstart', off)
        return () => { map.off('dragstart', off) }
    }, [map, mapReady])
    useEffect(() => {
        if (!map || !mapReady || !followCar || !driverLiveCoords || !ride || ride.status !== 'accepted') return
        const origin: [number, number] | null = ride.origin_lat != null && ride.origin_lng != null ? [ride.origin_lng, ride.origin_lat] : null
        if (!ride.ride_started_at && origin && haversineKm(driverLiveCoords, origin) > 0.4) {
            // o carro ainda está longe: enquadra VOCÊ e o carro juntos (a rota verde entre os dois)
            const b = new mapboxgl.LngLatBounds(driverLiveCoords, driverLiveCoords)
            b.extend(origin)
            map.fitBounds(b, { padding: { top: 90, bottom: 60, left: 50, right: 50 }, maxZoom: 16, duration: 700 })
            return
        }
        const ahead = liveRoute ? aheadBearing(driverLiveCoords, liveRoute.coords) : null
        if (ahead != null) bearingRef.current = smoothBearing(bearingRef.current, ahead, 0.5)
        const h = map.getContainer().clientHeight
        map.easeTo({
            center: driverLiveCoords,
            bearing: bearingRef.current ?? map.getBearing(),
            pitch: 55,
            zoom: map.getZoom() < 16 ? 17 : map.getZoom(),
            padding: { top: Math.round(h * 0.38), bottom: 0, left: 0, right: 0 },
            duration: 800,
            essential: true,
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [map, mapReady, followCar, driverLiveCoords, liveRoute, ride?.status])

    // Marcador do motorista no mapa — separado do efeito principal acima pra
    // não reconstruir rotas/candidatos a cada atualização de posição.
    useEffect(() => {
        if (!map || !mapReady) return

        if (!driverLiveCoords) {
            driverMarkerRef.current?.remove()
            driverMarkerRef.current = null
            return
        }

        if (driverMarkerRef.current) {
            driverMarkerRef.current.setLngLat(driverLiveCoords)
        } else {
            const el = document.createElement('div')
            el.style.cssText = 'display:flex;flex-direction:column;align-items:center;'
            el.innerHTML = `
                <div style="background:#3b82f6;color:#fff;font-size:9px;font-weight:800;padding:2px 8px;border-radius:9999px;margin-bottom:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">Motorista</div>
                <div style="width:18px;height:18px;border-radius:50%;background:#3b82f6;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>
            `
            driverMarkerRef.current = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(driverLiveCoords).addTo(map)
        }
    }, [map, mapReady, driverLiveCoords])

    // Some com o marcador quando o mapa some/troca, ou quando este painel desmonta.
    useEffect(() => {
        return () => {
            driverMarkerRef.current?.remove()
            driverMarkerRef.current = null
        }
    }, [map])

    const candidateKey = candidates.map((c) => c.applicantId).join(',')
    useEffect(() => {
        if (!ride || ride.status !== 'pending' || ride.payment_method !== 'pix' || !candidateKey) { setPixApplicants(null); return }
        let alive = true
        supabase.rpc('get_ride_applicants_pix', { p_ride: ride.id }).then(({ data, error }) => {
            if (alive && !error) setPixApplicants(new Set(((data as string[] | null) || []).map(String)))
        })
        return () => { alive = false }
    }, [ride?.id, ride?.status, ride?.payment_method, candidateKey]) // eslint-disable-line react-hooks/exhaustive-deps

    const acceptCandidate = async (applicationId: string, applicantId: string, price?: number) => {
        setDecidingId(applicationId)
        try {
            // Escolher o motorista é uma operação do servidor: confere dono, candidatura real e corrida pendente
            const { error: rideError } = await supabase.rpc('select_ride_driver', { p_ride: rideId, p_application: applicationId, ...(price != null ? { p_price: price } : {}) })
            if (rideError) {
                if (/já foi decidido/i.test(rideError.message)) {
                    toast.error('Este pedido já foi decidido.')
                    load()
                    return
                }
                throw rideError
            }

            toast.success('Motorista escolhido!')
            load()

            // Best-effort: avisa o motorista aceito via push, independente de
            // onde ele esteja no app. Não bloqueia o fluxo se falhar.
            supabase.auth.getSession().then(({ data: { session } }) => {
                if (!session) return
                fetch('/api/push/send-ride-accepted', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${session.access_token}`,
                    },
                    body: JSON.stringify({ rideRequestId: rideId }),
                }).catch(() => { /* silencioso: notificação é best-effort */ })
            })
        } catch (err: any) {
            toast.error('Erro ao decidir candidatura: ' + (err.message || 'tente novamente'))
        } finally {
            setDecidingId(null)
        }
    }

    const rejectCandidate = async (applicationId: string) => {
        setDecidingId(applicationId)
        try {
            const { error } = await supabase.from('ride_applications').update({ status: 'rejected' }).eq('id', applicationId)
            if (error) throw error
            toast.success('Candidato recusado.')
            load()
        } catch (err: any) {
            toast.error('Erro ao recusar candidatura: ' + (err.message || 'tente novamente'))
        } finally {
            setDecidingId(null)
        }
    }

    const cancelRide = async () => {
        setCancelling(true)
        try {
            const { data, error } = await supabase
                .from('ride_requests')
                .update({ status: 'cancelled', cancelled_by: 'requester' })
                .eq('id', rideId)
                .in('status', ['pending', 'accepted'])
                .select('id')
            if (error) throw error
            // nada mudou (já tinha acabado, ou não era um pedido seu): não diga "cancelada" — confira de novo
            if (!data || data.length === 0) { toast.error('Não foi possível cancelar: a corrida já tinha mudado. Atualizamos a tela.'); onExit(); return }
            toast.success('Corrida cancelada.')
            notifyRideStatus(rideId, 'cancelled')
            notifyRideChanged()
            onExit()
        } catch (err: any) {
            toast.error('Erro ao cancelar: ' + (err.message || 'tente novamente'))
        } finally {
            setCancelling(false)
        }
    }

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
                <Spinner size={22} color={colors.textSecondary} />
                <span className="text-xs" style={{ color: colors.textSecondary }}>Carregando seu pedido...</span>
            </div>
        )
    }

    if (!ride) {
        return (
            <div className="flex flex-col items-center justify-center py-10 gap-3 text-center">
                <span className="text-sm" style={{ color: colors.textSecondary }}>Não encontramos esse pedido.</span>
                <button onClick={onExit} className="px-4 py-2 rounded-full text-xs font-bold" style={{ background: GRADIENT, color: '#fff' }}>
                    Fazer novo pedido
                </button>
            </div>
        )
    }

    // Status bem grande e dinâmico — reflete exatamente o que o motorista
    // mandou (saiu, chegou, iniciou a corrida), não só o status geral do
    // pedido (pending/accepted/completed), que é grosso demais pra isso.
    const bigStatus = (() => {
        if (ride.status === 'completed') return { label: 'Corrida concluída', sub: 'Obrigado por usar o iUser!', color: '#22c55e', icon: CheckCircle2 }
        if (ride.status === 'pending') {
            return candidates.length > 0
                ? { label: `${candidates.length} candidato${candidates.length > 1 ? 's' : ''} pra escolher`, sub: 'Compare e escolha um motorista abaixo', color: '#f97316', icon: Search }
                : { label: 'Buscando motorista', sub: 'Assim que alguém se candidatar, você vê aqui', color: '#f97316', icon: Search }
        }
        // accepted
        if (ride.ride_started_at) return { label: 'Corrida em andamento', sub: 'Aproveite a viagem!', color: '#22c55e', icon: Car }
        if (ride.driver_arrived_at) return { label: 'Motorista chegou!', sub: 'Confira a placa e a cor do carro antes de entrar', color: '#22c55e', icon: MapPin }
        if (ride.driver_en_route) return { label: 'Motorista a caminho', sub: 'Ele já saiu para te buscar', color: '#22c55e', icon: Car }
        return { label: 'Motorista aceito', sub: 'Aguardando ele sair para te buscar', color: '#f97316', icon: CheckCircle2 }
    })()
    const BigStatusIcon = bigStatus.icon

    // v4: o mesmo acompanhamento, num card compacto (sem mudar nenhuma regra: só a apresentação)
    if (v4) {
        const cancelado = ride.status === 'cancelled'
        // UM CARD POR VALOR: o motorista que mandou mais de um valor aparece um card para cada, cada um com um valor
        const candidatosV4: CandidatoV4[] = candidates.flatMap((c) => (c.proposedPrice != null ? [c.proposedPrice, ...c.altPrices] : [null as number | null]).map((vOne) => {
            const pickupEtaMin = c.etaMin != null ? Math.max(1, Math.round(c.etaMin)) : null
            const destArrival = pickupEtaMin != null ? formatClockTime(new Date(Date.now() + (pickupEtaMin + (ride.duration_min ?? 0)) * 60000)) : null
            const rating = c.ratingCount > 0 ? (c.ratingAvg || 0).toFixed(1).replace('.', ',') : null
            return {
                id: c.applicationId,
                applicantId: c.applicantId,
                carro: [c.carModel, c.carColor].filter(Boolean).join(' · ') || (VEHICLE_TYPE_LABELS[ride.vehicle_type as VehicleType] ?? 'Motorista'),
                foto: c.carPhotoUrl ?? null,
                nota: rating,
                etaMin: pickupEtaMin,
                termina: destArrival,
                precos: vOne != null ? [vOne] : [],
                status: c.status,
                decidindo: decidingId === c.applicationId,
                pix: ride.payment_method === 'pix' && pixApplicants ? (pixApplicants.has(c.applicantId) ? 'sim' : 'nao') : null,
            }
        }))
        const chegaEm = ride.status === 'accepted' && !ride.ride_started_at && liveRoute
            ? formatClockTime(new Date(Date.now() + liveRoute.toNextMin * 60000))
            : null
        return (
            <PedidoEstadoV4
                cor={cancelado ? '#ef4444' : bigStatus.color}
                titulo={cancelado ? 'Cancelado' : bigStatus.label}
                detalhe={cancelado ? '' : bigStatus.sub}
                ativo={ride.status === 'pending' || ride.status === 'accepted'}
                rota={`${shortAddress(ride.origin_address)} → ${shortAddress(ride.destination_address)}`}
                cancelado={cancelado}
                candidatos={ride.status === 'pending' ? candidatosV4 : []}
                motorista={ride.status === 'accepted' && driver ? {
                    nome: driver.profileSlug ? `@${driver.profileSlug}` : driver.name || 'Motorista',
                    placa: driver.carPlate ?? null,
                    foto: driver.avatarUrl ?? null,
                    carro: driver.carModel ?? null,
                } : null}
                chegaEm={chegaEm}
                podeCancelar={ride.status === 'pending' || ride.status === 'accepted'}
                cancelando={cancelling}
                onCancelar={cancelRide}
                onEscolher={(c, preco) => acceptCandidate(c.id, c.applicantId, c.precos.length ? preco : undefined)}
                onRecusar={(c) => rejectCandidate(c.id)}
                onVoltar={() => router.push('/homepage')}
                onCompartilhar={cancelado ? null : () => handleShareLink({
                    title: 'Acompanhe minha corrida no iUser',
                    text: 'Acompanhe o status da minha corrida em tempo real.',
                    url: `${window.location.origin}/acompanhar-corrida/${ride.share_token}`,
                })}
                fim={ride.status === 'completed' || cancelado ? { label: 'Fazer novo pedido', onClick: onExit } : null}
            />
        )
    }
    const vehicleIcon =
        ride.vehicle_type === 'moto' ? Motorbike :
        ride.vehicle_type === 'bicicleta' ? Bike :
        Car
    const VehicleIcon = vehicleIcon
    const roundedDriverRating = Math.round(driver?.ratingAvg || 0)

    return (
        <div className="flex flex-col gap-2.5">
            <div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-sm font-black" style={{ color: colors.textPrimary }}>Seu pedido</h2>
                        {ride.scheduled_for && (
                            <span
                                className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase"
                                style={{ background: `${colors.accent}15`, color: colors.accent }}
                            >
                                <CalendarClock size={11} />
                                {formatScheduledFor(ride.scheduled_for)}
                            </span>
                        )}
                    </div>
                    {ride.status !== 'cancelled' && (
                        <button
                            onClick={() => handleShareLink({
                                title: 'Acompanhe minha corrida no iUser',
                                text: 'Acompanhe o status da minha corrida em tempo real.',
                                url: `${window.location.origin}/acompanhar-corrida/${ride.share_token}`,
                            })}
                            className="flex items-center justify-center w-6 h-6 rounded-full flex-shrink-0"
                            style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }}
                            title="Compartilhar"
                        >
                            <Share2 size={12} />
                        </button>
                    )}
                </div>
                <p className="text-[11px] mt-0.5 truncate" style={{ color: colors.textSecondary }}>
                    {shortAddress(ride.origin_address)} → {shortAddress(ride.destination_address)}
                </p>
            </div>

            {/* Status, avaliação e preço — tudo como badge numa linha só */}
            <div className="flex items-center gap-1.5 flex-wrap">
                {ride.status === 'cancelled' ? (
                    <span className="flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-black" style={{ background: '#ef444415', color: '#ef4444' }}>
                        <XCircle size={11} />
                        Cancelado
                    </span>
                ) : (
                    <span
                        className="flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-black"
                        style={{ background: `${bigStatus.color}15`, color: bigStatus.color }}
                        title={bigStatus.sub}
                    >
                        <BigStatusIcon size={11} />
                        {bigStatus.label}
                    </span>
                )}
                {ride.status === 'accepted' && liveRoute && (() => {
                    const agora = Date.now()
                    const chega = formatClockTime(new Date(agora + liveRoute.toNextMin * 60000))
                    const termina = ride.ride_started_at ? null : formatClockTime(new Date(agora + (liveRoute.toNextMin + (ride.duration_min ?? 0)) * 60000))
                    return (
                        <span className="flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-black" style={{ background: '#3b82f61a', color: '#2563eb' }}>
                            <Clock size={11} />
                            {ride.ride_started_at ? `Chega ao destino às ${chega}` : `Motorista chega às ${chega}${termina ? ` · termina às ${termina}` : ''}`}
                        </span>
                    )
                })()}
                {ride.status === 'accepted' && map && (
                    <button
                        onClick={() => setFollowCar((v) => !v)}
                        aria-pressed={followCar}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black active:scale-95 transition"
                        style={followCar ? { background: '#22c55e22', color: '#16a34a', border: '1px solid #22c55e' } : { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff', border: '1px solid transparent' }}
                    >
                        {followCar ? 'Centralizado' : 'Recentralizar'}
                    </button>
                )}
                {ride.status === 'accepted' && driver && driver.ratingCount > 0 && (
                    <span className="flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-black" style={{ background: '#f9731615', color: '#f97316' }} title={`${driver.ratingCount} avaliação${driver.ratingCount > 1 ? 'ões' : ''}`}>
                        {'★'.repeat(roundedDriverRating)}{'☆'.repeat(5 - roundedDriverRating)} {(driver.ratingAvg || 0).toFixed(1)}
                    </span>
                )}
                {ride.status === 'accepted' && (ride.agreed_price ?? driver?.proposedPrice) != null && (
                    <span className="px-2 py-1 rounded-full text-[10px] font-black" style={{ background: '#22c55e15', color: '#16a34a' }} title="Valor combinado: o que as duas partes aceitaram">
                        Valor combinado · R$ {Number(ride.agreed_price ?? driver?.proposedPrice).toFixed(2)}
                    </span>
                )}
            </div>

            {/* Motorista aceito — ficha compacta e horizontal: foto do
                motorista REDONDA (o anel de borda é redondo) e a do carro ao lado, placa em
                destaque, e o resto (tipo de veículo, duração, serviços)
                só como ícone, tudo numa linha só. */}
            {ride.status === 'accepted' && driver && (
                <div className="grid grid-cols-2 gap-2 items-start">
                <div className="flex flex-col gap-2 px-3 py-2.5 rounded-xl min-w-0" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <PlanAvatarRing userId={ride.driver_id}>
                        {driver.avatarUrl ? (
                            <img src={driver.avatarUrl} className="w-9 h-9 rounded-full object-cover flex-shrink-0" alt="" />
                        ) : (
                            <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: GRADIENT, color: '#fff' }}>
                                <Car size={16} />
                            </div>
                        )}
                        </PlanAvatarRing>
                        {driver.carPhotoUrl ? (
                            <img src={driver.carPhotoUrl} className="w-9 h-9 rounded-lg object-cover flex-shrink-0" alt="" title={[driver.carModel, driver.carColor].filter(Boolean).join(' · ')} />
                        ) : (
                            <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: colors.surface, border: `1px solid ${colors.border}` }} title={[driver.carModel, driver.carColor].filter(Boolean).join(' · ') || 'Veículo não informado'}>
                                <Car size={15} style={{ color: colors.textSecondary }} />
                            </div>
                        )}
                        <p className="text-xs font-black truncate flex-1 min-w-0" style={{ color: colors.textPrimary }}>
                            {(driver.profileSlug ? `@${driver.profileSlug}` : driver.name || 'Motorista')}
                        </p>
                        {driver.carPlate && (
                            <span
                                className="flex-shrink-0 whitespace-nowrap text-[10px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded"
                                style={{ background: `${colors.border}60`, color: colors.textPrimary }}
                                title="Confira a placa e a cor do carro antes de entrar"
                            >
                                {driver.carPlate}
                            </span>
                        )}
                    </div>

                    {/* O que foi aceito, só em ícone — tipo de veículo, duração, serviços */}
                    <div className="flex items-center gap-1 flex-wrap">
                        <span className="flex items-center justify-center w-6 h-6 rounded-full flex-shrink-0" style={{ background: colors.surface, color: colors.textSecondary, border: `1px solid ${colors.border}` }} title={VEHICLE_TYPE_LABELS[ride.vehicle_type]}>
                            <VehicleIcon size={12} />
                        </span>
                        {ride.duration_min != null && (
                            <span className="flex items-center gap-0.5 h-6 px-1.5 rounded-full flex-shrink-0 text-[10px] font-bold" style={{ background: colors.surface, color: colors.textSecondary, border: `1px solid ${colors.border}` }} title="Duração estimada da viagem">
                                <Clock size={11} />
                                {Math.round(ride.duration_min)}min
                            </span>
                        )}
                        {driver.services.map((sid) => {
                            const opt = DRIVER_SERVICE_OPTIONS.find((o) => o.id === sid)
                            if (!opt) return null
                            const Icon = opt.icon
                            return (
                                <span key={sid} className="flex items-center justify-center w-6 h-6 rounded-full flex-shrink-0" style={{ background: colors.surface, color: colors.textSecondary, border: `1px solid ${colors.border}` }} title={opt.label}>
                                    <Icon size={12} />
                                </span>
                            )
                        })}
                    </div>

                    {/* Incentivo pra conhecer a lojinha do motorista, se ele tiver — compacto */}
                    {driver.store && (driver.store.slug || driver.profileSlug) && (
                        <a
                            href={`/${driver.store.slug || driver.profileSlug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 px-2 py-1.5 rounded-lg transition-opacity hover:opacity-85"
                            style={{ background: colors.surface, border: `1px solid ${colors.border}` }}
                        >
                            {driver.store.logoUrl ? (
                                <img src={driver.store.logoUrl} className="w-6 h-6 rounded-md object-cover flex-shrink-0" alt="" />
                            ) : (
                                <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: `${colors.border}30` }}>
                                    <Store size={12} style={{ color: colors.textSecondary }} />
                                </div>
                            )}
                            <p className="text-[10px] font-black truncate flex-1 min-w-0" style={{ color: colors.textPrimary }}>{driver.store.name}</p>
                            <span className="text-[9px] font-bold flex-shrink-0" style={{ color: colors.accent }}>Ver lojinha →</span>
                        </a>
                    )}
                </div>
                {/* Tempo de espera ao lado do motorista (sem rolar a tela): o passageiro pede, o motorista aprova */}
                <RideWaitBox rideId={ride.id} role="passenger" rideStarted={!!ride.ride_started_at} rideActive basePrice={ride.agreed_price ?? driver?.proposedPrice ?? null} />
                </div>
            )}

            {ride.extra_task_fee != null && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs" style={{ background: '#f9731615', color: colors.textPrimary }}>
                    <span>
                        + Tarefa extra do motorista ({ride.extra_task_minutes} min{ride.extra_task_description ? ` — ${ride.extra_task_description}` : ''}): <strong>R$ {ride.extra_task_fee.toFixed(2)}</strong>
                    </span>
                </div>
            )}

            {/* Pagando por Pix: a chave do motorista escolhido (ou o aviso de que ele ainda não cadastrou) */}
            {ride.status === 'accepted' && driver && ride.payment_method === 'pix' && (
                <RideDriverPix rideId={ride.id} driverName={driver.name} amount={ride.agreed_price ?? driver.proposedPrice ?? null} />
            )}


            {/* Chat com o motorista, enquanto a corrida está aceita */}
            {ride.status === 'accepted' && driver && (
                <RideChat rideId={ride.id} />
            )}

            {/* Candidatos, enquanto pendente */}
            {ride.status === 'pending' && (
                <div>
                    <h3 className="text-xs font-black mb-2" style={{ color: colors.textPrimary }}>
                        {candidates.length === 0 ? 'Aguardando candidatos...' : candidates.length === 1 ? '1 motorista se candidatou' : `${candidates.length} motoristas se candidataram`}
                    </h3>
                    {candidates.length === 0 ? (
                        <div className="flex items-center gap-2 px-3 py-3 rounded-xl" style={{ background: `${colors.border}30` }}>
                            <Spinner size={14} color={colors.textSecondary} />
                            <span className="text-xs" style={{ color: colors.textSecondary }}>Assim que um motorista se candidatar, ele aparece aqui.</span>
                        </div>
                    ) : (
                        <>
                        {/* Como na 99: cada candidato é um CARRO com nota, tempo e o(s) valor(es) — sem nome, foto, @ nem placa até o passageiro escolher
                            (depois de escolhido aparece a ficha completa do motorista). Se ele mandou mais de um valor, o passageiro toca no que quer. */}
                        <div className="flex gap-2.5 overflow-x-auto snap-x -mx-4 px-4 pb-1 scroll-pl-4" style={{ scrollbarWidth: 'none' }}>
                            {candidates.flatMap((c, i) => (c.proposedPrice != null ? [c.proposedPrice, ...c.altPrices] : [null as number | null]).map((vOne, k) => {
                                const pickupEtaMin = c.etaMin != null ? Math.max(1, Math.round(c.etaMin)) : null
                                const destArrival = pickupEtaMin != null ? formatClockTime(new Date(Date.now() + (pickupEtaMin + (ride.duration_min ?? 0)) * 60000)) : null
                                const color = CANDIDATE_COLORS[i % CANDIDATE_COLORS.length]
                                const rating = c.ratingCount > 0 ? (c.ratingAvg || 0).toFixed(1).replace('.', ',') : null
                                const car = [c.carModel, c.carColor].filter(Boolean).join(' · ') || (VEHICLE_TYPE_LABELS[ride.vehicle_type as VehicleType] ?? 'Motorista')
                                // UM valor por card: o motorista que mandou 2 ou 3 valores aparece em 2 ou 3 cards
                                const prices = vOne != null ? [vOne] : []
                                const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
                                const deciding = decidingId === c.applicationId
                                return (
                                    <div key={`${c.applicationId}-${k}`} className="snap-start flex-shrink-0 w-[252px] rounded-2xl p-2.5 flex flex-col gap-2 min-w-0" style={{ background: colors.surface, border: `1px solid ${colors.border}`, borderLeft: `4px solid ${color}` }}>
                                        <div className="flex items-center gap-3 min-w-0">
                                            {c.carPhotoUrl
                                                ? <img src={c.carPhotoUrl} className="w-11 h-11 rounded-xl object-cover flex-shrink-0" alt="" />
                                                : <span className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${color}22`, color }}><Car size={24} /></span>}
                                            <div className="min-w-0 flex-1">
                                                <p className="text-[14px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{car}</p>
                                                <p className="text-[12px] font-bold mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5" style={{ color: colors.textSecondary }}>
                                                    {rating && <span style={{ color: '#f59e0b' }}>★ {rating}<span style={{ color: colors.textSecondary }}> ({c.ratingCount})</span></span>}
                                                    {pickupEtaMin != null && <span className="inline-flex items-center gap-0.5"><Clock size={11} />chega em {pickupEtaMin} min</span>}
                                                    {destArrival && <span>· termina às {destArrival}</span>}
                                                </p>
                                                {/* o que o carro TEM e o que NÃO tem (ar, Wi-Fi, carregador, som, pet), lugares e cadeirinha: o passageiro compara antes de escolher */}
                                                <div className="mt-1.5"><CarAmenities services={c.services} seats={c.seats} babySeat={c.babySeat} compact /></div>
                                                {ride.payment_method === 'pix' && pixApplicants && (
                                                    <p className="mt-1.5 text-[11px] font-black" style={{ color: pixApplicants.has(c.applicantId) ? '#16a34a' : '#b45309' }}>
                                                        {pixApplicants.has(c.applicantId) ? '✓ Recebe por Pix' : 'Ainda sem Pix cadastrado · combine o pagamento'}
                                                    </p>
                                                )}
                                            </div>
                                            {c.status === 'pending' && !deciding && (
                                                <button onClick={() => rejectCandidate(c.applicationId)} className="w-8 h-8 flex-shrink-0 flex items-center justify-center rounded-full" style={{ background: `${colors.border}40`, color: colors.textSecondary }} aria-label="Recusar este motorista">
                                                    <X size={14} />
                                                </button>
                                            )}
                                        </div>
                                        {c.status !== 'pending' ? (
                                            <span className="text-[11px] font-black uppercase" style={{ color: c.status === 'accepted' ? '#22c55e' : colors.textSecondary }}>{c.status === 'accepted' ? 'Aceito' : 'Recusado'}</span>
                                        ) : deciding ? (
                                            <div className="flex justify-center py-2"><Spinner size={16} color={colors.textSecondary} /></div>
                                        ) : prices.length <= 1 ? (
                                            <button onClick={() => acceptCandidate(c.applicationId, c.applicantId, prices[0])} className="h-11 rounded-full text-[14px] font-black text-white flex items-center justify-center gap-1.5 active:scale-[0.98] transition" style={{ background: '#22c55e' }}>
                                                <Check size={15} />{prices[0] != null ? `Escolher · ${brl(prices[0])}` : 'Escolher'}
                                            </button>
                                        ) : (
                                            <div>
                                                <p className="text-[11px] font-bold mb-1.5" style={{ color: colors.textSecondary }}>Escolha o valor</p>
                                                <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${prices.length}, minmax(0, 1fr))` }}>
                                                    {prices.map((v, k) => (
                                                        <button key={v} onClick={() => acceptCandidate(c.applicationId, c.applicantId, v)} className="h-12 rounded-2xl flex flex-col items-center justify-center active:scale-[0.97] transition"
                                                            style={k === 0 ? { background: '#22c55e', color: '#fff' } : { background: '#22c55e14', color: '#15803d', border: '1.5px solid #22c55e66' }}>
                                                            <span className="text-[15px] font-black tabular-nums leading-tight">{brl(v)}</span>
                                                            {k === 0 && <span className="text-[9px] font-bold opacity-90 leading-tight">menor</span>}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {/* o passageiro não faz oferta: aparecem só os valores dos motoristas (os botões Escolher) */}
                                    </div>
                                )
                            }))}
                        </div>
                        </>
                    )}
                </div>
            )}

            {(ride.status === 'pending' || ride.status === 'accepted') && (
                <button
                    onClick={cancelRide}
                    disabled={cancelling}
                    className="w-full py-3 rounded-full font-bold text-xs disabled:opacity-50"
                    style={{ color: '#ef4444', border: `1px solid #ef444440` }}
                >
                    {cancelling ? <Spinner size={14} /> : 'Cancelar corrida'}
                </button>
            )}

            {(ride.status === 'completed' || ride.status === 'cancelled') && (
                <button
                    onClick={onExit}
                    className="w-full py-3 rounded-full font-black text-sm"
                    style={{ background: GRADIENT, color: '#fff' }}
                >
                    Fazer novo pedido
                </button>
            )}
        </div>
    )
}
