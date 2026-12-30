// versions/shared/screens/PedirMotoristaScreen.tsx — /pedir-motorista (v2: app/(main)/pedir-motorista; v3: app/(main)/(shell)/v3/pedir-motorista)
'use client'

import { notifyRideChanged } from '@/lib/rideEvents'
import { useState, useRef, useEffect, useCallback, type ElementType } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import mapboxgl from 'mapbox-gl'
import { addMapboxCredits } from '@/lib/mapCredits'
import 'mapbox-gl/dist/mapbox-gl.css'
import { supabase } from '@/lib/supabase/client'
import { getCurrentPosition as getNativeCurrentPosition } from '@/lib/nativeGeolocation'
import { useTheme, ThemeColors } from '@/app/contexts/theme'
import { formatBrazilianPhoneSpaced } from '@/lib/phone'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast, useIslandMessage } from '@/lib/toast'
import { TopToast, setTopToastSlot } from '@/components/IslandToastFallback'
import { notifyNewRide } from '@/lib/notifyRideStatus'
import { addRecentRideDestination, getRecentRideDestinations, RecentRideDestination } from '@/lib/recentRideDestinations'
import { addRecentRideOrigin, getRecentRideOrigins, RecentRideOrigin } from '@/lib/recentRideOrigins'
import { fetchSavedRidePlaces, saveRidePlace } from '@/lib/savedRidePlaces'
import { saveRideDraft, loadRideDraft, clearRideDraft } from '@/lib/rideRequestDraft'
import { getVehicleTypeForPassengers, VEHICLE_TYPE_LABELS, kindForRideType, type VehicleType } from '@/lib/rideVehicle'
import { computeRideExtras, computeSuggestedPrice, getEffectivePricing, PLATFORM_DEFAULT_PRICING_BY_VEHICLE, type DriverPricingRow, type RideConditionFlags } from '@/lib/driverPricing'
import { parseQuote, quotePrice, type QuoteMode } from '@/modules/driver-profile'
import { useDefaultMinHourly } from '@/hooks/useDefaultMinHourly'
import { loadPlatformTariffs } from '@/lib/platformTariffs'
import PassengerOfferBox from '@/components/negotiation/PassengerOfferBox'
import { setPassengerOffer } from '@/modules/negotiation'
import { platformFloor } from '@/modules/negotiation/domain'
import { useRideMinimum } from '@/hooks/useRideMinimum'
import { createSquareImage } from '@/lib/image'
import {
    Car,
    Users,
    Package,
    MapPin,
    MapPinPlus,
    ArrowLeft,
    Search,
    X,
    ShieldAlert,
    Minus,
    Plus,
    Building2,
    Phone,
    Bus,
    ShoppingCart,
    PackagePlus,
    Baby,
    PawPrint,
    Camera,
    ScanLine,
    User,
    History,
    Clock,
    Wind,
    Store as StoreIcon,
    Flag,
    Trash2,
    Bike,
    Motorbike,
    Shuffle,
    CreditCard,
    Banknote,
    QrCode,
    Accessibility,
    ChevronDown,
    ChevronUp,
} from 'lucide-react'
import { Spinner } from '@/components/Spinner'
import RideTrackingPanel from './RideTrackingPanel'
import { addRecentClick } from '@/components/LastSearched'
import { useActiveDriversLayer } from '@/lib/useActiveDriversLayer'
import RadarDriverCard from '@/components/radar/RadarDriverCard'
import type { RadarDriverItem } from '@/lib/radarDrivers'
import { haversineKm } from '@/lib/mapboxRoute'
import CarAmenities from '@/components/ride/CarAmenities'
import PlaceSearchExtras, { type PlacePick } from '@/components/ride/PlaceSearchExtras'

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const DEFAULT_CENTER: [number, number] = [-63.9039, -8.7612] // Porto Velho
const ROUTE_COLOR = '#3b82f6'
const AVERAGE_SPEED_KMH = 40

// MENOS ETAPAS (10/11/2026): 'where' já traz o tipo (Pessoa · Animal · Objeto) e os endereços; 'final' junta veículo, quem vai junto,
// pagamento e acesso numa tela só, com "Pedir motorista" no fim. Objeto/animal ainda têm 'extras' (tamanho, foto, quem entrega/recebe).
type Step = 'where' | 'extras' | 'final'
type RequestFor = 'pessoa' | 'objeto' | 'animal'
// 'stop0'/'stop1' = 1ª/2ª parada (até 2, por posição na lista `stops`).
type ActiveField = 'origin' | 'destination' | 'stop0' | 'stop1' | null
type ObjectSize = 'pequeno' | 'medio' | 'grande'

interface Place {
    address: string
    coords: [number, number] | null
}

interface RideStop extends Place {
    complement: string
    complementOpen: boolean
}

interface RouteOption {
    coords: [number, number][]
    distanceKm: number
    durationMin: number
}

// Combinação (tipo + destino) que a pessoa já pediu 2+ vezes — vira um
// atalho de "pedir de novo" na etapa de escolher o tipo, pra não ter que
// digitar tudo de novo numa corrida que ela já faz com frequência.
interface FrequentRide {
    key: string
    requestFor: RequestFor
    count: number
    originAddress: string
    originCoords: [number, number] | null
    destinationAddress: string
    destinationCoords: [number, number] | null
    stops: { address: string; coords: [number, number] | null }[]
    vehicleTypeChoice: 'carro' | 'moto' | 'bicicleta' | 'qualquer'
}

const STEPS: Step[] = ['where', 'final']
// Pra objeto e animal, "Sobre o objeto/animal" (tamanho/peso) vem antes do
// veículo: é isso que decide se cabe numa moto/bicicleta ou se precisa de carro.
const OBJECT_STEPS: Step[] = ['where', 'extras', 'final']
// v4 (/homepage): uma pergunta por vez. destino → partida → paradas → quem vai (veículo + passageiros) → pagamento → confirmação.
type V4Etapa = 'destino' | 'partida' | 'parada' | 'passageiro' | 'levar' | 'pagamento' | 'confirmar'
const V4_ETAPAS: V4Etapa[] = ['destino', 'partida', 'parada', 'passageiro', 'levar', 'pagamento', 'confirmar']
// v4: cada etapa é uma pergunta, em linguagem de gente
const PERGUNTA_V4: Record<V4Etapa, { titulo: string; ajuda: string }> = {
    destino: { titulo: 'Para onde você quer ir?', ajuda: 'Digite o endereço ou toque no mapa.' },
    partida: { titulo: 'De onde você sai?', ajuda: 'Pode ser onde você está agora.' },
    parada: { titulo: 'Quer passar em algum lugar antes?', ajuda: 'Farmácia, mercado, buscar alguém...' },
    passageiro: { titulo: 'Alguém vai com você?', ajuda: '' },
    levar: { titulo: 'Vai levar objeto ou animal?', ajuda: '' },
    pagamento: { titulo: 'Como você vai pagar?', ajuda: 'Você paga direto ao motorista.' },
    confirmar: { titulo: 'Tudo certo?', ajuda: 'Confira e peça seu motorista.' },
}
const V4_STEP_DE: Record<V4Etapa, Step> = { destino: 'where', partida: 'where', parada: 'where', passageiro: 'final', levar: 'final', pagamento: 'final', confirmar: 'final' }

async function reverseGeocode(lng: number, lat: number): Promise<string | null> {
    try {
        const res = await fetch(
            `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${mapboxgl.accessToken}&language=pt&types=address,place,locality`
        )
        const data = await res.json()
        return data.features?.[0]?.place_name || null
    } catch {
        return null
    }
}

interface CityContext {
    name: string
    bbox: [number, number, number, number]
    center: [number, number]
}

interface AddressSuggestion {
    place_name: string
    center: [number, number]
    isStore?: boolean
    hint?: string
    logoUrl?: string
}

// Descobre a cidade (com a caixa geográfica dela) de uma coordenada, pra
// limitar a busca de endereço à cidade da pessoa em vez do país inteiro.
async function resolveCity(lng: number, lat: number): Promise<CityContext | null> {
    try {
        const res = await fetch(
            `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${mapboxgl.accessToken}&language=pt&types=place&limit=1`
        )
        const data = await res.json()
        const f = data.features?.[0]
        if (!f?.bbox) return null
        return { name: f.text, bbox: f.bbox, center: f.center }
    } catch {
        return null
    }
}

interface StoreRow {
    name: string
    address: string | null
    store_lat: number
    store_lng: number
    logo_url: string | null
}

const NEARBY_STORE_METERS = 100

function storeToSuggestion(st: StoreRow, hint?: string): AddressSuggestion {
    return {
        place_name: st.address ? `${st.name} — ${st.address}` : st.name,
        center: [st.store_lng, st.store_lat],
        isStore: true,
        hint,
        logoUrl: st.logo_url ? supabase.storage.from('store-logos').getPublicUrl(st.logo_url).data.publicUrl : undefined,
    }
}

function inCity(st: StoreRow, city: CityContext | null): boolean {
    if (!city) return true
    const [w, south, e, n] = city.bbox
    return st.store_lng >= w && st.store_lng <= e && st.store_lat >= south && st.store_lat <= n
}

// Lojas do iuser cujo nome ou endereço bate com o que a pessoa digitou.
async function searchStoresByText(query: string, city: CityContext | null): Promise<StoreRow[]> {
    const q = query.replace(/[%,()]/g, ' ').trim()
    if (!q) return []
    const { data } = await supabase
        .from('stores')
        .select('name, address, store_lat, store_lng, logo_url')
        .not('store_lat', 'is', null)
        .not('store_lng', 'is', null)
        .or(`name.ilike.%${q}%,address.ilike.%${q}%`)
        .limit(20)
    return ((data as StoreRow[]) || []).filter((st) => inCity(st, city)).slice(0, 4)
}

// Lojas do iuser em um raio pequeno em volta dos endereços encontrados.
async function fetchStoresAround(points: [number, number][]): Promise<StoreRow[]> {
    if (points.length === 0) return []
    const pad = 0.0015 // ~165 m, folga pra depois filtrar por distância real
    const lngs = points.map((p) => p[0])
    const lats = points.map((p) => p[1])
    const { data } = await supabase
        .from('stores')
        .select('name, address, store_lat, store_lng, logo_url')
        .gte('store_lng', Math.min(...lngs) - pad)
        .lte('store_lng', Math.max(...lngs) + pad)
        .gte('store_lat', Math.min(...lats) - pad)
        .lte('store_lat', Math.max(...lats) + pad)
        .limit(50)
    return (data as StoreRow[]) || []
}

async function searchAddress(query: string, city: CityContext | null): Promise<AddressSuggestion[]> {
    const cityParams = city
        ? `&bbox=${city.bbox.join(',')}&proximity=${city.center[0]},${city.center[1]}`
        : ''
    try {
        const [textStores, res] = await Promise.all([
            searchStoresByText(query, city).catch(() => [] as StoreRow[]),
            fetch(
                `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${mapboxgl.accessToken}&language=pt&limit=5&country=br&types=address,poi,neighborhood,locality${cityParams}`
            ),
        ])
        const data = await res.json()
        const features = (data.features as AddressSuggestion[]) || []
        const nearby = await fetchStoresAround(features.map((f) => f.center)).catch(() => [] as StoreRow[])

        const seen = new Set<string>()
        const keyOf = (st: StoreRow) => `${st.name}|${st.store_lat}|${st.store_lng}`
        const result: AddressSuggestion[] = []

        for (const st of textStores) {
            seen.add(keyOf(st))
            result.push(storeToSuggestion(st))
        }
        // Cada endereço vem seguido das lojas cadastradas a até 100 m dele.
        for (const f of features) {
            result.push(f)
            const close = nearby
                .map((st) => ({ st, m: haversineKm(f.center, [st.store_lng, st.store_lat]) * 1000 }))
                .filter(({ st, m }) => m <= NEARBY_STORE_METERS && !seen.has(keyOf(st)) && inCity(st, city))
                .sort((x, y) => x.m - y.m)
            for (const { st, m } of close) {
                seen.add(keyOf(st))
                result.push(storeToSuggestion(st, `a ${Math.round(m)} m deste endereço`))
            }
        }
        return result
    } catch {
        return []
    }
}

function PhotoPicker({ preview, onPick, colors }: { preview: string | null; onPick: (file: File) => void; colors: ThemeColors }) {
    const inputRef = useRef<HTMLInputElement>(null)
    return (
        <div>
            <div
                onClick={() => inputRef.current?.click()}
                className="w-24 h-24 rounded-xl flex items-center justify-center cursor-pointer overflow-hidden flex-shrink-0"
                style={{ background: `${colors.border}30`, border: `1px dashed ${colors.border}` }}
            >
                {preview ? (
                    <img src={preview} className="w-full h-full object-cover" alt="" />
                ) : (
                    <Camera size={22} style={{ color: colors.textSecondary }} />
                )}
            </div>
            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) onPick(file)
                }}
            />
        </div>
    )
}

function CounterRow({
    label, icon: Icon, value, onChange, min = 0, max = 30, colors, compact = false,
}: {
    label: string
    icon: ElementType
    value: number
    onChange: (n: number) => void
    min?: number
    max?: number
    colors: ThemeColors
    /** v3: linha mais baixa */
    compact?: boolean
}) {
    return (
        <div className={`flex items-center justify-between gap-3 rounded-xl ${compact ? 'px-3 py-1.5' : 'px-4 py-3'}`} style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
            <div className="flex items-center gap-2">
                <Icon size={16} style={{ color: colors.textSecondary }} />
                <span className="text-sm font-bold" style={{ color: colors.textPrimary }}>{label}</span>
            </div>
            <div className="flex items-center gap-3">
                <button
                    onClick={() => onChange(Math.max(min, value - 1))}
                    disabled={value <= min}
                    className="w-7 h-7 rounded-full flex items-center justify-center disabled:opacity-40"
                    style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                >
                    <Minus size={14} />
                </button>
                <span className="text-sm font-black w-5 text-center" style={{ color: colors.textPrimary }}>{value}</span>
                <button
                    onClick={() => onChange(Math.min(max, value + 1))}
                    disabled={value >= max}
                    className="w-7 h-7 rounded-full flex items-center justify-center disabled:opacity-40"
                    style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                >
                    <Plus size={14} />
                </button>
            </div>
        </div>
    )
}

type PetWeightRange = 'ate_5kg' | '5_a_15kg' | '15_a_30kg' | 'acima_30kg'

const PET_WEIGHT_OPTIONS: { value: PetWeightRange; label: string }[] = [
    { value: 'ate_5kg', label: 'Até 5kg' },
    { value: '5_a_15kg', label: '5 a 15kg' },
    { value: '15_a_30kg', label: '15 a 30kg' },
    { value: 'acima_30kg', label: 'Acima de 30kg' },
]

