// lib/driverRidesWindow.ts
//
// Estado da janela "Pedidos agora" (um só aviso com todas as corridas que esperam o motorista):
//  • privados (chamados só para este motorista) vêm primeiro;
//  • cada pedido some quando a pessoa o minimiza (ou dispensa) e NÃO volta sozinho neste aparelho
//    (guardado em localStorage, por corrida — o pedido privado continua na barra enquanto estiver aberto);
//  • minimizar a janela toda guarda todos os pedidos que estavam nela; um pedido NOVO reabre a janela;
//  • modo motorista desligado = a lista é esvaziada.
// Sem React aqui: quem desenha é `components/DriverRidesWindow`, quem alimenta é `components/DriverRideAlertListener`.
import type { AlertOption } from '@/components/NewRideAlertCard'
import type { OfferRide, OfferRequester } from '@/components/AceitarCorridas/RideOfferCard'

export const DRIVER_RIDES_TOAST_ID = 'driver-rides-window'
/** o motorista ligou/desligou o aviso na tela (Canal do Motorista → Painel): quem escuta relê a preferência */
export const RIDE_WINDOW_PREF_EVENT = 'iuser-ride-window-pref'

/** o que o card minimizado de Corridas e entregas precisa (mesmos números e mesmo desenho) */
export interface DriverRideCard {
    ride: OfferRide
    requester: OfferRequester
    price: number
    reference: number
    fromPassenger: boolean
    approx: boolean
    totalMin: number | null
    toPickup: { km: number | null; min: number | null; hasGps: boolean }
    trip: { km: number | null; min: number | null }
    originLat: number | null
    originLng: number | null
    destLat: number | null
    destLng: number | null
}

export interface DriverRideItem {
    id: string
    isCalled: boolean
    card: DriverRideCard
    originAddress?: string
    destinationAddress?: string
    options: AlertOption[]
    offeredPrice: number | null
    platformPrice: number
    minutes: number | null
    tripMin: number | null
    tripKm: number | null
    ownMinHourly: number | null
    floorPerHour: number
}

export interface DriverRidesSnapshot {
    items: DriverRideItem[]
    visible: DriverRideItem[]
    expanded: boolean
}

/** Pedido antigo e sem hora marcada não é "agora": sai do aviso (continua na lista de corridas) */
const MAX_IDADE_MS = 2 * 60 * 60 * 1000

/** O que a janela mostra nesta página. Na v4 o passageiro escolhe o carro pelo preço fechado (JanelaChamadasV4), então as candidaturas de passageiro
 *  não aparecem por cima; ficam as entregas de loja, objeto, animal e o que foi pedido só a este motorista. */
export function pedidosDaJanela(lista: DriverRideItem[], pathname: string | null): DriverRideItem[] {
    const v4 = !!pathname && (pathname === '/homepage' || pathname.startsWith('/homepage/'))
    return lista.filter((i) => {
        const r = i.card.ride as { ride_type?: string | null; order_id?: string | null; created_at?: string | null; scheduled_for?: string | null }
        if (!r.scheduled_for && r.created_at && Date.now() - Date.parse(r.created_at) > MAX_IDADE_MS) return false
        return !v4 || i.isCalled || !!r.order_id || (r.ride_type ?? 'pessoa') !== 'pessoa'
    })
}

const MIN_KEY = 'iuser_called_minimized'
const MAX_ITEMS = 20

let minimized: Set<string> | null = null
function minimizedSet(): Set<string> {
    if (minimized) return minimized
    try { minimized = new Set(JSON.parse(localStorage.getItem(MIN_KEY) || '[]') as string[]) } catch { minimized = new Set() }
    return minimized
}
function persistMinimized() {
    try { localStorage.setItem(MIN_KEY, JSON.stringify([...minimizedSet()].slice(-200))) } catch { /* sem armazenamento: vale só nesta página */ }
}

let items: DriverRideItem[] = []
let expanded = true
let snapshot: DriverRidesSnapshot = { items: [], visible: [], expanded: true }
const subs = new Set<() => void>()

function refresh() {
    const min = minimizedSet()
    snapshot = { items, visible: items.filter((i) => !min.has(i.id)), expanded }
}
function emit() {
    refresh()
    subs.forEach((fn) => fn())
}

export const driverRides = {
    get: (): DriverRidesSnapshot => snapshot,
    subscribe(fn: () => void) {
        subs.add(fn)
        return () => { subs.delete(fn) }
    },
    isMinimized: (rideId: string) => minimizedSet().has(rideId),
    /** entra (ou atualiza) um pedido; um pedido NOVO reabre a janela, exceto se a pessoa já minimizou esse pedido */
    add(item: DriverRideItem) {
        if (minimizedSet().has(item.id)) return
        const isNew = !items.some((i) => i.id === item.id)
        items = [item, ...items.filter((i) => i.id !== item.id)]
            .sort((a, b) => Number(b.isCalled) - Number(a.isCalled))
            .slice(0, MAX_ITEMS)
        if (isNew) expanded = true
        emit()
    },
    /** tirou um pedido da janela (minimizar o cartão dele ou aceitar/candidatar): não volta neste aparelho */
    dismiss(rideId: string) {
        minimizedSet().add(rideId)
        persistMinimized()
        items = items.filter((i) => i.id !== rideId)
        emit()
    },
    /** minimizou a janela toda: guarda os pedidos que estavam nela e recolhe */
    minimizeAll() {
        for (const i of snapshot.visible) minimizedSet().add(i.id)
        persistMinimized()
        expanded = false
        emit()
    },
    /** modo motorista desligado: nenhum pedido na lista */
    clear() {
        items = []
        expanded = true
        emit()
    },
}
