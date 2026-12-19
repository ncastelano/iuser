// src/versions/shared/screens/RadarScreen.tsx
//
// Radar (mapa do que tem ao redor). UMA implementação para as duas versões da interface: a regra e as funções são as
// mesmas; só a moldura muda (na 3.0: barra de busca + modos numa linha só, sem o Header antigo). Ver CarrinhoScreen.

'use client'

import { notifyNewFollower } from '@/lib/notifyRideStatus'
import { recordPageView } from '@/lib/recordView'
import { useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import { addMapboxCredits } from '@/lib/mapCredits'
import 'mapbox-gl/dist/mapbox-gl.css'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { loadOutdoor, pointsById, pointsLabel } from '@/modules/outdoor'
import { getRequestTitle } from '@/lib/serviceTypes'
import { ArrowLeft, Search, Store, ShoppingCart, X, MapPin, Star, Briefcase, Layers, Flame, Navigation, Crosshair, Home, Save, XCircle, Building2, ChevronRight, CheckCircle2, Users, Calendar, MessageCircle, Eye, Clock, AlertCircle, UserCheck, UserPlus, Camera, ChevronDown, Check, Car, Zap } from 'lucide-react'
import { useAppModeStore } from '@/store/useAppModeStore'
import { toast } from '@/lib/toast'
import { Spinner } from '@/components/Spinner'
import RadarSonar from '@/components/radar/RadarSonar'
import RadarItemDetails from '@/components/radar/RadarItemDetails'
import RadarDriverDetails from '@/components/radar/RadarDriverDetails'
import { fetchRadarDrivers } from '@/lib/radarDrivers'
import { authorAvatarUrl, fetchRadarFlashes, mediaSrc } from '@/modules/flash'
import { mountMapAvatarMarker } from '@/components/MapAvatarMarker'
import { cachedStoreLevels, levelOf, loadStoreLevels } from '@/modules/store-levels'
import { vehicleGlyphSvg } from '@/lib/vehicleMarkerIcon'
import { createRadarPulse, ensureRadarPulseStyles, type RadarPulse, type PulseEntry, type PulseState } from '@/components/radar/radarPulse'
import { isStoreOpenNow, getStoreStatusText, getNextOpeningInfo } from '@/lib/storeHours'
import { useProfile } from '@/app/contexts/ProfileContext'
import { getCurrentPosition as getNativeCurrentPosition } from '@/lib/nativeGeolocation'
import Header, { type Tab } from '@/components/Header'
import LocationPicker from '@/components/LocationPicker'
import RadarLocationPrompt from '@/components/radar/RadarLocationPrompt'
import { haversineKm } from '@/lib/mapboxRoute'
import { parseCoords } from '@/lib/geoParse'
import { STORE_PUBLIC_SELECT } from '@/lib/publicColumns'
import { saveOwnProfile } from '@/lib/saveOwnProfile'

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!

type Mode = 'lojas' | 'servicos' | 'produtos' | 'pessoas' | 'motoristas' | 'flash' | 'alugueis' | 'pedidos'

// Coordenadas de um item de loja/produto/serviço: primeiro tenta o campo
// geográfico `location`, depois `lat`/`lng` soltos (é o que fica preenchido
// nos serviços publicados por perfil - listing_type='service_offer', criados
// em ProfileServiceListing.tsx - que nunca gravam `location`, só lat/lng;
// sem esse fallback esses pins somem do /radar mas continuam aparecendo no
// /solicitar-servico, que lê lat/lng direto), e por último a localização da
// loja dona do item. (Number.isFinite, não isFinite: isFinite(null) é true e gerava
// [null, null], que quebrava o mapa com "Cannot read properties of null (toFixed)".)
function resolveItemCoords(item: any, mode: Mode, stores: any[]): [number, number] | null {
    if (mode === 'lojas' || mode === 'pessoas' || mode === 'motoristas' || mode === 'flash') return parseCoords(item.location)
    const ownCoords = parseCoords(item.location)
        || (Number.isFinite(item.lat) && Number.isFinite(item.lng) ? [item.lng, item.lat] as [number, number] : null)
    if (ownCoords) return ownCoords
    const store = stores.find(s => s.id === item.store_id)
    return parseCoords(store?.location)
}

// Função para buscar endereço a partir de coordenadas (reverse geocoding)
async function reverseGeocode(lng: number, lat: number): Promise<string> {
    try {
        const response = await fetch(
            `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${mapboxgl.accessToken}&language=pt&types=address,place,locality`
        )
        const data = await response.json()
        if (data.features && data.features[0]) {
            return data.features[0].place_name
        }
        return `${lat.toFixed(4)}, ${lng.toFixed(4)}`
    } catch (error) {
        console.error('Erro no reverse geocoding:', error)
        return `${lat.toFixed(4)}, ${lng.toFixed(4)}`
    }
}

// ===== RANKING / FILTROS DO RADAR =====
type RankKey =
    | 'views_desc' | 'views_asc' | 'sales_desc' | 'sales_asc'
    | 'comments_desc' | 'comments_asc' | 'followers_desc' | 'followers_asc'
    | 'rating_desc' | 'rating_asc' | 'recent_desc' | 'recent_asc'
    | 'outdoor_desc' | 'outdoor_asc'

// Sempre em pares: o "mais" e o "menos" de cada critério.
const RANK_GROUPS: { id: string; title: string; storesOnly?: boolean; desc: { key: RankKey; label: string }; asc: { key: RankKey; label: string } }[] = [
    // O Outdoor vem sempre primeiro (e é o filtro com que o Radar abre): a pontuação do tipo (lojas, serviços, produtos, pessoas), a mesma dos Outdoors do app
    { id: 'outdoor', title: 'Outdoor', desc: { key: 'outdoor_desc', label: 'Outdoor' }, asc: { key: 'outdoor_asc', label: 'Menos pontos' } },
    { id: 'views', title: 'Visualizações', desc: { key: 'views_desc', label: 'Mais vistos' }, asc: { key: 'views_asc', label: 'Menos vistos' } },
    { id: 'sales', title: 'Vendas', desc: { key: 'sales_desc', label: 'Mais vendidos' }, asc: { key: 'sales_asc', label: 'Menos vendidos' } },
    { id: 'comments', title: 'Comentários', desc: { key: 'comments_desc', label: 'Mais comentados' }, asc: { key: 'comments_asc', label: 'Menos comentados' } },
    { id: 'followers', title: 'Seguidores', storesOnly: true, desc: { key: 'followers_desc', label: 'Mais seguidos' }, asc: { key: 'followers_asc', label: 'Menos seguidos' } },
    { id: 'rating', title: 'Avaliação', desc: { key: 'rating_desc', label: 'Melhor avaliados' }, asc: { key: 'rating_asc', label: 'Pior avaliados' } },
    { id: 'recent', title: 'Novidade', desc: { key: 'recent_desc', label: 'Mais recentes' }, asc: { key: 'recent_asc', label: 'Mais antigos' } },
]

const OUTDOOR_NOUN: Record<string, string> = { lojas: 'lojas', servicos: 'serviços', produtos: 'produtos', pessoas: 'pessoas', motoristas: 'motoristas', flash: 'flashes' }
/** "Outdoor de lojas" no lugar de só "Outdoor", conforme o que está sendo visto */
function outdoorLabel(mode: string): string { return `Outdoor de ${OUTDOOR_NOUN[mode] || 'lojas'}` }

function rankLabel(key: RankKey, mode: string = 'lojas'): string {
    if (key === 'outdoor_desc') return outdoorLabel(mode)
    for (const g of RANK_GROUPS) {
        if (g.desc.key === key) return g.desc.label
        if (g.asc.key === key) return g.asc.label
    }
    return 'Mais vistos'
}

type RadarMetrics = { stores: Record<string, { sales: number; comments: number; followers: number }>; products: Record<string, { sales: number; comments: number }> }

function metricValue(item: any, key: RankKey, isStoreMode: boolean, metrics: RadarMetrics | null, points: Record<string, number> = {}): number {
    const base = key.split('_')[0]
    const m: any = metrics ? (isStoreMode ? metrics.stores[item.id] : metrics.products[item.id]) : null
    switch (base) {
        case 'views': return Number(item.view_count) || 0
        case 'sales': return Number(m?.sales) || 0
        case 'comments': return Number(m?.comments) || 0
        case 'followers': return Number(m?.followers) || 0
        case 'rating': return (Number(item.ratings_avg) || 0) * 1000 + (Number(item.ratings_count) || 0)
        case 'recent': return item.created_at ? new Date(item.created_at).getTime() : 0
        case 'outdoor': return Number(points[item.id]) || 0
        default: return 0
    }
}

function sortByRank(items: any[], key: RankKey, isStoreMode: boolean, metrics: RadarMetrics | null, points: Record<string, number> = {}): any[] {
    const dir = key.endsWith('_asc') ? 1 : -1
    return [...items].sort((a, b) => {
        const diff = metricValue(a, key, isStoreMode, metrics, points) - metricValue(b, key, isStoreMode, metrics, points)
        return diff !== 0 ? dir * diff : String(a.name || '').localeCompare(String(b.name || ''))
    })
}

// Coroas dos 3 primeiros: ouro, prata e bronze, cada uma com o seu número.
const RANK_COLORS: Record<number, { fill: string; stroke: string; text: string }> = {
    1: { fill: '#facc15', stroke: '#a16207', text: '#713f12' },
    2: { fill: '#e2e8f0', stroke: '#64748b', text: '#334155' },
    3: { fill: '#d97706', stroke: '#7c2d12', text: '#431407' },
}

function crownSvg(rank: number, size: number): string {
    const c = RANK_COLORS[rank]
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M2.5 18.5h19l1.2-11.2-5.4 4.2L12 4 7.7 11.5 2.3 7.3z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.4" stroke-linejoin="round"/><rect x="3" y="18.5" width="18" height="2.6" rx="1.1" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.2"/><text x="12" y="17" text-anchor="middle" font-size="8.5" font-weight="900" fill="${c.text}" font-family="system-ui,sans-serif">${rank}</text></svg>`
}

function CrownBadge({ rank, size = 28 }: { rank: number; size?: number }) {
    return <span aria-label={`Top ${rank}`} style={{ display: 'inline-block', lineHeight: 0, filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.35))' }} dangerouslySetInnerHTML={{ __html: crownSvg(rank, size) }} />
}


// Onde o mapa começa quando a pessoa não define o local (Porto Velho - RO)
const PORTO_VELHO = { lat: -8.7612, lng: -63.9039 }
// Visitante: o local digitado fica só neste aparelho (a mesma chave da home); a escolha da pergunta vale só enquanto a aba está aberta
const DEVICE_LOCATION_KEY = 'iuser_device_location'
const RADAR_LOC_CHOICE_KEY = 'iuser_radar_loc_choice'

export default function RadarScreen() {
    useEffect(() => { recordPageView('radar') }, [])
    const { userId: contextUserId, profileSlug, avatarUrl, loading: profileLoading } = useProfile()
    const mapRef = useRef<mapboxgl.Map | null>(null)
    const mapContainerRef = useRef<HTMLDivElement | null>(null)
    // Abertura do radar: o avatar pulsa, um pulso de sonar se expande, as marcações nascem como bolinhas e viram ícones (ver radarPulse.ts)
    const scanOverlayRef = useRef<HTMLDivElement | null>(null)
    const scanRef = useRef<RadarPulse | null>(null)
    const scanEntriesRef = useRef<PulseEntry[]>([])
    const introRef = useRef<'pending' | 'running' | 'done'>('pending')
    const [introDone, setIntroDone] = useState(false)
    const markIntroDone = () => { introRef.current = 'done'; setIntroDone(true) }
    const markersRef = useRef<mapboxgl.Marker[]>([])
    // pessoas e motoristas são marcadores de avatar (raiz React própria dentro do marcador): desmontar ao refazer
    const avatarUnmountsRef = useRef<(() => void)[]>([])
    const userMarkerRef = useRef<mapboxgl.Marker | null>(null)
    const profileMarkerRef = useRef<mapboxgl.Marker | null>(null)
    const clusterMarkersRef = useRef<mapboxgl.Marker[]>([])

    const [mode, setMode] = useState<Mode>('lojas')
    // Pessoas que escolheram aparecer no mapa (filtro "Pessoas"), já no mesmo formato dos itens de loja
    const [people, setPeople] = useState<any[]>([])
    // Motoristas disponíveis agora (só para quem está logado): vêm de get_radar_drivers, com a posição aproximada
    const [drivers, setDrivers] = useState<any[]>([])
    const [rentalItems, setRentalItems] = useState<any[]>([])   // modo Aluguel: imóveis com posição aproximada pública
    const [requestItems, setRequestItems] = useState<any[]>([]) // modo Pedidos: pedidos de serviço em aberto (posição aproximada)
    const [flashes, setFlashes] = useState<any[]>([])   // modo Flash: flashes com local, recentes e perto (get_radar_flashes)
    const [metrics, setMetrics] = useState<RadarMetrics | null>(null)
    const [rankKey, setRankKey] = useState<RankKey>('outdoor_desc')
    // pontos do Outdoor do tipo que está na tela (id → pontos); vazio enquanto carrega ou em motoristas
    const [outdoorPts, setOutdoorPts] = useState<Record<string, number>>({})
    const [showRankMenu, setShowRankMenu] = useState(false)
    const [stores, setStores] = useState<any[]>([])
    const [products, setProducts] = useState<any[]>([])
    const [filtered, setFiltered] = useState<any[]>([])
    const [selectedItem, setSelectedItem] = useState<any | null>(null)
    const [search, setSearch] = useState('')
    const [mapReady, setMapReady] = useState(false)
    // Sonar: os dados do radar já chegaram?
    const [dataReady, setDataReady] = useState(false)
    const [deviceLocation, setDeviceLocation] = useState<{ lat: number; lng: number } | null>(null)
    const [profileLocation, setProfileLocation] = useState<{ lat: number; lng: number } | null>(null)
    const [overrideList, setOverrideList] = useState<any[] | null>(null)
    const [mapStyle, setMapStyle] = useState<'streets' | 'satellite'>('streets')
    const [loadingLocation, setLoadingLocation] = useState(true)
    // Pergunta "onde você está?" (sem local definido): aberta, buscando o GPS e o erro dele
    const [locPromptOpen, setLocPromptOpen] = useState(false)
    const [locPromptBusy, setLocPromptBusy] = useState(false)
    const [locPromptError, setLocPromptError] = useState<string | null>(null)
    const [userAddress, setUserAddress] = useState<string | null>(null)
    const [addressNumber, setAddressNumber] = useState('')
    const [addressComplement, setAddressComplement] = useState('')
    const [showLocationDialog, setShowLocationDialog] = useState(false)
    const [isSavingLocation, setIsSavingLocation] = useState(false)
    const [clusterItems, setClusterItems] = useState<any[] | null>(null)
    const [clusterLocation, setClusterLocation] = useState<{ lng: number; lat: number; name: string } | null>(null)
    const [isLoggedIn, setIsLoggedIn] = useState(false)
    const [userId, setUserId] = useState<string | null>(null)
    const [userAvatar, setUserAvatar] = useState<string | null>(null)
    const [userName, setUserName] = useState<string>('')
    const [profileData, setProfileData] = useState<any>(null)
    const [mapInitialized, setMapInitialized] = useState(false)
    const [slugById, setSlugById] = useState<Record<string, string>>({})
    const [storeDetails, setStoreDetails] = useState<any | null>(null)
    const [loadingStoreDetails, setLoadingStoreDetails] = useState(false)
    const [expandedSelectedDesc, setExpandedSelectedDesc] = useState(false)
    const SELECTED_DESC_LIMIT = 80

    const router = useRouter()
    const { mode: appMode } = useAppModeStore()

    // Debug do modo atual
    useEffect(() => {
        console.log('[MapPage] Modo atual do mapa:', mode)
    }, [mode])

    // Função para carregar o perfil do usuário (REUSÁVEL)
    const loadUserProfile = async (userId: string) => {
        try {
            console.log('[MapPage] 🔍 Carregando perfil para userId:', userId)

            const { data: profile, error } = await supabase
                .from('my_profile')
                .select('*')
                .eq('id', userId)
                .single()

            if (error) {
                console.error('[MapPage] ❌ Erro ao carregar perfil:', error)
                return null
            }

            console.log('[MapPage] ✅ Perfil carregado:', profile)
            return profile
        } catch (error) {
            console.error('[MapPage] ❌ Erro inesperado ao carregar perfil:', error)
            return null
        }
    }

    // GET USER AND PROFILE LOCATION (inicial)
    useEffect(() => {
        if (profileLoading) return
        const getUserAndLocation = async () => {
            setLoadingLocation(true)
            console.log('[MapPage] 🚀 Iniciando carregamento de localização...')

            try {
                console.log('[MapPage] 👤 Usuário autenticado:', contextUserId ? 'Sim' : 'Não', contextUserId)

                setIsLoggedIn(!!contextUserId)
                setUserId(contextUserId)

                if (contextUserId) {
                    const profile = await loadUserProfile(contextUserId)

                    if (profile) {
                        setProfileData(profile)
                        setUserAvatar(profile.avatar_url || null)
                        const displayName = profile.name || profile.full_name || 'Usuário'
                        setUserName(displayName)

                        if (profile.store_lat && profile.store_lng) {
                            console.log('[MapPage] 📍 Localização encontrada no perfil:', profile.store_lat, profile.store_lng)
                            setProfileLocation({ lat: profile.store_lat, lng: profile.store_lng })
                            setUserAddress(profile.address || 'Local salvo')
                            setAddressNumber(profile.address_number || '')
                            setAddressComplement(profile.address_complement || '')
                            // Já tem localização salva - não precisa de geolocalização do
                            // dispositivo, o mapa centraliza nela.
                            setLoadingLocation(false)
                            return
                        }

                        console.log('[MapPage] 📍 Nenhuma localização salva no perfil - cai pra geolocalização do dispositivo')
                        setProfileLocation(null)
                        setUserAddress(null)
                        setAddressNumber('')
                        setAddressComplement('')
                        // sem return: continua pro fallback de geolocalização abaixo
                    } else {
                        console.warn('[MapPage] ⚠️ Perfil não encontrado para o usuário')
                        setProfileLocation(null)
                        setUserAddress(null)
                    }
                } else {
                    console.log('[MapPage] 👤 Usuário não está logado (visitante)')
                }

                // Sem local salvo no perfil: NÃO pede o GPS sozinho. Visitante com endereço já digitado neste aparelho usa ele; quem já
                // escolheu nesta visita (GPS ou "agora não") não é perguntado de novo; os demais recebem a pergunta (RadarLocationPrompt).
                // O mapa começa em Porto Velho enquanto não há local.
                let decided = false
                try {
                    const raw = localStorage.getItem(DEVICE_LOCATION_KEY)
                    const p = raw ? JSON.parse(raw) : null
                    if (!contextUserId && p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
                        setDeviceLocation({ lat: p.lat, lng: p.lng })
                        setUserAddress(p.address || 'Local salvo')
                        decided = true
                    }
                    if (!decided) {
                        const choice = sessionStorage.getItem(RADAR_LOC_CHOICE_KEY)
                        if (choice === 'skip') decided = true
                        else if (choice) {
                            const g = JSON.parse(choice)
                            if (Number.isFinite(g?.lat) && Number.isFinite(g?.lng)) { setDeviceLocation({ lat: g.lat, lng: g.lng }); decided = true }
                        }
                    }
                } catch { /* sem storage: pergunta de novo */ }
                setLocPromptOpen(!decided)
                setLoadingLocation(false)
            } catch (error) {
                console.error('[MapPage] ❌ Erro geral:', error)
                setLoadingLocation(false)
            }
        }

        getUserAndLocation()
    }, [contextUserId, profileLoading])

    // REALTIME: escuta mudanças no perfil do usuário logado
    useEffect(() => {
        if (!isLoggedIn || !userId) return

        console.log('[MapPage] 🔄 Configurando listener Realtime para perfil, userId:', userId)

        const channel = supabase
            .channel('profile-updates-map')
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'profiles',
                    filter: `id=eq.${userId}`,
                },
                async (payload) => {
                    console.log('[MapPage] 📡 Mudança de perfil detectada via Realtime:', payload.new)
                    const newProfile = payload.new as any

                    setProfileData(newProfile)
                    setUserAvatar(newProfile.avatar_url || null)
                    setUserName(newProfile.name || newProfile.full_name || 'Usuário')

                    if (newProfile.store_lat && newProfile.store_lng) {
                        console.log('[MapPage] 📡 Atualizando localização via Realtime:', { lat: newProfile.store_lat, lng: newProfile.store_lng })
                        setProfileLocation({ lat: newProfile.store_lat, lng: newProfile.store_lng })
                        setUserAddress(newProfile.address || 'Local salvo')
                        setAddressNumber(newProfile.address_number || '')
                        setAddressComplement(newProfile.address_complement || '')
                    } else {
                        console.log('[MapPage] 📡 Localização removida via Realtime')
                        setProfileLocation(null)
                        setUserAddress(null)
                        setAddressNumber('')
                        setAddressComplement('')

                        if (profileMarkerRef.current) {
                            profileMarkerRef.current.remove()
                            profileMarkerRef.current = null
                        }
                    }
                }
            )
            .subscribe((status) => {
                console.log('[MapPage] 📡 Status do canal Realtime:', status)
            })

        return () => {
            console.log('[MapPage] 🧹 Removendo canal Realtime de perfil')
            supabase.removeChannel(channel)
        }
    }, [isLoggedIn, userId, mapInitialized])

    const referenceLocation = profileLocation || deviceLocation

    // MOTORISTAS DISPONÍVEIS: só no filtro "Motoristas" e só logado (a localização é aproximada e vem do banco, nunca o GPS exato).
    // Atualiza a cada 30 s enquanto o filtro está aberto, porque eles se mexem.
    const driversRef = referenceLocation ? `${referenceLocation.lat.toFixed(3)},${referenceLocation.lng.toFixed(3)}` : ''
    useEffect(() => {
        if (mode !== 'motoristas' && mode !== 'flash' || !isLoggedIn) return
        const center = referenceLocation || PORTO_VELHO
        let cancelled = false
        const loadDrivers = async () => {
            const list = await fetchRadarDrivers(supabase, center.lat, center.lng, 30)
            if (cancelled || !list) return // falha da consulta: mantém o que já havia
            setDrivers(list.map((d) => ({
                ...d,
                // o que o mapa/lista usam em qualquer item: foto do veículo no marcador, posição aproximada e o texto da busca
                logo_url: d.avatarUrl || d.photoUrl,
                location: { type: 'Point', coordinates: [d.lng, d.lat] },
                ratings_avg: d.rating, ratings_count: d.ratingCount,
                searchText: `${d.name} ${d.model} ${d.color || ''} ${d.profileSlug || ''}`.toLowerCase(),
                isDriver: true,
            })))
        }
        loadDrivers()
        const id = setInterval(loadDrivers, 30000)
        return () => { cancelled = true; clearInterval(id) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, isLoggedIn, driversRef])

    // FLASH: os flashes que marcaram o local (posição aproximada, só rua e bairro), das últimas 72 h, em um raio de 30 km. Vale para todos
    // (também visitante); atualiza a cada minuto enquanto o modo está aberto. Tocar em um flash abre o feed nele (/flash?de=<id>).
    useEffect(() => {
        if (mode !== 'flash') return
        const center = referenceLocation || PORTO_VELHO
        let cancelled = false
        const loadFlashes = async () => {
            try {
                const list = await fetchRadarFlashes(center.lat, center.lng, 30, 72)
                if (cancelled) return
                setFlashes(list.map((f) => ({
                    id: f.id, isFlash: true, name: f.authorName, profileSlug: f.authorSlug,
                    logo_url: (f.mediaType === 'image' ? mediaSrc({ kind: 'flash', mediaUrl: f.mediaUrl, mediaType: f.mediaType }) : null) || authorAvatarUrl(f.authorAvatar),
                    location: { type: 'Point', coordinates: [f.lng, f.lat] },
                    searchText: `${f.authorName} ${f.authorSlug} ${f.content} ${f.placeLabel || ''}`.toLowerCase(),
                })))
            } catch { /* falha da consulta: mantém o que já havia */ }
        }
        loadFlashes()
        const id = setInterval(loadFlashes, 60000)
        return () => { cancelled = true; clearInterval(id) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, driversRef])

    // Aluguel e Pedidos (o que tem no "Ver ao redor" da home): posição aproximada pública, atualiza a cada minuto
    useEffect(() => {
        if (mode !== 'alugueis' && mode !== 'pedidos') return
        let cancelled = false
        const load = async () => {
            try {
                if (mode === 'alugueis') {
                    const { data } = await supabase.from('rental_listings')
                        .select('id, slug, title, photos, price, rental_kind, neighborhood, approx_lat, approx_lng').eq('status', 'active').limit(300)
                    if (cancelled) return
                    setRentalItems(((data || []) as any[]).filter((r) => Number.isFinite(r.approx_lat) && Number.isFinite(r.approx_lng)).map((r) => {
                        const photo = ((r.photos as string[]) || [])[0]
                        const price = `R$ ${Number(r.price).toLocaleString('pt-BR')}/${r.rental_kind === 'temporada' ? 'dia' : 'mês'}`
                        return {
                            id: r.id, isRental: true, name: r.title, logo_url: photo ? supabase.storage.from('product-images').getPublicUrl(photo).data.publicUrl : null,
                            subtitle: `${r.neighborhood} · ${price}`, href: `/imoveis/${r.slug}`,
                            location: { type: 'Point', coordinates: [r.approx_lng, r.approx_lat] },
                            searchText: `${r.title} ${r.neighborhood}`.toLowerCase(),
                        }
                    }))
                } else {
                    const { data } = await supabase.from('service_requests')
                        .select('id, service_type, custom_service, description, location_address, approx_lat, approx_lng, created_at').eq('status', 'pending')
                        .order('created_at', { ascending: false }).limit(300)
                    if (cancelled) return
                    setRequestItems(((data || []) as any[]).filter((r) => Number.isFinite(r.approx_lat) && Number.isFinite(r.approx_lng)).map((r) => {
                        const title = getRequestTitle(r.description, r.service_type, r.custom_service, 60)
                        return {
                            id: r.id, isRequest: true, name: title, subtitle: (r.location_address || '').split(',')[0]?.trim() || null,
                            href: `/procurar-servico?ver=${r.id}`,
                            location: { type: 'Point', coordinates: [r.approx_lng, r.approx_lat] },
                            searchText: `${title} ${r.location_address || ''}`.toLowerCase(),
                        }
                    }))
                }
            } catch { /* falha da consulta: mantém o que já havia */ }
        }
        load()
        const id = setInterval(load, 60000)
        return () => { cancelled = true; clearInterval(id) }
         
    }, [mode])

    // INIT MAP - CORRIGIDO COM FALLBACK
    useEffect(() => {
        if (!mapContainerRef.current) return

        // Fallback caso não tenha localização / Porto Velho - RO
        const centerLocation = referenceLocation || PORTO_VELHO

        console.log('[MapPage] Inicializando mapa em:', centerLocation)

        const map = new mapboxgl.Map({
            container: mapContainerRef.current,
            style: mapStyle === 'streets' ? 'mapbox://styles/mapbox/streets-v12' : 'mapbox://styles/mapbox/satellite-streets-v12',
            center: [centerLocation.lng, centerLocation.lat],
            zoom: 14,
            attributionControl: false,
            logoPosition: 'top-right',   // o logo do Mapbox fica visível no alto à direita, acima da fileira de imagens (decisão do dono, 17/11/2026)
        })
        addMapboxCredits(mapboxgl, map)   // logo do Mapbox visível + créditos compactos (lib/mapCredits)

        // Adiciona controles de navegação com opções completas
        map.addControl(new mapboxgl.NavigationControl({
            showCompass: true,
            showZoom: true,
            visualizePitch: true
        }), 'bottom-right')

        // Adiciona controle de geolocalização
        map.addControl(new mapboxgl.GeolocateControl({
            positionOptions: { enableHighAccuracy: true },
            trackUserLocation: true,
            showUserHeading: true,
            showAccuracyCircle: true
        }), 'bottom-right')

        map.on('load', () => {
            setMapReady(true)
            setMapInitialized(true)
            console.log('[MapPage] ✅ Mapa carregado e pronto')
        })

        map.on('error', (error) => {
            console.error('[MapPage] ❌ Erro no mapa:', error)
        })

        mapRef.current = map

        return () => {
            setMapReady(false)
            setMapInitialized(false)
            if (mapRef.current) {
                mapRef.current.remove()
                mapRef.current = null
            }
        }
    }, [referenceLocation?.lat, referenceLocation?.lng, mapStyle])

    // /radar?modo=pessoas&lat=&lng=&zoom= (ex.: o mapinha de "Locais com mais pessoas"): abre no modo e voa até o lugar
    const autoFitModes = useRef<Set<string>>(new Set())
    const focusRef = useRef<{ lat: number; lng: number; zoom: number } | null | undefined>(undefined)
    useEffect(() => {
        const q = new URLSearchParams(window.location.search)
        const m = q.get('modo')
        if (m === 'lojas' || m === 'servicos' || m === 'produtos' || m === 'pessoas' || m === 'motoristas' || m === 'flash') setMode(m)
        const lat = Number(q.get('lat')), lng = Number(q.get('lng'))
        focusRef.current = q.get('lat') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng, zoom: Number(q.get('zoom')) || 14.5 } : null
    }, [])
    useEffect(() => {
        const f = focusRef.current
        if (!mapReady || !f || !mapRef.current) return
        mapRef.current.flyTo({ center: [f.lng, f.lat], zoom: f.zoom, duration: 1200 })
    }, [mapReady])

    // LOAD DATA
    useEffect(() => {
        const load = async () => {
            void loadStoreLevels()      // a escada dos níveis (moldura dos marcadores de loja) já em cache quando os marcadores forem desenhados
            // "Visível no Radar" da LOJA: a loja que o dono escondeu não entra no mapa (a coluna é pública)
            const { data: storesData } = await supabase.from('stores').select(STORE_PUBLIC_SELECT).neq('show_on_radar', false)
            const { data: productsRaw } = await supabase.from('products').select('*')
            // "Visível no Radar" é só da PESSOA (filtro Pessoas): serviço e produto seguem a regra de cada um (ativo + local próprio)
            const productsData = productsRaw || []
            const { data: profilesList } = await supabase.from('profiles').select('id, profileSlug')

            const mappedStores = (storesData || []).map(s => ({
                ...s,
                profileSlug: (profilesList || []).find((profile) => profile.id === s.owner_id)?.profileSlug || 'loja',
                logo_url: s.logo_url
                    ? supabase.storage.from('store-logos').getPublicUrl(s.logo_url).data.publicUrl
                    : null,
                is_open: isStoreOpenNow(s.business_hours)
            }))

            const mappedProducts = (productsData || []).map(p => ({
                ...p,
                image_url: p.image_url
                    ? supabase.storage.from('product-images').getPublicUrl(p.image_url).data.publicUrl
                    : null
            }))

            setStores(mappedStores)
            setProducts(mappedProducts)
            setSlugById(Object.fromEntries((profilesList || []).filter((pr: any) => pr.profileSlug).map((pr: any) => [pr.id, pr.profileSlug])))

            const { data: peopleData } = await supabase.rpc('get_people_on_map', { p_limit: 200 })
            setPeople((peopleData || []).map((p: any) => ({
                id: p.id,
                name: p.profile_slug ? `@${p.profile_slug}` : p.name,
                profileSlug: p.profile_slug,
                logo_url: p.avatar_url ? (p.avatar_url.startsWith('http') ? p.avatar_url : supabase.storage.from('avatars').getPublicUrl(p.avatar_url).data.publicUrl) : null,
                location: { type: 'Point', coordinates: [p.lng, p.lat] },
                is_live: p.is_live,
                points: p.points,
                isPerson: true,
            })))

            const { data: metricsData } = await supabase.rpc('get_radar_metrics')
            if (metricsData) setMetrics(metricsData as RadarMetrics)
            setDataReady(true)
            console.log('[MapPage] 📦 Dados carregados:', { stores: mappedStores.length, products: mappedProducts.length })
        }

        load()
    }, [])

    // Pontos do Outdoor do tipo que está na tela (a pontuação mora no banco; aqui só ordena)
    useEffect(() => {
        if (mode === 'motoristas' || mode === 'flash' || mode === 'alugueis' || mode === 'pedidos') { setOutdoorPts({}); return }
        let alive = true
        void loadOutdoor(mode, 200).then((items) => { if (alive) setOutdoorPts(items ? pointsById(items) : {}) })
        return () => { alive = false }
    }, [mode])

    // FILTER
    useEffect(() => {
        if (overrideList) {
            setFiltered(overrideList)
            return
        }
        let items = []
        if (mode === 'lojas') {
            items = stores
        } else if (mode === 'servicos') {
            items = products.filter(p => p.type === 'service')
        } else if (mode === 'produtos') {
            items = products.filter(p => p.type === 'physical')
        } else if (mode === 'pessoas') {
            items = people
        } else if (mode === 'motoristas') {
            items = drivers
        } else if (mode === 'flash') {
            items = flashes
        } else if (mode === 'alugueis') {
            items = rentalItems
        } else if (mode === 'pedidos') {
            items = requestItems
        }

        const q = search.toLowerCase()
        const matched = q ? items.filter(i => i.name?.toLowerCase().includes(q) || i.searchText?.includes(q)) : items
        // Ordena pelo filtro escolhido (padrão: mais vistos → menos vistos). Motoristas ficam do mais perto pro mais longe (ordem do banco), sem ranking.
        const result = mode === 'motoristas' || mode === 'flash' || mode === 'alugueis' || mode === 'pedidos' ? matched : sortByRank(matched, rankKey, mode === 'lojas', metrics, outdoorPts)
        setFiltered(result)
        console.log('[MapPage] 🎯 Filtrados:', { mode, count: result.length, search: q })
    }, [search, mode, stores, products, people, drivers, flashes, rentalItems, requestItems, overrideList, rankKey, metrics, outdoorPts])

    // Buscar detalhes extras da loja selecionada (seguidores, whatsapp, instagram,
    // se já sigo, produtos mais vistos, comentários)
    useEffect(() => {
        setExpandedSelectedDesc(false)

        if (!selectedItem || mode !== 'lojas') {
            setStoreDetails(null)
            return
        }

        let cancelled = false

        const loadStoreDetails = async () => {
            setLoadingStoreDetails(true)
            try {
                const storeId = selectedItem.id
                // seguir loja = seguir o dono (follows aponta para profiles)
                const followId = selectedItem.owner_id || storeId

                // Telefone só por RPC (exige login; sem login volta vazio)
                const { data: waData } = await supabase.rpc('get_store_whatsapp', { p_store: storeId })
                const whatsapp: string | null = (waData as string | null) || null
                let instagram = selectedItem.instagram || null
                if (!instagram && selectedItem.owner_id) {
                    const { data: ownerProfile } = await supabase
                        .from('profiles')
                        .select('instagram')
                        .eq('id', selectedItem.owner_id)
                        .single()
                    instagram = ownerProfile?.instagram || null
                }

                const [{ count: followersCount }, { data: topProducts }, { data: reviewsData }, { data: followData }] = await Promise.all([
                    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', followId),
                    supabase
                        .from('products')
                        .select('id, name, slug, price, image_url, view_count')
                        .eq('store_id', storeId)
                        .eq('listing_type', 'sale')
                        .order('view_count', { ascending: false, nullsFirst: false })
                        .limit(4),
                    supabase
                        .from('product_reviews')
                        .select('id, rating, comment, is_anonymous, created_at, profiles(name, avatar_url, "profileSlug")')
                        .eq('store_id', storeId)
                        .not('comment', 'is', null)
                        .order('created_at', { ascending: false })
                        .limit(3),
                    userId
                        ? supabase.from('follows').select('*').eq('follower_id', userId).eq('following_id', followId).maybeSingle()
                        : Promise.resolve({ data: null }),
                ])

                if (cancelled) return

                const mappedProducts = (topProducts || []).map((p: any) => ({
                    ...p,
                    image_url: p.image_url
                        ? supabase.storage.from('product-images').getPublicUrl(p.image_url).data.publicUrl
                        : null,
                }))

                const mappedReviews = (reviewsData || []).map((r: any) => ({
                    ...r,
                    profiles: Array.isArray(r.profiles) ? r.profiles[0] : r.profiles,
                }))

                setStoreDetails({
                    followersCount: followersCount || 0,
                    whatsapp: selectedItem.show_whatsapp === false ? null : whatsapp,
                    instagram,
                    isFollowing: !!followData,
                    topProducts: mappedProducts,
                    reviews: mappedReviews,
                })
            } catch (error) {
                console.error('[MapPage] Erro ao carregar detalhes da loja:', error)
                if (!cancelled) setStoreDetails(null)
            } finally {
                if (!cancelled) setLoadingStoreDetails(false)
            }
        }

        loadStoreDetails()

        return () => { cancelled = true }
    }, [selectedItem, mode, userId])

    // Pergunta de localização: achar sozinho (GPS, só nesta visita)
    const handlePromptUseCurrent = () => {
        setLocPromptBusy(true)
        setLocPromptError(null)
        getNativeCurrentPosition(
            (pos) => {
                const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude }
                try { sessionStorage.setItem(RADAR_LOC_CHOICE_KEY, JSON.stringify(loc)) } catch { /* ok */ }
                setLocPromptBusy(false)
                setLocPromptOpen(false)
                setDeviceLocation(loc) // o mapa é refeito e centraliza aqui
            },
            (error) => {
                console.warn('[MapPage] ⚠️ Geolocalização indisponível:', error.message || `código ${error.code}`)
                setLocPromptBusy(false)
                setLocPromptError('Não consegui achar o seu local. Libere o acesso à localização do aparelho ou digite o endereço.')
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
        )
    }
    // Pergunta de localização: "agora não" — o mapa fica em Porto Velho e a pergunta não volta nesta visita
    const handlePromptSkip = () => {
        try { sessionStorage.setItem(RADAR_LOC_CHOICE_KEY, 'skip') } catch { /* ok */ }
        setLocPromptOpen(false)
    }

    // Salvar localização no perfil (mesmo LocationPicker compartilhado do homepage,
    // gravando nos mesmos campos store_lat/store_lng/address*)
    const handleLocationSave = async (location: {
        lat: number
        lng: number
        address: string
        addressNumber?: string
        addressComplement?: string
    }) => {
        setIsSavingLocation(true)
        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) {
                // Visitante: guarda só neste aparelho (a mesma chave da home) para calcular o que está perto
                const guestLoc = { lat: location.lat, lng: location.lng, address: location.address, addressNumber: location.addressNumber || '', addressComplement: location.addressComplement || '' }
                try { localStorage.setItem(DEVICE_LOCATION_KEY, JSON.stringify(guestLoc)) } catch { /* sem storage: vale só até recarregar */ }
                setDeviceLocation({ lat: location.lat, lng: location.lng })
                setUserAddress(location.address || 'Local salvo')
                setLocPromptOpen(false)
                setShowLocationDialog(false)
                setIsSavingLocation(false)
                toast.success('Local definido neste aparelho.')
                return
            }

            // Grava e usa os próprios valores (não dá para pedir endereço/coordenadas de volta de `profiles`: colunas privadas; ver lib/saveOwnProfile.ts)
            const { error } = await saveOwnProfile(supabase, user.id, {
                address: location.address,
                address_number: location.addressNumber || null,
                address_complement: location.addressComplement || null,
                store_lat: location.lat,
                store_lng: location.lng,
            })
            const data = error ? null : {
                address: location.address,
                address_number: location.addressNumber || null,
                address_complement: location.addressComplement || null,
                store_lat: location.lat,
                store_lng: location.lng,
            }

            if (error) {
                toast.error('Erro ao salvar: ' + error.message)
            } else if (data) {
                setLocPromptOpen(false)
                setProfileLocation({ lat: data.store_lat, lng: data.store_lng })
                setUserAddress(data.address || 'Local salvo')
                setAddressNumber(data.address_number || '')
                setAddressComplement(data.address_complement || '')

                if (mapRef.current && mapInitialized) {
                    mapRef.current.flyTo({ center: [data.store_lng, data.store_lat], zoom: 15, duration: 1000 })
                }

                toast.success('Localização salva com sucesso!', {
                    description: data.address?.split(',')[0],
                    duration: 3000,
                })
            }
        } catch (err) {
            toast.error('Erro: ' + (err as Error).message)
        } finally {
            setShowLocationDialog(false)
            setIsSavingLocation(false)
        }
    }

    // Remove o local salvo no perfil (recomeçar do zero)
    const handleLocationClear = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return
            const { error } = await supabase
                .from('profiles')
                .update({ address: null, address_number: null, address_complement: null, store_lat: null, store_lng: null })
                .eq('id', user.id)
            if (error) throw error
            setProfileLocation(null)
            setUserAddress(null)
            setAddressNumber('')
            setAddressComplement('')
            setShowLocationDialog(false)
            toast.success('Localização removida.')
        } catch (err) {
            toast.error('Erro ao remover: ' + ((err as Error).message || 'tente de novo'))
        }
    }

    // ===== ABERTURA DO RADAR (varredura de satélite) =====
    // Quando os dados chegaram e já há marcações registradas, a varredura começa; sem nada para varrer, termina na hora.
    const maybeBeginScan = () => {
        const ctl = scanRef.current
        // só com o mapa estável: ele é refeito quando a localização chega, e um mapa recém-criado ainda não carregou o estilo
        if (!ctl || introRef.current !== 'pending' || !dataReady || !mapReady || !mapRef.current?.isStyleLoaded()) return
        if (scanEntriesRef.current.length === 0) { markIntroDone(); ctl.skip(); return }
        introRef.current = 'running'
        ctl.begin()
    }
    useEffect(() => {
        if (!mapReady || loadingLocation || !mapRef.current || !scanOverlayRef.current || !mapRef.current.isStyleLoaded()) return
        if (introRef.current !== 'pending' || scanRef.current) return
        if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { markIntroDone(); return }
        const ref = referenceLocation
        const ctl = createRadarPulse({
            map: mapRef.current,
            overlay: scanOverlayRef.current,
            getEntries: () => scanEntriesRef.current,
            getCenter: () => (ref ? [ref.lng, ref.lat] : null),
            onDone: () => { markIntroDone(); scanRef.current = null },
        })
        scanRef.current = ctl
        // quem dá a partida é o efeito das marcações (roda logo depois, no mesmo ciclo, já com as marcações registradas)
        return () => {
            // O mapa é refeito quando a localização chega: se a varredura ainda não tinha começado, ela só recomeça no mapa novo.
            // Se já estava varrendo (ou a pessoa saiu da tela), mostra tudo e segue sem animação.
            if (scanRef.current === ctl) {
                ctl.cancel()
                scanRef.current = null
                if (introRef.current === 'running') {
                    markIntroDone()
                    scanEntriesRef.current.forEach((e) => { e.state = 'shown'; e.apply('shown') })
                }
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mapReady, loadingLocation])

    // MARKERS - CORRIGIDO COM LOGS
    useEffect(() => {
        if (!mapReady || !mapRef.current) {
            console.log('[MapPage] ⏳ Aguardando mapa ficar pronto para renderizar marcadores...', { mapReady, hasMap: !!mapRef.current })
            return
        }

        const map = mapRef.current
        console.log('[MapPage] 🎨 Renderizando marcadores...', { mode, filteredCount: filtered.length })

        markersRef.current.forEach(m => m.remove())
        markersRef.current = []
        avatarUnmountsRef.current.forEach(u => u())
        avatarUnmountsRef.current = []
        scanEntriesRef.current = []
        const intro = introRef.current !== 'done'
        if (intro) ensureRadarPulseStyles()

        if (filtered.length === 0) {
            console.log('[MapPage] 📭 Nenhum item para marcar')
            maybeBeginScan()
            return
        }

        const rankOf = new Map<string, number>(mode === 'motoristas' || mode === 'flash' ? [] : filtered.slice(0, 3).map((it, i) => [it.id, i + 1] as [string, number]))
        const coordGroups: Record<string, any[]> = {}

        filtered.forEach(item => {
            const coords = resolveItemCoords(item, mode, stores)

            if (!coords) {
                console.warn('[MapPage] ⚠️ Sem coordenadas para item:', item.name)
                return
            }

            const key = `${coords[0].toFixed(4)},${coords[1].toFixed(4)}`
            if (!coordGroups[key]) coordGroups[key] = []
            coordGroups[key].push({ item, coords })
        })

        console.log('[MapPage] 📍 Grupos de coordenadas encontrados:', Object.keys(coordGroups).length)

        Object.values(coordGroups).forEach(group => {
            // no ponto com vários, o de MELHOR colocação vai na frente (a coroa fica no item certo)
            group.sort((a, b) => (rankOf.get(a.item.id) || 99) - (rankOf.get(b.item.id) || 99))
            group.forEach((entry, index) => {
                // vários no MESMO ponto: só o primeiro vira marcador, com os outros empilhados atrás dele (o "cluster")
                if (index > 0) return
                const { item, coords } = entry

                const lng = coords[0]
                const lat = coords[1]

                const imageUrl = item.logo_url || item.image_url

                const el = document.createElement('div')
                el.style.zIndex = (100 - index).toString()
                const badgeEl: HTMLElement | null = null

                const inner = document.createElement('div')

                let borderColor = '#f97316'
                if (mode === 'lojas') {
                    borderColor = item.is_open ? '#22c55e' : '#ef4444'
                } else if (mode === 'motoristas') {
                    borderColor = '#22c55e' // disponível agora
                } else if (mode === 'flash') {
                    borderColor = '#ec4899' // flash: rosa (a cor do feed)
                }
                // Top 3: marcador maior, com a cor da coroa e uma coroa numerada em cima.
                const rank = rankOf.get(item.id)
                if (rank) borderColor = RANK_COLORS[rank].fill
                const boxSize = rank ? 58 : 48
                const baseZ = rank ? '600' : (100 - index).toString()
                el.style.zIndex = baseZ

                // Pessoas e motoristas: avatar REDONDO, com a borda e o anel do perfil (MapAvatarMarker); lojas, produtos e serviços ficam quadrados
                const asAvatar = !!(item.isPerson || item.isDriver)
                // loja com NÍVEL: um anel na cor do nível por fora da borda de aberta/fechada (a borda segue dizendo se está aberta)
                const lvl = mode === 'lojas' && !asAvatar ? levelOf(cachedStoreLevels(), item.store_level) : null
                const lvlRing = lvl && lvl.level > 0 && lvl.colors.length > 0 ? `0 0 0 3px ${lvl.colors[0]}, ` : ''
                const baseShadow = `${lvlRing}${rank ? `0 0 0 3px ${RANK_COLORS[rank].fill}55, 0 6px 20px rgba(0,0,0,0.4)` : '0 4px 15px rgba(0,0,0,0.3)'}`
                inner.style.cssText = asAvatar ? `
                    width: ${boxSize}px;
                    height: ${boxSize}px;
                    border-radius: 50%;
                    cursor: pointer;
                    transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
                ` : `
                    width: ${boxSize}px;
                    height: ${boxSize}px;
                    border-radius: 12px;
                    overflow: hidden;
                    border: 3px solid ${borderColor};
                    cursor: pointer;
                    background: white;
                    transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
                    box-shadow: ${baseShadow};
                `

                inner.onmouseenter = () => {
                    inner.style.transform = asAvatar ? 'scale(1.12)' : 'scale(1.15) rotate(3deg)'
                    if (!asAvatar) inner.style.boxShadow = '0 8px 25px rgba(249,115,22,0.4)'
                    el.style.zIndex = "999"
                }

                inner.onmouseleave = () => {
                    inner.style.transform = asAvatar ? 'scale(1)' : 'scale(1) rotate(0deg)'
                    if (!asAvatar) inner.style.boxShadow = baseShadow
                    el.style.zIndex = baseZ
                }

                const storeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#f97316" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-2.20a2 2 0 0 1 1.76 0l4.23 2.12a2 2 0 0 0 1.76 0L18.4 4.8a2 2 0 0 1 1.76 0L22 7"/><path d="M22 7v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7"/><path d="M2 11h20"/><path d="M16 11v9"/><path d="M8 11v9"/></svg>`

                const initial = String(item.name || '?').replace('@', '').charAt(0).toUpperCase().replace(/[<>&]/g, '')
                const carSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#16a34a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17H3v-4l2-5h14l2 5v4h-2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M9 17h6M3 13h18"/></svg>`
                const fallbackHtml = mode === 'lojas'
                    ? `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;">${storeSvg}</div>`
                    : mode === 'motoristas'
                    ? `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#f0fdf4;">${carSvg}</div>`
                    : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#fed7aa,#fecaca);color:#ea580c;font-weight:900;font-style:italic;font-size:${rank ? 22 : 18}px;">${initial}</div>`
                if (asAvatar) {
                    avatarUnmountsRef.current.push(mountMapAvatarMarker(inner, {
                        userId: item.id,
                        imageUrl: imageUrl || null,
                        fallbackText: String(item.name || '?'),
                        size: boxSize,
                        borderColor: item.isDriver ? '#22c55e' : borderColor,
                        badgeSvg: item.isDriver ? vehicleGlyphSvg(item.kind, '#16a34a', 13) : null,
                    }))
                } else if (imageUrl) {
                    const img = document.createElement('img')
                    img.src = imageUrl
                    img.style.cssText = 'width:100%;height:100%;object-fit:cover;'
                    img.onerror = () => { inner.innerHTML = fallbackHtml }
                    inner.appendChild(img)
                } else {
                    inner.innerHTML = fallbackHtml
                }

                el.appendChild(inner)

                let crownEl: HTMLElement | null = null
                if (rank) {
                    const crown = document.createElement('div')
                    crownEl = crown
                    crown.innerHTML = crownSvg(rank, 32)
                    crown.style.cssText = 'position:absolute;top:-26px;left:50%;transform:translateX(-50%);pointer-events:none;line-height:0;filter:drop-shadow(0 2px 3px rgba(0,0,0,0.4));'
                    el.appendChild(crown)
                }

                if (index === 0 && group.length > 1) {
                    // 23/11/2026 (decisão do dono): no lugar do número, as IMAGENS empilhadas — 2 = duas, 3 = três, 4+ = três e um "+";
                    // o marcador tem o mesmo tamanho, só que com as outras aparecendo atrás em leque
                    const round = !!(item.isPerson || item.isDriver)
                    const backs = group.slice(1, 3)
                    backs.forEach((g, k) => {
                        const b = document.createElement('div')
                        const url = g.item.logo_url || g.item.image_url
                        const side = k === 0 ? -1 : 1
                        b.style.cssText = `position:absolute;bottom:2px;left:50%;width:${boxSize - 8}px;height:${boxSize - 8}px;margin-left:${-(boxSize - 8) / 2 + side * 13}px;transform:rotate(${side * 12}deg);border-radius:${round ? '50%' : '11px'};overflow:hidden;background:#fff center/cover no-repeat;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.3);z-index:-1;pointer-events:none;`
                        if (url) b.style.backgroundImage = `url("${String(url).replace(/"/g, '%22')}")`
                        else b.style.background = 'linear-gradient(135deg,#fed7aa,#fecaca)'
                        el.appendChild(b)
                    })
                    inner.style.position = 'relative'
                    inner.style.zIndex = '1'
                    if (group.length > 3) {
                        const plus = document.createElement('div')
                        plus.textContent = '+'
                        plus.style.cssText = 'position:absolute;right:-8px;bottom:-4px;width:20px;height:20px;border-radius:50%;background:#111827;color:#fff;font-size:15px;font-weight:900;line-height:18px;text-align:center;border:2px solid #fff;z-index:2;pointer-events:none;'
                        el.appendChild(plus)
                    }
                }

                el.onclick = async () => {
                    if (group.length > 1) {
                        setClusterItems(group.map(g => g.item))
                        setClusterLocation({ lng, lat, name: mode === 'motoristas' ? `${group.length} motoristas nesta região` : mode === 'flash' ? `${group.length} flashes neste lugar` : mode === 'pessoas' ? `${group.length} pessoas neste lugar` : mode === 'servicos' ? `${group.length} serviços aqui` : mode === 'produtos' ? `${group.length} produtos aqui` : `${group.length} lojas aqui` })
                        map.flyTo({ center: [lng, lat], zoom: 18, duration: 600 })
                        return
                    }
                    if (item.isFlash) { router.push(`/flash?de=${item.id}`); return }   // flash: abre o feed já nele
                    setSelectedItem(item)
                    map.flyTo({ center: [lng, lat], zoom: 16, duration: 600 })
                }

                const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
                    .setLngLat([lng, lat])
                    .addTo(map)

                markersRef.current.push(marker)

                // Abertura: a marcação nasce escondida; uma bolinha (eco) marca o lugar até a varredura confirmar
                if (intro) {
                    const blipWrap = document.createElement('div')
                    const blip = document.createElement('div')
                    blip.className = 'radar-blip'
                    blipWrap.appendChild(blip)
                    // a bolinha fica no CENTRO do ícone (que se apoia no ponto pela base), assim o ícone cresce exatamente dela
                    const blipMarker = new mapboxgl.Marker({ element: blipWrap, anchor: 'center', offset: [0, -boxSize / 2] }).setLngLat([lng, lat]).addTo(map)
                    markersRef.current.push(blipMarker)
                    const extras: HTMLElement[] = badgeEl ? [badgeEl] : []
                    // IMPORTANTE: o Mapbox reescreve `opacity`/`transform` do elemento da marcação (`el`) a cada movimento do mapa; por isso
                    // aqui só se mexe nos FILHOS (ícone, coroa) e em `scale`/`visibility` das peças soltas.
                    // A coroa (status) só aparece DEPOIS do ícone: entra com atraso, quando a marcação já cresceu.
                    const hideAll = (hidden: boolean) => {
                        el.style.pointerEvents = hidden ? 'none' : ''
                        inner.style.opacity = hidden ? '0' : '1'
                        inner.style.transform = hidden ? 'scale(.2)' : 'scale(1)'
                        if (crownEl) {
                            crownEl.style.transition = hidden ? 'opacity .12s ease' : 'opacity .45s ease .6s'
                            crownEl.style.opacity = hidden ? '0' : '1'
                        }
                        extras.forEach((x) => { x.style.visibility = hidden ? 'hidden' : 'visible'; x.style.scale = hidden ? '0.2' : '1'; x.style.pointerEvents = hidden ? 'none' : '' })
                    }
                    // esconde primeiro (sem transição, para não "piscar") e só então liga as transições
                    hideAll(true)
                    inner.style.transition = 'transform .7s cubic-bezier(.34,1.56,.64,1), opacity .45s ease, box-shadow .3s'
                    extras.forEach((x) => { x.style.transition = 'scale .5s ease' })
                    scanEntriesRef.current.push({
                        lng, lat, state: 'hidden',
                        apply: (st: PulseState) => {
                            blip.classList.toggle('on', st === 'blip')
                            blip.classList.toggle('off', st === 'shown')
                            hideAll(st !== 'shown')
                        },
                    })
                }
            })
        })

        console.log('[MapPage] ✅ Marcadores criados:', markersRef.current.length)
        maybeBeginScan()

        // 23/11/2026 (decisão do dono): se NADA aparece na tela (a pessoa está longe de tudo e só vê a si mesma), afasta o mapa até
        // mostrar ela e o que há por perto (os 12 mais próximos, até 80 km) — uma vez por modo, e nunca quando veio de um link com lugar
        if (dataReady && !loadingLocation && !focusRef.current && !autoFitModes.current.has(mode) && filtered.length > 0) {
            autoFitModes.current.add(mode)
            const pts = filtered.map((it) => resolveItemCoords(it, mode, stores)).filter((c): c is [number, number] => !!c)
            const b = map.getBounds()
            const anyVisible = !!b && pts.some((c) => b.contains(c))
            if (!anyVisible && pts.length > 0) {
                const ref = referenceLocation ? [referenceLocation.lng, referenceLocation.lat] as [number, number] : null
                const near = ref
                    ? pts.map((c) => ({ c, d: haversineKm(ref, c) })).filter((x) => x.d <= 80).sort((x, y) => x.d - y.d).slice(0, 12).map((x) => x.c)
                    : pts.slice(0, 12)
                const all = ref ? [ref, ...near] : near
                if (all.length > 1) {
                    const bounds = all.reduce((bb, c) => bb.extend(c), new mapboxgl.LngLatBounds(all[0], all[0]))
                    map.fitBounds(bounds, { padding: { top: 230, bottom: 190, left: 60, right: 60 }, maxZoom: 15, duration: 1400 })
                }
            }
        }
    }, [filtered, mode, stores, mapReady, dataReady, loadingLocation])

    // PROFILE MARKER
    useEffect(() => {
        if (!mapReady || !mapRef.current) return

        if (profileMarkerRef.current) {
            profileMarkerRef.current.remove()
        }

        if (profileLocation && isLoggedIn && (userAvatar || userName)) {
            // 23/11/2026 (decisão do dono): a borda diz se a pessoa APARECE no Radar — verde = visível, vermelho = não (pulsando)
            const visible = !!profileData?.show_on_map && profileData?.show_location !== false
            const ring = visible ? '#16a34a' : '#dc2626'
            const ringSoft = visible ? 'rgba(22,163,74,0.3)' : 'rgba(220,38,38,0.3)'
            const ringHover = visible ? 'rgba(22,163,74,0.45)' : 'rgba(220,38,38,0.45)'
            // Criar container principal
            const el = document.createElement('div')
            // z-index bem acima do máximo usado pelos marcadores de loja/produto
            // (100 em repouso, 999 no hover) pra que meu avatar sempre apareça
            // por cima das marcações, nunca embaixo delas.
            el.style.zIndex = '1000'
            el.style.cssText += `
            position: relative;
            width: 34px;
            height: 34px;
        `

            // Criar o círculo pulsante (efeito de onda)
            const pulseRing = document.createElement('div')
            pulseRing.style.cssText = `
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            width: 34px;
            height: 34px;
            border-radius: 50%;
            border: 3px solid ${ring};
            animation: profilePulse2 2s cubic-bezier(0.25, 0.46, 0.45, 0.94) infinite;
            pointer-events: none;
        `

            // Criar o avatar circular
            const avatarCircle = document.createElement('div')
            avatarCircle.style.cssText = `
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            width: 34px;
            height: 34px;
            border-radius: 50%;
            overflow: hidden;
            background: white;
            border: 3px solid ${ring};
            box-shadow: 0 0 0 3px ${ringSoft}, 0 8px 20px rgba(0,0,0,0.2);
            cursor: pointer;
            transition: transform 0.2s, box-shadow 0.3s;
            z-index: 1;
        `

            // Adicionar conteúdo do avatar
            if (userAvatar) {
                const img = document.createElement('img')
                img.src = userAvatar
                img.style.cssText = 'width:100%;height:100%;object-fit:cover;'
                img.onerror = () => {
                    avatarCircle.innerHTML = `
                    <div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#f97316,#ef4444);color:white;font-weight:bold;font-size:20px">
                        ${userName.charAt(0).toUpperCase()}
                    </div>
                `
                }
                avatarCircle.appendChild(img)
            } else {
                avatarCircle.innerHTML = `
                <div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#f97316,#ef4444);color:white;font-weight:bold;font-size:18px">
                    ${userName.charAt(0).toUpperCase()}
                </div>
            `
            }

            // Criar um segundo anel pulsante (para efeito mais suave)
            const pulseRing2 = document.createElement('div')
            pulseRing2.style.cssText = `
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            width: 34px;
            height: 34px;
            border-radius: 50%;
            border: 3px solid ${ring};
            animation: profilePulse2 2s cubic-bezier(0.25, 0.46, 0.45, 0.94) 0.5s infinite;
            pointer-events: none;
        `

            // Adicionar elementos ao container
            el.appendChild(pulseRing)
            el.appendChild(pulseRing2)
            el.appendChild(avatarCircle)

            // Eventos de hover
            avatarCircle.addEventListener('mouseenter', () => {
                avatarCircle.style.transform = 'translate(-50%, -50%) scale(1.1)'
                avatarCircle.style.boxShadow = `0 0 0 6px ${ringHover}, 0 12px 28px rgba(0,0,0,0.3)`
            })

            avatarCircle.addEventListener('mouseleave', () => {
                avatarCircle.style.transform = 'translate(-50%, -50%) scale(1)'
                avatarCircle.style.boxShadow = `0 0 0 3px ${ringSoft}, 0 8px 20px rgba(0,0,0,0.2)`
            })

            // Evento de clique
            el.title = visible ? 'Você está visível no Radar' : 'Você não aparece no Radar'
            el.addEventListener('click', () => {
                if (mapRef.current && profileLocation) {
                    mapRef.current.flyTo({
                        center: [profileLocation.lng, profileLocation.lat],
                        zoom: 17,
                        duration: 800
                    })
                    setShowLocationDialog(true)
                }
            })

            // Injetar a animação CSS
            const styleId = 'profile-pulse-animation-v2'
            if (!document.getElementById(styleId)) {
                const style = document.createElement('style')
                style.id = styleId
                style.textContent = `
                @keyframes profilePulse2 {
                    0% {
                        transform: translate(-50%, -50%) scale(1);
                        opacity: 1;
                    }
                    50% {
                        transform: translate(-50%, -50%) scale(1.5);
                        opacity: 0.5;
                    }
                    100% {
                        transform: translate(-50%, -50%) scale(1.8);
                        opacity: 0;
                    }
                }
            `
                document.head.appendChild(style)
            }

            profileMarkerRef.current = new mapboxgl.Marker({
                element: el,
                anchor: 'center'
            })
                .setLngLat([profileLocation.lng, profileLocation.lat])
                .addTo(mapRef.current)

            console.log('[MapPage] 👤 Marcador de perfil adicionado com efeito pulsante')
        }
    }, [mapReady, profileLocation, userAvatar, userName, isLoggedIn, userAddress, profileData?.show_on_map, profileData?.show_location])

    const selectedStore = mode === 'produtos' || mode === 'servicos'
        ? stores.find(s => s.id === selectedItem?.store_id)
        : null

    const calcDistanceKm = (storeLocation: any): number | null => {
        const refPoint = referenceLocation
        if (!refPoint || !storeLocation) return null
        const coords = parseCoords(storeLocation)
        if (!coords) return null
        const [lon, lat] = coords
        const R = 6371
        const dLat = (lat - refPoint.lat) * Math.PI / 180
        const dLon = (lon - refPoint.lng) * Math.PI / 180
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(refPoint.lat * Math.PI / 180) * Math.cos(lat * Math.PI / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    }

    const formatDistance = (distance: number | null): string | null => {
        if (distance === null) return null
        return distance < 1 ? `${Math.round(distance * 1000)}m` : `${distance.toFixed(1)}km`
    }

    const distanceValue = selectedItem ? calcDistanceKm((mode === 'lojas' || mode === 'pessoas' || mode === 'motoristas' || mode === 'flash' ? selectedItem : selectedStore)?.location) : null
    const distanceFormatted = formatDistance(distanceValue)

    const toggleMapStyle = () => {
        setMapStyle(prev => prev === 'streets' ? 'satellite' : 'streets')
    }

    const selectedStoreNextAvailable = mode === 'lojas' && selectedItem?.business_hours
        ? getNextOpeningInfo(selectedItem.business_hours)
        : null

    const selectedStoreStatusText = mode === 'lojas' && selectedItem?.business_hours
        ? getStoreStatusText(selectedItem.business_hours)
        : null

    const selectedInstagramLink = storeDetails?.instagram
        ? (() => {
            const handle = storeDetails.instagram.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/$/, '')
            return handle ? `https://instagram.com/${handle}` : null
        })()
        : null

    const openStoreInMaps = () => {
        if (!selectedItem) return
        const coords = parseCoords(selectedItem.location)
        if (coords) {
            window.open(`https://www.google.com/maps/dir/?api=1&destination=${coords[1]},${coords[0]}`, '_blank')
        } else if (selectedItem.address) {
            window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedItem.address)}`, '_blank')
        }
    }

    // Seguir/deixar de seguir a loja aberta no card de detalhes do radar
    const handleToggleFollowSelectedStore = async () => {
        if (!userId || !selectedItem || !storeDetails) return
        const wasFollowing = storeDetails.isFollowing
        const followId = selectedItem.owner_id || selectedItem.id
        setStoreDetails((prev: any) => prev ? {
            ...prev,
            isFollowing: !wasFollowing,
            followersCount: prev.followersCount + (wasFollowing ? -1 : 1),
        } : prev)

        if (wasFollowing) {
            await supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', followId)
        } else {
            { const { error: fe } = await supabase.from('follows').insert({ follower_id: userId, following_id: followId }); if (!fe) notifyNewFollower(followId) }
        }
    }

    // ===== TABS DO HEADER = FILTROS DO RADAR (lojas/serviços/produtos) =====
    const selectMode = (m: Mode) => {
        if (m === 'motoristas' && !isLoggedIn) {
            toast.info('Entre na sua conta para ver os motoristas disponíveis perto de você.')
            return
        }
        setMode(m)
        setSelectedItem(null)
        setOverrideList(null)
    }
    // menu do filtro (mais/menos vistos, vendidos...) — o mesmo nas duas versões
    const rankMenuNode = showRankMenu ? (
<div className={`absolute left-0 ${('top-full mt-2')} w-64 max-h-[46vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-orange-200 z-40 py-1.5`}>
                                {RANK_GROUPS.filter(g => !g.storesOnly || mode === 'lojas').map(g => (
                                    <div key={g.id} className="px-3 py-1.5">
                                        <p className="text-[9px] font-black uppercase tracking-wider text-gray-400 mb-1">{g.title}</p>
                                        <div className="grid grid-cols-2 gap-1.5">
                                            {[g.desc, g.asc].map(opt => {
                                                const active = rankKey === opt.key
                                                return (
                                                    <button
                                                        key={opt.key}
                                                        onClick={() => { setRankKey(opt.key); setShowRankMenu(false) }}
                                                        className={`flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-bold border transition ${active
                                                            ? 'text-white border-transparent'
                                                            : 'text-gray-700 border-gray-200 hover:bg-orange-50'}`}
                                                        style={active ? { background: 'linear-gradient(135deg, #f97316, #dc2626)' } : undefined}
                                                    >
                                                        {active && <Check className="w-3 h-3" />}
                                                        {opt.key === 'outdoor_desc' ? outdoorLabel(mode) : opt.label}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
    ) : null

    const radarTabs: Tab[] = [
        { id: 'lojas', label: 'Lojas', icon: Store, onClick: () => selectMode('lojas'), isActive: mode === 'lojas' },
        { id: 'servicos', label: 'Serviços', icon: Briefcase, onClick: () => selectMode('servicos'), isActive: mode === 'servicos' },
        { id: 'produtos', label: 'Produtos', icon: ShoppingCart, onClick: () => selectMode('produtos'), isActive: mode === 'produtos' },
        { id: 'pessoas', label: 'Pessoas', icon: Users, onClick: () => selectMode('pessoas'), isActive: mode === 'pessoas' },
        { id: 'motoristas', label: 'Motoristas', icon: Car, onClick: () => selectMode('motoristas'), isActive: mode === 'motoristas' },
        { id: 'alugueis', label: 'Aluguel', icon: Home, onClick: () => selectMode('alugueis'), isActive: mode === 'alugueis' },
        { id: 'pedidos', label: 'Pedidos', icon: MessageCircle, onClick: () => selectMode('pedidos'), isActive: mode === 'pedidos' },
        { id: 'flash', label: 'Flash', icon: Zap, onClick: () => selectMode('flash'), isActive: mode === 'flash' },
    ]

    return (
        <div className={`fixed inset-x-0 bottom-0 top-[var(--shell-top,0px)] ${('radar-v3')}`} style={{ zIndex: 0 }}>
            <style>{`
                /* 3.0: a busca e os modos ficam no rodapé; os controles do mapa e a logo sobem acima deles */
                .radar-v3 .mapboxgl-ctrl-bottom-right,
                .radar-v3 .mapboxgl-ctrl-bottom-left {
                    margin-bottom: 136px !important;
                }
                /* o logo do Mapbox (obrigatório pelos termos) fica no alto à direita, colado ao topo, acima da fileira de imagens */
                .radar-v3 .mapboxgl-ctrl-top-right .mapboxgl-ctrl { margin: 4px 8px 0 0 !important; }
                .mapboxgl-ctrl-group button {
                    background: white !important;
                    border-radius: 12px !important;
                    margin: 4px !important;
                }
                .mapboxgl-ctrl-group {
                    border-radius: 16px !important;
                    overflow: hidden;
                    box-shadow: 0 4px 15px rgba(0,0,0,0.2) !important;
                }
                /* Os marcadores do mapa recebem z-index alto (até 999 no hover) pra
                   se empilharem entre si, mas isso é interno ao mapa: os controles
                   nativos do Mapbox (zoom/bússola) precisam ficar sempre acima de
                   qualquer marcador, mesmo em hover. */
                .mapboxgl-ctrl-top-left,
                .mapboxgl-ctrl-top-right,
                .mapboxgl-ctrl-bottom-left,
                .mapboxgl-ctrl-bottom-right {
                    z-index: 2000 !important;
                }
                /* Anel pulsante do logo no card de detalhes - mesmo efeito da
                   página da loja (Store.tsx), pra manter o cabeçalho consistente. */
                @keyframes radarPulseGlowOpen {
                    0%, 100% { box-shadow: 0 8px 24px rgba(16, 185, 129, 0.4), 0 0 0 6px rgba(16, 185, 129, 0.1); }
                    50% { box-shadow: 0 8px 24px rgba(16, 185, 129, 0.6), 0 0 0 12px rgba(16, 185, 129, 0); }
                }
                @keyframes radarPulseGlowClosed {
                    0%, 100% { box-shadow: 0 8px 24px rgba(239, 68, 68, 0.4), 0 0 0 6px rgba(239, 68, 68, 0.1); }
                    50% { box-shadow: 0 8px 24px rgba(239, 68, 68, 0.6), 0 0 0 12px rgba(239, 68, 68, 0); }
                }
                .animate-radar-pulse-glow-open {
                    animation: radarPulseGlowOpen 2s ease-in-out infinite;
                }
                .animate-radar-pulse-glow-closed {
                    animation: radarPulseGlowClosed 2s ease-in-out infinite;
                }
            `}</style>

            {/* O container do mapa isola seu próprio contexto de empilhamento
                (marcadores usam z-index de até 999 internamente pra se ordenar
                entre si) pra que esse z-index nunca vaze e apareça por cima do
                header, dos controles de zoom ou dos cards/diálogos da página -
                todos esses ficam de fora deste container, então continuam por
                cima independente do que acontece dentro do mapa. */}
            <div
                ref={mapContainerRef}
                className="absolute inset-0 w-full h-full"
                style={{ background: '#111', isolation: 'isolate' }}
            />

            {/* Varredura de satélite (abertura): linha de luz, rastro e ondas do avatar, por cima do mapa */}
            <div ref={scanOverlayRef} className="absolute inset-0 pointer-events-none" style={{ zIndex: 12 }} />

            {/* Sonar: só enquanto o mapa e a localização chegam; depois o mapa aparece com o avatar pulsando e a varredura começa */}
            <RadarSonar
                loading={!mapReady || loadingLocation}
                label={loadingLocation ? 'Buscando sua localização...' : 'Preparando o mapa...'}
                avatarUrl={userAvatar}
                name={userName}
            />

            {/* HEADER - mesmo componente do homepage, com os filtros do radar nas tabs
                e a localização salva (LocationPicker compartilhado) no lugar do cart.
                Em posição absoluta (não relativa ao fluxo normal) porque o Mapbox GL
                força position:relative no próprio container do mapa via JS, o que
                empurraria um Header "sticky" pra fora da tela se ele viesse depois
                dele no DOM. */}
            {((
                <div className="absolute bottom-[calc(12px+var(--staging-banner-h,0px))] inset-x-3 z-[60] pointer-events-none flex flex-col gap-2">
                    {/* Filtros de modo (lojas, serviços, produtos, pessoas), em cima da busca */}
                    <div className="flex items-center gap-2 pointer-events-auto">
                        <div className="flex-1 min-w-0 flex gap-2 overflow-x-auto scrollbar-hide -mx-3 px-3 pb-0.5" style={{ overflowAnchor: 'none' }}>
                            {radarTabs.map((t) => {
                                const Icon = t.icon
                                return (
                                    <button
                                        key={t.id}
                                        onClick={t.onClick}
                                        className="flex-shrink-0 h-9 pl-3 pr-3.5 rounded-full flex items-center gap-1.5 text-xs font-black whitespace-nowrap transition active:scale-95"
                                        style={t.isActive ? { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff', boxShadow: '0 2px 8px rgba(249,115,22,0.35)' } : { background: '#fffdf9', color: '#111827', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', border: '1px solid #f1e4d6' }}
                                    >
                                        <Icon size={14} /> {t.label}
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                    {/* Busca no rodapé: voltar, campo e o local salvo */}
                    <div className="flex items-center gap-1.5 p-1.5 rounded-[28px] pointer-events-auto" style={{ background: 'rgba(255,253,249,0.97)', border: '1px solid #f1e4d6', boxShadow: '0 6px 18px rgba(15,23,42,0.14)' }}>
                        <button onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))} aria-label="Voltar" className="flex-shrink-0 rounded-full flex items-center justify-center transition active:scale-95" style={{ width: 44, height: 44, background: '#fff', color: '#111827', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', border: '1px solid #e5e7eb' }}>
                            <ArrowLeft size={20} />
                        </button>
                        <div className="flex-1 min-w-0 flex items-center gap-2 px-4 rounded-full" style={{ height: 44 }}>
                            <Search size={17} className="flex-shrink-0 text-gray-400" />
                            <input
                                value={search}
                                onChange={(e) => { setSearch(e.target.value); setOverrideList(null) }}
                                placeholder={mode === 'lojas' ? 'Procurar lojas' : mode === 'servicos' ? 'Procurar serviços' : mode === 'pessoas' ? 'Procurar pessoas' : mode === 'motoristas' ? 'Procurar motoristas' : mode === 'flash' ? 'Procurar flashes' : 'Procurar produtos'}
                                className="flex-1 min-w-0 bg-transparent text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
                            />
                            {search && <button onClick={() => setSearch('')} aria-label="Limpar busca" className="text-gray-400"><X size={16} /></button>}
                        </div>
                        <button
                            onClick={() => setShowLocationDialog(true)}
                            disabled={isSavingLocation}
                            aria-label={userAddress ? `Meu local: ${userAddress}` : 'Definir meu local'}
                            title={userAddress || 'Definir meu local'}
                            className="relative flex-shrink-0 rounded-full flex items-center justify-center transition active:scale-95 disabled:opacity-50"
                            style={{ width: 44, height: 44, background: '#fff', color: '#f97316', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', border: '1px solid #e5e7eb' }}
                        >
                            <MapPin size={20} />
                            {!userAddress && <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-orange-500 border-2 border-white" />}
                        </button>
                    </div>

                </div>
            ))}

            {/* Location Picker - mesmo componente compartilhado do homepage.
                Disponível pra visitante também: o próprio LocationPicker manda
                pro /login se a pessoa não estiver autenticada. */}
            {showLocationDialog && (
                <LocationPicker
                    initialLocation={profileLocation ? {
                        lat: profileLocation.lat,
                        lng: profileLocation.lng,
                        address: userAddress || '',
                        addressNumber,
                        addressComplement,
                    } : null}
                    onSave={handleLocationSave}
                    onClose={() => setShowLocationDialog(false)}
                    onClear={profileLocation ? handleLocationClear : undefined}
                    askRadarVisibility
                    allowGuest
                />
            )}

            {/* Sem local definido: pergunta se acha sozinho ou se a pessoa digita (escondida enquanto o seletor de endereço está aberto) */}
            {locPromptOpen && !showLocationDialog && !profileLocation && (
                <RadarLocationPrompt
                    busy={locPromptBusy}
                    error={locPromptError}
                    onUseCurrent={handlePromptUseCurrent}
                    onType={() => { setLocPromptError(null); setShowLocationDialog(true) }}
                    onSkip={handlePromptSkip}
                />
            )}

            {/* Cluster Header */}
            {clusterItems && clusterLocation && (
                <div className={`absolute ${('top-[158px]')} left-1/2 -translate-x-1/2 w-[95%] max-w-2xl z-30`}>
                    <div className="bg-yellow-500 rounded-2xl px-4 py-3 shadow-lg flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Building2 className="w-5 h-5 text-white" />
                            <div>
                                <p className="text-xs font-bold text-white">{clusterLocation.name}</p>
                                <p className="text-[10px] text-white/80">{clusterItems.length} {mode === 'servicos' ? 'serviços' : mode === 'produtos' ? 'produtos' : mode === 'pessoas' ? 'pessoas' : mode === 'motoristas' ? 'motoristas' : mode === 'flash' ? 'flashes' : 'lojas'} no mesmo lugar</p>
                            </div>
                        </div>
                        <button
                            onClick={() => {
                                setClusterItems(null)
                                setClusterLocation(null)
                                setOverrideList(null)
                            }}
                            className="p-1.5 bg-white/20 rounded-xl hover:bg-white/30 transition-colors"
                        >
                            <XCircle className="w-5 h-5 text-white" />
                        </button>
                    </div>
                    <div className="mt-2 bg-white rounded-2xl shadow-xl overflow-hidden max-h-80 overflow-y-auto">
                        {/* do mais bem colocado ao menos (a mesma ordem da lista do alto), com a coroa/número de cada um */}
                        {[...clusterItems].sort((a, b) => filtered.findIndex((x) => x.id === a.id) - filtered.findIndex((x) => x.id === b.id)).map((item, idx) => {
                            const pos = mode === 'motoristas' || mode === 'flash' ? -1 : filtered.findIndex((x) => x.id === item.id)
                            const crown = pos >= 0 && pos < 3 ? pos + 1 : 0
                            return (
                            <button
                                key={idx}
                                onClick={() => {
                                    if (item.isFlash) { router.push(`/flash?de=${item.id}`); return }
                                    setSelectedItem(item)
                                    setClusterItems(null)
                                    setClusterLocation(null)
                                    let loc = null
                                    if (mode === 'lojas' || mode === 'pessoas' || mode === 'motoristas' || mode === 'flash') {
                                        loc = item.location
                                    } else {
                                        const store = stores.find(s => s.id === item.store_id)
                                        loc = store?.location
                                    }
                                    const coords = parseCoords(loc)
                                    if (coords && mapRef.current) {
                                        mapRef.current.flyTo({ center: coords, zoom: 18, duration: 1000 })
                                    }
                                }}
                                className="w-full p-3 flex items-center gap-3 border-b border-gray-100 hover:bg-orange-50 transition-all"
                            >
                                <div className="relative flex-shrink-0">
                                {crown > 0 && <span className="absolute left-1/2 -translate-x-1/2 -top-3.5 z-10 leading-none"><CrownBadge rank={crown} size={20} /></span>}
                                {pos >= 3 && <span className="absolute -right-1.5 -top-1.5 z-10 min-w-[18px] h-[16px] px-1 rounded-full text-[9px] font-black text-white flex items-center justify-center" style={{ background: '#1f2937', boxShadow: '0 0 0 1.5px #fff' }}>{pos + 1}º</span>}
                                <div className={`w-10 h-10 ${item.isPerson || item.isDriver ? 'rounded-full' : 'rounded-xl'} overflow-hidden bg-gray-100 flex-shrink-0`} style={crown ? { boxShadow: `0 0 0 2.5px ${RANK_COLORS[crown].fill}` } : undefined}>
                                    {(item.logo_url || item.image_url) ? (
                                        <img src={item.logo_url || item.image_url} className="w-full h-full object-cover" alt="" />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center text-lg font-bold text-gray-400">
                                            {item.name?.charAt(0)}
                                        </div>
                                    )}
                                </div>
                                </div>
                                <div className="flex-1 text-left">
                                    <p className="text-sm font-semibold text-gray-900">{item.name}</p>
                                    <p className="text-xs text-gray-500">
                                        {pos >= 0 ? `${pos + 1}º no ${rankLabel(rankKey, mode).toLowerCase()}` : ''}{mode === 'lojas' ? `${pos >= 0 ? ' · ' : ''}${item.is_open ? 'Aberto' : 'Fechado'}` : ''}
                                    </p>
                                </div>
                                <ChevronRight className="w-4 h-4 text-gray-400" />
                            </button>
                            )
                        })}
                    </div>
                </div>
            )}

            {/* Horizontal List — do mais visto ao menos visto (esquerda → direita) */}
            {filtered.length > 0 && !clusterItems && !selectedItem && (
                <div className={`absolute ${('top-[6px] z-[55]')} left-1/2 -translate-x-1/2 w-[95%] max-w-2xl transition-opacity duration-700`} style={{ ...(({})), opacity: introDone ? 1 : 0, pointerEvents: introDone ? 'auto' : 'none' }}>
                    {/* 23/11/2026 (decisão do dono): um painel só, com respiro — em cima o filtro (à esquerda) e quantos são; embaixo a fileira,
                        cada item com o NÚMERO da colocação (em qualquer filtro: mais vistos, mais vendidos...), sem os pontos */}
                    <div className="px-1 pt-1">
                    <div className="flex gap-3.5 overflow-x-auto pt-6 pb-4 px-1 scrollbar-hide snap-x items-end">
                        {filtered.map((item, idx) => {
                            const rank = idx < 3 && mode !== 'motoristas' && mode !== 'flash' ? idx + 1 : 0
                            const size = rank ? 62 : 52
                            const img = item.logo_url || item.image_url
                            return (
                                <button
                                    key={item.id}
                                    onClick={() => {
                                        if (item.isFlash) { router.push(`/flash?de=${item.id}`); return }
                                        setSelectedItem(item)
                                        let loc = null
                                        if (mode === 'lojas' || mode === 'pessoas' || mode === 'motoristas' || mode === 'flash') loc = item.location
                                        else {
                                            const store = stores.find(s => s.id === item.store_id)
                                            loc = store?.location
                                        }
                                        const coords = parseCoords(loc)
                                        if (coords && mapRef.current) {
                                            mapRef.current.flyTo({ center: coords, zoom: 16, duration: 1000 })
                                        }
                                    }}
                                    className={`snap-center flex-shrink-0 relative transition-all duration-300 ${selectedItem?.id === item.id
                                        ? 'ring-4 ring-orange-500 scale-110 shadow-xl'
                                        : 'opacity-95 hover:scale-105'
                                        }`}
                                    style={{ width: `${size}px`, height: `${size}px` }}
                                >
                                    {rank > 0 && (
                                        <span className="absolute left-1/2 -translate-x-1/2 z-10" style={{ top: -22 }}>
                                            <CrownBadge rank={rank} size={30} />
                                        </span>
                                    )}
                                    {/* colocação no canto de cima (do 4º em diante: o 1º, 2º e 3º já têm o número na coroa) */}
                                    {mode !== 'motoristas' && mode !== 'flash' && !rank && (
                                        <span className="absolute z-10 -right-1.5 -top-1.5 min-w-[20px] h-[18px] rounded-full px-1 flex items-center justify-center text-[10px] font-black whitespace-nowrap leading-none" style={{ background: '#1f2937', color: '#fff', boxShadow: '0 0 0 2px #fff' }}>
                                            {idx + 1}º
                                        </span>
                                    )}
                                    {((() => {
                                        const c = resolveItemCoords(item, mode, stores)
                                        const km = c && referenceLocation ? haversineKm([referenceLocation.lng, referenceLocation.lat], c) : null
                                        const label = formatDistance(km)
                                        return label ? (
                                            <span className="absolute z-10 left-1/2 -translate-x-1/2 -bottom-2.5 rounded-full px-1.5 py-px text-[9px] font-black text-white leading-tight whitespace-nowrap" style={{ background: 'rgba(0,0,0,0.78)', boxShadow: '0 0 0 1.5px #fff' }}>{label}</span>
                                        ) : null
                                    })())}
                                    <div
                                        className={`w-full h-full ${item.isPerson || item.isDriver ? 'rounded-full' : 'rounded-2xl'} overflow-hidden shadow-md bg-white ${rank ? '' : `border-2 ${mode === 'lojas'
                                            ? (item.is_open ? 'border-green-500' : 'border-red-500')
                                            : 'border-orange-200'}`}`}
                                        style={rank ? { border: `3px solid ${RANK_COLORS[rank].fill}`, boxShadow: `0 0 0 3px ${RANK_COLORS[rank].fill}55, 0 6px 16px rgba(0,0,0,0.35)` } : undefined}
                                    >
                                        <div className="relative w-full h-full flex items-center justify-center text-sm font-black italic bg-gradient-to-br from-orange-100 to-red-100 text-orange-500">
                                            {(item.name || '?').replace('@', '').charAt(0).toUpperCase()}
                                            {img && <img src={img} className="absolute inset-0 w-full h-full object-cover" alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />}
                                        </div>
                                    </div>
                                </button>
                            )
                        })}
                    </div>
                    <div className="flex items-center justify-between gap-2 relative -mt-1">
                        {mode !== 'motoristas' && mode !== 'flash' ? (
                            <button
                                onClick={() => setShowRankMenu(v => !v)}
                                className="flex items-center gap-1.5 rounded-full pl-2.5 pr-2 h-8 text-[11.5px] font-black text-gray-800 bg-white border border-gray-200" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}
                                aria-expanded={showRankMenu}
                            >
                                <Flame className="w-3.5 h-3.5 text-orange-500" />
                                {rankLabel(rankKey, mode)}
                                <ChevronDown className={`w-3.5 h-3.5 text-orange-500 transition-transform ${showRankMenu ? 'rotate-180' : ''}`} />
                            </button>
                        ) : <span className="text-[11.5px] font-black text-gray-800 px-3 h-8 rounded-full bg-white border border-gray-200 inline-flex items-center" style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}>{mode === 'motoristas' ? 'Do mais perto ao mais longe' : 'Os mais recentes'}</span>}
                        {rankMenuNode}
                    </div>

                    </div>
                </div>
            )}

            {/* Selected Item Card */}
            {selectedItem && !clusterItems && (
                <div className={`absolute ${('bottom-[136px]')} left-1/2 -translate-x-1/2 w-[92%] max-w-sm z-30 animate-in slide-in-from-bottom-5 duration-500`}>
                    <div className="bg-white rounded-2xl shadow-2xl overflow-hidden border-2 border-orange-200 flex flex-col max-h-[72vh]">
                        <button onClick={() => setSelectedItem(null)} className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-orange-100 hover:bg-orange-500 hover:text-white transition-all z-10 shadow-md">
                            <X className="w-4 h-4" />
                        </button>
                        <div className="overflow-y-auto">
                            <div className="p-4">
                                {/* Cabeçalho no mesmo estilo da página da loja (Store.tsx): logo
                                    com anel pulsante aberto/fechado + status com ícone de relógio. */}
                                <div className="flex items-center gap-4">
                                    <div className="flex-shrink-0">
                                        <div
                                            className={`w-20 h-20 ${mode === 'pessoas' || mode === 'motoristas' ? 'rounded-full' : 'rounded-2xl'} p-[4px] ${mode === 'lojas' ? (selectedItem.is_open ? 'animate-radar-pulse-glow-open' : 'animate-radar-pulse-glow-closed') : ''}`}
                                            style={{
                                                background: mode === 'lojas'
                                                    ? (selectedItem.is_open
                                                        ? 'linear-gradient(135deg, #10b981, #059669, #34d399)'
                                                        : 'linear-gradient(135deg, #ef4444, #dc2626, #f87171)')
                                                    : 'linear-gradient(135deg, #f97316, #dc2626)',
                                            }}
                                        >
                                            <div className={`relative w-full h-full ${mode === 'pessoas' || mode === 'motoristas' ? 'rounded-full' : 'rounded-2xl'} overflow-hidden bg-gradient-to-br from-orange-100 to-red-100 flex items-center justify-center`}>
                                                <span className="text-2xl font-black italic text-orange-400">{(selectedItem.name || '?').replace('@', '').charAt(0).toUpperCase()}</span>
                                                {(selectedItem.logo_url || selectedItem.image_url) && (
                                                    <img src={selectedItem.logo_url || selectedItem.image_url} className="absolute inset-0 w-full h-full object-cover" alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex-1 min-w-0 space-y-1">
                                        <h3 className="text-lg font-black text-gray-900 truncate">{selectedItem.name}</h3>
                                        {mode === 'pessoas' && (
                                            <p className="text-xs font-bold text-orange-500 truncate">
                                                @{selectedItem.profileSlug}
                                                {selectedItem.points > 0 && <span className="text-gray-500"> · ⭐ {selectedItem.points} pts</span>}
                                                {selectedItem.is_live && <span className="text-green-600"> · em tempo real</span>}
                                            </p>
                                        )}
                                        {mode === 'motoristas' && (
                                            <>
                                                <p className="text-xs font-bold text-orange-500 truncate">
                                                    {selectedItem.model}{selectedItem.color ? ` · ${selectedItem.color}` : ''}
                                                </p>
                                                <p className="text-[11px] font-bold text-gray-600 truncate flex items-center gap-1">
                                                    {selectedItem.ratingCount > 0
                                                        ? <><Star size={11} className="fill-yellow-500 text-yellow-500 flex-shrink-0" /> {Number(selectedItem.rating).toFixed(1).replace('.', ',')} ({selectedItem.ratingCount})</>
                                                        : 'Novo no iUser'}
                                                    <span className="text-gray-400">·</span> {selectedItem.rides} {selectedItem.rides === 1 ? 'corrida' : 'corridas'}
                                                </p>
                                            </>
                                        )}
                                        {mode === 'lojas' && selectedStoreStatusText && (
                                            <span className={`flex items-center gap-1 font-bold text-xs w-fit ${selectedItem.is_open ? 'text-green-600' : 'text-red-600'}`}>
                                                <Clock className="w-3.5 h-3.5" />
                                                <span className="truncate max-w-[160px]">{selectedStoreStatusText}</span>
                                            </span>
                                        )}
                                        <div className="flex items-center gap-2 flex-wrap">
                                            {distanceFormatted && (
                                                <span className="text-[10px] font-black uppercase text-gray-500 flex items-center gap-1">
                                                    <MapPin className="w-3 h-3 text-orange-500" />
                                                    {distanceFormatted}
                                                </span>
                                            )}
                                            {mode === 'lojas' && selectedItem.ratings_avg > 0 && (
                                                <div className="flex items-center gap-1 font-black text-[10px] text-yellow-500">
                                                    <Star size={10} className="fill-yellow-500" />
                                                    {selectedItem.ratings_avg.toFixed(1)}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                {/* Descrição, cards de contato e status - mesmo estilo/conteúdo
                                    da página da loja (Store.tsx), só que compacto pro dialog. */}
                                {mode === 'lojas' && selectedItem.description && (
                                    <p className="mt-2 text-xs text-gray-600 leading-relaxed">
                                        {expandedSelectedDesc || selectedItem.description.length <= SELECTED_DESC_LIMIT
                                            ? selectedItem.description
                                            : `${selectedItem.description.slice(0, SELECTED_DESC_LIMIT)}...`}
                                        {selectedItem.description.length > SELECTED_DESC_LIMIT && (
                                            <button
                                                onClick={() => setExpandedSelectedDesc(!expandedSelectedDesc)}
                                                className="ml-1 font-bold text-[10px] uppercase text-orange-500 hover:underline"
                                            >
                                                {expandedSelectedDesc ? 'ver menos' : 'ver mais'}
                                            </button>
                                        )}
                                    </p>
                                )}

                                {mode === 'lojas' && (
                                    <div className="mt-3 space-y-2">
                                        {(selectedItem.address || parseCoords(selectedItem.location)) && (
                                            <button
                                                onClick={openStoreInMaps}
                                                className="w-full flex items-center gap-3 p-2.5 rounded-xl text-left bg-gray-50 hover:bg-gray-100 transition-colors"
                                            >
                                                <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 bg-gradient-to-r from-orange-500 to-red-500 text-white">
                                                    <MapPin size={16} />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold text-gray-900">Localização</p>
                                                    {selectedItem.address && (
                                                        <p className="text-[10px] mt-0.5 truncate text-gray-500">{selectedItem.address}</p>
                                                    )}
                                                </div>
                                            </button>
                                        )}

                                        {selectedItem.allow_scheduling && (
                                            <div className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-gray-50">
                                                <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 bg-gradient-to-r from-orange-500 to-red-500 text-white">
                                                    <Calendar size={16} />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold text-gray-900">Agendar Atendimento</p>
                                                    <p className="text-[10px] mt-0.5 text-gray-500">
                                                        {selectedStoreNextAvailable
                                                            ? `Próximo horário disponível: ${selectedStoreNextAvailable.dayLabel} ${selectedStoreNextAvailable.time}`
                                                            : 'Ver horários disponíveis'}
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {storeDetails?.whatsapp && (
                                            <a
                                                href={`https://wa.me/${storeDetails.whatsapp.replace(/\D/g, '')}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={(e) => e.stopPropagation()}
                                                className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-gray-50 hover:bg-gray-100 transition-colors"
                                            >
                                                <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#25D366', color: '#fff' }}>
                                                    <MessageCircle size={16} />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold text-gray-900">WhatsApp</p>
                                                    <p className="text-[10px] mt-0.5 text-gray-500">{storeDetails.whatsapp}</p>
                                                </div>
                                            </a>
                                        )}

                                        {selectedInstagramLink && (
                                            <a
                                                href={selectedInstagramLink}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={(e) => e.stopPropagation()}
                                                className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-gray-50 hover:bg-gray-100 transition-colors"
                                            >
                                                <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'linear-gradient(135deg, #f09433, #dc2743, #bc1888)', color: '#fff' }}>
                                                    <Camera size={16} />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold text-gray-900">Instagram</p>
                                                    <p className="text-[10px] mt-0.5 text-gray-500">{storeDetails.instagram}</p>
                                                </div>
                                            </a>
                                        )}
                                    </div>
                                )}

                                {mode === 'lojas' && (
                                    <div className="flex flex-wrap items-center gap-2 mt-3">
                                        <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] bg-gray-100 text-gray-500">
                                            <Eye size={12} />
                                            <span className="font-bold text-gray-900">{selectedItem.view_count ?? 0}</span>
                                            visitantes
                                        </span>
                                        <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] bg-gray-100 text-gray-500">
                                            <Users size={12} />
                                            <span className="font-bold text-gray-900">{loadingStoreDetails ? '···' : storeDetails?.followersCount ?? 0}</span>
                                            seguidores
                                        </span>
                                        {userId && userId !== selectedItem.owner_id && (
                                            <button
                                                onClick={handleToggleFollowSelectedStore}
                                                className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold transition-all ${storeDetails?.isFollowing ? 'border-2 border-orange-500 text-orange-500 bg-transparent' : 'text-white bg-gradient-to-r from-orange-500 to-red-500'}`}
                                            >
                                                {storeDetails?.isFollowing ? <UserCheck size={12} /> : <UserPlus size={12} />}
                                                {storeDetails?.isFollowing ? 'Seguindo' : 'Seguir'}
                                            </button>
                                        )}
                                    </div>
                                )}

                                {mode === 'lojas' && !selectedItem.is_open && (
                                    <div className="mt-3 rounded-xl p-3 text-center bg-red-50 border border-dashed border-red-400">
                                        <AlertCircle size={16} className="mx-auto mb-1 text-red-500" />
                                        <p className="text-xs font-bold text-red-500">Loja fechada no momento</p>
                                        {storeDetails?.topProducts?.length > 0 ? (
                                            <p className="text-[10px] mt-0.5 text-gray-500">Clique em um produto para ver mais detalhes</p>
                                        ) : (
                                            <p className="text-[10px] mt-0.5 text-gray-500">Essa loja ainda não possui produtos</p>
                                        )}
                                        {selectedStoreNextAvailable && (
                                            <p className="text-[10px] font-bold mt-1 text-orange-500">
                                                Abre {selectedStoreNextAvailable.dayLabel} às {selectedStoreNextAvailable.time}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Serviços, produtos e pessoas: card completo, no nível do card da loja */}
                            {mode === 'motoristas' && (
                                <RadarDriverDetails item={selectedItem} go={(path) => router.push(path)} />
                            )}
                            {mode !== 'lojas' && mode !== 'motoristas' && mode !== 'flash' && mode !== 'alugueis' && mode !== 'pedidos' && (
                                <RadarItemDetails
                                    mode={mode}
                                    item={selectedItem}
                                    stores={stores}
                                    userId={userId}
                                    go={(path) => router.push(path)}
                                />
                            )}

                            {/* Produtos mais vistos */}
                            {mode === 'lojas' && storeDetails?.topProducts?.length > 0 && (
                                <div className="px-4 pb-3">
                                    <p className="text-[9px] font-black uppercase tracking-wider text-gray-400 mb-2 flex items-center gap-1">
                                        <Eye className="w-3 h-3" /> Mais vistos
                                    </p>
                                    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                                        {storeDetails.topProducts.map((product: any) => (
                                            <button
                                                key={product.id}
                                                onClick={() => router.push(`/${selectedItem.storeSlug}/${product.slug || product.id}`)}
                                                className="flex-shrink-0 w-24 text-left rounded-xl overflow-hidden border border-gray-200 hover:border-orange-300 transition-colors"
                                            >
                                                <div className="w-full h-16 bg-gray-100">
                                                    {product.image_url ? (
                                                        <img src={product.image_url} className="w-full h-full object-cover" alt="" />
                                                    ) : (
                                                        <div className="w-full h-full flex items-center justify-center text-gray-300">
                                                            <ShoppingCart className="w-5 h-5" />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="p-1.5">
                                                    <p className="text-[9px] font-bold text-gray-800 line-clamp-1">{product.name}</p>
                                                    <p className="text-[9px] font-black text-orange-600">R$ {(product.price || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Comentários recentes */}
                            {mode === 'lojas' && storeDetails?.reviews?.length > 0 && (
                                <div className="px-4 pb-4">
                                    <p className="text-[9px] font-black uppercase tracking-wider text-gray-400 mb-2">Comentários</p>
                                    <div className="space-y-2">
                                        {storeDetails.reviews.map((review: any) => (
                                            <div key={review.id} className="bg-gray-50 rounded-xl p-2.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-[10px] font-bold text-gray-700 truncate">
                                                        {review.is_anonymous ? 'Anônimo' : review.profiles?.name || 'Usuário'}
                                                    </span>
                                                    <div className="flex items-center gap-0.5 flex-shrink-0">
                                                        <Star size={9} className="fill-yellow-500 text-yellow-500" />
                                                        <span className="text-[9px] font-black text-yellow-600">{review.rating}</span>
                                                    </div>
                                                </div>
                                                <p className="text-[10px] text-gray-600 mt-0.5 line-clamp-2">"{review.comment}"</p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                        {/* Botão redondo (pill), mesmo estilo usado no resto do iUser
                            (ex: "Fechar" do modal de produto em Store.tsx) em vez da
                            barra reta que ocupava a borda inteira do card. */}
                        <div className="p-4 pt-0 flex-shrink-0">
                            <button
                                onClick={() => {
                                    if (mode === 'motoristas') router.push(`/pedir-motorista?motorista=${selectedItem.id}`)
                                    else if (mode === 'pessoas') router.push(`/${selectedItem.profileSlug}`)
                                    else if (mode === 'lojas') router.push(`/${selectedItem.storeSlug}`)
                                    else {
                                        // serviço/produto: da loja, ou do perfil de quem publicou (serviço de perfil não tem loja)
                                        const store = stores.find(s => s.id === selectedItem.store_id)
                                        const ownerSlug = store?.storeSlug || (selectedItem.owner_id ? slugById[selectedItem.owner_id] : null)
                                        if (ownerSlug) router.push(`/${ownerSlug}/${selectedItem.slug || selectedItem.id}`)
                                    }
                                }}
                                className="w-full py-3.5 rounded-full bg-gradient-to-r from-orange-500 to-red-500 text-white font-black uppercase text-xs tracking-wider shadow-lg transition-all hover:shadow-xl hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-1.5"
                            >
                                {mode === 'motoristas' ? 'Chamar para corrida' : mode === 'pessoas' ? 'Ver perfil' : mode === 'lojas' ? 'Visitar Loja' : mode === 'servicos' ? 'Ver serviço' : 'Ver produto'}
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Quantos há no mapa ("12 lojas"): no canto de baixo à esquerda (celular e computador); o logo do Mapbox foi para o alto à
                direita. A altura acompanha a margem dos controles do mapa (136 px). */}

            {/* Map Style Toggle - mesmo visual dos controles nativos do Mapbox
                (grupo branco arredondado com sombra), posicionado logo acima
                deles pra parecer um botão a mais do mesmo conjunto. */}
            {mapReady && (
                <div className="absolute z-30" style={{ bottom: ('267px'), right: '10px' }}>
                    <div className="bg-white rounded-2xl shadow-[0_4px_15px_rgba(0,0,0,0.2)] overflow-hidden">
                        <button
                            onClick={toggleMapStyle}
                            className="flex items-center justify-center hover:bg-gray-50 active:bg-gray-100 transition-colors"
                            style={{ width: 32, height: 32, margin: 4 }}
                            title={mapStyle === 'streets' ? 'Ver satélite' : 'Ver mapa'}
                            aria-label={mapStyle === 'streets' ? 'Ver satélite' : 'Ver mapa'}
                        >
                            <Layers className="w-4 h-4 text-gray-700" />
                        </button>
                    </div>
                </div>
            )}

        </div>
    )
}