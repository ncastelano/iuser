// components/DriverRideAlertListener.tsx
'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { playNotificationSound } from '@/lib/rideAlertSound'
import { ridesAcceptableForVehicleKind, rideAcceptsAnyVehicle, kindForRideType, type VehicleKind, type VehicleType } from '@/lib/rideVehicle'
import { computeRideTariffs, type RideTariffSource } from '@/lib/rideTariffs'
import { PLATFORM_DEFAULT_PRICING_BY_VEHICLE, computePickupFee } from '@/lib/driverPricing'
import { haversineKm } from '@/lib/mapboxRoute'
import { loadPlatformTariffs } from '@/lib/platformTariffs'
import type { AlertOption } from '@/components/NewRideAlertCard'
import type { OfferRide } from '@/components/AceitarCorridas/RideOfferCard'
import { DriverRidesWindow } from '@/components/DriverRidesWindow'
import { DRIVER_RIDES_TOAST_ID, RIDE_WINDOW_PREF_EVENT, driverRides, pedidosDaJanela } from '@/lib/driverRidesWindow'
import { isAlertRedundant } from '@/lib/alertSuppression'
import { onDriverMode } from '@/lib/driverMode'
import { effectiveTimeRate, loadDefaultMinHourly, loadEarningGoal, loadMinRideFare, loadRideMinimum, platformFloor, round2, timeFare } from '@/modules/negotiation'

const rideKindOf = (ride: { vehicle_type?: string | null }) => kindForRideType((ride.vehicle_type as VehicleType) || 'carro')

// A janela "Pedidos agora" fica na tela até a pessoa MINIMIZAR (ou dispensar cada pedido). Ver lib/driverRidesWindow.
const WINDOW_STAY_MS = 24 * 60 * 60 * 1000

// Mostra/recolhe a janela conforme o estado: com pedido visível e janela aberta = um aviso com todos; senão some.
function syncWindow() {
    const snap = driverRides.get()
    // na página que já lista as corridas (Canal do Motorista) a janela não aparece por cima: a lista está na tela
    const here = typeof window !== 'undefined' ? window.location.pathname : null
    if (pedidosDaJanela(snap.visible, here).length > 0 && snap.expanded && !isAlertRedundant('new_ride', here)) {
        toast.custom(() => <DriverRidesWindow />, { id: DRIVER_RIDES_TOAST_ID, duration: WINDOW_STAY_MS, title: 'Pedidos agora', icon: '🚗' })
    } else {
        toast.dismiss(DRIVER_RIDES_TOAST_ID)
    }
}

