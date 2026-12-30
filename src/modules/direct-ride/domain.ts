// modules/direct-ride/domain.ts — regras puras do pedir motorista com PREÇO FECHADO (npm run test:direct-ride). Sem React, sem rede, sem banco.
import { platformFloor } from '../negotiation/domain.ts'
import { quotePrice, type DriverQuote, type KmShape } from '../driver-profile/domain.ts'

export const PICKUP_RADIUS_KM = 15
const PICKUP_DETOUR = 1.3
const PICKUP_SPEED_KMH = 30
/** partida e chegada mais perto que isto = o mesmo lugar */
export const MIN_TRIP_KM = 0.15
/** quanto o valor pode ter mudado entre a lista e o toque (o carro anda) sem perguntar de novo */
export const PRICE_TOLERANCE = 0.1

export const KINDS = ['carro', 'moto', 'bicicleta'] as const
export type Kind = (typeof KINDS)[number]
export const kindsOf = (v: unknown): Kind[] => (v === 'qualquer' ? [...KINDS] : KINDS.includes(v as Kind) ? [v as Kind] : [])

const r2 = (n: number) => Math.round(n * 100) / 100

/** Limite sugerido do aumento automático: metade a mais, em múltiplos de R$ 5, pelo menos R$ 5 acima e nunca acima do triplo (a regra do banco) */
export function limiteSugerido(preco: number): number {
    return r2(Math.min(preco * 3, Math.max(preco + 5, Math.ceil((preco * 1.5) / 5) * 5)))
}

export function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const rad = Math.PI / 180
    const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** O trecho do carro até a partida: linha reta × 1,3 a 30 km/h */
export function pickupOf(car: { lat: number; lng: number }, origin: { lat: number; lng: number }): { km: number; minutes: number } {
    const km = haversine(car.lat, car.lng, origin.lat, origin.lng) * PICKUP_DETOUR
    return { km, minutes: (km / PICKUP_SPEED_KMH) * 60 }
}

export interface PriceSettings { minPerMinute: number; minFare: number; defaultHourly: number }

/** O valor de UM carro: a tarifa que o motorista escolheu sobre (ir buscar + corrida), nunca abaixo do piso da plataforma. null = não dá para calcular */
export function closedPrice(quote: DriverQuote, shape: KmShape, trip: { km: number; minutes: number }, pickup: { km: number; minutes: number }, s: PriceSettings, extras = 0): number | null {
    if (!(trip.km > 0) || !(trip.minutes > 0)) return null   // sem rota não existe preço
    const km = trip.km + pickup.km, minutes = trip.minutes + pickup.minutes
    const raw = quotePrice(quote, shape, { km, minutes }, s.defaultHourly, extras)
    const price = r2(Math.max(raw ?? 0, platformFloor(minutes, s.minPerMinute, s.minFare, km)))
    return price > 0 ? price : null
}

/** O passageiro confirmou `shown`; o servidor recalculou `now`. Diferença pequena: vale o MENOR para ele até a folga, senão o app mostra o valor novo antes de chamar */
export function settlePrice(shown: number | null, now: number): { ok: true; price: number } | { ok: false; price: number } {
    if (shown == null || !(shown > 0)) return { ok: true, price: now }
    if (now <= shown) return { ok: true, price: now }
    return now - shown <= shown * PRICE_TOLERANCE + 1e-9 ? { ok: true, price: r2(shown) } : { ok: false, price: now }
}

export type Etapa = 'chegada' | 'partida' | 'veiculo' | 'pagamento' | 'recado'
export const ORDEM: Etapa[] = ['chegada', 'partida', 'veiculo', 'pagamento', 'recado']

/** A próxima pergunta depois de responder `atual`: a PRIMEIRA que ainda falta; tudo respondido = o resumo final ('recado'). Nunca pula pergunta nem repete a já respondida */
export function proximaEtapa(atual: Etapa, respondidas: Partial<Record<Etapa, boolean>>): Etapa {
    return ORDEM.find((e) => e !== 'recado' && e !== atual && !respondidas[e]) ?? 'recado'
}

/** O valor digitado pelo passageiro ao aumentar ("35", "35,50", "R$ 35,5"): null = não é um número */
export function lerValor(t: string): number | null {
    const limpo = t.replace(/[^\d,.]/g, '')
    if (!limpo) return null
    const n = Number(limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo)
    return Number.isFinite(n) && n > 0 ? r2(n) : null
}