// Faixa de peso + confirmação de caixa de transporte — usado tanto quando o
// pet viaja junto com o dono (requestFor 'pessoa') quanto quando é só o
// animal sendo levado (requestFor 'animal'). Não se aplica a cão-guia — esse
// é tratado como acessibilidade, não como pet.
function PetCarrierFields({
    weightRange, onWeightRangeChange, hasCarrier, onHasCarrierChange, colors, grad = GRADIENT,
}: {
    weightRange: PetWeightRange | null
    onWeightRangeChange: (v: PetWeightRange) => void
    hasCarrier: boolean | null
    onHasCarrierChange: (v: boolean) => void
    colors: ThemeColors
    grad?: string
}) {
    return (
        <div className="mt-2">
            <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Peso aproximado</span>
            <div className="grid grid-cols-2 gap-2">
                {PET_WEIGHT_OPTIONS.map((opt) => {
                    const active = weightRange === opt.value
                    return (
                        <button
                            key={opt.value}
                            onClick={() => onWeightRangeChange(opt.value)}
                            className="py-2 rounded-lg text-xs font-bold transition-all"
                            style={active ? { background: grad, color: '#fff' } : { background: colors.surface, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                        >
                            {opt.label}
                        </button>
                    )
                })}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap mt-3">
                <span className="text-xs font-bold" style={{ color: colors.textSecondary }}>Vai numa caixa de transporte?</span>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                        onClick={() => onHasCarrierChange(true)}
                        className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                        style={hasCarrier === true ? { background: grad, color: '#fff' } : { background: colors.surface, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                    >
                        SIM
                    </button>
                    <button
                        onClick={() => onHasCarrierChange(false)}
                        className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                        style={hasCarrier === false ? { background: grad, color: '#fff' } : { background: colors.surface, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                    >
                        NÃO
                    </button>
                </div>
            </div>
            {hasCarrier === false && (
                <p className="text-[10px] mt-1" style={{ color: '#f97316' }}>
                    Recomendamos usar uma caixa de transporte apropriada — ajuda a manter o animal seguro e o motorista pode preferir isso.
                </p>
            )}
        </div>
    )
}

function shortAddress(address: string): string {
    const firstPart = address.split(',')[0].trim()
    return firstPart.length > 28 ? firstPart.substring(0, 26) + '...' : firstPart
}

async function fetchRoute(origin: [number, number], destination: [number, number]): Promise<RouteOption | null> {
    try {
        const res = await fetch(
            `https://api.mapbox.com/directions/v5/mapbox/driving/${origin[0]},${origin[1]};${destination[0]},${destination[1]}?geometries=geojson&overview=full&access_token=${mapboxgl.accessToken}`
        )
        const data = await res.json()
        const r = data.routes?.[0]
        if (!r) return null
        const distanceKm = r.distance / 1000
        const durationMin = (distanceKm / AVERAGE_SPEED_KMH) * 60
        return { coords: r.geometry.coordinates as [number, number][], distanceKm, durationMin }
    } catch {
        return null
    }
}


/** Mesma lógica nas duas versões; `ui` só troca a moldura/visual (v3 = compacta, abaixo da navbar, com motoristas ativos no mapa). */
export default function PedirMotoristaScreen() {
    const { msg: topMsg } = useIslandMessage()
    useEffect(() => { setTopToastSlot(true); return () => setTopToastSlot(false) }, [])
    const router = useRouter()
    const { colors } = useTheme()
    const { userId: contextUserId, loading: profileLoading } = useProfile()
    const mapContainerRef = useRef<HTMLDivElement | null>(null)
    const mapRef = useRef<mapboxgl.Map | null>(null)
    const originMarkerRef = useRef<mapboxgl.Marker | null>(null)
    const destMarkerRef = useRef<mapboxgl.Marker | null>(null)
    const stopMarkerRefs = useRef<(mapboxgl.Marker | null)[]>([null, null])
    const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null)
    // Últimos bounds enquadrados no mapa — o card (embaixo) muda de altura a
    // cada etapa/interação, o que muda quanto do mapa fica visível em cima.
    // Guardamos aqui pra reenquadrar sozinho sempre que o container do mapa
    // realmente mudar de tamanho (via ResizeObserver), sem depender de
    // recalcular isso em cada efeito que já tem sua própria lógica de bounds.
    const lastFitBoundsRef = useRef<{ bounds: mapboxgl.LngLatBounds; padding: number | { top: number; bottom: number; left: number; right: number } } | null>(null)
    const fitMapBounds = useCallback((bounds: mapboxgl.LngLatBounds, padding: number | { top: number; bottom: number; left: number; right: number }, duration = 500) => {
        if (!mapRef.current) return
        lastFitBoundsRef.current = { bounds, padding }
        mapRef.current.fitBounds(bounds, { padding, duration })
    }, [])

    const [mapReady, setMapReady] = useState(false)
    const [step, setStep] = useState<Step>('where')
    const [v4Etapa, setV4Etapa] = useState<V4Etapa>('destino')
    // v4: na pergunta "Vai levar objeto ou animal?", o Sim abre as opções (mala, sacolas, animais)
    const [levarSim, setLevarSim] = useState(false)
    const [requestFor, setRequestFor] = useState<RequestFor | null>('pessoa')
    // Escolha de moto/bicicleta pra corrida de 1 pessoa ou de objeto —
    // fora desses casos (mais gente, animal, mala grande) segue o cálculo
    // automático por capacidade (getVehicleTypeForPassengers).
    const [vehicleTypeChoice, setVehicleTypeChoice] = useState<'carro' | 'moto' | 'bicicleta' | 'qualquer'>('carro')
    const [origin, setOrigin] = useState<Place>({ address: '', coords: null })
    const [destination, setDestination] = useState<Place>({ address: '', coords: null })
    // ===== PARADAS (opcional, até 2, entre a partida e a chegada) =====
    const [stops, setStops] = useState<RideStop[]>([])
    const addStop = () => setStops((prev) => (prev.length >= 2 ? prev : [...prev, { address: '', coords: null, complement: '', complementOpen: false }]))
    const removeStop = (index: number) => setStops((prev) => prev.filter((_, i) => i !== index))
    const updateStopComplement = (index: number, value: string) =>
        setStops((prev) => prev.map((s, i) => (i === index ? { ...s, complement: value } : s)))
    const openStopComplement = (index: number) =>
        setStops((prev) => prev.map((s, i) => (i === index ? { ...s, complementOpen: true } : s)))
    const [recentOrigins, setRecentOrigins] = useState<RecentRideOrigin[]>([])
    const [recentDestinations, setRecentDestinations] = useState<RecentRideDestination[]>([])
    const [activeField, setActiveField] = useState<ActiveField>(null)
    const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([])
    const [cityContext, setCityContext] = useState<CityContext | null>(null)
    const cityResolvedRef = useRef(false)
    const [highlightedIndex, setHighlightedIndex] = useState(-1)
    const suggestionRefs = useRef<(HTMLButtonElement | null)[]>([])
    const [searching, setSearching] = useState(false)
    const [locatingOrigin, setLocatingOrigin] = useState(false)
    const [locatingDestination, setLocatingDestination] = useState(false)
    const [route, setRoute] = useState<RouteOption | null>(null)
    const [loadingRoutes, setLoadingRoutes] = useState(false)
    const [notes, setNotes] = useState('')
    const [showNotes, setShowNotes] = useState(false)
    const [submitting, setSubmitting] = useState(false)

    const [showPlateReminder, setShowPlateReminder] = useState(false)

    // ===== PEDIDO EM ANDAMENTO (permanece nessa página até concluir/cancelar) =====
    const [activeRideId, setActiveRideId] = useState<string | null>(null)
    const [checkingActiveRide, setCheckingActiveRide] = useState(true)

    // ===== ALTURA DO CARD INFERIOR =====
    // Mapa e card agora dividem a tela (mapa em cima, card embaixo, sem se
    // sobrepor — antes o card flutuava por cima do mapa e podia tampar o
    // marcador do endereço digitado). O card acompanha a altura real do
    // conteúdo (via ResizeObserver), limitado a FINAL_MAX_VH (86vh) — garante que o mapa
    // sempre sobra com pelo menos 40% da tela visível, e só aparece scroll
    // dentro do card quando o conteúdo realmente não cabe nesse teto.
    const SHEET_MIN_VH = 22
    // a tela final (veículo, junto, pagamento, pedir) cabe inteira, sem rolar: ela pode subir mais sobre o mapa
    const FINAL_MAX_VH = 86
    const SHEET_PADDING_PX = 48 // pt-4 (16px) + pb-8 (32px) do container, não incluído na medição do conteúdo
    const [contentHeightPx, setContentHeightPx] = useState(0)
    const sheetResizeObserverRef = useRef<ResizeObserver | null>(null)
    const setSheetContentRef = useCallback((node: HTMLDivElement | null) => {
        if (sheetResizeObserverRef.current) {
            sheetResizeObserverRef.current.disconnect()
            sheetResizeObserverRef.current = null
        }
        if (!node) return
        setContentHeightPx(node.scrollHeight)
        const ro = new ResizeObserver(() => setContentHeightPx(node.scrollHeight))
        ro.observe(node)
        sheetResizeObserverRef.current = ro
    }, [])
    // o cartão acompanha o tamanho do conteúdo em todas as etapas e pode subir até FINAL_MAX_VH: tudo à vista, sem rolar; o mapa fica com o resto
    const sheetMaxVh = FINAL_MAX_VH
    // minimizar o cartão: vira uma barrinha com o resumo e o mapa ganha a tela (tocar abre de novo)
    const [sheetMin, setSheetMin] = useState(false)
    // /homepage/pedir-motorista = a v4 (o acompanhamento do pedido sai no desenho novo)
    const v4 = (usePathname() || '').startsWith('/homepage')
    // v4: só o fundo muda (cartões no cinza v4, laranja sólido no lugar do degradê)
    const claro4 = useTheme((s) => s.current) === 'claro-v4'
    const surf = v4 ? (claro4 ? '#f4f5f7' : '#161a20') : colors.surface
    const grad = v4 ? '#f97316' : GRADIENT
    const v4Colors = v4 ? { ...colors, surface: surf } : colors
    useEffect(() => {
        if (!v4) return
        const noDestino = ['destino', 'partida', 'parada'].includes(v4Etapa)
        if (step === 'where' && !noDestino) setV4Etapa('destino')
        if (step === 'final' && noDestino) setV4Etapa('passageiro')
    }, [step, v4, v4Etapa])
    useEffect(() => { setSheetMin(false) }, [step])
    const sheetHeightVh = contentHeightPx > 0
        ? Math.min(sheetMaxVh, Math.max(SHEET_MIN_VH, ((contentHeightPx + SHEET_PADDING_PX) / window.innerHeight) * 100))
        : sheetMaxVh

    // ===== ADICIONAIS: PESSOA (além de quem pediu) — cada item é um contador,
    // 0 significa que não tem esse adicional =====
    const [extraPeopleCount, setExtraPeopleCount] = useState(0)
    const [childrenCount, setChildrenCount] = useState(0)
    const [childAge, setChildAge] = useState('')
    const [childNeedsCarSeat, setChildNeedsCarSeat] = useState<boolean | null>(null)
    const [bagCount, setBagCount] = useState(0)
    const [groceryBagSize, setGroceryBagSize] = useState<ObjectSize | null>(null)
    const [extraObjectCount, setExtraObjectCount] = useState(0)
    const [extraObjectDescription, setExtraObjectDescription] = useState('')
    const [extraObjectPhotoFile, setExtraObjectPhotoFile] = useState<File | null>(null)
    const [extraObjectPhotoPreview, setExtraObjectPhotoPreview] = useState<string | null>(null)
    const [petCount, setPetCount] = useState(0)
    const [petDescription, setPetDescription] = useState('')
    const [petPhotoFile, setPetPhotoFile] = useState<File | null>(null)
    const [petPhotoPreview, setPetPhotoPreview] = useState<string | null>(null)
    const hasChild = childrenCount > 0
    const hasShopping = bagCount > 0
    const hasExtraObject = extraObjectCount > 0
    const hasPet = petCount > 0
    // Qual adicional está aberto (chip tocado): só ele mostra o contador e os detalhes
    type ExtraKey = 'adultos' | 'crianca' | 'compras' | 'objeto' | 'pet'
    const [openExtra, setOpenExtra] = useState<ExtraKey | null>(null)

    // ===== DETALHES: OBJETO =====
    const [objectDescription, setObjectDescription] = useState('')
    const [objectIsSensitive, setObjectIsSensitive] = useState(false)
    const [objectSize, setObjectSize] = useState<ObjectSize | null>(null)
    const [objectPhotoFile, setObjectPhotoFile] = useState<File | null>(null)
    const [objectPhotoPreview, setObjectPhotoPreview] = useState<string | null>(null)
    const [senderName, setSenderName] = useState('')
    const [senderWhatsapp, setSenderWhatsapp] = useState('')
    const [recipientName, setRecipientName] = useState('')
    const [recipientWhatsapp, setRecipientWhatsapp] = useState('')

    // ===== COMPLEMENTO DO ENDEREÇO (referência pra achar o local) =====
    const [originComplement, setOriginComplement] = useState('')
    const [destinationComplement, setDestinationComplement] = useState('')
    const [showOriginComplement, setShowOriginComplement] = useState(false)
    const [showDestinationComplement, setShowDestinationComplement] = useState(false)

    // ===== ACESSO AO LOCAL =====
    const [originNeedsAccess, setOriginNeedsAccess] = useState(false)
    const [originAccessNotes, setOriginAccessNotes] = useState('')
    const [destinationNeedsAccess, setDestinationNeedsAccess] = useState(false)
    const [destinationAccessNotes, setDestinationAccessNotes] = useState('')

    // ===== LOCAL DE ENTREGA (só pra ride_type 'objeto') =====
    const [deliveryLocation, setDeliveryLocation] = useState<'portaria' | 'area_interna' | 'apartamento' | null>(null)

    // ===== PAGAMENTO =====
    const [paymentMethod, setPaymentMethod] = useState<'dinheiro' | 'pix' | 'cartao' | null>(null)
    const [paymentMissing, setPaymentMissing] = useState(false)
    useEffect(() => { if (paymentMethod) setPaymentMissing(false) }, [paymentMethod])
    const [cashChangeFor, setCashChangeFor] = useState('')
    const [cardIsContactless, setCardIsContactless] = useState<boolean | null>(null)

    // ===== AR CONDICIONADO =====
    const [wantsAirConditioning, setWantsAirConditioning] = useState(false)

    // ===== NECESSIDADE ESPECIAL =====
    const [hasSpecialNeeds, setHasSpecialNeeds] = useState(false)
    const [specialNeedsDescription, setSpecialNeedsDescription] = useState('')
    const [specialNeedsWheelchair, setSpecialNeedsWheelchair] = useState(false)
    const [specialNeedsWheelchairType, setSpecialNeedsWheelchairType] = useState<'dobravel' | 'grande' | null>(null)
    const [specialNeedsVisualImpairment, setSpecialNeedsVisualImpairment] = useState(false)
    const [hasGuideDog, setHasGuideDog] = useState(false)

    // ===== ANIMAL (peso e caixa de transporte) =====
    const [petWeightRange, setPetWeightRange] = useState<'ate_5kg' | '5_a_15kg' | '15_a_30kg' | 'acima_30kg' | null>(null)
    const [petHasCarrier, setPetHasCarrier] = useState<boolean | null>(null)

    const totalPeople = 1 + extraPeopleCount + childrenCount
    const vehicleType = getVehicleTypeForPassengers(totalPeople)
    // Moto/bicicleta só fazem sentido pra 1 pessoa sozinha (sem criança,
    // sem adulto a mais) ou pra entrega de objeto; carregar passageiro de
    // bike não é opção, e corrida de animal segue só carro por enquanto.
    // "Qualquer um" aceita qualquer motorista (carro, moto ou bicicleta), mas assim que
    // o pedido leva algo que só cabe em carro (mais gente, compras, objeto, pet ou
    // ar-condicionado) ele passa a ser só de carro — a pessoa monta o pedido normalmente.
    const anyCarOnlyExtra = extraPeopleCount > 0 || childrenCount > 0 || bagCount > 0 || extraObjectCount > 0 || petCount > 0 || wantsAirConditioning
    const effectiveVehicleType: VehicleType =
        requestFor === 'pessoa'
            ? (totalPeople === 1 && vehicleTypeChoice !== 'carro' && !(vehicleTypeChoice === 'qualquer' && anyCarOnlyExtra) ? vehicleTypeChoice : vehicleType)
            : requestFor === 'objeto'
                ? vehicleTypeChoice
                : requestFor === 'animal'
                    ? (vehicleTypeChoice === 'qualquer' && wantsAirConditioning ? 'carro' : vehicleTypeChoice)
                    : 'carro'
    // Moto e bicicleta levam uma coisa só (uma pessoa, um objeto ou um pet):
    // sem ar condicionado, compras, objeto extra nem pet junto do passageiro.
    const isTwoWheels = effectiveVehicleType === 'moto' || effectiveVehicleType === 'bicicleta'
    const chooseVehicle = (kind: 'carro' | 'moto' | 'bicicleta' | 'qualquer') => {
        setVehicleTypeChoice(kind)
        if (kind === 'moto' || kind === 'bicicleta') {
            setExtraPeopleCount(0)
            setChildrenCount(0)
            setBagCount(0)
            setExtraObjectCount(0)
            setPetCount(0)
            setWantsAirConditioning(false)
        }
    }
    // Objeto não tem deficiência nem ar condicionado: limpa o que sobrou de um
    // pedido anterior (ou do rascunho) pra não cobrar taxa de algo que some da tela.
    useEffect(() => {
        if (requestFor !== 'objeto') return
        setHasSpecialNeeds(false)
        setSpecialNeedsDescription('')
        setSpecialNeedsWheelchair(false)
        setSpecialNeedsWheelchairType(null)
        setSpecialNeedsVisualImpairment(false)
        setHasGuideDog(false)
        setWantsAirConditioning(false)
    }, [requestFor])

    // Tamanho do objeto / peso do animal decide o veículo: pequeno cabe em
    // tudo, médio não vai de bicicleta, grande (ou animal pesado) só de carro.
    const objectVehicleAllowed = (kind: 'carro' | 'moto' | 'bicicleta' | 'qualquer') => {
        if (kind === 'carro') return true
        if (requestFor === 'objeto' && objectSize) {
            if (objectSize === 'grande') return false
            if (objectSize === 'medio') return kind === 'moto'
        }
        if (requestFor === 'animal' && petWeightRange) {
            if (petWeightRange === '15_a_30kg' || petWeightRange === 'acima_30kg') return false
            if (petWeightRange === '5_a_15kg') return kind === 'moto'
        }
        return true
    }
    useEffect(() => {
        if ((requestFor === 'objeto' || requestFor === 'animal') && !objectVehicleAllowed(vehicleTypeChoice)) setVehicleTypeChoice('carro')
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [requestFor, objectSize, petWeightRange])

    const orderedSteps = requestFor === 'objeto' || requestFor === 'animal' ? OBJECT_STEPS : STEPS
    const stepIndex = orderedSteps.indexOf(step)
    const indiceEtapa = v4 ? V4_ETAPAS.indexOf(v4Etapa) : stepIndex
    const v4Avancar = () => {
        const prox = V4_ETAPAS[Math.min(V4_ETAPAS.indexOf(v4Etapa) + 1, V4_ETAPAS.length - 1)]
        setV4Etapa(prox); setStep(V4_STEP_DE[prox])
    }
    const v4Voltar = () => {
        const ant = V4_ETAPAS[Math.max(V4_ETAPAS.indexOf(v4Etapa) - 1, 0)]
        setV4Etapa(ant); setStep(V4_STEP_DE[ant])
    }
    const goNext = () => (v4 ? v4Avancar() : setStep(orderedSteps[Math.min(orderedSteps.indexOf(step) + 1, orderedSteps.length - 1)]))
    // v4: na etapa de destino, escolher o local já leva para a próxima pergunta (não há botão Continuar)
    useEffect(() => {
        if (v4 && v4Etapa === 'destino' && destination.address.trim()) goNext()
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [destination.address])
    // v4: o mesmo na partida
    useEffect(() => {
        if (v4 && v4Etapa === 'partida' && origin.address.trim()) goNext()
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [origin.address])
    const goPrev = () => (v4 ? v4Voltar() : setStep(orderedSteps[Math.max(orderedSteps.indexOf(step) - 1, 0)]))
    // Escolheu quantas sacolas: o tamanho da compra é obrigatório (abre o painel das sacolas e leva até ele)
    const shoppingSizeMissing = () => {
        if (requestFor !== 'pessoa' || !hasShopping || groceryBagSize) return false
        toast.error('Escolha o tamanho da compra para continuar')
        setOpenExtra('compras')
        setTimeout(() => document.getElementById('tamanho-compra')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150)
        return true
    }

    // ===== PREVIEW DAS FOTOS =====
    useEffect(() => {
        if (!objectPhotoFile) return
        const url = URL.createObjectURL(objectPhotoFile)
        setObjectPhotoPreview(url)
        return () => URL.revokeObjectURL(url)
    }, [objectPhotoFile])

    useEffect(() => {
        if (!extraObjectPhotoFile) return
        const url = URL.createObjectURL(extraObjectPhotoFile)
        setExtraObjectPhotoPreview(url)
        return () => URL.revokeObjectURL(url)
    }, [extraObjectPhotoFile])

    useEffect(() => {
        if (!petPhotoFile) return
        const url = URL.createObjectURL(petPhotoFile)
        setPetPhotoPreview(url)
        return () => URL.revokeObjectURL(url)
    }, [petPhotoFile])

    const handlePhotoPick = async (file: File, setFile: (f: File) => void) => {
        try {
            const squareFile = await createSquareImage(file, 500)
            setFile(squareFile)
        } catch {
            toast.error('Erro ao processar imagem')
        }
    }

    // ===== LOCAIS RECENTES (pra selecionar direto na etapa de endereço) =====
    useEffect(() => {
        setRecentOrigins(getRecentRideOrigins())
        setRecentDestinations(getRecentRideDestinations())
    }, [])

    useEffect(() => {
        if (!contextUserId) return
        fetchSavedRidePlaces(contextUserId, 'origin').then((places) => {
            if (places.length > 0) setRecentOrigins(places)
        })
        fetchSavedRidePlaces(contextUserId, 'destination').then((places) => {
            if (places.length > 0) setRecentDestinations(places)
        })
    }, [contextUserId])

    // ===== CORRIDAS FREQUENTES: mesmo tipo + mesmo destino pedidos 2+ vezes,
    // pra virar atalho de "pedir de novo" na etapa de escolher o tipo =====
    const [frequentRides, setFrequentRides] = useState<FrequentRide[]>([])
    useEffect(() => {
        if (!contextUserId) return
        supabase
            .from('ride_requests')
            .select('ride_type, origin_address, origin_lat, origin_lng, destination_address, destination_lat, destination_lng, stop1_address, stop1_lat, stop1_lng, stop2_address, stop2_lat, stop2_lng, vehicle_type')
            .eq('requester_id', contextUserId)
            .order('created_at', { ascending: false })
            .limit(40)
            .then(({ data }) => {
                if (!data) return
                const byKey = new Map<string, { count: number; row: typeof data[number] }>()
                for (const row of data) {
                    if (!row.ride_type || !row.destination_address) continue
                    const key = `${row.ride_type}|${row.destination_address}`
                    const existing = byKey.get(key)
                    if (existing) existing.count += 1
                    else byKey.set(key, { count: 1, row }) // primeira ocorrência = mais recente (já ordenado desc)
                }
                const frequent = Array.from(byKey.entries())
                    .filter(([, v]) => v.count >= 2)
                    .sort((a, b) => b[1].count - a[1].count)
                    .slice(0, 4)
                    .map(([key, { count, row }]) => ({
                        key,
                        requestFor: row.ride_type as RequestFor,
                        count,
                        originAddress: row.origin_address || '',
                        originCoords: row.origin_lat != null && row.origin_lng != null ? [row.origin_lng, row.origin_lat] as [number, number] : null,
                        destinationAddress: row.destination_address || '',
                        destinationCoords: row.destination_lat != null && row.destination_lng != null ? [row.destination_lng, row.destination_lat] as [number, number] : null,
                        stops: [
                            row.stop1_address ? { address: row.stop1_address, coords: row.stop1_lat != null && row.stop1_lng != null ? [row.stop1_lng, row.stop1_lat] as [number, number] : null } : null,
                            row.stop2_address ? { address: row.stop2_address, coords: row.stop2_lat != null && row.stop2_lng != null ? [row.stop2_lng, row.stop2_lat] as [number, number] : null } : null,
                        ].filter((s): s is { address: string; coords: [number, number] | null } => s !== null),
                        vehicleTypeChoice: (row.vehicle_type === 'moto' || row.vehicle_type === 'bicicleta' || row.vehicle_type === 'qualquer') ? row.vehicle_type : 'carro',
                    }))
                setFrequentRides(frequent)
            })
    }, [contextUserId])

    const [expandedFrequentRide, setExpandedFrequentRide] = useState<string | null>(null)

    const requestFrequentRideAgain = (fr: FrequentRide) => {
        setRequestFor(fr.requestFor)
        setVehicleTypeChoice(fr.vehicleTypeChoice)
        setOrigin({ address: fr.originAddress, coords: fr.originCoords })
        setDestination({ address: fr.destinationAddress, coords: fr.destinationCoords })
        setStops(fr.stops.map((s) => ({ ...s, complement: '', complementOpen: false })))
        setExpandedFrequentRide(null)
        setStep(fr.requestFor === 'objeto' || fr.requestFor === 'animal' ? 'extras' : 'final')
        toast.success('Endereços preenchidos com os dados da corrida anterior — revise antes de pedir')
    }

    // Cidade da pessoa: a busca de endereço fica restrita a ela. Prefere o
    // GPS; sem GPS, cai pro local de partida já escolhido.
    useEffect(() => {
        if (!mapReady || cityResolvedRef.current) return
        getNativeCurrentPosition(
            async (pos) => {
                if (cityResolvedRef.current) return
                const city = await resolveCity(pos.coords.longitude, pos.coords.latitude)
                if (city) {
                    cityResolvedRef.current = true
                    setCityContext(city)
                }
            },
            () => {},
            { enableHighAccuracy: false, timeout: 8000 }
        )
    }, [mapReady])

    useEffect(() => {
        if (cityResolvedRef.current || !origin.coords) return
        resolveCity(origin.coords[0], origin.coords[1]).then((city) => {
            if (city && !cityResolvedRef.current) {
                cityResolvedRef.current = true
                setCityContext(city)
            }
        })
    }, [origin.coords])

    // ===== SE JÁ HOUVER UM PEDIDO EM ANDAMENTO, VOLTA DIRETO PRO ACOMPANHAMENTO =====
    useEffect(() => {
        if (profileLoading) return
        const checkActiveRide = async () => {
            if (!contextUserId) {
                setCheckingActiveRide(false)
                return
            }
            const { data } = await supabase
                .from('ride_requests')
                .select('id, origin_address, origin_lat, origin_lng, destination_address, destination_lat, destination_lng')
                .eq('requester_id', contextUserId)
                .is('order_id', null)   // entrega de pedido de loja é pedida pela LOJA (o dono é o solicitante): não é uma corrida da pessoa
                .in('status', ['pending', 'accepted'])
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle()

            if (data) {
                setActiveRideId(data.id)
                // O fluxo normal (etapas type/where/details) já deixa origin/destination
                // preenchidos: isso só é necessário quando a página é recarregada direto
                // em um pedido já em andamento — sem isso o mapa fica sem os marcadores
                // de partida/chegada e sem o trajeto da corrida.
                if (data.origin_lat != null && data.origin_lng != null) {
                    setOrigin({ address: data.origin_address, coords: [data.origin_lng, data.origin_lat] })
                }
                if (data.destination_lat != null && data.destination_lng != null) {
                    setDestination({ address: data.destination_address, coords: [data.destination_lng, data.destination_lat] })
                }
            }
            setCheckingActiveRide(false)
        }
        checkActiveRide()
    }, [profileLoading, contextUserId])

    // ===== INIT MAP =====
    useEffect(() => {
        if (!mapContainerRef.current) return

        const map = new mapboxgl.Map({
            container: mapContainerRef.current,
            style: 'mapbox://styles/mapbox/streets-v12',
            center: DEFAULT_CENTER,
            zoom: 13,
            attributionControl: false,
        })
        addMapboxCredits(mapboxgl, map)   // logo do Mapbox visível + créditos compactos (lib/mapCredits)
        map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'bottom-right')
        map.on('load', () => setMapReady(true))
        mapRef.current = map

        // O mapa agora divide a tela com o card, que muda de altura a cada
        // etapa (e conforme o conteúdo). mapbox-gl só reage sozinho a
        // resize da JANELA, não do próprio container — sem isso, o canvas
        // fica com o tamanho antigo depois que o card cresce/encolhe,
        // desenhando o mapa deslocado/cortado. Reenquadra os últimos bounds
        // (sem animação) logo depois, pra não deixar parte do percurso fora
        // da área visível quando ela encolhe.
        const resizeObserver = new ResizeObserver(() => {
            map.resize()
            if (lastFitBoundsRef.current) {
                map.fitBounds(lastFitBoundsRef.current.bounds, { padding: lastFitBoundsRef.current.padding, duration: 0 })
            }
        })
        resizeObserver.observe(mapContainerRef.current)

        return () => {
            resizeObserver.disconnect()
            map.remove()
            mapRef.current = null
        }
    }, [])

    // ===== LOCALIZAÇÃO INICIAL (usada como origem padrão) =====
    const useMyLocationAsOrigin = useCallback((notifyApproximate = false) => {
        setLocatingOrigin(true)
        getNativeCurrentPosition(
            async (pos) => {
                const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude]
                const address = await reverseGeocode(coords[0], coords[1])
                setOrigin({ address: address || `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`, coords })
                if (mapRef.current) mapRef.current.flyTo({ center: coords, zoom: 15, duration: 800 })
                setLocatingOrigin(false)
                if (notifyApproximate) {
                    toast.info('Sua localização é aproximada. Sempre confira a placa e a cor do carro para reconhecer o motorista certo.', { duration: 6000 })
                }
            },
            () => {
                toast.error('Não conseguimos acessar sua localização', {
                    description: (
                        <span className="inline-flex items-center gap-1 flex-wrap">
                            Clique no ícone
                            <MapPinPlus size={14} className="inline-block flex-shrink-0" />
                            para adicionar sua localização, ou escreva em "Local de partida" para buscar o endereço.
                        </span>
                    ),
                    duration: 6000,
                })
                setLocatingOrigin(false)
            },
            { enableHighAccuracy: true, timeout: 10000 }
        )
    }, [])

    // ===== USAR MINHA LOCALIZAÇÃO COMO CHEGADA (ex: pedir corrida pra onde a pessoa já está) =====
    const useMyLocationAsDestination = useCallback(() => {
        setLocatingDestination(true)
        getNativeCurrentPosition(
            async (pos) => {
                const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude]
                const address = await reverseGeocode(coords[0], coords[1])
                setDestination({ address: address || `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`, coords })
                if (mapRef.current) mapRef.current.flyTo({ center: coords, zoom: 15, duration: 800 })
                setLocatingDestination(false)
            },
            () => {
                toast.error('Não conseguimos acessar sua localização')
                setLocatingDestination(false)
            },
            { enableHighAccuracy: true, timeout: 10000 }
        )
    }, [])

    useEffect(() => {
        if (!mapReady || origin.address) return

        // Prefere o último local de partida usado (mesma lista mostrada como
        // sugestão em "Locais de partida já usados") em vez de localizar por
        // GPS toda vez — evita repetir a mesma pergunta de local se a pessoa
        // sempre parte do mesmo lugar.
        // 11/11/2026: a página abre com os campos VAZIOS ("Local de partida" / "Local de chegada"); nada é preenchido sozinho. O mapa só vai
        // para perto do último local de partida usado (as sugestões ficam logo abaixo de cada campo; o GPS está no botão do campo).
        const lastOrigin = getRecentRideOrigins()[0]
        if (lastOrigin?.coords && mapRef.current) {
            mapRef.current.flyTo({ center: lastOrigin.coords, zoom: 14, duration: 800 })
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, useMyLocationAsOrigin])

    // ===== CHAMAR UM MOTORISTA (?motorista=<id>): o pedido vai com ele como preferido =====
    const [calledDriver, setCalledDriver] = useState<{ id: string; slug: string | null; name: string | null } | null>(null)
    useEffect(() => {
        const id = new URLSearchParams(window.location.search).get('motorista')
        if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return
        let cancelled = false
        // o veículo do pedido já vem o DELE (chamar um motorista de moto com "Carro" escolhido faria ele não poder atender)
        supabase.from('driver_vehicles').select('vehicle_kind').eq('driver_id', id).order('updated_at', { ascending: false }).limit(1).maybeSingle().then(({ data }) => {
            const k = (data as any)?.vehicle_kind
            if (!cancelled && (k === 'carro' || k === 'moto' || k === 'bicicleta')) chooseVehicle(k)
        })
        supabase.from('profiles').select('id, profileSlug, name').eq('id', id).maybeSingle().then(({ data }) => {
            if (!cancelled && data) setCalledDriver({ id: (data as any).id, slug: (data as any).profileSlug, name: (data as any).name })
        })
        return () => { cancelled = true }
    }, [])

    // ===== TIPO E DESTINO VINDOS DE UM ATALHO (?tipo=, ?destino=, ?lat=, ?lng=) =====
    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const tipo = params.get('tipo')
        if (tipo === 'pessoa' || tipo === 'objeto' || tipo === 'animal') {
            setRequestFor(tipo)
            setStep('where')
        }

        const destino = params.get('destino')
        const lat = params.get('lat')
        const lng = params.get('lng')
        if (destino) {
            const coords: [number, number] | null =
                lat && lng ? [parseFloat(lng), parseFloat(lat)] : null
            setDestination({ address: destino, coords })
        }

        const origem = params.get('origem')
        const origemLat = params.get('origem_lat')
        const origemLng = params.get('origem_lng')
        if (origem) {
            const coords: [number, number] | null =
                origemLat && origemLng ? [parseFloat(origemLng), parseFloat(origemLat)] : null
            setOrigin({ address: origem, coords })
        }
    }, [])

    // ===== RESTAURA O RASCUNHO SE VOLTOU DE UM LOGIN =====
    useEffect(() => {
        const draft = loadRideDraft()
        if (!draft) return
        clearRideDraft()

        // rascunho de antes das etapas novas: 'type' → onde; veículo/pagamento/acesso → a tela final
        if (draft.step) setStep(draft.step === 'type' || draft.step === 'where' ? 'where' : draft.step === 'extras' && draft.requestFor && draft.requestFor !== 'pessoa' ? 'extras' : 'final')
        if (draft.requestFor) setRequestFor(draft.requestFor)
        if (draft.origin) setOrigin(draft.origin)
        if (draft.destination) setDestination(draft.destination)
        if (typeof draft.notes === 'string') setNotes(draft.notes)
        if (typeof draft.extraPeopleCount === 'number') setExtraPeopleCount(draft.extraPeopleCount)
        if (typeof draft.childrenCount === 'number') setChildrenCount(draft.childrenCount)
        if (typeof draft.childAge === 'string') setChildAge(draft.childAge)
        if (draft.childNeedsCarSeat !== undefined) setChildNeedsCarSeat(draft.childNeedsCarSeat)
        if (typeof draft.bagCount === 'number') setBagCount(draft.bagCount)
        if (draft.groceryBagSize !== undefined) setGroceryBagSize(draft.groceryBagSize)
        if (typeof draft.extraObjectCount === 'number') setExtraObjectCount(draft.extraObjectCount)
        if (typeof draft.extraObjectDescription === 'string') setExtraObjectDescription(draft.extraObjectDescription)
        if (typeof draft.petCount === 'number') setPetCount(draft.petCount)
        if (typeof draft.petDescription === 'string') setPetDescription(draft.petDescription)
        if (draft.petWeightRange !== undefined) setPetWeightRange(draft.petWeightRange)
        if (draft.petHasCarrier !== undefined) setPetHasCarrier(draft.petHasCarrier)
        if (typeof draft.hasSpecialNeeds === 'boolean') setHasSpecialNeeds(draft.hasSpecialNeeds)
        if (typeof draft.specialNeedsDescription === 'string') setSpecialNeedsDescription(draft.specialNeedsDescription)
        if (typeof draft.specialNeedsWheelchair === 'boolean') setSpecialNeedsWheelchair(draft.specialNeedsWheelchair)
        if (draft.specialNeedsWheelchairType !== undefined) setSpecialNeedsWheelchairType(draft.specialNeedsWheelchairType)
        if (typeof draft.specialNeedsVisualImpairment === 'boolean') setSpecialNeedsVisualImpairment(draft.specialNeedsVisualImpairment)
        if (typeof draft.hasGuideDog === 'boolean') setHasGuideDog(draft.hasGuideDog)
        if (draft.paymentMethod !== undefined) setPaymentMethod(draft.paymentMethod)
        if (typeof draft.cashChangeFor === 'string') setCashChangeFor(draft.cashChangeFor)
        if (draft.cardIsContactless !== undefined) setCardIsContactless(draft.cardIsContactless)
        if (typeof draft.objectDescription === 'string') setObjectDescription(draft.objectDescription)
        if (typeof draft.objectIsSensitive === 'boolean') setObjectIsSensitive(draft.objectIsSensitive)
        if (draft.objectSize !== undefined) setObjectSize(draft.objectSize)
        if (typeof draft.senderName === 'string') setSenderName(draft.senderName)
        if (typeof draft.senderWhatsapp === 'string') setSenderWhatsapp(draft.senderWhatsapp)
        if (typeof draft.recipientName === 'string') setRecipientName(draft.recipientName)
        if (typeof draft.recipientWhatsapp === 'string') setRecipientWhatsapp(draft.recipientWhatsapp)
        if (typeof draft.originComplement === 'string') {
            setOriginComplement(draft.originComplement)
            if (draft.originComplement.trim()) setShowOriginComplement(true)
        }
        if (typeof draft.destinationComplement === 'string') {
            setDestinationComplement(draft.destinationComplement)
            if (draft.destinationComplement.trim()) setShowDestinationComplement(true)
        }
        if (Array.isArray(draft.stops)) setStops(draft.stops)
        if (typeof draft.originNeedsAccess === 'boolean') setOriginNeedsAccess(draft.originNeedsAccess)
        if (typeof draft.originAccessNotes === 'string') setOriginAccessNotes(draft.originAccessNotes)
        if (typeof draft.destinationNeedsAccess === 'boolean') setDestinationNeedsAccess(draft.destinationNeedsAccess)
        if (draft.deliveryLocation !== undefined) setDeliveryLocation(draft.deliveryLocation)
        if (typeof draft.destinationAccessNotes === 'string') setDestinationAccessNotes(draft.destinationAccessNotes)

        if (!draft.fromMapPicker) toast.info('Continuando de onde você parou.')
    }, [])

    // ===== MARCADORES NO MAPA =====
    useEffect(() => {
        if (!mapReady || !mapRef.current) return
        const map = mapRef.current

        if (originMarkerRef.current) originMarkerRef.current.remove()
        if (origin.coords) {
            const el = document.createElement('div')
            el.style.cssText = 'display:flex;flex-direction:column;align-items:center;'
            el.innerHTML = `
                <div style="background:#22c55e;color:#fff;font-size:11px;font-weight:700;padding:2px 8px;border-radius:9999px;margin-bottom:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">Saída</div>
                <div style="width:16px;height:16px;border-radius:50%;background:#22c55e;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>
            `
            originMarkerRef.current = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(origin.coords).addTo(map)
        }

        if (destMarkerRef.current) destMarkerRef.current.remove()
        if (destination.coords) {
            const routeInfo = route ? `<div style="background:#fff;color:#ef4444;font-size:10px;font-weight:800;padding:1px 7px;border-radius:9999px;margin-bottom:3px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.25);">${route.distanceKm.toFixed(1)} km · ${Math.round(route.durationMin)} min</div>` : ''
            const el = document.createElement('div')
            el.style.cssText = 'display:flex;flex-direction:column;align-items:center;'
            el.innerHTML = `
                <div style="background:#ef4444;color:#fff;font-size:11px;font-weight:700;padding:2px 8px;border-radius:9999px;margin-bottom:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">Chegada</div>
                ${routeInfo}
                <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="#ef4444" stroke="white" stroke-width="1.5"><path d="M12 22s8-7.58 8-13a8 8 0 1 0-16 0c0 5.42 8 13 8 13z"/></svg>
            `
            destMarkerRef.current = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(destination.coords).addTo(map)
        }

        stopMarkerRefs.current.forEach((m) => m?.remove())
        stopMarkerRefs.current = stops.map((s, i) => {
            if (!s.coords) return null
            const el = document.createElement('div')
            el.style.cssText = 'display:flex;flex-direction:column;align-items:center;'
            el.innerHTML = `
                <div style="background:#eab308;color:#fff;font-size:11px;font-weight:700;padding:2px 8px;border-radius:9999px;margin-bottom:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">Parada ${i + 1}</div>
                <div style="width:16px;height:16px;border-radius:50%;background:#eab308;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>
            `
            return new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(s.coords).addTo(map)
        })

        if (origin.coords && destination.coords && !route) {
            const bounds = new mapboxgl.LngLatBounds(origin.coords, origin.coords)
            bounds.extend(destination.coords)
            stops.forEach((s) => { if (s.coords) bounds.extend(s.coords as [number, number]) })
            fitMapBounds(bounds, 100, 800)
        }
    }, [mapReady, origin.coords, destination.coords, route, stops, fitMapBounds])

    // ===== BUSCA DA ROTA (uma só, sem alternativas — com paradas, soma cada
    // perna: partida → parada 1 → parada 2 → chegada, em um trajeto só) =====
    useEffect(() => {
        if (!origin.coords || !destination.coords) {
            setRoute(null)
            return
        }

        let cancelled = false
        setLoadingRoutes(true)

        const waypoints: [number, number][] = [
            origin.coords,
            ...stops.filter((s) => s.coords).map((s) => s.coords as [number, number]),
            destination.coords,
        ]

        const build = async () => {
            const legs = await Promise.all(
                waypoints.slice(0, -1).map((from, i) => fetchRoute(from, waypoints[i + 1]))
            )
            if (legs.some((leg) => !leg)) return null
            return {
                coords: legs.flatMap((leg) => leg!.coords),
                distanceKm: legs.reduce((sum, leg) => sum + leg!.distanceKm, 0),
                durationMin: legs.reduce((sum, leg) => sum + leg!.durationMin, 0),
            }
        }

        build().then((result) => {
            if (cancelled) return
            setRoute(result)
            setLoadingRoutes(false)
        })

        return () => {
            cancelled = true
        }
    }, [origin.coords, destination.coords, stops])

    // ===== DESENHA A ROTA NO MAPA =====
    useEffect(() => {
        if (!mapReady || !mapRef.current) return
        const map = mapRef.current
        const layerId = 'route-line'
        const sourceId = 'route-source'

        if (map.getLayer(layerId)) map.removeLayer(layerId)
        if (map.getSource(sourceId)) map.removeSource(sourceId)

        // com corrida ativa, o acompanhamento (vermelho → verde) é que desenha o trajeto: esta rota azul não fica por baixo
        if (route && !activeRideId) {
            map.addSource(sourceId, {
                type: 'geojson',
                data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.coords } },
            })
            map.addLayer({
                id: layerId,
                type: 'line',
                source: sourceId,
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: {
                    'line-color': ROUTE_COLOR,
                    'line-width': 5,
                    'line-opacity': 0.9,
                },
            })

            const bounds = route.coords.reduce(
                (b, c) => b.extend(c),
                new mapboxgl.LngLatBounds(route.coords[0], route.coords[0])
            )
            fitMapBounds(bounds, 80, 500)
        }
    }, [mapReady, route, fitMapBounds, activeRideId])

    // ===== BUSCA DE ENDEREÇO (autocomplete) =====
    const handleAddressChange = (field: 'origin' | 'destination' | 'stop0' | 'stop1', value: string) => {
        if (field === 'origin') setOrigin({ address: value, coords: null })
        else if (field === 'destination') setDestination({ address: value, coords: null })
        else {
            const idx = field === 'stop0' ? 0 : 1
            setStops((prev) => prev.map((s, i) => (i === idx ? { ...s, address: value, coords: null } : s)))
        }

        setActiveField(field)

        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current)

        if (!value.trim() || value.trim().length < 3) {
            setSuggestions([])
            return
        }

        searchTimeoutRef.current = setTimeout(async () => {
            setSearching(true)
            const results = await searchAddress(value, cityContext)
            setSuggestions(results)
            setSearching(false)
        }, 400)
    }

    // ponto de referência da busca (o centro do mapa na hora de abrir): de onde se mede "perto" e a estimativa
    const [searchRef, setSearchRef] = useState<[number, number] | null>(null)
    const openField = (field: ActiveField) => {
        setActiveField(field)
        setSuggestions([])
        const c = mapRef.current?.getCenter()
        setSearchRef(c ? [c.lng, c.lat] : null)
        // sem partida escolhida ainda a cidade não é conhecida e a busca vinha do Brasil inteiro: descobre pela região do mapa
        if (!cityContext && c) {
            void resolveCity(c.lng, c.lat).then((city) => { if (city) { cityResolvedRef.current = true; setCityContext(city) } })
        }
    }
    // escolheu um lugar recente ou uma empresa na página de busca da CHEGADA
    const pickDestinationPlace = (p: PlacePick) => {
        if (p.coords) { selectSuggestion('destination', { place_name: p.address, center: p.coords }); return }
        setDestination(p)
        addRecentRideDestination(p)
        setRecentDestinations(getRecentRideDestinations())
        persistPlace('destination', p)
        setActiveField(null)
        setSuggestions([])
    }
    // escolheu um lugar recente ou uma empresa na página de busca da PARTIDA
    const pickOriginPlace = (p: PlacePick) => {
        if (p.coords) { selectSuggestion('origin', { place_name: p.address, center: p.coords }); return }
        setOrigin(p)
        addRecentRideOrigin(p)
        setRecentOrigins(getRecentRideOrigins())
        persistPlace('origin', p)
        setActiveField(null)
        setSuggestions([])
    }

    const addressForField = (field: ActiveField): string =>
        field === 'origin' ? origin.address
            : field === 'destination' ? destination.address
                : field === 'stop0' ? stops[0]?.address || ''
                    : field === 'stop1' ? stops[1]?.address || ''
                        : ''

    // Escolher local no mapa: leva pra uma página própria (rota isolada,
    // com seu próprio mapa) — mais estável do que uma camada por cima desta
    // tela, que ficava conflitando com o mapa e as etapas do pedido.
    const startPickingOnMap = (field: ActiveField) => {
        if (!field) return
        saveRideDraft({ ...buildDraftPayload(), fromMapPicker: true })
        router.push(`/pedir-motorista/escolher-local?field=${field}`)
    }

    // Guarda o local na conta (Supabase) pra aparecer de novo em qualquer
    // aparelho; o localStorage acima continua como cache/fallback.
    const persistPlace = (field: 'origin' | 'destination', place: { address: string; coords: [number, number] | null }) => {
        if (!contextUserId) return
        saveRidePlace(contextUserId, field, place).catch(() => {})
    }

    const selectSuggestion = (field: 'origin' | 'destination' | 'stop0' | 'stop1', suggestion: AddressSuggestion) => {
        const place = { address: suggestion.place_name, coords: suggestion.center }
        if (field === 'origin') {
            setOrigin(place)
            addRecentRideOrigin(place)
            setRecentOrigins(getRecentRideOrigins())
            persistPlace(field, place)
        } else if (field === 'destination') {
            setDestination(place)
            addRecentRideDestination(place)
            setRecentDestinations(getRecentRideDestinations())
            persistPlace(field, place)
        } else {
            const idx = field === 'stop0' ? 0 : 1
            setStops((prev) => prev.map((s, i) => (i === idx ? { ...s, address: place.address, coords: place.coords } : s)))
        }
        setSuggestions([])
        setActiveField(null)
    }

    const selectRecentOrigin = (place: RecentRideOrigin) => {
        setOrigin({ address: place.address, coords: place.coords })
        addRecentRideOrigin(place)
        setRecentOrigins(getRecentRideOrigins())
        persistPlace('origin', place)
    }

    const selectRecentDestination = (place: RecentRideDestination) => {
        setDestination({ address: place.address, coords: place.coords })
        addRecentRideDestination(place)
        setRecentDestinations(getRecentRideDestinations())
        persistPlace('destination', place)
    }

    // ===== NAVEGAÇÃO DAS SUGESTÕES PELO TECLADO =====
    useEffect(() => {
        setHighlightedIndex(-1)
    }, [suggestions])

    const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (!activeField || suggestions.length === 0) return
        if (e.key === 'ArrowDown') {
            e.preventDefault()
            setHighlightedIndex((i) => {
                const next = i < suggestions.length - 1 ? i + 1 : 0
                suggestionRefs.current[next]?.scrollIntoView({ block: 'nearest' })
                return next
            })
        } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setHighlightedIndex((i) => {
                const next = i > 0 ? i - 1 : suggestions.length - 1
                suggestionRefs.current[next]?.scrollIntoView({ block: 'nearest' })
                return next
            })
        } else if (e.key === 'Enter' && highlightedIndex >= 0) {
            e.preventDefault()
            selectSuggestion(activeField, suggestions[highlightedIndex])
        }
    }

    // ===== NAVEGAÇÃO ENTRE ETAPAS =====
    const handleSelectType = (type: RequestFor) => {
        // corrida de pessoa é na tela nova (preço fechado)
        if (type === 'pessoa') { router.push('/homepage/pedir-motorista'); return }
        setRequestFor(type)
    }

    const handleBack = () => {
        if (v4) { if (v4Etapa === 'destino') router.push('/'); else v4Voltar(); return }
        if (orderedSteps.indexOf(step) <= 0) router.push('/')
        else goPrev()
    }

    const handleRequestConfirm = () => {
        if (!origin.address.trim() || !destination.address.trim()) {
            toast.error('Preencha o endereço de origem e destino')
            return
        }
        if (!paymentMethod) {
            setStep('final'); setPaymentMissing(true)
            toast.error('Escolha a forma de pagamento')
            return
        }
        // As fotos (File) não sobrevivem ao login/rascunho — se faltar uma, leva
        // a pessoa de volta pra etapa e pro campo que precisa dela.
        const missingPhoto =
            requestFor === 'objeto' && !objectPhotoFile ? { msg: 'Adicione uma foto do objeto para continuar', id: 'foto-objeto' }
            : requestFor === 'animal' && !petPhotoFile ? { msg: 'Adicione uma foto do animal para continuar', id: 'foto-animal' }
            : requestFor === 'pessoa' && hasExtraObject && !extraObjectPhotoFile ? { msg: 'Adicione uma foto do objeto para continuar', id: 'foto-objeto-extra' }
            : null
        if (requestFor === 'pessoa' && hasShopping && !groceryBagSize) {
            setStep('final')
            setOpenExtra('compras')
            toast.error('Escolha o tamanho da compra para continuar')
            setTimeout(() => document.getElementById('tamanho-compra')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150)
            return
        }
        if (missingPhoto) {
            toast.error(missingPhoto.msg)
            setStep(requestFor === 'pessoa' ? 'final' : 'extras')
            if (missingPhoto.id === 'foto-objeto-extra') setOpenExtra('objeto')
            setTimeout(() => {
                document.getElementById(missingPhoto.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }, 150)
            return
        }
        setShowPlateReminder(true)
    }

    // ===== RESUMO EM LINHAS (rótulo: valor) DO QUE ESTÁ SENDO PEDIDO =====
    const orderSummaryRows: { label: string; value: string }[] = (() => {
        if (!requestFor) return []
        const from = origin.address ? shortAddress(origin.address) : 'um local'
        const to = destination.address ? shortAddress(destination.address) : 'outro local'
        const rows: { label: string; value: string }[] = []

        if (requestFor === 'pessoa') {
            const adults = 1 + extraPeopleCount
            const adultsText = adults === 1 ? '1 adulto' : `${adults} adultos`
            const peopleText = hasChild ? adultsText : (totalPeople === 1 ? 'uma pessoa' : `${totalPeople} pessoas`)
            rows.push({ label: 'Pedido', value: `levar ${peopleText}` })
            if (hasChild) {
                const countText = childrenCount === 1 ? '1 criança' : `${childrenCount} crianças`
                const ageRaw = childAge.trim()
                const ageText = ageRaw ? ` de ${ageRaw}${/anos?\b/i.test(ageRaw) ? '' : ' anos'}` : ''
                const carSeatText =
                    childNeedsCarSeat === true ? ', precisa de cadeirinha' :
                        childNeedsCarSeat === false ? ', não precisa de cadeirinha' : ''
                rows.push({ label: 'Criança', value: `${countText}${ageText}${carSeatText}` })
            }
            rows.push({ label: 'De', value: from })
            if (originComplement.trim()) rows.push({ label: 'Complemento (origem)', value: originComplement.trim() })
            rows.push({ label: 'Para', value: to })
            if (destinationComplement.trim()) rows.push({ label: 'Complemento (destino)', value: destinationComplement.trim() })
            if (hasShopping) {
                const sizeText = groceryBagSize ? `, compra ${groceryBagSize === 'pequeno' ? 'pequena' : groceryBagSize === 'medio' ? 'média' : 'grande'}` : ''
                rows.push({ label: 'Compras', value: `de mercado (${bagCount} ${bagCount === 1 ? 'sacola' : 'sacolas'})${sizeText}` })
            }
            if (hasExtraObject) rows.push({ label: 'Objeto', value: extraObjectDescription || 'não especificado' })
            if (hasPet) rows.push({ label: 'Pet', value: petDescription || 'não especificado' })
        } else if (requestFor === 'animal') {
            rows.push({ label: 'Pedido', value: 'levar um animal' })
            rows.push({ label: 'Animal', value: petDescription || 'não especificado' })
            rows.push({ label: 'De', value: from })
            if (originComplement.trim()) rows.push({ label: 'Complemento (origem)', value: originComplement.trim() })
            rows.push({ label: 'Para', value: to })
            if (destinationComplement.trim()) rows.push({ label: 'Complemento (destino)', value: destinationComplement.trim() })
            if (recipientName) rows.push({ label: 'Entregar a', value: recipientName })
        } else {
            rows.push({ label: 'Pedido', value: 'buscar e entregar um objeto' })
            rows.push({ label: 'Objeto', value: objectDescription || 'não especificado' })
            rows.push({ label: 'De', value: from })
            if (originComplement.trim()) rows.push({ label: 'Complemento (origem)', value: originComplement.trim() })
            rows.push({ label: 'Para', value: to })
            if (destinationComplement.trim()) rows.push({ label: 'Complemento (destino)', value: destinationComplement.trim() })
            if (deliveryLocation) {
                const label = deliveryLocation === 'portaria' ? 'Portaria' : deliveryLocation === 'area_interna' ? 'Área interna do condomínio' : 'Apartamento/residência'
                rows.push({ label: 'Entregar em', value: label })
            }
            if (recipientName) rows.push({ label: 'Entregar a', value: recipientName })
        }

        if (((requestFor === 'pessoa' && hasPet) || requestFor === 'animal') && (petWeightRange || petHasCarrier != null)) {
            const weightLabel = PET_WEIGHT_OPTIONS.find((o) => o.value === petWeightRange)?.label
            const carrierText = petHasCarrier === true ? 'com caixa de transporte' : petHasCarrier === false ? 'sem caixa de transporte' : ''
            rows.push({ label: 'Peso/transporte', value: [weightLabel, carrierText].filter(Boolean).join(', ') || 'não especificado' })
        }

        if (hasSpecialNeeds) {
            const parts: string[] = []
            if (specialNeedsWheelchair) parts.push(`cadeirante${specialNeedsWheelchairType ? ` (${specialNeedsWheelchairType === 'dobravel' ? 'dobrável' : 'grande'})` : ''}`)
            if (specialNeedsVisualImpairment) parts.push('deficiência visual')
            if (hasGuideDog) parts.push('vai com animal-guia')
            if (specialNeedsDescription.trim()) parts.push(specialNeedsDescription.trim())
            rows.push({ label: 'Pessoa com deficiência', value: parts.length > 0 ? parts.join('; ') : 'sim' })
        }

        if (paymentMethod) {
            const changeText = paymentMethod === 'dinheiro' && cashChangeFor.trim() ? ` (troco para R$ ${cashChangeFor})` : ''
            const cardText = paymentMethod === 'cartao' && cardIsContactless != null ? (cardIsContactless ? ' (com aproximação)' : ' (sem aproximação)') : ''
            const paymentLabel = paymentMethod === 'dinheiro' ? 'Dinheiro' : paymentMethod === 'pix' ? 'Pix' : 'Cartão'
            rows.push({ label: 'Pagamento', value: `${paymentLabel}${changeText}${cardText}` })
        }

        return rows
    })()

    // Animal-guia: marcar que vai com ele já seleciona 1 pet (só no pedido de pessoa); desmarcar desfaz o que foi preenchido sozinho
    const GUIDE_PET_LABEL = 'Animal-guia'
    const setGuideAnimal = (yes: boolean) => {
        setHasGuideDog(yes)
        if (requestFor !== 'pessoa') return
        if (yes) {
            if (petCount === 0) setPetCount(1)
            if (!petDescription.trim()) setPetDescription(GUIDE_PET_LABEL)
        } else if (petCount === 1 && petDescription.trim() === GUIDE_PET_LABEL) {
            setPetCount(0)
            setPetDescription('')
            setOpenExtra((o) => (o === 'pet' ? null : o))
        }
    }

    // Pergunta de acessibilidade (deve vir ANTES de "Quem vai com você?"): tem deficiência? vai com animal-guia? (informa os motoristas)
    const renderSpecialNeeds = () => {
        const yesNo = (on: boolean, yes: () => void, no: () => void) => (
            <div className="flex items-center gap-1.5 flex-shrink-0">
                <button type="button" onClick={yes} className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                    style={on ? { background: grad, color: '#fff' } : { background: surf, color: colors.textSecondary, border: ('none') }}>SIM</button>
                <button type="button" onClick={no} className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                    style={!on ? { background: grad, color: '#fff' } : { background: surf, color: colors.textSecondary, border: ('none') }}>NÃO</button>
            </div>
        )
        const optionStyle = (on: boolean) => on ? { background: grad, color: '#fff' } : { background: surf, color: colors.textSecondary, border: ('none') }
        return (
            <div className="rounded-xl px-3 py-2.5 mb-3" style={{ background: `${colors.border}30`, border: ('none') }}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: colors.textPrimary }}>
                        <ShieldAlert size={13} style={{ color: colors.accent }} />
                        Você tem alguma deficiência física?
                    </span>
                    {yesNo(
                        hasSpecialNeeds,
                        () => setHasSpecialNeeds(true),
                        () => {
                            setGuideAnimal(false)
                            setHasSpecialNeeds(false)
                            setSpecialNeedsDescription('')
                            setSpecialNeedsWheelchair(false)
                            setSpecialNeedsWheelchairType(null)
                            setSpecialNeedsVisualImpairment(false)
                        },
                    )}
                </div>
                {hasSpecialNeeds && (
                    <div className="mt-2 flex flex-col gap-2">
                        <div className="flex gap-2">
                            <button type="button" onClick={() => setSpecialNeedsWheelchair((v) => !v)} className="flex-1 py-2 rounded-lg text-xs font-bold transition-all" style={optionStyle(specialNeedsWheelchair)}>
                                Cadeirante
                            </button>
                            <button type="button" onClick={() => setSpecialNeedsVisualImpairment((v) => !v)} className="flex-1 py-2 rounded-lg text-xs font-bold transition-all" style={optionStyle(specialNeedsVisualImpairment)}>
                                Deficiência visual
                            </button>
                        </div>

                        {specialNeedsWheelchair && (
                            <div>
                                <span className="text-[11px] font-bold block mb-1" style={{ color: colors.textSecondary }}>Tipo de cadeira de rodas</span>
                                <div className="flex gap-2">
                                    {(['dobravel', 'grande'] as const).map((type) => (
                                        <button key={type} type="button" onClick={() => setSpecialNeedsWheelchairType(type)} className="flex-1 py-2 rounded-lg text-[11px] font-bold transition-all" style={optionStyle(specialNeedsWheelchairType === type)}>
                                            {type === 'dobravel' ? 'Dobrável / compacta' : 'Grande / elétrica'}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-bold" style={{ color: colors.textSecondary }}>Vai com animal-guia?</span>
                            {yesNo(hasGuideDog, () => setGuideAnimal(true), () => setGuideAnimal(false))}
                        </div>
                        {hasGuideDog && (
                            <p className="text-[10px]" style={{ color: colors.textSecondary }}>
                                🐕‍🦺 Os motoristas vão ver que você vai com animal-guia. Ele é equipamento de acessibilidade, não conta como animal de estimação.
                            </p>
                        )}

                        <input
                            type="text"
                            value={specialNeedsDescription}
                            onChange={(e) => setSpecialNeedsDescription(e.target.value)}
                            placeholder="Outras necessidades (opcional)"
                            className="w-full px-3 py-2 rounded-lg text-sm focus:outline-none"
                            style={{ background: surf, border: ('none'), color: colors.textPrimary }}
                        />
                    </div>
                )}
            </div>
        )
    }

    const uploadRidePhoto = async (userId: string, file: File): Promise<string | null> => {
        const fileExt = file.name.split('.').pop()
        const fileName = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${fileExt}`
        const { data, error: uploadError } = await supabase.storage.from('ride-object-photos').upload(fileName, file)
        if (uploadError) throw uploadError
        if (!data) return null
        return supabase.storage.from('ride-object-photos').getPublicUrl(data.path).data.publicUrl
    }

    // Tudo que precisa sobreviver a uma navegação pra outra página (login,
    // ou escolher um local no mapa em rota própria) e voltar pra cá depois.
    const buildDraftPayload = () => ({
        step, requestFor, origin, destination, notes,
        extraPeopleCount, childrenCount, childAge, childNeedsCarSeat, bagCount, groceryBagSize,
        extraObjectCount, extraObjectDescription,
        petCount, petDescription, petWeightRange, petHasCarrier,
        objectDescription, objectIsSensitive, objectSize,
        senderName, senderWhatsapp, recipientName, recipientWhatsapp,
        originComplement, destinationComplement,
        stops,
        originNeedsAccess, originAccessNotes, destinationNeedsAccess, destinationAccessNotes,
        deliveryLocation,
        hasSpecialNeeds, specialNeedsDescription,
        specialNeedsWheelchair, specialNeedsWheelchairType, specialNeedsVisualImpairment, hasGuideDog,
        paymentMethod, cashChangeFor, cardIsContactless,
    })

    // ===== VALOR: Tarifa iUser de referência e a oferta (opcional) do passageiro =====
    const [offerMode, setOfferMode] = useState<'drivers' | 'mine'>('drivers')
    const [offerValue, setOfferValue] = useState<number | null>(null)
    const [referencePrice, setReferencePrice] = useState<number | null>(null)
    // Motorista CHAMADO (?motorista=<id>, ex.: o botão "Solicitar corrida" do perfil dele): o valor pela tarifa DELE, já posto como a oferta
    const [calledPrice, setCalledPrice] = useState<number | null>(null)
    const calledPresetFor = useRef<string | null>(null)
    const [calledMode, setCalledMode] = useState<QuoteMode>('platform')
    const defaultHourly = useDefaultMinHourly()
    const minPerMinute = useRideMinimum()
    // mínimo da plataforma para este trajeto (R$ por minuto × os minutos da rota): nem a referência nem a oferta ficam abaixo
    const tripFloor = platformFloor(route?.durationMin ?? null, minPerMinute, undefined, route?.distanceKm ?? null)
    useEffect(() => {
        if (!showPlateReminder || !requestFor) return
        let alive = true
        void (async () => {
            await loadPlatformTariffs(supabase)
            if (!alive) return
            if (route?.distanceKm == null) { setReferencePrice(null); return }
            const flags: RideConditionFlags = {
                origin_needs_access: originNeedsAccess,
                destination_needs_access: requestFor === 'objeto' ? deliveryLocation !== 'portaria' : destinationNeedsAccess,
                is_grocery_shopping: requestFor === 'pessoa' && hasShopping,
                has_special_needs: hasSpecialNeeds,
                special_needs_wheelchair: hasSpecialNeeds && specialNeedsWheelchair,
                special_needs_visual_impairment: hasSpecialNeeds && specialNeedsVisualImpairment,
                has_guide_dog: hasSpecialNeeds && hasGuideDog,
                pet_has_carrier: ((requestFor === 'pessoa' && hasPet) || requestFor === 'animal') ? petHasCarrier : null,
                delivery_location: requestFor === 'objeto' ? deliveryLocation : null,
                wants_air_conditioning: isTwoWheels || requestFor === 'objeto' ? false : wantsAirConditioning,
            }
            const shape = PLATFORM_DEFAULT_PRICING_BY_VEHICLE[kindForRideType(effectiveVehicleType)]
            const floor = platformFloor(route.durationMin ?? null, minPerMinute, undefined, route.distanceKm ?? null)
            setReferencePrice(Math.max(Math.round(computeSuggestedPrice(route.distanceKm, shape, requestFor, flags) * 100) / 100, floor))
            // Chamando um motorista: a conta da corrida pela tarifa DELE (a própria, se usa; senão a Tarifa iUser do veículo dele), nunca abaixo
            // do mínimo da plataforma. Vai como a oferta do passageiro, para ele só aceitar (o deslocamento até a partida fica para ele propor, se quiser).
            if (calledDriver) {
                // a tarifa do motorista é privada: get_driver_public_quote entrega o modo que ELE escolheu para o botão do perfil
                // (Tarifa iUser, por km ou por tempo) e os números dele; a conta é a de modules/driver-profile
                const [{ data: qd }, { data: veh }] = await Promise.all([
                    supabase.rpc('get_driver_public_quote', { p_driver: calledDriver.id }),
                    supabase.from('driver_vehicles').select('vehicle_kind').eq('driver_id', calledDriver.id).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
                ])
                if (!alive) return
                const q = parseQuote(qd) || parseQuote({ mode: 'platform' })!
                const kind = ((veh as any)?.vehicle_kind || kindForRideType(effectiveVehicleType)) as 'carro' | 'moto' | 'bicicleta'
                const kmShape = getEffectivePricing(q.row as unknown as DriverPricingRow, kind)
                const extras = computeRideExtras(requestFor, flags, kmShape)
                const raw = quotePrice(q, kmShape, { km: route.distanceKm, minutes: route.durationMin ?? null }, defaultHourly, extras)
                if (raw == null) { setCalledPrice(null); return }
                const price = Math.max(raw, floor)
                setCalledPrice(price)
                setCalledMode(q.mode)
                const key = `${calledDriver.id}:${price}`
                if (calledPresetFor.current !== key) { calledPresetFor.current = key; setOfferMode('drivers'); setOfferValue(null) }   // sem oferta do passageiro: só valem as ofertas dos motoristas
            } else setCalledPrice(null)
        })()
        return () => { alive = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showPlateReminder, requestFor, route, effectiveVehicleType, wantsAirConditioning, minPerMinute, calledDriver, defaultHourly])

    const handleSubmit = async () => {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            saveRideDraft(buildDraftPayload())
            router.push(`/login?redirect=${encodeURIComponent(`/pedir-motorista?tipo=${requestFor === 'animal' ? 'animal' : 'objeto'}`)}`)
            return
        }
        if (!origin.address.trim() || !destination.address.trim()) {
            toast.error('Preencha o endereço de origem e destino')
            return
        }

        setSubmitting(true)
        try {
            const objectPhotoUrl = requestFor === 'objeto' && objectPhotoFile ? await uploadRidePhoto(user.id, objectPhotoFile) : null
            const extraObjectPhotoUrl = requestFor === 'pessoa' && hasExtraObject && extraObjectPhotoFile ? await uploadRidePhoto(user.id, extraObjectPhotoFile) : null
            const petPhotoUrl =
                ((requestFor === 'pessoa' && hasPet) || requestFor === 'animal') && petPhotoFile
                    ? await uploadRidePhoto(user.id, petPhotoFile)
                    : null

            const { data: insertedRide, error } = await supabase.from('ride_requests').insert({
                requester_id: user.id,
                preferred_driver_id: calledDriver && calledDriver.id !== user.id ? calledDriver.id : null,
                ride_type: requestFor,
                origin_address: origin.address.trim(),
                destination_address: destination.address.trim(),
                origin_complement: originComplement.trim() || null,
                destination_complement: destinationComplement.trim() || null,
                notes: notes.trim() || null,
                origin_needs_access: originNeedsAccess,
                origin_access_notes: originNeedsAccess ? originAccessNotes.trim() || null : null,
                destination_needs_access: requestFor === 'objeto' ? deliveryLocation !== 'portaria' : destinationNeedsAccess,
                destination_access_notes: requestFor === 'objeto'
                    ? (deliveryLocation !== 'portaria' ? destinationAccessNotes.trim() || null : null)
                    : (destinationNeedsAccess ? destinationAccessNotes.trim() || null : null),
                delivery_location: requestFor === 'objeto' ? deliveryLocation : null,
                passenger_count: requestFor === 'pessoa' ? totalPeople : 1,
                vehicle_type: effectiveVehicleType,
                has_child: requestFor === 'pessoa' ? hasChild : false,
                children_count: requestFor === 'pessoa' && hasChild ? childrenCount : null,
                child_age: requestFor === 'pessoa' && hasChild && childAge.trim() ? childAge.trim() : null,
                child_needs_car_seat: requestFor === 'pessoa' && hasChild ? childNeedsCarSeat : null,
                has_shopping: requestFor === 'pessoa' ? hasShopping : false,
                is_grocery_shopping: requestFor === 'pessoa' && hasShopping ? true : null,
                bag_count: requestFor === 'pessoa' && hasShopping ? bagCount : null,
                grocery_bag_size: requestFor === 'pessoa' && hasShopping ? groceryBagSize : null,
                has_extra_object: requestFor === 'pessoa' ? hasExtraObject : false,
                extra_object_count: requestFor === 'pessoa' && hasExtraObject ? extraObjectCount : null,
                extra_object_description: requestFor === 'pessoa' && hasExtraObject ? extraObjectDescription.trim() || null : null,
                extra_object_photo_url: extraObjectPhotoUrl,
                has_pet: requestFor === 'pessoa' ? hasPet : false,
                pet_count: requestFor === 'pessoa' && hasPet ? petCount : null,
                pet_description: ((requestFor === 'pessoa' && hasPet) || requestFor === 'animal') ? petDescription.trim() || null : null,
                pet_photo_url: petPhotoUrl,
                pet_weight_range: ((requestFor === 'pessoa' && hasPet) || requestFor === 'animal') ? petWeightRange : null,
                pet_has_carrier: ((requestFor === 'pessoa' && hasPet) || requestFor === 'animal') ? petHasCarrier : null,
                object_description: requestFor === 'objeto' ? objectDescription.trim() || null : null,
                object_is_sensitive: requestFor === 'objeto' ? objectIsSensitive : false,
                object_size: requestFor === 'pessoa' ? (hasExtraObject ? objectSize : null) : objectSize,
                object_photo_url: objectPhotoUrl,
                sender_name: (requestFor === 'objeto' || requestFor === 'animal') ? senderName.trim() || null : null,
                sender_whatsapp: (requestFor === 'objeto' || requestFor === 'animal') ? senderWhatsapp.trim() || null : null,
                recipient_name: (requestFor === 'objeto' || requestFor === 'animal') ? recipientName.trim() || null : null,
                recipient_whatsapp: (requestFor === 'objeto' || requestFor === 'animal') ? recipientWhatsapp.trim() || null : null,
                has_special_needs: hasSpecialNeeds,
                special_needs_description: hasSpecialNeeds ? specialNeedsDescription.trim() || null : null,
                special_needs_wheelchair: hasSpecialNeeds ? specialNeedsWheelchair : false,
                special_needs_wheelchair_type: hasSpecialNeeds && specialNeedsWheelchair ? specialNeedsWheelchairType : null,
                special_needs_visual_impairment: hasSpecialNeeds ? specialNeedsVisualImpairment : false,
                has_guide_dog: hasSpecialNeeds ? hasGuideDog : false,
                payment_method: paymentMethod,
                cash_change_for: paymentMethod === 'dinheiro' && cashChangeFor.trim() ? Number(cashChangeFor.replace(',', '.')) : null,
                card_is_contactless: paymentMethod === 'cartao' ? cardIsContactless : null,
                wants_air_conditioning: isTwoWheels || requestFor === 'objeto' ? false : wantsAirConditioning,
                origin_lat: origin.coords ? origin.coords[1] : null,
                origin_lng: origin.coords ? origin.coords[0] : null,
                destination_lat: destination.coords ? destination.coords[1] : null,
                destination_lng: destination.coords ? destination.coords[0] : null,
                stop1_address: stops[0]?.address.trim() ? stops[0].address.trim() : null,
                stop1_complement: stops[0]?.address.trim() && stops[0]?.complement.trim() ? stops[0].complement.trim() : null,
                stop1_lat: stops[0]?.coords ? stops[0].coords[1] : null,
                stop1_lng: stops[0]?.coords ? stops[0].coords[0] : null,
                stop2_address: stops[1]?.address.trim() ? stops[1].address.trim() : null,
                stop2_complement: stops[1]?.address.trim() && stops[1]?.complement.trim() ? stops[1].complement.trim() : null,
                stop2_lat: stops[1]?.coords ? stops[1].coords[1] : null,
                stop2_lng: stops[1]?.coords ? stops[1].coords[0] : null,
                distance_km: route?.distanceKm ?? null,
                duration_min: route?.durationMin ?? null,
            }).select('id').single()

            if (error) throw error
            clearRideDraft()
            // Oferta do passageiro (opcional): grava antes de avisar os motoristas, para o card deles já mostrar o valor
            if (offerMode === 'mine' && offerValue != null) {
                try { await setPassengerOffer(insertedRide.id, offerValue) }
                catch { toast.info('Seu pedido foi enviado, mas não conseguimos registrar a sua oferta de valor. Os motoristas vão propor o valor.') }
            }
            notifyNewRide(insertedRide.id)
            notifyRideChanged()
            setActiveRideId(insertedRide.id)
            // Atalho pro "Últimos acessados" da home — não é conteúdo
            // visitado, é a última corrida pedida, pra retomar/acompanhar
            // de lá sem precisar vir até /pedir-motorista de novo.
            addRecentClick({
                type: 'ride',
                id: insertedRide.id,
                name: `${shortAddress(origin.address)} → ${shortAddress(destination.address)}`,
                imageUrl: null,
                // O atalho leva ao painel da própria corrida (o link público de acompanhamento usa token e não fica salvo aqui)
                url: '/pedir-motorista',
            })
        } catch (err: any) {
            if (err.code === '23505') {
                toast.error('Você já tem um pedido de corrida em andamento.')
                const { data: existing } = await supabase
                    .from('ride_requests')
                    .select('id')
                    .eq('requester_id', user.id)
                    .is('order_id', null)   // entrega de pedido de loja é pedida pela LOJA (o dono é o solicitante): não é uma corrida da pessoa
                    .in('status', ['pending', 'accepted'])
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle()
                if (existing) setActiveRideId(existing.id)
            } else {
                toast.error('Erro ao enviar pedido: ' + (err.message || 'tente novamente'))
            }
        } finally {
            setSubmitting(false)
        }
    }

    // v3: motoristas ativos no mapa (carro/moto/bicicleta, posição aproximada; ver lib/activeDrivers.ts). Some quando há corrida em andamento.
    const [rideStatus, setRideStatus] = useState<string | null>(null)
    // Tocar em um motorista no mapa abre o card dele (os mesmos detalhes do /radar); "Chamar" o escolhe pro pedido (como ?motorista=<id>)
    const [pickedDriver, setPickedDriver] = useState<RadarDriverItem | null>(null)
    const driversEnabled = (((!activeRideId && !checkingActiveRide) || rideStatus === 'pending'))
    const { drivers: mapDrivers, counts: driverCounts, loaded: driversLoaded } = useActiveDriversLayer({
        map: mapRef.current,
        mapReady,
        // também enquanto o pedido está pendente ("buscando motorista"): mostra quem está por perto
        enabled: driversEnabled,
        focus: origin.coords,
        onSelect: setPickedDriver,
    })
    useEffect(() => { if (!driversEnabled) setPickedDriver(null) }, [driversEnabled])
    // o card acompanha o motorista (posição/nota atualizadas a cada 30 s); se ele saiu do ar, o card fecha
    useEffect(() => {
        if (!pickedDriver) return
        const fresh = mapDrivers.find((d) => d.id === pickedDriver.id)
        if (fresh && fresh !== pickedDriver) setPickedDriver(fresh)
        else if (!fresh && driversLoaded) setPickedDriver(null)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapDrivers])
    const driversTotal = driverCounts.carro + driverCounts.moto + driverCounts.bicicleta
    const [moreOpts, setMoreOpts] = useState(false)
    const moreOptsCount = (hasSpecialNeeds ? 1 : 0) + (originNeedsAccess ? 1 : 0) + (destinationNeedsAccess ? 1 : 0)
    const moreOptsOpen = moreOpts || moreOptsCount > 0
    // os carros por perto do tipo escolhido ("qualquer" = todos), do mais perto ao mais longe da partida
    // a estimativa da página de chegada usa o veículo do pedido ("qualquer" = carro) e o motorista ATIVO mais perto da partida desse tipo
    const estimateKind: 'carro' | 'moto' | 'bicicleta' = vehicleTypeChoice === 'qualquer' ? 'carro' : vehicleTypeChoice
    const nearestDriverToOrigin: [number, number] | null = (() => {
        if (!origin.coords) return null
        let best: [number, number] | null = null, bestKm = Infinity
        for (const d of mapDrivers) {
            if (d.kind !== estimateKind) continue
            const km = haversineKm(origin.coords, [d.lng, d.lat])
            if (km < bestKm) { bestKm = km; best = [d.lng, d.lat] }
        }
        return best
    })()
    const nearbyCars = mapDrivers
        .filter((d) => vehicleTypeChoice === 'qualquer' || d.kind === vehicleTypeChoice)
        .map((d) => ({ d, km: origin.coords ? haversineKm(origin.coords, [d.lng, d.lat]) : null }))
        .sort((a, b) => (a.km ?? 99) - (b.km ?? 99))
        .slice(0, 12)

    const inputStyle = { color: colors.textPrimary }

    // v4: Voltar / Continuar no fim de cada etapa (o pagamento só avança com a forma escolhida)
    const navegacaoV4 = (podeAvancar: boolean) => (
        <div className="flex items-center gap-2 mt-3">
            <button type="button" onClick={goPrev} aria-label="Voltar" className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 active:scale-95" style={{ background: `${colors.border}30`, color: colors.textSecondary }}>
                <ArrowLeft size={18} />
            </button>
            <button type="button"
                onClick={() => { if (!podeAvancar) { setPaymentMissing(true); toast.error('Escolha a forma de pagamento'); return } goNext() }}
                className="flex-1 h-12 rounded-full text-[15px] font-black active:scale-95 transition"
                style={{ background: '#f97316', color: '#fff', opacity: podeAvancar ? 1 : 0.6 }}>
                Continuar
            </button>
        </div>
    )
    const perguntaV4 = (titulo: string, ajuda?: string) => (
        <div className="px-1 mb-3">
            <h2 className="text-[21px] font-black leading-tight" style={{ color: colors.textPrimary }}>{titulo}</h2>
            {ajuda && <p className="text-[13px] mt-1" style={{ color: colors.textSecondary }}>{ajuda}</p>}
        </div>
    )
    // v4: pergunta de sim ou não. O "Sim" fica à esquerda (branco) e o "Não" à direita (laranja, como os demais botões). Responder já passa para a próxima etapa.
    const simNaoV4 = (onNao: () => void, onSim: () => void) => (
        <div className="grid grid-cols-2 gap-2 mt-2">
            <button type="button" onClick={onSim} className="h-14 rounded-2xl text-[15px] font-black active:scale-95 transition" style={{ background: '#ffffff', color: '#0b0d10' }}>Sim</button>
            <button type="button" onClick={onNao} className="h-14 rounded-2xl text-[15px] font-black text-white active:scale-95 transition" style={{ background: '#f97316' }}>Não</button>
        </div>
    )
    // v4: voltar para a etapa anterior (na primeira, volta para a home)
    const voltarV4 = (
        <div className="mt-3">
            <button type="button" onClick={() => { setLevarSim(false); handleBack() }} aria-label="Voltar" className="w-12 h-12 rounded-full flex items-center justify-center active:scale-95" style={{ background: `${colors.border}30`, color: colors.textSecondary }}>
                <ArrowLeft size={18} />
            </button>
        </div>
    )
    const tabsTipo = (
                            <div role="tablist" aria-label="Motorista para" className="grid grid-cols-3 gap-1 p-1 rounded-2xl mb-2" style={{ background: `${colors.border}30` }}>
                                {([
                                    { type: 'pessoa' as RequestFor, Icon: Users, label: 'Pessoa' },
                                    { type: 'animal' as RequestFor, Icon: PawPrint, label: 'Animal' },
                                    { type: 'objeto' as RequestFor, Icon: Package, label: 'Objeto' },
                                ]).map(({ type, Icon, label }) => {
                                    const on = requestFor === type
                                    return (
                                        <button key={type} role="tab" aria-selected={on} onClick={() => handleSelectType(type)}
                                            className="h-9 rounded-xl flex items-center justify-center gap-1.5 text-[13px] font-black transition active:scale-95"
                                            style={on ? { background: surf, color: '#ea580c', boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : { color: colors.textSecondary }}>
                                            <Icon size={15} />{label}
                                        </button>
                                    )
                                })}
                            </div>
    )

    return (
        <div className="fixed inset-x-0 bottom-0 top-[var(--shell-top,0px)] flex flex-col" style={{ zIndex: 0 }}>
            {/* ===== MAPA — ocupa sempre o espaço que sobra em cima, nunca é
                tampado pelo card (que agora vive embaixo, na mesma tela, em
                vez de flutuar por cima) ===== */}
            <div className="relative flex-1 min-h-0">
                <div ref={mapContainerRef} className="absolute inset-0 w-full h-full" style={{ background: '#111' }} />

                {/* Botão voltar flutuante (na v4 ele fica embaixo, no card) */}
                {!v4 && (
                <button
                    onClick={handleBack}
                    aria-label="Voltar"
                    className={`absolute ${('top-3 left-3')} z-30 w-11 h-11 rounded-full flex items-center justify-center shadow-xl active:scale-95 transition`}
                    style={{ background: surf, color: colors.textPrimary }}
                >
                    <ArrowLeft size={20} />
                </button>
                )}
                {/* avisos (ex.: "o motorista começou a corrida") ficam na MESMA linha do botão voltar */}
                <TopToast className={v4 ? 'absolute top-3 left-3 right-3' : 'absolute top-3 left-16 right-3'} />

                {/* v3: motoristas ativos agora (carro / moto / bicicleta), os mesmos que aparecem no mapa */}
                {!topMsg && (driversLoaded) && ((!activeRideId && !checkingActiveRide) || rideStatus === 'pending') && (
                    <div
                        role="status"
                        className={`absolute top-3 ${v4 ? 'left-3' : 'right-3'} z-30 flex items-center gap-2.5 px-3 h-11 rounded-full text-[12px] font-black shadow-xl`}
                        style={{ background: surf, color: colors.textPrimary }}
                    >
                        {driversTotal === 0 ? (
                            <span style={{ color: colors.textSecondary }}>Sem motoristas ativos agora</span>
                        ) : (
                            <>
                                <span className="w-2 h-2 rounded-full bg-green-500 flex-shrink-0" aria-hidden />
                                {driverCounts.carro > 0 && <span className="flex items-center gap-1"><Car size={15} />{driverCounts.carro}</span>}
                                {driverCounts.moto > 0 && <span className="flex items-center gap-1"><Motorbike size={15} />{driverCounts.moto}</span>}
                                {driverCounts.bicicleta > 0 && <span className="flex items-center gap-1"><Bike size={15} />{driverCounts.bicicleta}</span>}
                                <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>ativos</span>
                            </>
                        )}
                    </div>
                )}

                {/* Card do motorista escolhido no mapa */}
                {/* por cima da TELA toda (não só do mapa, que na etapa final fica baixinho), com o fundo escurecido: tocar fora fecha */}
                {pickedDriver && driversEnabled && (
                    <div className="fixed inset-0 z-50 flex flex-col justify-end p-3" style={{ background: 'rgba(0,0,0,0.45)', top: 'var(--shell-top, 0px)' }} onClick={(e) => { if (e.target === e.currentTarget) setPickedDriver(null) }}>
                    <div className="w-full max-w-md mx-auto flex flex-col justify-end max-h-[calc(100dvh-var(--shell-top,0px)-1.5rem)]">
                        <RadarDriverCard
                            driver={pickedDriver}
                            distanceKm={origin.coords ? haversineKm(origin.coords, [pickedDriver.lng, pickedDriver.lat]) : null}
                            primaryLabel={calledDriver?.id === pickedDriver.id ? 'Motorista escolhido' : 'Chamar este motorista'}
                            onPrimary={() => {
                                setCalledDriver({ id: pickedDriver.id, slug: pickedDriver.profileSlug, name: pickedDriver.name })
                                setPickedDriver(null)
                                toast.success(`Você vai chamar ${pickedDriver.name}`)
                            }}
                            onClose={() => setPickedDriver(null)}
                            go={(path) => router.push(path)}
                        />
                    </div>
                    </div>
                )}

                {checkingActiveRide && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center" style={{ background: `${colors.background}80` }}>
                        <Spinner size={24} color={colors.textSecondary} />
                    </div>
                )}
            </div>

            {/* Overlay de busca em tela cheia quando um campo está ativo */}
            {activeField && (
                <div className="absolute inset-0 z-40 flex flex-col" style={{ background: colors.background }}>
                    <div className="p-4 flex items-center gap-3 flex-shrink-0" style={{ borderBottom: `1px solid ${colors.border}` }}>
                        <button
                            onClick={() => { setActiveField(null); setSuggestions([]) }}
                            className="p-2 rounded-full"
                            style={{ color: colors.textSecondary }}
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div className="flex-1 relative">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                            <input
                                autoFocus
                                type="text"
                                value={addressForField(activeField)}
                                onChange={(e) => handleAddressChange(activeField as 'origin' | 'destination' | 'stop0' | 'stop1', e.target.value)}
                                onKeyDown={handleSearchKeyDown}
                                placeholder={activeField === 'origin' ? (requestFor === 'objeto' ? 'Local de retirada' : 'Local de partida') : activeField === 'destination' ? (requestFor === 'pessoa' ? 'Local de chegada' : 'Local de entrega') : activeField === 'stop0' ? 'Onde vai ser a 1ª parada?' : 'Onde vai ser a 2ª parada?'}
                                className="w-full pl-9 pr-8 py-2.5 rounded-xl text-sm focus:outline-none"
                                style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                            />
                            {addressForField(activeField) && (
                                <button
                                    onClick={() => handleAddressChange(activeField as 'origin' | 'destination' | 'stop0' | 'stop1', '')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2"
                                    style={{ color: colors.textSecondary }}
                                >
                                    <X size={16} />
                                </button>
                            )}
                        </div>
                    </div>

                    {searching && (
                        <div className="flex justify-center py-6">
                            <Spinner size={20} color={colors.textSecondary} />
                        </div>
                    )}

                    <div className="flex-1 min-h-0 overflow-y-auto">
                        {/* ao digitar, os resultados da busca ficam EM CIMA; as listas da partida (recentes e empresas) continuam embaixo */}
                        {suggestions.map((s, idx) => {
                            const isHighlighted = idx === highlightedIndex
                            return (
                                <button
                                    key={idx}
                                    ref={(el) => { suggestionRefs.current[idx] = el }}
                                    onClick={() => selectSuggestion(activeField, s)}
                                    className="w-full flex items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-black/5"
                                    style={{
                                        borderBottom: `1px solid ${colors.border}`,
                                        background: isHighlighted ? `${colors.accent}15` : undefined,
                                    }}
                                >
                                    {s.isStore
                                        ? (s.logoUrl
                                            ? <img src={s.logoUrl} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                                            : <StoreIcon size={16} className="mt-0.5 flex-shrink-0" style={{ color: colors.accent }} />)
                                        : <MapPin size={16} className="mt-0.5 flex-shrink-0" style={{ color: isHighlighted ? colors.accent : colors.textSecondary }} />}
                                    <span className="flex flex-col">
                                        <span className="text-sm font-semibold" style={{ color: isHighlighted ? colors.accent : colors.textPrimary }}>{s.place_name}</span>
                                        {s.hint && <span className="text-[11px]" style={{ color: colors.textSecondary }}>{s.hint}</span>}
                                    </span>
                                </button>
                            )
                        })}
                        {/* PARTIDA: atalhos, recentes e empresas por perto, SEM valor (a pessoa sai dali). CHEGADA: o mesmo, com o VALOR ESTIMADO da
                            corrida da partida até cada lugar (+ R$ 6 de deslocamento) — modules/ride-places */}
                        {(activeField === 'origin' || activeField === 'destination') && (
                            <PlaceSearchExtras
                                query={activeField === 'origin' ? origin.address : destination.address}
                                refPoint={activeField === 'destination' ? (origin.coords ?? searchRef) : searchRef}
                                priceFrom={activeField === 'destination' ? origin.coords : undefined}
                                vehicleKind={estimateKind}
                                onVehicleKind={(k) => chooseVehicle(k)}
                                pickupFrom={nearestDriverToOrigin}
                                recents={(activeField === 'origin' ? [...recentOrigins, ...recentDestinations] : [...recentDestinations, ...recentOrigins])
                                    .filter((p, i, all) => all.findIndex((x) => x.address === p.address) === i)
                                    .filter((p) => (activeField === 'origin' ? p.address !== destination.address : p.address !== origin.address))}
                                locating={activeField === 'origin' ? locatingOrigin : locatingDestination}
                                onUseMyLocation={() => { if (activeField === 'origin') useMyLocationAsOrigin(true); else useMyLocationAsDestination(); setActiveField(null); setSuggestions([]) }}
                                onPickOnMap={() => startPickingOnMap(activeField)}
                                onPick={activeField === 'origin' ? pickOriginPlace : pickDestinationPlace}
                            />
                        )}
                    </div>
                </div>
            )}

            {/* Dialog de segurança: confira placa e cor antes de confirmar */}
            {showPlateReminder && (
                <div className="absolute inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }}>
                    <div
                        className="w-full max-w-sm rounded-2xl p-8 flex flex-col items-center gap-3 text-center"
                        style={{ background: surf, boxShadow: colors.shadow }}
                    >
                        <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ background: grad, color: '#fff' }}>
                            <ShieldAlert size={32} />
                        </div>
                        <h2 className="text-lg font-black" style={{ color: colors.textPrimary }}>Antes de confirmar</h2>
                        <div className="w-full rounded-xl px-4 py-3 text-left flex flex-col gap-1" style={{ background: `${colors.border}30` }}>
                            {orderSummaryRows.map((row) => (
                                <p key={row.label} className="text-sm" style={{ color: colors.textPrimary }}>
                                    <span className="font-black">{row.label}:</span> {row.value}
                                </p>
                            ))}
                        </div>

                        <p className="text-xs" style={{ color: colors.textSecondary }}>
                            Sua localização enviada ao motorista é aproximada. Ao encontrar o carro, sempre confira a <strong>placa</strong> e a <strong>cor</strong> do veículo para ter certeza de que é o motorista certo.
                        </p>
                        <button
                            onClick={() => { setShowPlateReminder(false); handleSubmit() }}
                            disabled={submitting}
                            className="mt-2 w-full py-3 rounded-full font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                            style={{ background: grad, color: '#fff' }}
                        >
                            {submitting ? <Spinner size={18} /> : <Car size={18} />}
                            Entendi, confirmar pedido
                        </button>
                        <button
                            onClick={() => setShowPlateReminder(false)}
                            className="w-full py-2.5 rounded-full font-bold text-sm"
                            style={{ color: colors.textSecondary }}
                        >
                            Voltar
                        </button>
                    </div>
                </div>
            )}

            {/* Acompanhamento do pedido em andamento — agora divide a tela
                com o mapa (fica embaixo, em vez de flutuar por cima),
                então nunca tampa o marcador da corrida no mapa. */}
            {!activeField && activeRideId && (
                // v4 (/homepage): o card é reto e tem a própria borda de status no topo; na v3 segue o cartão arredondado de sempre
                <div
                    className={v4 ? 'flex-shrink-0 overflow-y-auto' : 'flex-shrink-0 rounded-t-3xl px-4 py-4 overflow-y-auto'}
                    style={v4 ? { maxHeight: '55vh' } : { maxHeight: '55vh', background: surf, boxShadow: '0 -8px 30px rgba(0,0,0,0.35)' }}
                >
                    <RideTrackingPanel
                        v4={v4}
                        rideId={activeRideId}
                        onExit={() => setActiveRideId(null)}
                        map={mapRef.current}
                        mapReady={mapReady}
                        onFitBounds={(bounds, padding) => { lastFitBoundsRef.current = { bounds, padding } }}
                        compact={true}
                        onRideStatus={setRideStatus}
                    />
                </div>
            )}

            {/* Card por etapas — divide a tela com o mapa (embaixo), em vez
                de flutuar por cima e correr o risco de tampar o endereço
                que acabou de ser digitado. */}
            {!activeField && !activeRideId && !checkingActiveRide && sheetMin && (
                <button type="button" onClick={() => setSheetMin(false)} aria-label="Abrir o pedido"
                    className="flex-shrink-0 rounded-t-3xl px-4 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom)+var(--staging-banner-h,0px))] text-left"
                    style={{ background: surf, boxShadow: '0 -8px 30px rgba(0,0,0,0.35)' }}>
                    <span className="block mx-auto mb-2 w-10 h-1.5 rounded-full" style={{ background: colors.border }} />
                    <span className="flex items-center gap-2.5">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: '#22c55e' }} />
                        <span className="min-w-0 flex-1 text-[13px] font-bold truncate" style={{ color: colors.textPrimary }}>
                            {origin.address || destination.address ? `${shortAddress(origin.address) || 'Partida'} → ${shortAddress(destination.address) || 'Chegada'}` : 'Pedir motorista'}
                        </span>
                        <span className="flex items-center gap-1 text-[12px] font-black flex-shrink-0" style={{ color: '#ea580c' }}>Abrir <ChevronUp size={15} /></span>
                    </span>
                </button>
            )}
            {!activeField && !activeRideId && !checkingActiveRide && !sheetMin && (
                <div
                    className={`flex-shrink-0 rounded-t-3xl overflow-y-auto ${('px-4 pt-2 pb-3')}`}
                    style={{
                        background: surf,
                        boxShadow: '0 -8px 30px rgba(0,0,0,0.35)',
                        height: `${sheetHeightVh}vh`,
                        transition: 'height 0.25s ease-out',
                    }}
                >
                    <div ref={setSheetContentRef}>
                    {/* Indicador de progresso das etapas + MINIMIZAR (o cartão vira uma barrinha e o mapa ganha a tela) */}
                    <div className={`relative flex items-center gap-1.5 justify-center h-7 ${('mb-1.5')}`}>
                        {(v4 ? V4_ETAPAS : orderedSteps).map((s, i) => (
                            <div
                                key={s}
                                className="h-1.5 rounded-full transition-all duration-300"
                                style={{
                                    width: i === indiceEtapa ? 26 : 8,
                                    background: i <= indiceEtapa ? grad : colors.border,
                                }}
                            />
                        ))}
                        <button type="button" onClick={() => setSheetMin(true)} aria-label="Minimizar e ver o mapa"
                            className="absolute right-0 top-1/2 -translate-y-1/2 h-7 pl-2 pr-1.5 rounded-full flex items-center gap-0.5 text-[11px] font-black"
                            style={{ background: `${colors.border}30`, color: colors.textSecondary }}>
                            Mapa <ChevronDown size={14} />
                        </button>
                    </div>

                    {/* ===== ETAPA 1: ONDE — COMPACTA, sem rolar (11/11/2026): o tipo em cima, partida e chegada em um cartão só (com as paradas entre
                        elas), complemento/parada numa linha de atalhos, os lugares recentes numa fileira e as corridas frequentes em linhas de um toque ===== */}
                    {step === 'where' && (
                        <>
                            {v4 && v4Etapa !== 'destino' && v4Etapa !== 'partida' && perguntaV4(PERGUNTA_V4[v4Etapa].titulo, PERGUNTA_V4[v4Etapa].ajuda)}
                            {calledDriver && (
                                <div className="mb-2 rounded-full px-3 h-9 flex items-center gap-2 text-[12.5px] font-bold" style={{ background: '#ea580c1a', color: '#ea580c' }}>
                                    <span className="w-2 h-2 rounded-full bg-green-500 flex-shrink-0" />
                                    <span className="min-w-0 truncate">Chamando {calledDriver.slug ? `@${calledDriver.slug}` : calledDriver.name || 'o motorista'} — o aviso chega na hora</span>
                                </div>
                            )}
                            {!v4 && tabsTipo}

                            {/* partida → (paradas) → chegada, em um cartão só */}
                            {/* na v4, na etapa de paradas, o cartão só aparece quando há parada */}
                            <div className={`rounded-2xl ${v4 && v4Etapa === 'parada' && stops.length === 0 ? 'hidden' : ''}`} style={{ border: v4 && (v4Etapa === 'destino' || v4Etapa === 'partida') ? 'none' : `1px solid ${colors.border}` }}>
                                {v4 && (v4Etapa === 'destino' || v4Etapa === 'partida') && (
                                    <div className="flex items-center gap-2 mb-3">
                                        <button type="button" onClick={handleBack} aria-label="Voltar" className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 active:scale-95" style={{ background: `${colors.border}30`, color: colors.textSecondary }}>
                                            <ArrowLeft size={18} />
                                        </button>
                                        {!(v4Etapa === 'destino' ? destination.address : origin.address) && (v4Etapa === 'destino' ? recentDestinations : recentOrigins).length > 0 && (
                                            <div className="flex gap-2 overflow-x-auto min-w-0 flex-1 py-0.5" style={{ scrollbarWidth: 'none' }}>
                                                {(v4Etapa === 'destino' ? recentDestinations : recentOrigins).map((place) => (
                                                    <button key={`vt-${v4Etapa}-${place.address}`} type="button" onClick={() => (v4Etapa === 'destino' ? selectRecentDestination(place) : selectRecentOrigin(place))}
                                                        className="flex-shrink-0 h-9 max-w-[180px] px-3.5 rounded-full text-[13px] font-bold truncate active:scale-95 transition"
                                                        style={{ background: surf, border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                                                        {shortAddress(place.address)}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            {v4 && v4Etapa === 'partida' && (
                                <button type="button" onClick={() => openField('origin')} aria-label="De onde você sai?"
                                    className="w-full flex items-center gap-3 px-4 h-14 rounded-2xl text-left active:scale-[0.99] transition"
                                    style={{ background: surf, border: '1.5px solid #f97316', boxShadow: '0 6px 18px -8px #f9731699' }}>
                                    <MapPin size={18} className="flex-shrink-0" style={{ color: '#22c55e' }} />
                                    <span className="flex-1 min-w-0 truncate text-[16px] font-black" style={{ color: origin.address ? colors.textPrimary : '#f97316' }}>
                                        {locatingOrigin ? 'Localizando...' : (origin.address || 'De onde você sai?')}
                                    </span>
                                </button>
                            )}
                            {!v4 && (<>
                                <div className="flex items-center gap-2.5 px-3 h-11">
                                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#22c55e' }} />
                                    <input readOnly onClick={() => openField('origin')} value={locatingOrigin ? 'Localizando...' : origin.address}
                                        placeholder={v4 ? 'De onde você sai?' : requestFor === 'objeto' ? 'Local de retirada' : 'Local de partida'}
                                        aria-label="Partida" className="flex-1 min-w-0 bg-transparent text-[13.5px] font-semibold focus:outline-none cursor-pointer" style={inputStyle} />
                                    <button onClick={() => useMyLocationAsOrigin(true)} className="flex-shrink-0 p-1" title="Usar minha localização atual" style={{ color: colors.accent }}>{locatingOrigin ? <Spinner size={16} /> : <MapPinPlus size={16} />}</button>
                                    <button onClick={() => startPickingOnMap('origin')} className="flex-shrink-0 p-1" title="Escolher local no mapa" style={{ color: colors.accent }}><MapPin size={16} /></button>
                                </div>
                                {!v4 && !origin.address && recentOrigins.length > 0 && (
                                    <div className="flex gap-1.5 overflow-x-auto px-3 pb-2 -mt-0.5" style={{ scrollbarWidth: 'none' }} aria-label="Partidas recentes">
                                        {recentOrigins.map((place) => (
                                            <button key={`o-${place.address}`} onClick={() => selectRecentOrigin(place)}
                                                className="flex-shrink-0 flex items-center gap-1 px-2.5 h-7 rounded-full text-[11.5px] font-bold" style={{ background: '#22c55e14', color: colors.textPrimary }}>
                                                <History size={11} style={{ color: '#22c55e' }} />{shortAddress(place.address)}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {showOriginComplement && (
                                    <input type="text" value={originComplement} onChange={(e) => setOriginComplement(e.target.value)} autoFocus placeholder="Complemento da partida (casa amarela, portão...)"
                                        className="w-[calc(100%-1.5rem)] mx-3 mb-2 px-3 py-1.5 rounded-lg text-xs focus:outline-none" style={{ background: `${colors.border}25`, color: colors.textPrimary }} />
                                )}
                            </>)}
                                {(!v4 || v4Etapa === 'parada') && stops.map((st, idx) => {
                                    const fieldId = idx === 0 ? 'stop0' : 'stop1'
                                    return (
                                        <div key={idx} style={{ borderTop: `1px solid ${colors.border}` }}>
                                            <div className="flex items-center gap-2.5 px-3 h-11">
                                                <Flag size={13} className="flex-shrink-0" style={{ color: '#eab308' }} />
                                                <input readOnly onClick={() => openField(fieldId)} value={st.address} placeholder={`${idx + 1}ª parada`} aria-label={`Parada ${idx + 1}`}
                                                    className="flex-1 min-w-0 bg-transparent text-[13.5px] font-semibold focus:outline-none cursor-pointer" style={inputStyle} />
                                                <button onClick={() => startPickingOnMap(fieldId)} className="flex-shrink-0 p-1" title="Escolher local no mapa" style={{ color: colors.accent }}><MapPin size={16} /></button>
                                                <button onClick={() => removeStop(idx)} className="flex-shrink-0 p-1" title="Tirar a parada" style={{ color: colors.textSecondary }}><Trash2 size={15} /></button>
                                            </div>
                                            {st.complementOpen && (
                                                <input type="text" value={st.complement} onChange={(e) => updateStopComplement(idx, e.target.value)} autoFocus placeholder="Complemento da parada"
                                                    className="w-[calc(100%-1.5rem)] mx-3 mb-2 px-3 py-1.5 rounded-lg text-xs focus:outline-none" style={{ background: `${colors.border}25`, color: colors.textPrimary }} />
                                            )}
                                        </div>
                                    )
                                })}
                                {(!v4 || v4Etapa === 'destino') && (
                                <div style={v4 ? undefined : { borderTop: `1px solid ${colors.border}` }}>
                                    {v4 ? (
                                        <button type="button" onClick={() => openField('destination')} aria-label="Para onde você quer ir?"
                                            className="w-full flex items-center gap-3 px-4 h-14 rounded-2xl text-left active:scale-[0.99] transition"
                                            style={{ background: surf, border: '1.5px solid #f97316', boxShadow: '0 6px 18px -8px #f9731699' }}>
                                            <MapPin size={18} className="flex-shrink-0" style={{ color: '#f97316' }} />
                                            <span className="flex-1 min-w-0 truncate text-[16px] font-black" style={{ color: destination.address ? colors.textPrimary : '#f97316' }}>
                                                {locatingDestination ? 'Localizando...' : (destination.address || 'Para onde você quer ir?')}
                                            </span>
                                        </button>
                                    ) : (
                                    <div className="flex items-center gap-2.5 px-3 h-11">
                                        <MapPin size={14} className="flex-shrink-0" style={{ color: '#ef4444' }} />
                                        <input readOnly onClick={() => openField('destination')} value={locatingDestination ? 'Localizando...' : destination.address}
                                            placeholder={requestFor === 'pessoa' ? 'Local de chegada' : 'Local de entrega'}
                                            aria-label="Chegada" className="flex-1 min-w-0 bg-transparent text-[13.5px] font-semibold focus:outline-none cursor-pointer" style={inputStyle} />
                                        <button onClick={() => useMyLocationAsDestination()} className="flex-shrink-0 p-1" title="Usar minha localização atual" style={{ color: colors.accent }}>{locatingDestination ? <Spinner size={16} /> : <MapPinPlus size={16} />}</button>
                                        <button onClick={() => startPickingOnMap('destination')} className="flex-shrink-0 p-1" title="Escolher local no mapa" style={{ color: colors.accent }}><MapPin size={16} /></button>
                                    </div>
                                    )}
                                    {!v4 && !destination.address && recentDestinations.length > 0 && (
                                        <div className="flex gap-1.5 overflow-x-auto px-3 pb-2 -mt-0.5" style={{ scrollbarWidth: 'none' }} aria-label="Chegadas recentes">
                                            {recentDestinations.map((place) => (
                                                <button key={`d-${place.address}`} onClick={() => selectRecentDestination(place)}
                                                    className="flex-shrink-0 flex items-center gap-1 px-2.5 h-7 rounded-full text-[11.5px] font-bold" style={{ background: '#ef444414', color: colors.textPrimary }}>
                                                    <History size={11} style={{ color: '#ef4444' }} />{shortAddress(place.address)}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {showDestinationComplement && (
                                        <input type="text" value={destinationComplement} onChange={(e) => setDestinationComplement(e.target.value)} autoFocus placeholder="Complemento da chegada (apto, bloco...)"
                                            className="w-[calc(100%-1.5rem)] mx-3 mb-2 px-3 py-1.5 rounded-lg text-xs focus:outline-none" style={{ background: `${colors.border}25`, color: colors.textPrimary }} />
                                    )}
                                </div>
                                )}
                            </div>

                            {(!v4 || v4Etapa === 'destino' || v4Etapa === 'parada') && (<>
                            {v4 && v4Etapa === 'parada' && stops.length === 0 && (
                                <>
                                    {simNaoV4(goNext, addStop)}
                                    {voltarV4}
                                </>
                            )}
                            {/* atalhos numa linha só (na v4: "+ Parada" na etapa de paradas) */}
                            {!(v4 && v4Etapa === 'parada' && stops.length === 0) && (
                            <div className="flex items-center gap-3 mt-1.5 text-[12px] font-bold" style={{ color: colors.accent }}>
                                {!v4 && (!showOriginComplement || !showDestinationComplement) && (
                                    <button onClick={() => { setShowOriginComplement(true); setShowDestinationComplement(true); stops.forEach((_, i) => openStopComplement(i)) }}>+ Complemento</button>
                                )}
                                {!v4 && stops.length < 2 && <button onClick={addStop} className="flex items-center gap-1"><Plus size={13} />{v4 ? 'Passar em outro lugar' : stops.length === 0 ? 'Parada' : 'Outra parada'}</button>}
                                {loadingRoutes && <span className="ml-auto flex items-center gap-1.5 font-semibold" style={{ color: colors.textSecondary }}><Spinner size={12} />Calculando rota…</span>}
                            </div>
                            )}

                            </>)}
                            {(!v4 || v4Etapa === 'destino') && (<>
                            {/* corridas que a pessoa já pediu 2+ vezes: uma linha, um toque preenche tudo (no máximo 2) */}
                            {frequentRides.length > 0 && (
                                <div className="flex flex-col gap-1 mt-2">
                                    {frequentRides.slice(0, 2).map((fr) => {
                                        const Icon = fr.requestFor === 'pessoa' ? Users : fr.requestFor === 'animal' ? PawPrint : Package
                                        return (
                                            <button key={fr.key} onClick={() => requestFrequentRideAgain(fr)} className="flex items-center gap-2 px-2.5 h-9 rounded-full text-left active:scale-[0.99] transition" style={{ background: `${colors.border}30` }}>
                                                <Icon size={13} style={{ color: '#ea580c' }} />
                                                <span className="min-w-0 flex-1 text-[12px] font-bold truncate" style={{ color: colors.textPrimary }}>{shortAddress(fr.originAddress)} → {shortAddress(fr.destinationAddress)}</span>
                                                <span className="text-[11px] font-black flex-shrink-0" style={{ color: '#ea580c' }}>Pedir de novo · {fr.count}x</span>
                                            </button>
                                        )
                                    })}
                                </div>
                            )}

                            </>)}

                            {!(v4 && (v4Etapa === 'destino' || v4Etapa === 'partida' || (v4Etapa === 'parada' && stops.length === 0))) && (
                            <button
                                onClick={goNext}
                                disabled={v4
                                    ? (v4Etapa === 'destino' ? !destination.address.trim() : v4Etapa === 'partida' ? !origin.address.trim() : stops.some((st) => !st.address.trim()))
                                    : (!origin.address.trim() || !destination.address.trim() || stops.some((st) => !st.address.trim()))}
                                className={`w-full mt-3 ${('h-12 rounded-full text-[14px]')} font-black transition-all active:scale-95 disabled:opacity-50`}
                                style={{ background: ('#f97316'), color: '#fff' }}
                            >
                                Continuar
                            </button>
                            )}
                            {v4 && v4Etapa !== 'destino' && v4Etapa !== 'partida' && !(v4Etapa === 'parada' && stops.length === 0) && voltarV4}
                        </>
                    )}

                    {/* ===== ETAPA: VEÍCULO ===== */}
                    {step === 'final' && requestFor && (
                        <>
                            {(!v4 || v4Etapa === 'confirmar') && (<>
                            {v4 && perguntaV4(PERGUNTA_V4.confirmar.titulo, PERGUNTA_V4.confirmar.ajuda)}
                            {/* resumo do trajeto numa linha: tocar volta para mudar */}
                            <button type="button" onClick={() => setStep('where')} className="w-full flex items-center gap-2 rounded-full px-3 h-9 mb-2.5 text-left active:scale-[0.99] transition" style={{ background: `${colors.border}30` }}>
                                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: '#22c55e' }} />
                                <span className="min-w-0 flex-1 text-[12px] font-bold truncate" style={{ color: colors.textPrimary }}>{shortAddress(origin.address)} <span style={{ color: colors.textSecondary }}>→</span> {shortAddress(destination.address)}</span>
                                <span className="text-[11px] font-black flex-shrink-0" style={{ color: '#ea580c' }}>Mudar</span>
                            </button>
                            <h2 className="text-[13px] font-black mb-1.5" style={{ color: colors.textPrimary }}>Veículo</h2>

                            <div className={('grid grid-cols-4 gap-1.5')}>
                                {(['carro', 'moto', 'bicicleta', 'qualquer'] as const).map((kind) => {
                                    const active = vehicleTypeChoice === kind
                                    const Icon = kind === 'moto' ? Motorbike : kind === 'bicicleta' ? Bike : kind === 'qualquer' ? Shuffle : Car
                                    const allowed = objectVehicleAllowed(kind)
                                    // v3: quantos motoristas ativos desse tipo há agora (os mesmos do mapa)
                                    const activeNow = kind === 'qualquer' ? driversTotal : driverCounts[kind]
                                    return (
                                        <button
                                            key={kind}
                                            type="button"
                                            disabled={!allowed}
                                            onClick={() => chooseVehicle(kind)}
                                            className={('flex flex-col items-center justify-start gap-0.5 py-1.5 px-1 rounded-2xl text-center transition active:scale-95 disabled:opacity-40')}
                                            style={active ? { background: ('#f97316') } : { background: `${colors.border}30`, border: ('1px solid transparent') }}
                                        >
                                            <div className={`${('w-7 h-7')} flex-shrink-0 rounded-full flex items-center justify-center`} style={{ background: active ? 'rgba(255,255,255,0.25)' : ('#f9731622'), color: active || !true ? '#fff' : '#ea580c' }}>
                                                <Icon size={(15)} />
                                            </div>
                                            <span className={('min-w-0 flex flex-col items-center')}>
                                                <span className="text-xs font-black leading-tight" style={{ color: active ? '#fff' : colors.textPrimary }}>{((kind === 'carro' ? 'Carro' : kind === 'qualquer' ? 'Qualquer' : VEHICLE_TYPE_LABELS[kind]))}</span>
                                                {(driversLoaded) && (
                                                    <span className="text-[10px] font-bold leading-tight" style={{ color: active ? 'rgba(255,255,255,0.85)' : activeNow > 0 ? '#16a34a' : colors.textSecondary }}>
                                                        {((activeNow > 0 ? `${activeNow} agora` : 'nenhum'))}
                                                    </span>
                                                )}
                                            </span>
                                        </button>
                                    )
                                })}
                            </div>

                            </>)}
                            {!v4 && (<>
                            {tabsTipo}
                            {/* na v4 a escolha do veículo fica na confirmação: aqui não há lista de carros */}
                            {!v4 && (<>
                            {/* CARROS POR PERTO: cada motorista ativo do tipo escolhido, com o que o carro TEM e o que NÃO tem (ar, Wi-Fi, carregador,
                                som, pet), lugares e cadeirinha — o passageiro compara antes de pedir; tocar abre o card completo (e "Chamar este motorista") */}
                            {(nearbyCars.length > 0) && (
                                <div className="mt-2.5">
                                    <p className="text-[12px] font-black mb-1" style={{ color: colors.textPrimary }}>
                                        Carros por perto <span className="font-semibold" style={{ color: colors.textSecondary }}>· o que cada um tem</span>
                                    </p>
                                    <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 snap-x scroll-pl-4" style={{ scrollbarWidth: 'none' }}>
                                        {nearbyCars.map(({ d, km }) => (
                                            <button key={d.id} type="button" onClick={() => setPickedDriver(d)} className="snap-start flex-shrink-0 w-[236px] rounded-2xl p-2 text-left active:scale-[0.98] transition" style={{ background: `${colors.border}30` }}>
                                                <span className="flex items-center gap-2">
                                                    {d.photoUrl ? <img src={d.photoUrl} alt="" className="w-9 h-9 rounded-xl object-cover flex-shrink-0" />
                                                        : <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: '#f9731622', color: '#ea580c' }}>{d.kind === 'moto' ? <Motorbike size={17} /> : d.kind === 'bicicleta' ? <Bike size={17} /> : <Car size={17} />}</span>}
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block text-[12.5px] font-black truncate" style={{ color: colors.textPrimary }}>{[d.model, d.color].filter(Boolean).join(' · ')}</span>
                                                        <span className="block text-[10.5px] font-bold truncate" style={{ color: colors.textSecondary }}>
                                                            {d.rating != null && d.ratingCount > 0 ? <span style={{ color: '#f59e0b' }}>★ {d.rating.toFixed(1).replace('.', ',')} </span> : 'novo · '}
                                                            {km != null ? `${km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`} de você` : ''}
                                                        </span>
                                                    </span>
                                                </span>
                                                <span className="block mt-1.5"><CarAmenities services={d.services} seats={d.capacity} babySeat={d.babySeat} compact /></span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {requestFor === 'animal' && petWeightRange && petWeightRange !== 'ate_5kg' && (
                                <div className="px-3 py-2.5 rounded-lg text-xs font-semibold mt-3" style={{ background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }}>
                                    {petWeightRange === '5_a_15kg'
                                        ? 'Animal de porte médio: não vai de bicicleta — escolha carro ou moto.'
                                        : 'Animal grande: só cabe de carro.'}
                                </div>
                            )}
                            {requestFor === 'objeto' && objectSize && objectSize !== 'pequeno' && (
                                <div className="px-3 py-2.5 rounded-lg text-xs font-semibold mt-3" style={{ background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }}>
                                    {objectSize === 'grande'
                                        ? 'Objeto grande: só cabe de carro.'
                                        : 'Objeto médio: não vai de bicicleta — escolha carro ou moto.'}
                                </div>
                            )}

                            {/* Aviso imediato: moto/bicicleta/qualquer um limita quem/o que
                                pode ir junto — melhor a pessoa saber isso já aqui do que só
                                descobrir na etapa seguinte que os contadores sumiram. */}
                            {requestFor === 'pessoa' && (isTwoWheels || vehicleTypeChoice === 'qualquer') && (
                                <div className="px-3 py-2.5 rounded-lg text-xs font-semibold mt-3" style={{ background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }}>
                                    {effectiveVehicleType === 'bicicleta'
                                        ? 'De bicicleta vai só você, com no máximo uma sacola pequena na mão ou uma bolsa que não atrapalhe quem conduz o veículo.'
                                        : effectiveVehicleType === 'moto'
                                            ? 'De moto vai só 1 pessoa — sem compras, objeto extra ou pet junto.'
                                            : 'Qualquer motorista (carro, moto ou bicicleta) pode atender. Se for levar mais gente, compras, objeto ou pet, só motorista de carro atende — você escolhe na próxima etapa.'}
                                </div>
                            )}

                            </>)}
                            </>)}
                        </>
                    )}

                    {/* ===== ETAPA: QUEM VAI / O QUE LEVA ===== */}
                    {(v4 ? false : ((step === 'extras' && requestFor !== 'pessoa') || (step === 'final' && requestFor === 'pessoa')))&& requestFor && (
                        <>
                            {requestFor !== 'pessoa' && (
                                <h2 className={`${('text-[15px]')} font-black mb-3`} style={{ color: colors.textPrimary }}>
                                    {requestFor === 'animal' ? 'Sobre o animal' : 'Sobre o objeto'}
                                </h2>
                            )}

                            {requestFor === 'pessoa' ? (
                                <>
                                    {/* O título vem DEPOIS da pergunta de deficiência, pra não parecer que ela faz parte de "Quem vai com você?" */}
                                    <h2 className="text-[13px] font-black mb-1.5 mt-3" style={{ color: colors.textPrimary }}>
                                        Vai mais alguém ou algo junto? <span className="font-semibold" style={{ color: colors.textSecondary }}>(opcional)</span>
                                    </h2>
                                    {/* Cada adicional é um contador — 0 significa que não tem esse adicional */}
                                    <div className="flex flex-col gap-2">
                                        {isTwoWheels && (
                                            <div className="px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }}>
                                                {effectiveVehicleType === 'bicicleta'
                                                    ? 'De bicicleta vai só você, com no máximo uma sacola pequena na mão ou uma bolsa que não atrapalhe quem conduz o veículo.'
                                                    : 'De moto vai só 1 pessoa — sem compras, objeto extra ou pet junto.'}
                                            </div>
                                        )}

                                        {vehicleTypeChoice === 'qualquer' && anyCarOnlyExtra && (
                                            <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: `${colors.accent}15`, color: colors.accent }}>
                                                <Car size={14} />
                                                Com isso, só motorista de carro poderá atender seu pedido.
                                            </div>
                                        )}

                                        {!isTwoWheels && (
                                        <>
                                        {/* Chips compactos: tocar seleciona (começa em 1) e abre o painel; tocar de novo recolhe */}
                                        <div className="flex flex-wrap gap-2">
                                            {([
                                                { key: 'adultos', label: 'Adulto', icon: Users, count: extraPeopleCount, set: setExtraPeopleCount },
                                                { key: 'crianca', label: 'Criança', icon: Baby, count: childrenCount, set: setChildrenCount },
                                                { key: 'compras', label: 'Compras', icon: ShoppingCart, count: bagCount, set: setBagCount },
                                                { key: 'objeto', label: 'Objeto', icon: PackagePlus, count: extraObjectCount, set: setExtraObjectCount },
                                                { key: 'pet', label: 'Pet', icon: PawPrint, count: petCount, set: setPetCount },
                                            ] as { key: ExtraKey; label: string; icon: ElementType; count: number; set: (n: number) => void }[]).map(({ key, label, icon: Icon, count, set }) => {
                                                const selected = count > 0
                                                const open = openExtra === key
                                                return (
                                                    <button
                                                        key={key}
                                                        type="button"
                                                        aria-expanded={open}
                                                        onClick={() => {
                                                            if (!selected) { set(1); setOpenExtra(key) } else setOpenExtra(open ? null : key)
                                                        }}
                                                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black transition-all active:scale-95"
                                                        style={selected
                                                            ? { background: grad, color: '#fff', boxShadow: open ? '0 0 0 2px #f9731666' : undefined }
                                                            : { background: `${colors.border}30`, color: colors.textSecondary, border: ('none') }}
                                                    >
                                                        <Icon size={13} />
                                                        {label}{selected ? ` · ${count}` : ''}
                                                    </button>
                                                )
                                            })}
                                        </div>

                                        {openExtra === 'adultos' && (
                                            <div className="flex flex-col gap-2">
                                                <CounterRow compact={true} label="Quantos adultos a mais?" icon={Users} value={extraPeopleCount} onChange={(n) => { setExtraPeopleCount(n); if (n === 0) setOpenExtra(null) }} max={29} colors={v4Colors} />
                                                
                                            </div>
                                        )}
                                        {totalPeople > 4 && (
                                            <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: `${colors.accent}15`, color: colors.accent }}>
                                                <Bus size={14} />
                                                Vai precisar de: {VEHICLE_TYPE_LABELS[vehicleType]}
                                            </div>
                                        )}

                                        {openExtra === 'crianca' && (
                                            <div className="flex flex-col gap-2">
                                                <CounterRow compact={true} label="Quantas crianças?" icon={Baby} value={childrenCount} onChange={(n) => { setChildrenCount(n); if (n === 0) setOpenExtra(null) }} max={10} colors={v4Colors} />
                                                {hasChild && (
                                            <div className="rounded-xl px-3 py-2.5" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                                                <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textPrimary }}>
                                                    {childrenCount === 1 ? 'Idade da criança' : 'Idades das crianças'}
                                                </span>
                                                <input
                                                    type="text"
                                                    value={childAge}
                                                    onChange={(e) => setChildAge(e.target.value)}
                                                    autoFocus
                                                    placeholder={childrenCount === 1 ? 'Ex: 5 anos' : 'Ex: 5 e 8 anos'}
                                                    className="w-full px-3 py-2 rounded-lg text-sm focus:outline-none"
                                                    style={{ background: surf, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                        )}
                                            </div>
                                        )}
                                        {openExtra === 'compras' && (
                                            <div className="flex flex-col gap-2">
                                                <CounterRow compact={true} label="Quantas sacolas?" icon={ShoppingCart} value={bagCount} onChange={(n) => { setBagCount(n); if (n === 0) setOpenExtra(null) }} max={20} colors={v4Colors} />
                                                {hasShopping && (
                                            <div className="rounded-xl px-3 py-2.5" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                                                <span className="text-xs font-bold block mb-1.5" id="tamanho-compra" style={{ color: colors.textSecondary }}>Tamanho da compra <span style={{ color: '#ef4444' }}>*</span></span>
                                                <div className="flex gap-2">
                                                    {(['pequeno', 'medio', 'grande'] as ObjectSize[]).map((size) => {
                                                        const active = groceryBagSize === size
                                                        const label = size === 'pequeno' ? 'Pequena' : size === 'medio' ? 'Média' : 'Grande'
                                                        return (
                                                            <button
                                                                key={size}
                                                                onClick={() => setGroceryBagSize(size)}
                                                                className="flex-1 py-2 rounded-xl text-xs font-bold transition-all"
                                                                style={
                                                                    active
                                                                        ? { background: grad, color: '#fff' }
                                                                        : { background: surf, color: colors.textSecondary, border: `1px solid ${colors.border}` }
                                                                }
                                                            >
                                                                {label}
                                                            </button>
                                                        )
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                            </div>
                                        )}
                                        {openExtra === 'objeto' && (
                                            <div className="flex flex-col gap-2">
                                                <CounterRow compact={true} label="Quantos objetos?" icon={PackagePlus} value={extraObjectCount} onChange={(n) => { setExtraObjectCount(n); if (n === 0) setOpenExtra(null) }} max={10} colors={v4Colors} />
                                                {hasExtraObject && (
                                            <div className="rounded-xl px-3 py-2.5" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                                                <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Tamanho do objeto</span>
                                                <div className="flex gap-2 mb-2">
                                                    {(['pequeno', 'medio', 'grande'] as ObjectSize[]).map((size) => {
                                                        const active = objectSize === size
                                                        const label = size === 'pequeno' ? 'Pequeno' : size === 'medio' ? 'Médio' : 'Grande'
                                                        return (
                                                            <button
                                                                key={size}
                                                                onClick={() => setObjectSize(size)}
                                                                className="flex-1 py-2 rounded-xl text-xs font-bold transition-all"
                                                                style={
                                                                    active
                                                                        ? { background: grad, color: '#fff' }
                                                                        : { background: surf, color: colors.textSecondary, border: `1px solid ${colors.border}` }
                                                                }
                                                            >
                                                                {label}
                                                            </button>
                                                        )
                                                    })}
                                                </div>
                                                <input
                                                    type="text"
                                                    value={extraObjectDescription}
                                                    onChange={(e) => setExtraObjectDescription(e.target.value)}
                                                    placeholder="Ex: mochila, caixa, mala..."
                                                    className="w-full px-3 py-2 rounded-lg text-sm focus:outline-none"
                                                    style={{ background: surf, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                                <div className="mt-2" id="foto-objeto-extra">
                                                    <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>
                                                        Foto do objeto <span style={{ color: '#ef4444' }}>*</span>
                                                    </span>
                                                    <PhotoPicker
                                                        preview={extraObjectPhotoPreview}
                                                        onPick={(file) => handlePhotoPick(file, setExtraObjectPhotoFile)}
                                                        colors={v4Colors}
                                                    />
                                                </div>
                                            </div>
                                        )}
                                            </div>
                                        )}
                                        {openExtra === 'pet' && (
                                            <div className="flex flex-col gap-2">
                                                <CounterRow compact={true} label="Quantos pets?" icon={PawPrint} value={petCount} onChange={(n) => { setPetCount(n); if (n === 0) setOpenExtra(null) }} max={10} colors={v4Colors} />
                                                {hasPet && (
                                            <div className="rounded-xl px-3 py-2.5" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                                                <span className="text-xs font-bold block mb-2" style={{ color: colors.textPrimary }}>Qual é o animal?</span>
                                                <input
                                                    type="text"
                                                    value={petDescription}
                                                    onChange={(e) => setPetDescription(e.target.value)}
                                                    placeholder="Ex: cachorro pequeno, gato..."
                                                    className="w-full px-3 py-2 rounded-lg text-sm focus:outline-none"
                                                    style={{ background: surf, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                                <div className="mt-2">
                                                    <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Foto do animal</span>
                                                    <PhotoPicker
                                                        preview={petPhotoPreview}
                                                        onPick={(file) => handlePhotoPick(file, setPetPhotoFile)}
                                                        colors={v4Colors}
                                                    />
                                                </div>
                                                <PetCarrierFields
                                                    weightRange={petWeightRange}
                                                    onWeightRangeChange={setPetWeightRange}
                                                    hasCarrier={petHasCarrier}
                                                    onHasCarrierChange={setPetHasCarrier}
                                                    colors={v4Colors} grad={grad}
                                                />
                                            </div>
                                        )}
                                            </div>
                                        )}
                                        </>
                                        )}
                                    </div>
                                </>
                            ) : requestFor === 'animal' ? (
                                <>
                                    <input
                                        type="text"
                                        value={petDescription}
                                        onChange={(e) => setPetDescription(e.target.value)}
                                        placeholder="Qual é o animal? Ex: cachorro pequeno, gato..."
                                        className="w-full px-4 py-3 rounded-xl text-sm focus:outline-none"
                                        style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                    />

                                    <div className="mt-3">
                                        <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Porte do animal</span>
                                        <div className="flex gap-2">
                                            {(['pequeno', 'medio', 'grande'] as ObjectSize[]).map((size) => {
                                                const active = objectSize === size
                                                const label = size === 'pequeno' ? 'Pequeno' : size === 'medio' ? 'Médio' : 'Grande'
                                                return (
                                                    <button
                                                        key={size}
                                                        onClick={() => setObjectSize(size)}
                                                        className="flex-1 py-2.5 rounded-xl text-xs font-bold transition-all"
                                                        style={
                                                            active
                                                                ? { background: grad, color: '#fff' }
                                                                : { background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }
                                                        }
                                                    >
                                                        {label}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>

                                    <div className="mt-3" id="foto-animal">
                                        <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>
                                            Foto do animal <span style={{ color: '#ef4444' }}>*</span>
                                        </span>
                                        <PhotoPicker
                                            preview={petPhotoPreview}
                                            onPick={(file) => handlePhotoPick(file, setPetPhotoFile)}
                                            colors={v4Colors}
                                        />
                                    </div>

                                    <PetCarrierFields
                                        weightRange={petWeightRange}
                                        onWeightRangeChange={setPetWeightRange}
                                        hasCarrier={petHasCarrier}
                                        onHasCarrierChange={setPetHasCarrier}
                                        colors={v4Colors} grad={grad}
                                    />

                                    <div className="mt-3">
                                        <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Quem entrega</span>
                                        <div className="flex flex-col gap-2">
                                            <div className="relative">
                                                <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                                <input
                                                    type="text"
                                                    value={senderName}
                                                    onChange={(e) => setSenderName(e.target.value)}
                                                    placeholder="Nome de quem entrega"
                                                    className="w-full pl-9 pr-4 py-3 rounded-xl text-sm focus:outline-none"
                                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                            <div className="relative">
                                                <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                                <input
                                                    type="tel"
                                                    value={senderWhatsapp}
                                                    onChange={(e) => setSenderWhatsapp(formatBrazilianPhoneSpaced(e.target.value))}
                                                    placeholder="WhatsApp de quem entrega: (69) 99999-9999"
                                                    className="w-full pl-9 pr-4 py-3 rounded-xl text-sm focus:outline-none"
                                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="mt-3">
                                        <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Quem recebe</span>
                                        <div className="flex flex-col gap-2">
                                            <div className="relative">
                                                <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                                <input
                                                    type="text"
                                                    value={recipientName}
                                                    onChange={(e) => setRecipientName(e.target.value)}
                                                    placeholder="Nome de quem recebe"
                                                    className="w-full pl-9 pr-4 py-3 rounded-xl text-sm focus:outline-none"
                                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                            <div className="relative">
                                                <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                                <input
                                                    type="tel"
                                                    value={recipientWhatsapp}
                                                    onChange={(e) => setRecipientWhatsapp(formatBrazilianPhoneSpaced(e.target.value))}
                                                    placeholder="WhatsApp de quem recebe: (69) 99999-9999"
                                                    className="w-full pl-9 pr-4 py-3 rounded-xl text-sm focus:outline-none"
                                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <input
                                        type="text"
                                        value={objectDescription}
                                        onChange={(e) => setObjectDescription(e.target.value)}
                                        placeholder="O que é o objeto?"
                                        className="w-full px-4 py-3 rounded-xl text-sm focus:outline-none"
                                        style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                    />

                                    <button
                                        onClick={() => setObjectIsSensitive((v) => !v)}
                                        className="w-full flex items-center justify-between px-4 py-3 rounded-xl mt-3 transition-all"
                                        style={
                                            objectIsSensitive
                                                ? { background: grad, color: '#fff' }
                                                : { background: `${colors.border}30`, color: colors.textPrimary, border: `1px solid ${colors.border}` }
                                        }
                                    >
                                        <span className="flex items-center gap-2 text-sm font-bold">
                                            <ScanLine size={16} />
                                            Objeto sensível / frágil
                                        </span>
                                        <span className="text-xs font-black">{objectIsSensitive ? 'SIM' : 'NÃO'}</span>
                                    </button>

                                    <div className="mt-3">
                                        <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Tamanho</span>
                                        <div className="flex gap-2">
                                            {(['pequeno', 'medio', 'grande'] as ObjectSize[]).map((size) => {
                                                const active = objectSize === size
                                                const label = size === 'pequeno' ? 'Pequeno' : size === 'medio' ? 'Médio' : 'Grande'
                                                return (
                                                    <button
                                                        key={size}
                                                        onClick={() => setObjectSize(size)}
                                                        className="flex-1 py-2.5 rounded-xl text-xs font-bold transition-all"
                                                        style={
                                                            active
                                                                ? { background: grad, color: '#fff' }
                                                                : { background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }
                                                        }
                                                    >
                                                        {label}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>

                                    <div className="mt-3" id="foto-objeto">
                                        <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>
                                            Foto do objeto <span style={{ color: '#ef4444' }}>*</span>
                                        </span>
                                        <PhotoPicker
                                            preview={objectPhotoPreview}
                                            onPick={(file) => handlePhotoPick(file, setObjectPhotoFile)}
                                            colors={v4Colors}
                                        />
                                    </div>

                                    <div className="mt-3">
                                        <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Quem envia</span>
                                        <div className="flex flex-col gap-2">
                                            <div className="relative">
                                                <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                                <input
                                                    type="text"
                                                    value={senderName}
                                                    onChange={(e) => setSenderName(e.target.value)}
                                                    placeholder="Nome de quem envia"
                                                    className="w-full pl-9 pr-4 py-3 rounded-xl text-sm focus:outline-none"
                                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                            <div className="relative">
                                                <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                                <input
                                                    type="tel"
                                                    value={senderWhatsapp}
                                                    onChange={(e) => setSenderWhatsapp(formatBrazilianPhoneSpaced(e.target.value))}
                                                    placeholder="WhatsApp de quem envia: (69) 99999-9999"
                                                    className="w-full pl-9 pr-4 py-3 rounded-xl text-sm focus:outline-none"
                                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="mt-3">
                                        <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Quem recebe</span>
                                        <div className="flex flex-col gap-2">
                                            <div className="relative">
                                                <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                                <input
                                                    type="text"
                                                    value={recipientName}
                                                    onChange={(e) => setRecipientName(e.target.value)}
                                                    placeholder="Nome de quem recebe"
                                                    className="w-full pl-9 pr-4 py-3 rounded-xl text-sm focus:outline-none"
                                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                            <div className="relative">
                                                <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: colors.textSecondary }} />
                                                <input
                                                    type="tel"
                                                    value={recipientWhatsapp}
                                                    onChange={(e) => setRecipientWhatsapp(formatBrazilianPhoneSpaced(e.target.value))}
                                                    placeholder="WhatsApp de quem recebe: (69) 99999-9999"
                                                    className="w-full pl-9 pr-4 py-3 rounded-xl text-sm focus:outline-none"
                                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </>
                            )}

                            {showNotes ? (
                                <textarea
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    rows={2}
                                    autoFocus
                                    placeholder="Algum detalhe importante?"
                                    className="w-full mt-3 px-4 py-3 rounded-xl text-sm focus:outline-none resize-none"
                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                />
                            ) : (
                                <button
                                    onClick={() => setShowNotes(true)}
                                    className="text-xs font-bold mt-2"
                                    style={{ color: colors.accent }}
                                >
                                    + Adicionar observação
                                </button>
                            )}

                            {step === 'extras' && (
                            <div className="flex items-center gap-2 mt-4">
                                <button
                                    onClick={goPrev}
                                    className={`${('py-2.5')} px-5 rounded-xl font-black ${('text-[13px]')} transition-all active:scale-95`}
                                    style={{ background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                                >
                                    Voltar
                                </button>
                                <button
                                    onClick={() => { if (!shoppingSizeMissing()) goNext() }}
                                    className={`flex-1 ${('py-2.5')} rounded-xl font-black ${('text-[13px]')} transition-all hover:scale-[1.02] active:scale-95`}
                                    style={{ background: grad, color: '#fff' }}
                                >
                                    Continuar
                                </button>
                            </div>
                            )}
                        </>
                    )}

                    {v4 && step === 'final' && v4Etapa === 'passageiro' && (
                        <>
                            {perguntaV4(PERGUNTA_V4.passageiro.titulo, PERGUNTA_V4.passageiro.ajuda)}
                            {simNaoV4(goNext, goNext)}
                            {voltarV4}
                        </>
                    )}
                    {v4 && step === 'final' && v4Etapa === 'levar' && (
                        <>
                            {perguntaV4(PERGUNTA_V4.levar.titulo, PERGUNTA_V4.levar.ajuda)}
                            {!levarSim ? simNaoV4(() => { handleSelectType('pessoa'); goNext() }, () => setLevarSim(true)) : (
                                <div className="grid grid-cols-2 gap-2 mt-2">
                                    {([
                                        { rotulo: 'Mala', tipo: 'objeto' },
                                        { rotulo: 'Sacolas de compras', tipo: 'objeto' },
                                        { rotulo: 'Animal de estimação', tipo: 'animal' },
                                        { rotulo: 'Animal guia', tipo: 'animal' },
                                    ] as { rotulo: string; tipo: RequestFor }[]).map((o) => (
                                        <button key={o.rotulo} type="button" onClick={() => { handleSelectType(o.tipo); setLevarSim(false); goNext() }}
                                            className="h-14 rounded-2xl text-[14px] font-black active:scale-95 transition"
                                            style={{ background: surf, border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                                            {o.rotulo}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {voltarV4}
                        </>
                    )}
                    {/* ===== ETAPA: FORMA DE PAGAMENTO ===== */}
                    {step === 'final' && requestFor && (!v4 || v4Etapa === 'pagamento') && (
                        <>
                            {v4 && perguntaV4(PERGUNTA_V4.pagamento.titulo, PERGUNTA_V4.pagamento.ajuda)}
                            {!v4 && <h2 id="pagamento-corrida" className="text-[13px] font-black mb-1.5 mt-3" style={{ color: colors.textPrimary }}>Pagamento <span style={{ color: '#ef4444' }}>*</span> <span className="font-semibold" style={{ color: paymentMissing ? '#ef4444' : colors.textSecondary }}>{paymentMissing ? '· escolha como vai pagar' : '· direto ao motorista'}</span></h2>}

                            <div className="grid grid-cols-3 gap-2">
                                {([
                                    { value: 'dinheiro' as const, label: 'Dinheiro', icon: Banknote },
                                    { value: 'pix' as const, label: 'Pix', icon: QrCode },
                                    { value: 'cartao' as const, label: 'Cartão', icon: CreditCard },
                                ]).map(({ value, label, icon: Icon }) => {
                                    const active = paymentMethod === value
                                    return (
                                        <button
                                            key={value}
                                            type="button"
                                            onClick={() => {
                                                setPaymentMethod(value)
                                                if (value !== 'dinheiro') setCashChangeFor('')
                                                if (value !== 'cartao') setCardIsContactless(null)
                                            }}
                                            className={('flex items-center justify-center gap-1.5 h-11 px-2 rounded-full transition active:scale-95')}
                                            style={active ? { background: ('#f97316') } : { background: `${colors.border}30`, border: paymentMissing ? '1.5px solid #ef4444' : ('1px solid transparent') }}
                                        >
                                            {(<Icon size={16} style={{ color: active ? '#fff' : '#ea580c' }} />)}
                                            <span className={('text-[13px] font-black')} style={{ color: active ? '#fff' : colors.textPrimary }}>{label}</span>
                                        </button>
                                    )
                                })}
                            </div>

                            {paymentMethod === 'dinheiro' && (
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    value={cashChangeFor}
                                    onChange={(e) => setCashChangeFor(e.target.value.replace(/[^0-9,.]/g, ''))}
                                    placeholder="Precisa de troco para quanto? (opcional)"
                                    className="w-full mt-3 px-3 py-2.5 rounded-lg text-sm focus:outline-none"
                                    style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                />
                            )}
                            {paymentMethod === 'cartao' && (
                                <div className="mt-3">
                                    <span className="text-xs font-bold block mb-1.5" style={{ color: colors.textSecondary }}>Seu cartão tem aproximação?</span>
                                    <div className="flex gap-2">
                                        <button
                                            onClick={() => setCardIsContactless(true)}
                                            className="flex-1 py-2 rounded-xl text-xs font-bold transition-all"
                                            style={cardIsContactless === true ? { background: grad, color: '#fff' } : { background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                                        >
                                            Sim
                                        </button>
                                        <button
                                            onClick={() => setCardIsContactless(false)}
                                            className="flex-1 py-2 rounded-xl text-xs font-bold transition-all"
                                            style={cardIsContactless === false ? { background: grad, color: '#fff' } : { background: `${colors.border}30`, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                                        >
                                            Não
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* "Quero ar condicionado" saiu (10/11/2026): a pessoa não escolhe mais; cada motorista MOSTRA o que o carro tem (ícones no veículo e no candidato) */}

                            {v4 && navegacaoV4(!!paymentMethod)}
                        </>
                    )}
                    {/* ===== ETAPA 3: ACESSO ===== */}
                    {step === 'final' && (!v4 || v4Etapa === 'confirmar') && (
                        <>
                            {/* "Mais opções": acessibilidade e condomínio quase nunca são usados — ficam recolhidos (abrem sozinhos se algo já foi marcado).
                                No objeto, "Onde entregar?" fica sempre à vista. */}
                            {requestFor !== 'objeto' && (
                                <button type="button" onClick={() => setMoreOpts((v) => !v)} aria-expanded={moreOptsOpen}
                                    className="w-full flex items-center gap-2 mt-3 rounded-full px-3 h-9 text-left active:scale-[0.99] transition" style={{ background: `${colors.border}30` }}>
                                    <Accessibility size={15} style={{ color: '#ea580c' }} />
                                    <span className="min-w-0 flex-1 text-[13px] font-black" style={{ color: colors.textPrimary }}>
                                        Mais opções <span className="font-semibold" style={{ color: colors.textSecondary }}>· acessibilidade, condomínio</span>
                                    </span>
                                    {moreOptsCount > 0 && <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}>{moreOptsCount}</span>}
                                    <ChevronDown size={15} style={{ color: colors.textSecondary, transform: moreOptsOpen ? 'rotate(180deg)' : 'none', transition: 'transform 200ms' }} />
                                </button>
                            )}
                            {(requestFor === 'objeto' || moreOptsOpen) && <>
                            {requestFor !== 'objeto' && <div className="mt-3">{renderSpecialNeeds()}</div>}
                            <h2 className="text-[13px] font-black mb-2 mt-4" style={{ color: colors.textPrimary }}>Condomínio <span className="font-semibold" style={{ color: colors.textSecondary }}>(se for o caso)</span></h2>

                            {/* Condomínio fechado — precisa de nº/apto/quadra pra achar? */}
                            <div className="flex flex-col gap-2">
                                <div className="rounded-xl px-3 py-2.5" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: colors.textPrimary }}>
                                            <Building2 size={13} style={{ color: '#22c55e' }} />
                                            Estou esperando dentro do condomínio
                                        </span>
                                        <div className="flex items-center gap-1.5 flex-shrink-0">
                                            <button
                                                onClick={() => setOriginNeedsAccess(true)}
                                                className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                                                style={originNeedsAccess ? { background: grad, color: '#fff' } : { background: surf, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                                            >
                                                SIM
                                            </button>
                                            <button
                                                onClick={() => { setOriginNeedsAccess(false); setOriginAccessNotes('') }}
                                                className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                                                style={!originNeedsAccess ? { background: grad, color: '#fff' } : { background: surf, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                                            >
                                                NÃO
                                            </button>
                                        </div>
                                    </div>
                                    {originNeedsAccess && (
                                        <input
                                            type="text"
                                            value={originAccessNotes}
                                            onChange={(e) => setOriginAccessNotes(e.target.value)}
                                            autoFocus
                                            placeholder="Número da rua, apartamento ou quadra..."
                                            className="w-full mt-2 px-3 py-2 rounded-lg text-sm focus:outline-none"
                                            style={{ background: surf, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                        />
                                    )}
                                </div>

                                {requestFor === 'objeto' ? (
                                    <div className="rounded-xl px-3 py-2.5" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                                        <span className="flex items-center gap-1.5 text-xs font-bold mb-2" style={{ color: colors.textPrimary }}>
                                            <Building2 size={13} style={{ color: '#ef4444' }} />
                                            Onde entregar?
                                        </span>
                                        <div className="flex flex-col gap-2">
                                            {([
                                                { value: 'portaria', label: 'Portaria', hint: 'Deixar com o porteiro/recepção' },
                                                { value: 'area_interna', label: 'Área interna do prédio/condomínio', hint: 'Entrar e deixar em área comum' },
                                                { value: 'apartamento', label: 'Apartamento/residência do destinatário', hint: 'Entregar na porta' },
                                            ] as const).map((opt) => {
                                                const active = deliveryLocation === opt.value
                                                return (
                                                    <button
                                                        key={opt.value}
                                                        onClick={() => setDeliveryLocation(opt.value)}
                                                        className="text-left px-3 py-2 rounded-lg transition-all"
                                                        style={active ? { background: grad, color: '#fff' } : { background: surf, color: colors.textPrimary, border: `1px solid ${colors.border}` }}
                                                    >
                                                        <span className="text-xs font-bold block">{opt.label}</span>
                                                        <span className="text-[10px] block opacity-80">{opt.hint}</span>
                                                    </button>
                                                )
                                            })}
                                        </div>
                                        {deliveryLocation && deliveryLocation !== 'portaria' && (
                                            <input
                                                type="text"
                                                value={destinationAccessNotes}
                                                onChange={(e) => setDestinationAccessNotes(e.target.value)}
                                                placeholder="Número da rua, apartamento ou quadra..."
                                                className="w-full mt-2 px-3 py-2 rounded-lg text-sm focus:outline-none"
                                                style={{ background: surf, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                            />
                                        )}
                                    </div>
                                ) : (
                                    <div className="rounded-xl px-3 py-2.5" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: colors.textPrimary }}>
                                                <Building2 size={13} style={{ color: '#ef4444' }} />
                                                Me deixa dentro do condomínio
                                            </span>
                                            <div className="flex items-center gap-1.5 flex-shrink-0">
                                                <button
                                                    onClick={() => setDestinationNeedsAccess(true)}
                                                    className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                                                    style={destinationNeedsAccess ? { background: grad, color: '#fff' } : { background: surf, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                                                >
                                                    SIM
                                                </button>
                                                <button
                                                    onClick={() => { setDestinationNeedsAccess(false); setDestinationAccessNotes('') }}
                                                    className="px-3 py-1 rounded-full text-[11px] font-black transition-all"
                                                    style={!destinationNeedsAccess ? { background: grad, color: '#fff' } : { background: surf, color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                                                >
                                                    NÃO
                                                </button>
                                            </div>
                                        </div>
                                        {destinationNeedsAccess && (
                                            <input
                                                type="text"
                                                value={destinationAccessNotes}
                                                onChange={(e) => setDestinationAccessNotes(e.target.value)}
                                                autoFocus
                                                placeholder="Número da rua, apartamento ou quadra..."
                                                className="w-full mt-2 px-3 py-2 rounded-lg text-sm focus:outline-none"
                                                style={{ background: surf, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                                            />
                                        )}
                                    </div>
                                )}
                            </div>

                            </>}

                            <div className={('sticky bottom-0 -mx-4 px-4 pt-2 pb-1 mt-3 flex items-center gap-2')} style={({ background: surf })}>
                                <button
                                    onClick={goPrev}
                                    aria-label="Voltar"
                                    className={('w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 active:scale-95')}
                                    style={{ background: `${colors.border}30`, color: colors.textSecondary, border: ('none') }}
                                >
                                    {(<ArrowLeft size={18} />)}
                                </button>
                                <button
                                    onClick={() => {
                                        // o pagamento é OBRIGATÓRIO: sem ele o botão avisa e marca a seção em vermelho
                                        if (!paymentMethod) { setPaymentMissing(true); toast.error('Escolha a forma de pagamento'); document.getElementById('pagamento-corrida')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
                                        if (!shoppingSizeMissing()) handleRequestConfirm()
                                    }}
                                    disabled={submitting || !origin.address.trim() || !destination.address.trim()}
                                    className={`flex-1 ${('h-12 rounded-full text-[15px]')} font-black transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2`}
                                    style={{ background: ('#f97316'), color: '#fff', opacity: paymentMethod ? 1 : 0.6 }}
                                >
                                    {submitting ? <Spinner size={18} /> : <Car size={18} />}
                                    {!paymentMethod ? 'Escolha o pagamento' : calledDriver ? `Chamar ${calledDriver.name?.split(' ')[0] || 'o motorista'}` : 'Pedir motorista'}
                                </button>
                            </div>
                        </>
                    )}

                    </div>
                </div>
            )}
        </div>
    )
}