// Global, montado em providers.tsx: com o modo motorista ligado, toca o som e
// avisa (toast com atalho) quando um pedido de corrida novo entra, em QUALQUER
// página do app. O push (mesmo com o app fechado) é enviado pelo servidor; isto
// cobre o app aberto. Em /aceitar-corridas e em /entregas a própria página já avisa.
export function DriverRideAlertListener() {
    const { userId } = useProfile()
    const pathname = usePathname()
    const pathRef = useRef(pathname)
    pathRef.current = pathname
    // modo motorista desligado = a janela esvazia; ligar/desligar refaz a escuta na hora
    const [modeTick, setModeTick] = useState(0)
    useEffect(() => onDriverMode((active) => {
        if (!active) driverRides.clear()
        setModeTick((n) => n + 1)
    }), [])
    useEffect(() => driverRides.subscribe(syncWindow), [])
    useEffect(() => {
        const h = () => setModeTick((n) => n + 1)
        window.addEventListener(RIDE_WINDOW_PREF_EVENT, h)
        return () => window.removeEventListener(RIDE_WINDOW_PREF_EVENT, h)
    }, [])
    // trocar de página mostra ou esconde a janela conforme a página (ver syncWindow)
    useEffect(() => { syncWindow() }, [pathname])

    useEffect(() => {
        if (!userId) return
        let cancelled = false
        let channel: ReturnType<typeof supabase.channel> | null = null

        const setup = async () => {
            const [{ data: pricing }, { data: vehicleRows }] = await Promise.all([
                supabase.from('driver_pricing').select('driver_mode_active, alert_sound_enabled, pricing_mode, base_distance_km, base_fee, price_per_km_after_base, extra_fee_pessoa, extra_fee_animal, extra_fee_objeto, extra_fee_condominio, extra_fee_compras, extra_fee_necessidade_especial, extra_fee_pet_sem_caixa, extra_fee_entrega_interna, extra_fee_ar_condicionado, live_lat, live_lng, live_updated_at, alert_window_enabled').eq('driver_id', userId).maybeSingle(),
                supabase.from('driver_vehicles').select('vehicle_kind').eq('driver_id', userId),
            ])
            if (cancelled || !pricing?.driver_mode_active) return
            // aviso na tela desligado (Canal do Motorista → Painel): nenhum pedido aparece por cima; ligar de novo refaz esta escuta
            if (pricing.alert_window_enabled === false) { driverRides.clear(); return }
            await loadPlatformTariffs(supabase)
            const [minPerMinute, defaultHourly, goal] = await Promise.all([loadRideMinimum(), loadDefaultMinHourly(), loadEarningGoal(userId), loadMinRideFare()])
            const ownMinHourly = goal.isDefault ? null : goal.minHourly

            // Só avisa de corridas que o veículo cadastrado do motorista atende —
            // sem isso, um motorista de moto/bicicleta era avisado de toda corrida
            // nova, mesmo as que precisam de carro (ex: mais de uma pessoa).
            const vehicleKinds = (vehicleRows || []).map((v) => v.vehicle_kind as VehicleKind)
            if (vehicleKinds.length === 0) vehicleKinds.push('carro')
            const acceptableVehicleTypes = new Set(vehicleKinds.flatMap((k) => ridesAcceptableForVehicleKind(k)))

            const seenRides = new Set<string>()
            // Põe UMA corrida (oferta aberta ou chamada para este motorista) na janela "Pedidos agora". Dedupe por corrida: INSERT e UPDATE podem chegar para a mesma.
            const showRide = async (ride: RideTariffSource & { id: string; requester_id?: string; preferred_driver_id?: string | null; status?: string; origin_address?: string; destination_address?: string; offered_price?: number | null }, opts?: { silent?: boolean }) => {
                if (seenRides.has(ride.id)) return
                seenRides.add(ride.id)
                if (ride.requester_id === userId) return
                if (ride.status && ride.status !== 'pending') return
                const isCalled = !!ride.preferred_driver_id && ride.preferred_driver_id === userId
                if (driverRides.isMinimized(ride.id)) return   // a pessoa já minimizou/dispensou este pedido
                if (ride.vehicle_type && !rideAcceptsAnyVehicle(ride.vehicle_type) && !acceptableVehicleTypes.has(ride.vehicle_type)) return
                if (isAlertRedundant('new_ride', pathRef.current)) return   // a página já mostra as corridas/entregas abertas (lib/alertSuppression)
                // MODO MOTORISTA DESLIGADO = nenhum aviso: confere de novo AGORA (a escuta pode ter sido montada com o modo ligado e a pessoa desligar depois, em outro aparelho ou aba)
                const { data: modeNow } = await supabase.from('driver_pricing').select('driver_mode_active').eq('driver_id', userId).maybeSingle()
                if (cancelled || !modeNow?.driver_mode_active) return
                // candidatura de passageiro não abre janela na v4 (pedidosDaJanela): também não toca
                const semJanela = !!pathRef.current?.startsWith('/homepage') && !isCalled && !(ride as { order_id?: string | null }).order_id && (ride.ride_type ?? 'pessoa') === 'pessoa'
                if (pricing.alert_sound_enabled !== false && !opts?.silent && !semJanela) playNotificationSound('new_ride')
                const short = (a?: string) => (a || '').split(',')[0]
                const description = ride.origin_address ? `${short(ride.origin_address)} → ${short(ride.destination_address)}` : undefined
                // Card na própria notificação: as tarifas que o motorista TEM (Tarifa iUser, Por km se for dele, Por tempo — a dele ou o padrão do iUser), a cor de
                // como a corrida paga e o candidatar por deslize. Os valores levam o deslocamento até a partida quando a posição ao vivo é recente (mesma conta da
                // lista) e NUNCA ficam abaixo do mínimo de uma corrida (R$ 8,00) nem de minutos × mínimo por minuto.
                const { platformPrice: platTrip, customPrice: kmTrip, preferredPrice, timeRate, timeExtras, customShape } = computeRideTariffs(ride, pricing)
                const r = ride as RideTariffSource & { duration_min?: number | null; origin_lat?: number | null; origin_lng?: number | null; passenger_offer?: number | null }
                const tripMin = r.duration_min != null ? Number(r.duration_min) : r.distance_km != null ? (Number(r.distance_km) / 40) * 60 : null
                const liveFresh = pricing.live_lat != null && pricing.live_lng != null && pricing.live_updated_at && Date.now() - new Date(pricing.live_updated_at).getTime() < 30 * 60_000
                const pickupKm = liveFresh && r.origin_lat != null && r.origin_lng != null
                    ? haversineKm([Number(pricing.live_lng), Number(pricing.live_lat)], [Number(r.origin_lng), Number(r.origin_lat)]) * 1.3
                    : null
                const minutes = tripMin != null ? tripMin + (pickupKm != null ? (pickupKm / 40) * 60 : 0) : null
                const floor = ride.offered_price != null ? 0 : platformFloor(minutes, minPerMinute, undefined, r.distance_km != null ? Number(r.distance_km) : null)
                const platShape = PLATFORM_DEFAULT_PRICING_BY_VEHICLE[rideKindOf(ride)]
                const platformPrice = round2(Math.max(platTrip + (pickupKm != null ? computePickupFee(platShape, pickupKm) : 0), floor))
                const customPrice = kmTrip != null ? round2(Math.max(kmTrip + (pickupKm != null && customShape ? computePickupFee(customShape, pickupKm) : 0), floor)) : null
                const ownRate = timeRate != null && timeRate > 0 ? timeRate : null
                const rate = effectiveTimeRate(ownRate, defaultHourly)
                const timeBase = ride.offered_price == null ? timeFare(minutes, rate, timeExtras) : null
                const timePrice = timeBase != null ? round2(Math.max(timeBase, floor)) : null
                const passengerOffer = ride.offered_price == null && r.passenger_offer != null ? Number(r.passenger_offer) : null
                const options: AlertOption[] = [
                    ...(passengerOffer != null ? [{ key: 'offer' as const, label: 'Oferta', value: passengerOffer, tag: 'do passageiro' }] : []),
                    { key: 'platform' as const, label: 'Tarifa iUser', value: platformPrice },
                    ...(customPrice != null ? [{ key: 'km' as const, label: 'Por km', value: customPrice, tag: 'sua tarifa' }] : []),
                    ...(timePrice != null ? [{ key: 'time' as const, label: 'Por tempo', value: timePrice, tag: ownRate ? 'sua tarifa' : 'padrão iUser' }] : []),
                ]
                const passengerOfferCard = ride.offered_price == null && r.passenger_offer != null ? Number(r.passenger_offer) : null
                driverRides.add({
                    id: ride.id,
                    isCalled,
                    card: {
                        ride: ride as unknown as OfferRide,
                        requester: { id: ride.requester_id ?? null, name: null, slug: null, avatarUrl: undefined, rating: { avg: 0, count: 0 } },
                        price: ride.offered_price != null ? Number(ride.offered_price) : (passengerOfferCard ?? platformPrice),
                        reference: platformPrice,
                        fromPassenger: passengerOfferCard != null,
                        approx: ride.offered_price == null && passengerOfferCard == null && !liveFresh,
                        totalMin: minutes,
                        toPickup: { km: pickupKm, min: pickupKm != null ? (pickupKm / 40) * 60 : null, hasGps: liveFresh },
                        trip: { km: r.distance_km != null ? Number(r.distance_km) : null, min: tripMin },
                        originLat: r.origin_lat != null ? Number(r.origin_lat) : null,
                        originLng: r.origin_lng != null ? Number(r.origin_lng) : null,
                        destLat: (r as { destination_lat?: number | null }).destination_lat != null ? Number((r as { destination_lat?: number | null }).destination_lat) : null,
                        destLng: (r as { destination_lng?: number | null }).destination_lng != null ? Number((r as { destination_lng?: number | null }).destination_lng) : null,
                    },
                    originAddress: ride.origin_address,
                    destinationAddress: ride.destination_address,
                    options,
                    offeredPrice: ride.offered_price != null ? Number(ride.offered_price) : null,
                    platformPrice,
                    minutes,
                    tripMin,
                    tripKm: r.distance_km != null ? Number(r.distance_km) : null,
                    ownMinHourly,
                    floorPerHour: minPerMinute * 60,
                })

                // Além do toast (só existe enquanto o app está aberto), dispara
                // também a notificação na barra do sistema na hora, direto pelo
                // navegador - não depende do push do servidor ter chegado (rede,
                // fila etc.), e usa a MESMA tag da corrida pra não duplicar caso
                // o push do servidor também chegue. Quem monta a notificação (com
                // os botões de valor) é o service worker, o mesmo código do push.
                if (!opts?.silent && typeof window !== 'undefined' && 'serviceWorker' in navigator && Notification.permission === 'granted') {
                    navigator.serviceWorker.ready.then((registration) => {
                        const payload = {
                            title: 'Nova corrida disponível!',
                            body: description || '',
                            url: `/aceitar-corridas/mapa?ride=${ride.id}`,
                            tag: `new-ride-${ride.id}`,
                            urgent: true,
                            rideAlert: { rideId: ride.id, platformPrice, customPrice, preferredPrice: Math.max(preferredPrice, floor), offeredPrice: ride.offered_price != null ? Number(ride.offered_price) : null },
                        }
                        if (registration.active) registration.active.postMessage({ type: 'show-ride-alert', payload })
                    }).catch(() => {})
                }
            }

            channel = supabase
                .channel(`driver-new-ride-alert-${userId}`)
                .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_offers' }, (payload) => {
                    void showRide(payload.new as Parameters<typeof showRide>[0])
                })
                // corrida chamada para este motorista DEPOIS de criada (o pedido privado grava o motorista chamado em seguida)
                .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ride_offers' }, (payload) => {
                    const next = payload.new as Parameters<typeof showRide>[0]
                    if (next?.preferred_driver_id === userId && next.status === 'pending') void showRide(next)
                })
                .subscribe()

            // pedidos ainda abertos de antes (a página foi recarregada): entram na janela sem tocar o som; os minimizados ficam de fora
            const { data: pendingRides } = await supabase
                .from('ride_offers')
                .select('*')
                .or(`preferred_driver_id.eq.${userId},preferred_driver_id.is.null`)
                .eq('status', 'pending')
                .order('created_at', { ascending: false })
                .limit(20)
            if (!cancelled) for (const ride of (pendingRides as Parameters<typeof showRide>[0][] | null) || []) void showRide(ride, { silent: true })
        }
        setup()

        return () => {
            cancelled = true
            if (channel) supabase.removeChannel(channel)
        }
    }, [userId, pathname, modeTick])

    return null
}
