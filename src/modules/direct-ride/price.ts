// modules/direct-ride/price.ts — SERVIDOR: os carros disponíveis perto da partida, cada um com o valor da tarifa que o MOTORISTA escolheu.
// Só o servidor calcula (chave de serviço); o passageiro recebe o número final, nunca a tarifa, o nome da pessoa nem a posição. Contas puras em domain.ts.
import type { SupabaseClient } from '@supabase/supabase-js'
import { getEffectivePricing, computeRideExtras, type DriverPricingRow } from '@/lib/driverPricing'
import { loadPlatformTariffs } from '@/lib/platformTariffs'
import { parseQuote, quoteModeClientLabel } from '../driver-profile/domain.ts'
import { PICKUP_RADIUS_KM, closedPrice, pickupOf, type Kind, type PriceSettings } from './domain.ts'

const MAX_CARS = 12
const FRESH_MS = 10 * 60 * 1000

export interface CarOffer {
    driverId: string; vehicleKind: string; carBrand: string | null; carModel: string | null; carColor: string | null; carPhotoPath: string | null
    /** a selfie do motorista, SÓ quando ele permitiu mostrar o rosto */
    facePhotoPath: string | null
    ratingAvg: number | null; ratingCount: number; rides: number; etaMin: number; price: number; modeLabel: string
    /** o que o veículo oferece (lib/driverServices) e se tem cadeirinha */
    services: string[]; babySeat: boolean
}
export interface TripInput { origin: { lat: number; lng: number }; km: number; minutes: number }

async function readSettings(admin: SupabaseClient): Promise<PriceSettings> {
    const { data } = await admin.from('ride_negotiation_settings').select('min_per_minute, min_ride_fare, default_min_hourly').limit(1).maybeSingle()
    return { minPerMinute: Number(data?.min_per_minute ?? 40 / 60), minFare: Number(data?.min_ride_fare ?? 8), defaultHourly: Number(data?.default_min_hourly ?? 40) }
}

type Row = DriverPricingRow & { driver_id: string; live_lat: number; live_lng: number; profile_quote: string | null; pricing_mode: string | null; show_face_to_passenger?: boolean }

function priceRow(row: Row, kind: Kind, trip: TripInput, s: PriceSettings): { price: number; etaMin: number; modeLabel: string } | null {
    const pickup = pickupOf({ lat: row.live_lat, lng: row.live_lng }, trip.origin)
    if (pickup.km > PICKUP_RADIUS_KM) return null
    // o jeito de cobrar que ele escolheu em Tarifa → "Valor do botão"; sem escolha: tarifa própria = por km, senão Tarifa iUser (igual a get_driver_public_quote)
    const quote = parseQuote({ ...row, mode: row.profile_quote ?? (row.pricing_mode === 'custom' ? 'km' : 'platform') })!
    const shape = getEffectivePricing(quote.row as unknown as DriverPricingRow, kind)
    const price = closedPrice(quote, shape, trip, pickup, s, computeRideExtras('pessoa', {}, shape))
    return price == null ? null : { price, etaMin: Math.max(1, Math.round(pickup.minutes)), modeLabel: quoteModeClientLabel(quote.mode) }
}

/** Os carros livres perto da partida, do(s) tipo(s) pedido(s). `only` = conferir um motorista só (na hora de chamar); `exclude` = quem já recusou */
export async function carOffers(admin: SupabaseClient, trip: TripInput, kinds: Kind[], opts: { requesterId: string; exclude?: string[]; only?: string }): Promise<CarOffer[]> {
    let q = admin.from('driver_pricing').select('*').eq('driver_mode_active', true).eq('live_location_sync', true)
        .gte('live_updated_at', new Date(Date.now() - FRESH_MS).toISOString())
        // recorte grosseiro pela posição, no banco (~20 km): a cidade inteira não vem para cá
        .gte('live_lat', trip.origin.lat - 0.2).lte('live_lat', trip.origin.lat + 0.2).gte('live_lng', trip.origin.lng - 0.2).lte('live_lng', trip.origin.lng + 0.2)
    if (opts.only) q = q.eq('driver_id', opts.only)
    const [{ data: pricing, error }, s] = await Promise.all([q.limit(400), readSettings(admin), loadPlatformTariffs(admin as unknown as { from: (t: string) => any })])
    if (error) throw error
    const fora = new Set([opts.requesterId, ...(opts.exclude ?? [])])
    const perto = ((pricing || []) as Row[]).filter((p) => !fora.has(p.driver_id))
        .map((p) => ({ p, km: pickupOf({ lat: p.live_lat, lng: p.live_lng }, trip.origin).km })).filter((x) => x.km <= PICKUP_RADIUS_KM).sort((a, b) => a.km - b.km).slice(0, 80)
    if (perto.length === 0) return []
    const ids = perto.map((x) => x.p.driver_id)
    // livres, com plano e sem dívida: a mesma regra que o banco cobra no aceite, para não oferecer carro que não pode vir
    const [{ data: livres, error: e2 }, { data: vehicles, error: e3 }] = await Promise.all([
        admin.rpc('direct_available_drivers', { p_drivers: ids }),
        admin.from('driver_vehicles').select('driver_id, vehicle_kind, car_brand, car_model, car_color, car_photo_url, driver_photo_url, services, has_baby_seat').in('driver_id', ids).in('vehicle_kind', kinds),
    ])
    if (e2 || e3) throw e2 || e3
    const livre = new Set(((livres || []) as { driver_id: string }[]).map((x) => x.driver_id))
    const base: Omit<CarOffer, 'ratingAvg' | 'ratingCount' | 'rides'>[] = []
    for (const { p } of perto) {
        if (!livre.has(p.driver_id)) continue
        for (const v of ((vehicles || []) as any[]).filter((x) => x.driver_id === p.driver_id)) {
            const c = priceRow(p, v.vehicle_kind, trip, s)
            if (c) base.push({ driverId: p.driver_id, vehicleKind: v.vehicle_kind, carBrand: v.car_brand ?? null, carModel: v.car_model ?? null, carColor: v.car_color ?? null,
                carPhotoPath: v.car_photo_url ?? null, facePhotoPath: p.show_face_to_passenger && v.driver_photo_url ? v.driver_photo_url : null,
                services: Array.isArray(v.services) ? v.services : [], babySeat: v.has_baby_seat === true, ...c })
        }
    }
    const lista = base.sort((a, b) => a.etaMin - b.etaMin).slice(0, MAX_CARS)
    const stats = await Promise.all(lista.map((c) => admin.rpc('get_driver_public_stats', { p_driver: c.driverId })))
    return lista.map((c, i) => {
        const st = (Array.isArray(stats[i].data) ? stats[i].data[0] : stats[i].data) as { rides_completed?: number; rating_avg?: number | null; rating_count?: number } | null
        return { ...c, ratingAvg: st?.rating_avg != null ? Number(st.rating_avg) : null, ratingCount: Number(st?.rating_count ?? 0), rides: Number(st?.rides_completed ?? 0) }
    })
}
