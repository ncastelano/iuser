// modules/direct-ride/price.ts — SERVIDOR: os carros disponíveis perto da partida, cada um com o valor da tarifa que o MOTORISTA escolheu.
// Só o servidor calcula (chave de serviço); o passageiro recebe o número final, nunca a tarifa, o nome da pessoa nem a posição. Contas puras em domain.ts.
import type { SupabaseClient } from '@supabase/supabase-js'
import { getEffectivePricing, computeRideExtras, type DriverPricingRow } from '@/lib/driverPricing'
import { loadPlatformTariffs } from '@/lib/platformTariffs'
import { parseQuote, quoteModeClientLabel } from '../driver-profile/domain.ts'
import { closedPrice, pickupOf, type Kind, type PriceSettings } from './domain.ts'

const MAX_CARS = 30
/** sem posição ao vivo não se sabe onde o carro está: o valor conta um deslocamento padrão até a partida */
const PICKUP_PADRAO_KM = 3

export interface CarOffer {
    driverId: string; vehicleKind: string; carBrand: string | null; carModel: string | null; carColor: string | null; carPhotoPath: string | null
    /** a selfie do motorista, SÓ quando ele permitiu mostrar o rosto */
    facePhotoPath: string | null
    ratingAvg: number | null; ratingCount: number; rides: number; etaMin: number; price: number; modeLabel: string
    /** o que o veículo oferece (lib/driverServices) e se tem cadeirinha */
    services: string[]; babySeat: boolean
    /** live = app aberto agora; away = modo ligado, app fechado; off = modo desligado. Só em `live` o etaMin é de verdade */
    status: CarStatus
}
export type CarStatus = 'live' | 'away' | 'off'
type Listed = { driver_id: string; status: CarStatus; live_lat: number | null; live_lng: number | null }
export interface TripInput { origin: { lat: number; lng: number }; km: number; minutes: number }

const PESO: Record<CarStatus, number> = { live: 0, away: 1, off: 2 }

async function readSettings(admin: SupabaseClient): Promise<PriceSettings> {
    const { data } = await admin.from('ride_negotiation_settings').select('min_per_minute, min_ride_fare, default_min_hourly').limit(1).maybeSingle()
    return { minPerMinute: Number(data?.min_per_minute ?? 40 / 60), minFare: Number(data?.min_ride_fare ?? 8), defaultHourly: Number(data?.default_min_hourly ?? 40) }
}

type Row = DriverPricingRow & { driver_id: string; profile_quote: string | null; pricing_mode: string | null; show_face_to_passenger?: boolean }

function priceRow(row: Partial<Row>, at: Listed, kind: Kind, trip: TripInput, s: PriceSettings): { price: number; etaMin: number; modeLabel: string } | null {
    const pickup = at.live_lat != null && at.live_lng != null ? pickupOf({ lat: at.live_lat, lng: at.live_lng }, trip.origin) : { km: PICKUP_PADRAO_KM, minutes: PICKUP_PADRAO_KM * 2 }
    // o jeito de cobrar que ele escolheu em Tarifa → "Valor do botão"; sem escolha: tarifa própria = por km, senão Tarifa iUser (igual a get_driver_public_quote)
    const quote = parseQuote({ ...row, mode: row.profile_quote ?? (row.pricing_mode === 'custom' ? 'km' : 'platform') })!
    const shape = getEffectivePricing(quote.row as unknown as DriverPricingRow, kind)
    const price = closedPrice(quote, shape, trip, pickup, s, computeRideExtras('pessoa', {}, shape))
    return price == null ? null : { price, etaMin: Math.max(1, Math.round(pickup.minutes)), modeLabel: quoteModeClientLabel(quote.mode) }
}

/** Os carros livres perto da partida, do(s) tipo(s) pedido(s). `only` = conferir um motorista só (na hora de chamar); `exclude` = quem já recusou */
export async function carOffers(admin: SupabaseClient, trip: TripInput, kinds: Kind[], opts: { requesterId: string; exclude?: string[]; only?: string; /** aviso de corrida aberta: não incomoda quem desligou o modo */ onlyOn?: boolean }): Promise<CarOffer[]> {
    // quem tem veículo na região, com quem está de app aberto primeiro; bloqueado, em corrida ou sendo chamado agora fica de fora (regra no banco)
    const [{ data: lista0, error }, s] = await Promise.all([
        admin.rpc('direct_listed_drivers', { p_lat: trip.origin.lat, p_lng: trip.origin.lng, p_kinds: kinds, p_only: opts.only ?? null, p_exclude: opts.exclude ?? [], p_requester: opts.requesterId }),
        readSettings(admin), loadPlatformTariffs(admin as unknown as { from: (t: string) => any }),
    ])
    if (error) throw error
    const perto = ((lista0 || []) as Listed[]).filter((x) => !opts.onlyOn || x.status !== 'off')
    if (perto.length === 0) return []
    const ids = perto.map((x) => x.driver_id)
    const [{ data: pricing, error: e2 }, { data: vehicles, error: e3 }] = await Promise.all([
        admin.from('driver_pricing').select('*').in('driver_id', ids),
        admin.from('driver_vehicles').select('driver_id, vehicle_kind, car_brand, car_model, car_color, car_photo_url, driver_photo_url, services, has_baby_seat').in('driver_id', ids).in('vehicle_kind', kinds),
    ])
    if (e2 || e3) throw e2 || e3
    const tarifa = new Map(((pricing || []) as Row[]).map((p) => [p.driver_id, p]))
    const base: Omit<CarOffer, 'ratingAvg' | 'ratingCount' | 'rides'>[] = []
    for (const at of perto) {
        const p: Partial<Row> = tarifa.get(at.driver_id) ?? {}
        for (const v of ((vehicles || []) as any[]).filter((x) => x.driver_id === at.driver_id)) {
            const c = priceRow(p, at, v.vehicle_kind, trip, s)
            if (c) base.push({ driverId: at.driver_id, vehicleKind: v.vehicle_kind, carBrand: v.car_brand ?? null, carModel: v.car_model ?? null, carColor: v.car_color ?? null,
                carPhotoPath: v.car_photo_url ?? null, facePhotoPath: p.show_face_to_passenger && v.driver_photo_url ? v.driver_photo_url : null,
                services: Array.isArray(v.services) ? v.services : [], babySeat: v.has_baby_seat === true, status: at.status, ...c })
        }
    }
    const lista = base.sort((a, b) => PESO[a.status] - PESO[b.status] || a.etaMin - b.etaMin).slice(0, MAX_CARS)
    const stats = await Promise.all(lista.map((c) => admin.rpc('get_driver_public_stats', { p_driver: c.driverId })))
    return lista.map((c, i) => {
        const st = (Array.isArray(stats[i].data) ? stats[i].data[0] : stats[i].data) as { rides_completed?: number; rating_avg?: number | null; rating_count?: number } | null
        return { ...c, ratingAvg: st?.rating_avg != null ? Number(st.rating_avg) : null, ratingCount: Number(st?.rating_count ?? 0), rides: Number(st?.rides_completed ?? 0) }
    })
}
