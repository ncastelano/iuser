'use client'
// "Pedir motorista" da home (/homepage/pedir-motorista), na v4: o mapa em cima (partida, chegada, rota e motoristas por perto)
// e UMA pergunta por vez embaixo. Preço FECHADO: a pessoa escolhe o carro (cada um com o seu valor), só ele é chamado e tem 1 minuto
// para aceitar. Pedido, distância e valor nascem no servidor (/api/rides/direct-*); regras puras em modules/direct-ride (npm run test:direct-ride).
import React, { useCallback, useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
// sem o CSS do Mapbox os marcadores (motoristas, rota) não se posicionam sobre o mapa
import 'mapbox-gl/dist/mapbox-gl.css'
import { iconeImagemHtml } from '@/lib/vehicleMarkerIcon'
import { rumoEntre, transformDoIcone } from '@/lib/radarDrivers'
import { ChevronLeft, Clock, MapPin, X, Pencil, MessageCircle, Share2 } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import { notifyRideStatus } from '@/lib/notifyRideStatus'
import { MIN_TRIP_KM, proximaEtapa, type Etapa } from '@/modules/direct-ride'
import ImageZoomDialog from '@/components/ImageZoomDialog'
import AvaliacoesMotoristaV4 from '@/v4/AvaliacoesMotoristaV4'
import RideDriverPix from '@/components/ride/RideDriverPix'
import RideChat from '@/components/RideChat'
import { PASSENGER_CHAT_QUICK_REPLIES } from '@/lib/rideChatQuickReplies'
import { RideWaitBox } from '@/components/ride/RideWaitBox'
import { notifyRideChanged, RIDE_CHANGED_EVENT } from '@/lib/rideEvents'
import { handleShareLink } from '@/lib/share'
import { passengerCounter, NegotiationError } from '@/modules/negotiation'
import { candidatosDaCorrida, useEstadoPedidosV4, degradeDaCor, type Candidato } from '@/v4/pedidosVivosV4'
import { ListaCarros, ChamadaDireta, JanelaV4, carLabel, carPhotoUrl, type CarOffer } from './CarrosDiretosV4'
import CorridaConcluidaV4 from '@/v4/CorridaConcluidaV4'
import { addMapboxCredits } from '@/lib/mapCredits'
import { useActiveDriversLayer } from '@/lib/useActiveDriversLayer'
import { fetchPlaceSuggestions, newSearchSession, retrievePlace, type PlaceSuggestion } from '@/lib/placeSearch'
import { useThemeV4 } from '@/lib/useThemeV4'
import { useRouter } from '@/v4/useRouterV4'

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN
const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const CENTRO_PADRAO: [number, number] = [-63.9040, -8.7619] // Porto Velho

type Veiculo = 'carro' | 'moto' | 'bicicleta' | 'qualquer'
type Pagamento = 'pix' | 'dinheiro' | 'cartao'
interface Lugar { address: string; lng: number | null; lat: number | null }

const TITULO: Record<Etapa, string> = {
    partida: 'De onde você sai?',
    chegada: 'Para onde vai?',
    veiculo: 'Preferência de veículo?',
    pagamento: 'Como você paga?',
    recado: 'Algum recado para o motorista?',
}
const VEICULOS: { id: Veiculo; label: string; kind: 'carro' | 'moto' | 'bicicleta' | null }[] = [
    { id: 'carro', label: 'Carro', kind: 'carro' },
    { id: 'moto', label: 'Moto', kind: 'moto' },
    { id: 'bicicleta', label: 'Bicicleta', kind: 'bicicleta' },
    { id: 'qualquer', label: 'Tanto faz', kind: null },
]
const PAGAMENTOS: { id: Pagamento; label: string }[] = [
    { id: 'pix', label: 'Pix' },
    { id: 'dinheiro', label: 'Dinheiro' },
    { id: 'cartao', label: 'Cartão' },
]
// cores sólidas: o cartão de onde vai/para onde vai, o ponto no mapa e os ícones de veículo e pagamento
const COR_PARTIDA = '#22c55e'
const COR_CHEGADA = '#f87171'
// cor do motorista e do trajeto dele (o card fica nessa cor depois que o motorista aceita)
const COR_MOTORISTA = '#2563eb'
// cor de cada tipo de veículo (marcador no mapa, rota e card depois que o motorista aceita)
const COR_POR_TIPO: Record<string, string> = { carro: '#f97316', moto: '#2563eb', bicicleta: '#16a34a' }
const corDoTipo = (tipo: string | null | undefined) => COR_POR_TIPO[tipo ?? 'carro'] ?? COR_POR_TIPO.carro
// etapas da corrida depois que o motorista aceita
const COR_A_CAMINHO = '#2563eb'   // azul: o motorista saiu para buscar
const COR_NO_LOCAL = '#7c3aed'    // roxo: chegou no local de partida
const COR_DESTINO = '#06b6d4'     // ciano: chegou no local de chegada
const COR_EM_VIAGEM = '#eab308'    // âmbar com texto preto: a corrida está rolando (cor própria, diferente de chegou)
const COR_PENDENTE = '#bef264'    // lima com texto preto: buscando ou escolhendo o carro (como o atalho Pedir motorista)
const COR_ACEITA = '#db2777'      // rosa: motorista aceito (cor única, para não confundir com os ícones laranja)

// bandeira xadrez: haste preta com base na ponta de baixo; o fundo é transparente
function BandeiraChegada() {
    const linhas = 3
    const colunas = 4
    const x0 = 7, y0 = 3, larg = 30, alt = 22
    const cw = larg / colunas
    const ch = alt / linhas
    const quadrados: JSX.Element[] = []
    for (let r = 0; r < linhas; r++) for (let c = 0; c < colunas; c++) {
        if ((r + c) % 2 === 0) quadrados.push(<rect key={`${r}-${c}`} x={x0 + c * cw} y={y0 + r * ch} width={cw} height={ch} fill="#000000" />)
    }
    return (
        <svg viewBox="0 0 40 44" width="100%" height="100%" aria-hidden="true">
            <defs>
                <clipPath id="tecido-bandeira">
                    <path d="M7 3 Q18 0 37 4 L37 25 Q18 22 7 26 Z" />
                </clipPath>
            </defs>
            <rect x="0" y="40" width="12" height="4" rx="2" fill="#000000" />
            <rect x="3" y="2" width="4" height="39" rx="2" fill="#000000" />
            <path d="M7 3 Q18 0 37 4 L37 25 Q18 22 7 26 Z" fill="#ffffff" />
            <g clipPath="url(#tecido-bandeira)">{quadrados}</g>
            <path d="M7 3 Q18 0 37 4 L37 25 Q18 22 7 26 Z" fill="none" stroke="#000000" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
    )
}
// a corrida pedida: uma lista de colunas só, para toda leitura saber se ela é de preço fechado
const CAMPOS = 'id, ride_type, origin_address, destination_address, origin_lat, origin_lng, destination_lat, destination_lng, status, cancelled_by, driver_en_route, driver_arrived_at, ride_started_at, driver_id, share_token, direct_state, direct_price, direct_set_at, direct_reason, direct_auto_max, direct_auto_at, preferred_driver_id, vehicle_type, payment_method, agreed_price'
type Ativa = {
    id: string; ride_type?: string | null; origin_address: string; destination_address: string; status: string; cancelled_by?: string | null
    driver_en_route?: boolean; driver_arrived_at?: string | null; ride_started_at?: string | null; driver_id?: string | null; share_token?: string | null
    origin_lat?: number | null; origin_lng?: number | null; destination_lat?: number | null; destination_lng?: number | null
    direct_state?: string | null; direct_price?: number | null; direct_set_at?: string | null; direct_reason?: string | null; direct_auto_max?: number | null; direct_auto_at?: string | null; preferred_driver_id?: string | null
    vehicle_type?: string | null; payment_method?: string | null; agreed_price?: number | null
    direct_car?: { driverId: string; label: string } | null
}
// as respostas guardadas só enquanto a pessoa vai entrar na conta e volta
const RASCUNHO = 'iuser_v4_pedir_motorista'
const temPonto = (l: Lugar | null): l is Lugar & { lat: number; lng: number } => l?.lat != null && l?.lng != null
const reais = (n: number) => `R$ ${Number(n).toFixed(2).replace('.', ',')}`
const NOME_PAGAMENTO: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' }

// distância, tempo e o desenho da rota pela rua (Mapbox Directions); sem resposta = null
// nome do ponto tocado no mapa (rua, bairro); sem resposta, fica "Ponto no mapa"
// posição de um endereço digitado (Geocoding), perto de Porto Velho; usada quando a busca não devolve a coordenada
async function geocodificar(texto: string): Promise<{ lat: number; lng: number } | null> {
    if (!TOKEN || !texto.trim()) return null
    // posição de um endereço digitado
    const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(texto)}.json?access_token=${TOKEN}&country=br&proximity=-63.9,-8.76&language=pt&limit=1`)
    if (!r.ok) return null
    const c = (await r.json()).features?.[0]?.center as [number, number] | undefined
    return c ? { lng: c[0], lat: c[1] } : null
}

async function enderecoDoPonto(lng: number, lat: number): Promise<string> {
    if (!TOKEN) return 'Ponto no mapa'
    try {
        const res = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${TOKEN}&language=pt&types=address,poi,place&limit=1`)
        const j = await res.json()
        return (j.features?.[0]?.place_name as string | undefined) ?? 'Ponto no mapa'
    } catch {
        return 'Ponto no mapa'
    }
}

// distância em metros entre dois pontos (linha reta)
function distanciaMetros(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const R = 6371000
    const dLat = ((b.lat - a.lat) * Math.PI) / 180
    const dLng = ((b.lng - a.lng) * Math.PI) / 180
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
    return 2 * R * Math.asin(Math.sqrt(h))
}

async function rota(a: Lugar, b: Lugar): Promise<{ distanceKm: number; durationMin: number; geojson: GeoJSON.LineString } | null> {
    if (!TOKEN || a.lng == null || a.lat == null || b.lng == null || b.lat == null) return null
    try {
        const r = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${a.lng},${a.lat};${b.lng},${b.lat}?geometries=geojson&overview=full&access_token=${TOKEN}`)
        const route = (await r.json()).routes?.[0]
        return route ? { distanceKm: route.distance / 1000, durationMin: route.duration / 60, geojson: route.geometry } : null
    } catch { return null }
}

export default function PedirMotoristaV4() {
    const router = useRouter()
    const { colors } = useThemeV4()
    const escuro = colors.textPrimary === '#ffffff'
    const cor = escuro
        ? { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c', fundo: '#0b0d10' }
        : { texto: '#000000', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7', fundo: '#ffffff' }
    // a pergunta é um preto mais claro, para o texto digitado e o campo (preto e com borda forte) chamarem mais atenção
    const pergunta = escuro ? '#ffffff' : '#3f3f46'
    const bordaCampo = escuro ? cor.borda : '#000000'
    const { userId, loading: carregandoConta } = useProfile()
    // a corrida que chegou ao destino (e ainda não foi fechada): o cartão fica até a pessoa tocar em fechar
    const { concluida: corridaConcluida } = useEstadoPedidosV4()

    const folhaRef = useRef<HTMLDivElement>(null)
    const trajetoRef = useRef<[number, number][] | null>(null)
    const [partida, setPartida] = useState<Lugar | null>(null)
    const [chegada, setChegada] = useState<Lugar | null>(null)
    const [veiculo, setVeiculo] = useState<Veiculo | null>(null)
    const [pagamento, setPagamento] = useState<Pagamento | null>(null)
    const [recado, setRecado] = useState('')
    // a observação (recado) só aparece se a pessoa tocar em "Observação"
    const [observacaoAberta, setObservacaoAberta] = useState(false)
    const [etapa, setEtapa] = useState<Etapa>('chegada')
    // "Marcar no mapa": a marca fica parada no centro e quem se move é o mapa
    const [marcando, setMarcando] = useState(false)
    const marcandoRef = useRef(false)
    marcandoRef.current = marcando
    const etapaRef = useRef<Etapa>('chegada')
    etapaRef.current = etapa
    const [busca, setBusca] = useState('')
    const [sugestoes, setSugestoes] = useState<PlaceSuggestion[]>([])
    const [semResultado, setSemResultado] = useState(false)
    // um endereço está sendo resolvido (GPS, busca ou ponto no mapa): segura o segundo toque
    const [resolvendo, setResolvendo] = useState(false)
    // últimos lugares usados pela pessoa: partidas e chegadas das corridas que ela já pediu
    const [recentes, setRecentes] = useState<{ partida: Lugar[]; chegada: Lugar[] }>({ partida: [], chegada: [] })
    // oferta do passageiro para cada candidato: só se abre com "Editar"; nunca abaixo do que o motorista pediu
    const [editando, setEditando] = useState<string | null>(null)
    const [valorEdit, setValorEdit] = useState('')
    const [enviadas, setEnviadas] = useState<Record<string, number>>({})
    const oferecer = async (appId: string, minimo: number) => {
        const v = Number(valorEdit.replace(',', '.'))
        const fmt = (x: number) => `R$ ${x.toFixed(2).replace('.', ',')}`
        if (!Number.isFinite(v) || v < minimo) { toast.error(`Ofereça pelo menos ${fmt(minimo)}`); return }
        setOcupadoCand(appId)
        try {
            await passengerCounter(appId, v)
            setEnviadas((prev) => ({ ...prev, [appId]: v }))
            setEditando(null)
        } catch (e) {
            toast.error(e instanceof NegotiationError ? e.message : 'Não deu para enviar a oferta agora')
        } finally {
            setOcupadoCand(null)
        }
    }
    useEffect(() => {
        if (!userId) { setRecentes({ partida: [], chegada: [] }); return }
        supabase.from('ride_requests').select('origin_address, origin_lat, origin_lng, destination_address, destination_lat, destination_lng')
            .eq('requester_id', userId).is('order_id', null).order('created_at', { ascending: false }).limit(40)
            .then(({ data }) => {
                const linhas = (data as any[] | null) ?? []
                const unicos = (pega: (r: any) => Lugar | null) => {
                    const out: Lugar[] = []
                    for (const r of linhas) {
                        const l = pega(r)
                        if (!l || out.some((o) => o.address === l.address)) continue
                        out.push(l)
                        if (out.length >= 4) break
                    }
                    return out
                }
                setRecentes({
                    partida: unicos((r) => (r.origin_address ? { address: r.origin_address, lat: r.origin_lat, lng: r.origin_lng } : null)),
                    chegada: unicos((r) => (r.destination_address ? { address: r.destination_address, lat: r.destination_lat, lng: r.destination_lng } : null)),
                })
            })
    }, [userId])
    const sessao = useRef(newSearchSession())
    const [enviando, setEnviando] = useState(false)
    // preço fechado: a lista de carros (pedido novo) e a troca de carro (o chamado não vem)
    const [escolhendo, setEscolhendo] = useState(false)
    const [trocando, setTrocando] = useState(false)
    const [cancelando, setCancelando] = useState(false)
    const [detalhes, setDetalhes] = useState(false)
    // a foto ampliada (motorista ou veículo) e as avaliações dele
    const [fotoAberta, setFotoAberta] = useState<{ src: string; alt: string } | null>(null)
    const fecharFoto = useCallback(() => setFotoAberta(null), [])
    const [vendoAvaliacoes, setVendoAvaliacoes] = useState(false)
    const [ativa, setAtiva] = useState<Ativa | null | undefined>(undefined)

    // mapa
    const mapaRef = useRef<HTMLDivElement | null>(null)
    const mapRef = useRef<mapboxgl.Map | null>(null)
    const [mapaPronto, setMapaPronto] = useState(false)
    const [mapa, setMapa] = useState<mapboxgl.Map | null>(null)

    useEffect(() => {
        if (!mapaRef.current || mapRef.current) return
        if (TOKEN) mapboxgl.accessToken = TOKEN
        const map = new mapboxgl.Map({ container: mapaRef.current, style: 'mapbox://styles/mapbox/streets-v12', center: CENTRO_PADRAO, zoom: 13, attributionControl: false })
        addMapboxCredits(mapboxgl, map)
        map.on('load', () => {
            map.addSource('rota', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } })
            map.addLayer({ id: 'rota', type: 'line', source: 'rota', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': LARANJA, 'line-width': 5, 'line-opacity': 0.9 } })
            // o caminho do motorista até a partida (azul), enquanto ele não iniciou a corrida
            map.addSource('rota-motorista', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } })
            map.addLayer({ id: 'rota-motorista', type: 'line', source: 'rota-motorista', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2563eb', 'line-width': 4, 'line-opacity': 0.9 } })
            setMapaPronto(true)
        })
        mapRef.current = map
        setMapa(map)
        return () => { map.remove(); mapRef.current = null; setMapa(null); setMapaPronto(false) }
    }, [])

    const { drivers: motoristasNoMapa } = useActiveDriversLayer({ map: mapa, mapReady: mapaPronto, enabled: ativa?.status !== 'accepted', corDoTipo: (k) => COR_POR_TIPO[k] ?? COR_POR_TIPO.carro, focus: partida?.lng != null && partida?.lat != null ? [partida.lng, partida.lat] : null })
    // sem corrida nem partida escolhida, a câmera abre na área onde estão os motoristas disponíveis (o painel de baixo fica por cima)
    const enquadrouMotoristasRef = useRef(false)
    useEffect(() => {
        if (!mapa || !mapaPronto || partida || ativa || motoristasNoMapa.length === 0 || enquadrouMotoristasRef.current) return
        enquadrouMotoristasRef.current = true
        const b = new mapboxgl.LngLatBounds()
        motoristasNoMapa.forEach((d) => b.extend([d.lng, d.lat]))
        try { mapa.fitBounds(b, { padding: { top: 120, bottom: 360, left: 40, right: 40 }, maxZoom: 14, duration: 600 }) } catch { /* mapa ainda sem tamanho */ }
    }, [motoristasNoMapa, mapa, mapaPronto, partida, ativa])

    // pontos de partida (verde) e chegada (vermelho): bolinhas sólidas desenhadas por cima do mapa,
    // na posição que o Mapbox calcula (map.project); assim aparecem sempre na área visível
    const [pinos, setPinos] = useState<{ k: string; x: number; y: number; cor: string }[]>([])
    const atualizaPinos = () => {
        const map = mapRef.current
        if (!map) return
        const lista: { k: string; x: number; y: number; cor: string }[] = []
        if (motoristaPosRef.current) { const p = map.project([motoristaPosRef.current.lng, motoristaPosRef.current.lat]); lista.push({ k: 'm', x: p.x, y: p.y, cor: COR_MOTORISTA }) }
        if (minhaPosRef.current) { const p = map.project([minhaPosRef.current.lng, minhaPosRef.current.lat]); lista.push({ k: 'v', x: p.x, y: p.y, cor: '#18181b' }) }
        if (partida?.lng != null && partida?.lat != null && !(passouPartidaRef.current && !corridaIniciada)) { const p = map.project([partida.lng, partida.lat]); lista.push({ k: 'p', x: p.x, y: p.y, cor: '#22c55e' }) }
        if (chegada?.lng != null && chegada?.lat != null) { const p = map.project([chegada.lng, chegada.lat]); lista.push({ k: 'c', x: p.x, y: p.y, cor: COR_CHEGADA }) }
        setPinos(lista)
    }
    const atualizaPinosRef = useRef(atualizaPinos)
    atualizaPinosRef.current = atualizaPinos
    useEffect(() => {
        const map = mapRef.current
        if (!map || !mapaPronto) return
        const aoMover = () => atualizaPinosRef.current()
        map.on('move', aoMover)
        return () => { map.off('move', aoMover) }
    }, [mapaPronto])
    useEffect(() => {
        if (!mapaPronto) return
        atualizaPinosRef.current()
        // só com a partida: centraliza nela depois que a folha já tem a altura da pergunta seguinte
        if (!chegada && partida?.lng != null && partida?.lat != null) voarPara(partida.lng, partida.lat)
    }, [partida, chegada, mapaPronto])

    // o centro VISÍVEL do mapa (o que sobra acima da folha): a câmera e a marca fixa usam a MESMA conta
    const alvoDoMapa = () => {
        const el = mapaRef.current
        if (!el) return null
        const livre = Math.max(120, el.clientHeight - (folhaRef.current?.offsetHeight ?? 320))
        return { x: el.clientWidth / 2, y: Math.max(48, livre / 2 + 16) }
    }
    // leva o ponto para esse centro. Com `offset`, e não `padding`: o padding fica guardado na câmera e somava com o do enquadramento seguinte
    const voarPara = (lng: number, lat: number) => {
        const map = mapRef.current
        const a = alvoDoMapa()
        if (!map || !a) return
        map.flyTo({ center: [lng, lat], zoom: 16, duration: 600, offset: [0, a.y - map.getContainer().clientHeight / 2] })
    }

    // enquadramento: o trajeto inteiro cabe na área do mapa que sobra entre o topo (Outdoor e título)
    // e a folha de baixo (medida de verdade, porque ela muda de altura a cada pergunta)
    const soltoAteRef = useRef(0)
    const enquadrar = () => {
        const map = mapRef.current
        // marcando no mapa (ou a pessoa mexendo no mapa da corrida), a câmera é dela
        if (marcandoRef.current || Date.now() < soltoAteRef.current) return
        if (!map || !mapaPronto || partida?.lng == null || partida?.lat == null || chegada?.lng == null || chegada?.lat == null) return
        const b = new mapboxgl.LngLatBounds([partida.lng, partida.lat], [partida.lng, partida.lat]).extend([chegada.lng, chegada.lat])
        trajetoRef.current?.forEach((c) => b.extend(c))
        // o motorista entra no enquadramento quando já está no mapa (a câmera não o persegue a cada 4 s)
        if (motoristaPosRef.current) b.extend([motoristaPosRef.current.lng, motoristaPosRef.current.lat])
        // a folha pode cobrir quase tudo: sobra sempre uma faixa mínima, senão o Mapbox desiste de enquadrar
        const folha = folhaRef.current?.offsetHeight ?? 320
        const topo = 56
        const baixo = Math.min(folha + 48, Math.max(0, map.getContainer().clientHeight - topo - 90))
        map.fitBounds(b, { padding: { top: topo, bottom: baixo, left: 32, right: 32 }, maxZoom: 17, duration: 600 })
    }
    const enquadrarRef = useRef(enquadrar)
    enquadrarRef.current = enquadrar

    // a barra de baixo muda de altura (avisos, a faixa de pedidos): quando muda, o trajeto se reencaixa na parte que sobra
    useEffect(() => {
        const barra = document.querySelector<HTMLElement>('[data-v4-barra]')
        if (!barra || typeof ResizeObserver === 'undefined') return
        const ro = new ResizeObserver(() => { if (mapaPronto) enquadrarRef.current() })
        ro.observe(barra)
        return () => ro.disconnect()
    }, [mapaPronto])

    // rota entre os dois pontos; quando ela chega, enquadra o trajeto completo
    useEffect(() => {
        const map = mapRef.current
        if (!map || !mapaPronto) return
        const fonte = map.getSource('rota') as mapboxgl.GeoJSONSource | undefined
        if (partida?.lng != null && partida?.lat != null && chegada?.lng != null && chegada?.lat != null) {
            enquadrarRef.current()
            let vivo = true
            rota(partida, chegada).then((r) => {
                if (!r || !vivo) return
                fonte?.setData({ type: 'Feature', properties: {}, geometry: r.geojson })
                trajetoRef.current = r.geojson.coordinates as [number, number][]
                enquadrarRef.current()
            })
            return () => { vivo = false }
        } else {
            trajetoRef.current = null
            fonte?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } })
        }
    }, [partida, chegada, mapaPronto])

    // o motorista no mapa (posição ao vivo, como na v3) e se ele está andando agora
    const [motoristaPos, setMotoristaPos] = useState<{ lng: number; lat: number } | null>(null)
    const [motoristaAndando, setMotoristaAndando] = useState(false)
    const [motoristaRumo, setMotoristaRumo] = useState<number | null>(null)
    const motoristaPosRef = useRef<{ lng: number; lat: number } | null>(null)
    motoristaPosRef.current = motoristaPos
    const corridaAceita = ativa?.status === 'accepted'
    const corridaIniciada = !!ativa?.ride_started_at
    const rideIdAtiva = ativa?.id ?? null
    // lê a posição do motorista pela função do banco (a tabela dele é privada); a cada 4 s
    useEffect(() => {
        if (!rideIdAtiva || !corridaAceita) { setMotoristaPos(null); setMotoristaAndando(false); return }
        let ultimo: { lng: number; lat: number } | null = null
        let andandoAte = 0
        const ler = async () => {
            const { data } = await supabase.rpc('get_ride_driver_position', { p_ride: rideIdAtiva })
            const p = Array.isArray(data) ? data[0] : null
            if (p) {
                const agora = Date.now()
                if (ultimo && distanciaMetros(ultimo, p) >= 10) { andandoAte = agora + 8000; setMotoristaRumo(rumoEntre(ultimo, p)) }
                ultimo = { lng: p.lng, lat: p.lat }
                setMotoristaPos({ lng: p.lng, lat: p.lat })
                setMotoristaAndando(agora < andandoAte)
            }
        }
        void ler()
        const t = setInterval(ler, 4000)
        return () => clearInterval(t)
    }, [rideIdAtiva, corridaAceita])

    // ficha pública do motorista escolhido: nome, foto, carro, placa, nota e corridas
    type FichaMotorista = { nome: string; foto?: string; fotoCarro: string; corridas: number; nota: number | null; notas: number; carro: string; cor: string | null; placa: string | null; tipo: string }
    const [motorista, setMotorista] = useState<FichaMotorista | null>(null)
    useEffect(() => {
        const driverId = ativa?.driver_id
        if (!driverId) { setMotorista(null); return }
        let vivo = true
        void (async () => {
            const [{ data: perfil }, { data: veiculos }, { data: stats }] = await Promise.all([
                supabase.from('profiles').select('name, avatar_url').eq('id', driverId).maybeSingle(),
                supabase.from('driver_vehicles').select('car_brand, car_model, car_color, car_plate, car_photo_url, vehicle_kind').eq('driver_id', driverId),
                supabase.rpc('get_driver_public_stats', { p_driver: driverId }),
            ])
            if (!vivo) return
            // o veículo DESTA corrida (quem tem carro e moto mostrava a placa errada)
            const veiculo = (veiculos as any[] | null)?.find((v) => v.vehicle_kind === ativa?.vehicle_type) ?? (veiculos as any[] | null)?.[0]
            const st = Array.isArray(stats) ? (stats as any[])[0] : null
            const avatar = (perfil as any)?.avatar_url as string | undefined
            setMotorista({
                nome: (perfil as any)?.name || 'Motorista',
                foto: avatar ? supabase.storage.from('avatars').getPublicUrl(avatar).data.publicUrl : undefined,
                // sem foto do veículo, a imagem do tipo (carro, moto ou bicicleta)
                fotoCarro: carPhotoUrl(veiculo?.car_photo_url ?? null) ?? `/icones/${veiculo?.vehicle_kind === 'moto' ? 'moto' : veiculo?.vehicle_kind === 'bicicleta' ? 'bicicleta' : 'carro'}-3d.png`,
                corridas: Number(st?.rides_completed ?? 0),
                nota: st?.rating_avg != null ? Number(st.rating_avg) : null,
                notas: Number(st?.rating_count ?? 0),
                carro: [veiculo?.car_brand, veiculo?.car_model].filter(Boolean).join(' ') || 'Veículo',
                cor: veiculo?.car_color ?? null,
                placa: veiculo?.car_plate ?? null,
                tipo: veiculo?.vehicle_kind ?? 'carro',
            })
        })()
        return () => { vivo = false }
    }, [ativa?.driver_id, ativa?.vehicle_type])

    // a SUA posição (só com a permissão de localização já dada, como na v3)
    const [minhaPos, setMinhaPos] = useState<{ lng: number; lat: number } | null>(null)
    const minhaPosRef = useRef<{ lng: number; lat: number } | null>(null)
    minhaPosRef.current = minhaPos
    useEffect(() => {
        if (!rideIdAtiva || !corridaAceita || typeof navigator === 'undefined' || !navigator.geolocation) return
        let watchId: number | null = null
        let vivo = true
        const iniciar = () => {
            watchId = navigator.geolocation.watchPosition(
                (pos) => { if (vivo) setMinhaPos({ lng: pos.coords.longitude, lat: pos.coords.latitude }) },
                () => {},
                { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
            )
        }
        navigator.permissions?.query({ name: 'geolocation' as PermissionName })
            .then((st) => { if (st.state === 'granted') iniciar() })
            .catch(() => {})
        return () => { vivo = false; if (watchId != null) navigator.geolocation.clearWatch(watchId) }
    }, [rideIdAtiva, corridaAceita])

    // publica a SUA posição para o motorista (o banco só entrega ao motorista quando ele está a até 500 m);
    // sem GPS vale o ponto de partida, que foi o que a pessoa escolheu
    useEffect(() => {
        if (!rideIdAtiva || !corridaAceita) return
        const enviar = () => {
            const p = minhaPosRef.current ?? (partida?.lat != null && partida?.lng != null ? { lat: partida.lat as number, lng: partida.lng as number } : null)
            if (!p) return
            void supabase.rpc('publish_my_ride_position', { p_ride: rideIdAtiva, p_lat: p.lat, p_lng: p.lng })
        }
        enviar()
        const t = setInterval(enviar, 5000)
        return () => clearInterval(t)
    }, [rideIdAtiva, corridaAceita])
    useEffect(() => { atualizaPinosRef.current() }, [motoristaPos, minhaPos])
    // o trajeto do motorista até a partida fica AZUL (cor fixa), para não se confundir com o trajeto da pessoa (laranja)
    // se o motorista sai da área visível (ele anda), a câmera volta a incluí-lo junto com o trajeto
    useEffect(() => {
        const map = mapRef.current
        if (!map || !mapaPronto || !motoristaPos) return
        if (!map.getBounds()?.contains([motoristaPos.lng, motoristaPos.lat])) enquadrarRef.current()
    }, [motoristaPos, mapaPronto])

    // trajeto do motorista: até a partida enquanto não iniciou; depois, até o destino.
    // Refaz a rota só quando ele andou 80 m ou o alvo mudou (cada chamada ao Mapbox custa)
    const rotaMotoristaRef = useRef<{ lng: number; lat: number; alvo: string } | null>(null)
    const rotaCoordsRef = useRef<[number, number][] | null>(null)
    useEffect(() => {
        const map = mapRef.current
        if (!map || !mapaPronto) return
        const fonte = map.getSource('rota-motorista') as mapboxgl.GeoJSONSource | undefined
        const vazio: GeoJSON.LineString = { type: 'LineString', coordinates: [] }
        // já passou pelo ponto de partida (antes de a corrida começar): o trajeto dele até lá não existe mais
        if (passouPartidaRef.current && !corridaIniciada) { fonte?.setData({ type: 'Feature', properties: {}, geometry: vazio }); rotaMotoristaRef.current = null; return }
        const alvo = corridaIniciada ? chegada : partida
        if (!motoristaPos || alvo?.lng == null || alvo?.lat == null) {
            fonte?.setData({ type: 'Feature', properties: {}, geometry: vazio })
            rotaMotoristaRef.current = null
            return
        }
        const chave = `${alvo.lng},${alvo.lat}`
        const ultima = rotaMotoristaRef.current
        // enquanto ele anda, o trecho que já percorreu some: a linha começa no carro e segue só o que falta
        const restante = (coords: [number, number][]): GeoJSON.LineString => {
            let melhor = 0
            let dmin = Infinity
            coords.forEach((c, i) => {
                const d = distanciaMetros({ lat: c[1], lng: c[0] }, motoristaPos)
                if (d < dmin) { dmin = d; melhor = i }
            })
            return { type: 'LineString', coordinates: [[motoristaPos.lng, motoristaPos.lat], ...coords.slice(melhor)] }
        }
        if (ultima && ultima.alvo === chave && distanciaMetros(ultima, motoristaPos) < 80) {
            if (rotaCoordsRef.current) fonte?.setData({ type: 'Feature', properties: {}, geometry: restante(rotaCoordsRef.current) })
            return
        }
        rotaMotoristaRef.current = { lng: motoristaPos.lng, lat: motoristaPos.lat, alvo: chave }
        rota({ address: '', lng: motoristaPos.lng, lat: motoristaPos.lat }, alvo).then((r) => {
            if (!r) return
            rotaCoordsRef.current = r.geojson.coordinates as [number, number][]
            fonte?.setData({ type: 'Feature', properties: {}, geometry: restante(rotaCoordsRef.current) })
        })
    }, [motoristaPos, corridaIniciada, partida, chegada, mapaPronto])

    // o motorista chegou no ponto de partida (até 35 m): dali em diante o ponto verde e o trajeto azul dele somem;
    // o trajeto laranja da pessoa perde o pedaço que o carro já passou
    const passouPartidaRef = useRef(false)
    useEffect(() => { passouPartidaRef.current = false }, [partida?.lat, partida?.lng, rideIdAtiva])
    useEffect(() => {
        if (!motoristaPos || corridaIniciada || partida?.lat == null || partida?.lng == null) return
        if (!passouPartidaRef.current && distanciaMetros({ lat: partida.lat, lng: partida.lng }, motoristaPos) < 35) {
            passouPartidaRef.current = true
            atualizaPinosRef.current()
            const map = mapRef.current
            const fonte = map?.getSource('rota-motorista') as mapboxgl.GeoJSONSource | undefined
            fonte?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } })
            rotaMotoristaRef.current = null
        }
    }, [motoristaPos, corridaIniciada, partida])
    // o trecho que o carro já passou sai da linha laranja. Só anda para frente (nunca volta a um ponto antigo do trajeto,
    // mesmo que a rua passe de novo perto do carro) e a linha nunca fica com menos de 2 pontos.
    const cortePassageiroRef = useRef(0)
    useEffect(() => { cortePassageiroRef.current = 0 }, [partida?.lat, partida?.lng, chegada?.lat, chegada?.lng])
    useEffect(() => {
        const map = mapRef.current
        const coords = trajetoRef.current
        if (!map || !mapaPronto || !motoristaPos || !coords || coords.length < 3) return
        const inicio = Math.min(cortePassageiroRef.current, coords.length - 2)
        let melhor = inicio
        let dmin = Infinity
        for (let i = inicio; i < Math.min(coords.length, inicio + 60); i++) {
            const d = distanciaMetros({ lat: coords[i][1], lng: coords[i][0] }, motoristaPos)
            if (d < dmin) { dmin = d; melhor = i }
        }
        // só corta quando o carro está mesmo sobre o trajeto (até 50 m)
        if (dmin > 50 || melhor <= inicio) return
        cortePassageiroRef.current = melhor
        const fonte = map.getSource('rota') as mapboxgl.GeoJSONSource | undefined
        fonte?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords.slice(melhor) } })
    }, [motoristaPos, mapaPronto])

    // a altura da folha em estado: a marca fixa do mapa se redesenha quando ela muda
    const [, setFolhaH] = useState(0)
    // a folha muda de altura a cada pergunta: refaz o enquadramento para o trajeto não ficar escondido embaixo dela
    useEffect(() => {
        const el = folhaRef.current
        if (!el || typeof ResizeObserver === 'undefined') return
        const ro = new ResizeObserver(() => { setFolhaH(el.offsetHeight); enquadrarRef.current() })
        ro.observe(el)
        return () => ro.disconnect()
    }, [mapaPronto])

    // sugestões de endereço
    useEffect(() => {
        if (etapa !== 'partida' && etapa !== 'chegada') return
        const termo = busca.trim()
        setSemResultado(false)
        if (termo.length < 3) { setSugestoes([]); return }
        let vivo = true   // a resposta de um texto antigo não passa por cima da nova
        const t = setTimeout(async () => {
            const lista = await fetchPlaceSuggestions(termo, partida?.lng != null && partida?.lat != null ? { lat: partida.lat as number, lng: partida.lng as number } : null, sessao.current).catch(() => [])
            if (!vivo) return
            setSugestoes(lista); setSemResultado(lista.length === 0)
        }, 300)
        return () => { vivo = false; clearTimeout(t) }
    }, [busca, etapa, partida])

    // uma corrida em andamento: mostra o estado em vez das perguntas
    const carregarAtiva = useCallback(async () => {
        if (!userId) return
        const { data } = await supabase.from('ride_requests').select(CAMPOS)
            .eq('requester_id', userId).in('status', ['pending', 'accepted']).is('order_id', null)
            .order('created_at', { ascending: false }).limit(1).maybeSingle()
        const d = (data as unknown as Ativa | null) ?? null
        setAtiva(d)
        // a corrida pedida volta com o trajeto (partida e chegada) no mapa, mesmo depois de recarregar a página
        if (d?.origin_lat != null && d?.origin_lng != null) setPartida({ address: d.origin_address, lat: d.origin_lat, lng: d.origin_lng })
        if (d?.destination_lat != null && d?.destination_lng != null) setChegada({ address: d.destination_address, lat: d.destination_lat, lng: d.destination_lng })
    }, [userId])
    useEffect(() => {
        if (carregandoConta && !userId) return   // ainda não se sabe quem é: não mostra as perguntas para depois trocar pela corrida
        if (!userId) { setAtiva(null); return }
        void carregarAtiva().catch(() => setAtiva(null))
    }, [userId, carregandoConta, carregarAtiva])

    const irPara = (e: Etapa) => {
        // sair da pergunta fecha o "Marcar no mapa": o mapa só se move com ele aberto, e só naquela pergunta
        marcandoRef.current = false
        setMarcando(false)
        etapaRef.current = e
        setEtapa(e); setBusca(''); setSugestoes([]); setSemResultado(false); sessao.current = newSearchSession()
    }
    // depois de responder (ou corrigir) uma pergunta: a PRIMEIRA que ainda falta; tudo respondido = o resumo
    const respondidas = { chegada: temPonto(chegada), partida: temPonto(partida), veiculo: !!veiculo, pagamento: !!pagamento }
    const respondidasRef = useRef(respondidas)
    respondidasRef.current = respondidas
    const pronto = respondidas.chegada && respondidas.partida && respondidas.veiculo && respondidas.pagamento
    const proxima = (atual: Etapa) => irPara(proximaEtapa(atual, respondidasRef.current))

    // guarda a partida ou a chegada, só com o ponto no mapa e sem repetir o outro lugar; `e` é a pergunta de quando a pessoa tocou
    const lugaresRef = useRef({ partida, chegada })
    lugaresRef.current = { partida, chegada }
    const responderLugar = (e: Etapa, p: Lugar): boolean => {
        if (etapaRef.current !== e) return false   // a pessoa já foi para outra pergunta enquanto o endereço chegava
        if (!temPonto(p)) { toast.error('Não achei esse lugar no mapa. Escolha outro ou marque no mapa.'); return false }
        const outro = e === 'partida' ? lugaresRef.current.chegada : lugaresRef.current.partida
        if (temPonto(outro) && distanciaMetros(outro, p) < MIN_TRIP_KM * 1000) { toast.error('A partida e a chegada são o mesmo lugar. Escolha outro endereço.'); return false }
        if (e === 'partida') setPartida(p); else setChegada(p)
        proxima(e)
        return true
    }
    const comTrava = async (acao: () => Promise<void>) => {
        if (resolvendo) return
        setResolvendo(true)
        try { await acao() } finally { setResolvendo(false) }
    }
    // o ponto escolhido (centro do mapa ou GPS) vira partida ou chegada, com o nome da rua quando o mapa conhece
    const pontoEscolhido = async (e: Etapa, lng: number, lat: number, gps = false) => {
        const address = await enderecoDoPonto(lng, lat)
        responderLugar(e, { address: gps && address === 'Ponto no mapa' ? 'Minha localização' : address, lng, lat })
    }
    const usarGps = () => {
        if (!navigator.geolocation) { toast.error('Este aparelho não informou a localização'); return }
        const e = etapaRef.current
        void comTrava(() => new Promise<void>((fim) => {
            navigator.geolocation.getCurrentPosition(
                (pos) => { void pontoEscolhido(e, pos.coords.longitude, pos.coords.latitude, true).finally(fim) },
                () => { toast.error('Não consegui sua localização. Permita o acesso ou marque no mapa.'); fim() },
                { enableHighAccuracy: true, timeout: 10000 },
            )
        }))
    }
    // endereço sem posição guardada (corrida antiga, sugestão incompleta): procura o ponto pelo nome
    const comPosicao = async (l: Lugar): Promise<Lugar> => {
        if (temPonto(l)) return l
        const pos = await geocodificar(l.address).catch(() => null)
        return { address: l.address, lat: pos?.lat ?? null, lng: pos?.lng ?? null }
    }
    const escolherLugar = (sug: PlaceSuggestion) => {
        const e = etapaRef.current
        void comTrava(async () => {
            const lugar = await retrievePlace(sug, sessao.current).catch(() => null)
            responderLugar(e, await comPosicao({ address: lugar?.label ?? sug.label ?? sug.title, lat: lugar?.lat ?? sug.lat ?? null, lng: lugar?.lng ?? sug.lng ?? null }))
        })
    }
    const escolherRecente = (l: Lugar) => { const e = etapaRef.current; void comTrava(async () => { responderLugar(e, await comPosicao(l)) }) }

    // sem conta, as respostas esperam a pessoa entrar e voltam prontas
    const irEntrar = () => {
        try { sessionStorage.setItem(RASCUNHO, JSON.stringify({ partida, chegada, veiculo, pagamento, recado })) } catch { /* sem sessionStorage: só refaz as respostas */ }
        router.push(`/login?redirect=${encodeURIComponent('/homepage/pedir-motorista')}`)
    }
    useEffect(() => {
        try {
            const guardado = sessionStorage.getItem(RASCUNHO)
            if (!guardado) {
                // destino (e partida) que vieram no link: /pedir-motorista?destino=&lat=&lng=&origem=&origem_lat=&origem_lng=
                const q = new URLSearchParams(window.location.search)
                const doLink = (nome: string, lat: string, lng: string): Lugar | null => {
                    const l = { address: (q.get(nome) ?? '').trim().slice(0, 300), lat: q.get(lat) ? Number(q.get(lat)) : null, lng: q.get(lng) ? Number(q.get(lng)) : null }
                    return l.address && temPonto(l) ? l : null
                }
                const d = doLink('destino', 'lat', 'lng'), o = doLink('origem', 'origem_lat', 'origem_lng')
                if (d) setChegada(d)
                if (o) setPartida(o)
                if (d || o) irPara(proximaEtapa('recado', { chegada: !!d, partida: !!o, veiculo: false, pagamento: false }))
                return
            }
            sessionStorage.removeItem(RASCUNHO)
            const g = JSON.parse(guardado)
            setPartida(g.partida ?? null); setChegada(g.chegada ?? null); setVeiculo(g.veiculo ?? null); setPagamento(g.pagamento ?? null); setRecado(g.recado ?? '')
            irPara(proximaEtapa('recado', { chegada: temPonto(g.chegada), partida: temPonto(g.partida), veiculo: !!g.veiculo, pagamento: !!g.pagamento }))
        } catch { /* rascunho inválido: começa do zero */ }
    }, [])

    // as respostas voltam ao início (corrida cancelada por mim ou concluída)
    const limparPedido = () => {
        setPartida(null); setChegada(null); setVeiculo(null); setPagamento(null); setRecado('')
        setObservacaoAberta(false); setEscolhendo(false); setTrocando(false)
        irPara('chegada')
        enquadrouMotoristasRef.current = false
    }

    // ===== preço fechado: o passageiro escolhe o carro e o valor dele =====
    const verCarros = () => {
        if (!pronto) { proxima('recado'); return }
        if (!userId) { irEntrar(); return }
        irPara('recado')
        setEscolhendo(true)
    }
    const postar = async (url: string, corpo: object): Promise<{ ok: boolean; j: any }> => {
        try {
            const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
            return { ok: res.ok, j: await res.json().catch(() => ({})) }
        } catch { return { ok: false, j: { error: 'Sem conexão. Confira a internet e tente de novo.' } } }
    }
    // o pedido nasce JÁ chamando este carro (uma operação só no banco). Devolve o valor novo quando ele mudou desde a lista
    const pedirComCarro = async (car: CarOffer): Promise<number | void> => {
        if (!pronto || !temPonto(partida) || !temPonto(chegada)) return
        setEnviando(true)
        const { ok, j } = await postar('/api/rides/direct-request', { origin: partida, destination: chegada, driverId: car.driverId, vehicleKind: car.vehicleKind, payment: pagamento, notes: recado, shownPrice: car.price })
        setEnviando(false)
        if (!ok) {
            if (j?.code === 'price_changed') return Number(j.price)
            toast.error(j?.error || 'Não deu para pedir agora')
            // a resposta pode ter se perdido no caminho com o pedido já criado: confere no banco
            if (!j?.code || j.code === 'already_active') void carregarAtiva()
            return
        }
        setAtiva({
            id: j.rideId, ride_type: 'pessoa', origin_address: partida.address, destination_address: chegada.address, status: 'pending',
            origin_lat: partida.lat, origin_lng: partida.lng, destination_lat: chegada.lat, destination_lng: chegada.lng,
            direct_state: 'called', direct_price: Number(j.price), direct_set_at: new Date().toISOString(), preferred_driver_id: car.driverId, vehicle_type: car.vehicleKind, payment_method: pagamento,
            direct_car: { driverId: car.driverId, label: carLabel(car) },
        })
        setEscolhendo(false)
        notifyRideChanged()
    }
    const trocarCarro = async (car: CarOffer): Promise<number | void> => {
        if (!ativa) return
        setEnviando(true)
        const { ok, j } = await postar('/api/rides/direct-choose', { rideId: ativa.id, driverId: car.driverId, vehicleKind: car.vehicleKind, shownPrice: car.price })
        setEnviando(false)
        if (!ok) {
            if (j?.code === 'price_changed') return Number(j.price)
            toast.error(j?.error || 'Não deu para trocar de carro agora')
            window.dispatchEvent(new Event(RIDE_CHANGED_EVENT))
            return
        }
        setAtiva((p) => (p ? { ...p, direct_state: 'called', direct_reason: null, direct_price: Number(j.price), direct_set_at: new Date().toISOString(), preferred_driver_id: car.driverId, vehicle_type: car.vehicleKind, direct_car: { driverId: car.driverId, label: carLabel(car) } } : p))
        setTrocando(false)
        notifyRideChanged()
    }
    const aumentarValor = async (valor: number) => {
        if (!ativa) return
        setEnviando(true)
        const { data, error } = await supabase.rpc('set_direct_price', { p_ride: ativa.id, p_price: valor })
        setEnviando(false)
        if (error || !data?.ok) {
            const motivo: Record<string, string> = { must_increase: 'O valor precisa ser maior que o atual.', too_high: 'Esse valor passou do máximo para esta corrida.', still_calling: 'Espere a resposta do carro chamado.', closed: 'Este pedido já foi encerrado.' }
            toast.error(motivo[data?.error] ?? 'Não deu para aumentar agora')
            window.dispatchEvent(new Event(RIDE_CHANGED_EVENT))
            return
        }
        setAtiva((p) => (p ? { ...p, direct_state: 'open', direct_reason: null, direct_price: valor, direct_set_at: new Date().toISOString(), preferred_driver_id: null, direct_car: null } : p))
        setTrocando(false)
        toast.success('Valor aumentado', { description: 'Os motoristas por perto já podem aceitar.' })
        void postar('/api/rides/direct-notify', { rideId: ativa.id })
    }

    // sobe sozinho até o limite que a pessoa escolheu (o banco é quem sobe e quem garante o limite)
    const ligarAutomatico = async (limite: number) => {
        if (!ativa) return
        setEnviando(true)
        const { data, error } = await supabase.rpc('start_direct_auto', { p_ride: ativa.id, p_max: limite })
        setEnviando(false)
        window.dispatchEvent(new Event(RIDE_CHANGED_EVENT))
        if (error || !data?.ok) {
            const motivo: Record<string, string> = { must_increase: 'O limite precisa ser maior que o valor atual.', too_high: 'Esse limite passou do máximo para esta corrida.', still_calling: 'Espere a resposta do carro chamado.', closed: 'Este pedido já foi encerrado.' }
            toast.error(motivo[data?.error] ?? 'Não deu para ligar o aumento automático agora')
            return
        }
        setTrocando(false)
        toast.success('Aumento automático ligado', { description: `Vai até ${reais(limite)}. Você pode parar quando quiser.` })
        void postar('/api/rides/direct-notify', { rideId: ativa.id })
    }
    const pararAutomatico = async () => {
        if (!ativa) return
        setEnviando(true)
        const { data, error } = await supabase.rpc('stop_direct_auto', { p_ride: ativa.id })
        setEnviando(false)
        window.dispatchEvent(new Event(RIDE_CHANGED_EVENT))
        if (error || !data?.ok) toast.error('Não deu para parar agora. Tente de novo.')
    }

    // o carro da chamada direta: ao recarregar a página ele volta pelo servidor (o passageiro vê o carro, não o nome)
    const carroChamado = ativa?.direct_state === 'called' ? ativa.preferred_driver_id ?? null : null
    const carroConhecido = ativa?.direct_car?.driverId ?? null
    useEffect(() => {
        if (!ativa || !carroChamado || carroConhecido === carroChamado) return
        let vivo = true
        fetch(`/api/rides/direct-car?rideId=${ativa.id}`).then((r) => (r.ok ? r.json() : null)).then((j) => {
            if (!vivo || !j?.label) return
            setAtiva((p) => (p && p.preferred_driver_id === carroChamado ? { ...p, direct_car: { driverId: carroChamado, label: j.label } } : p))
        }).catch(() => {})
        return () => { vivo = false }
    }, [ativa?.id, carroChamado, carroConhecido])

    // candidatos da corrida pedida: atualiza a cada 4 s e quando a corrida muda (um motorista se candidata, é escolhido, cancela)
    const [candidatos, setCandidatos] = useState<Candidato[]>([])
    const [ocupadoCand, setOcupadoCand] = useState<string | null>(null)
    const ativaId = ativa?.id ?? null
    const ativaStatus = ativa?.status ?? null
    // a corrida acabou por fora desta tela: concluída limpa as respostas; cancelada pelo motorista ou encerrada mantém, para pedir de novo num toque
    const encerradaRef = useRef<string | null>(null)
    const encerrar = (fim: Ativa | null) => {
        const id = fim?.id ?? ativaId
        if (id && encerradaRef.current === id) { setAtiva(null); return }
        encerradaRef.current = id
        setAtiva(null)
        setTrocando(false); setCancelando(false); setDetalhes(false)
        if (fim?.status === 'cancelled' && fim.cancelled_by !== 'requester') {
            const v = fim.vehicle_type as Veiculo | undefined, pg = fim.payment_method as Pagamento | undefined
            if (!veiculo && v && VEICULOS.some((x) => x.id === v)) setVeiculo(v)
            if (!pagamento && pg) setPagamento(pg)
            setEscolhendo(false)
            irPara('recado')
            if (fim.cancelled_by === 'driver') toast.error('O motorista cancelou a corrida', { description: 'Escolha outro carro: as suas respostas continuam aqui.' })
            else toast.info('Pedido encerrado', { description: 'Nenhum motorista aceitou a tempo. Você pode ver os carros de novo.' })
        } else limparPedido()
    }
    const encerrarRef = useRef(encerrar)
    encerrarRef.current = encerrar
    useEffect(() => {
        if (!ativaId) { setCandidatos([]); return }
        let vivo = true
        const tick = async () => {
            const { data, error } = await supabase.from('ride_requests').select(CAMPOS).eq('id', ativaId).maybeSingle()
            // sem resposta (internet caiu): mantém a corrida na tela e tenta de novo; nunca volta às perguntas no meio da viagem
            if (!vivo || error) return
            const novo = data as unknown as Ativa | null
            if (!novo || !['pending', 'accepted'].includes(novo.status)) { encerrarRef.current(novo); return }
            setAtiva((prev) => { const junto = prev?.direct_car ? { ...novo, direct_car: prev.direct_car } : novo; return prev && JSON.stringify(prev) === JSON.stringify(junto) ? prev : junto })
            if (novo.status !== 'pending') return
            // o tempo do motorista acabou: o banco confere e devolve a escolha à pessoa (sem esperar a rotina de 1 em 1 minuto)
            if (novo.direct_state === 'called' && novo.direct_set_at && Date.now() - Date.parse(novo.direct_set_at) > 59_000) {
                await supabase.rpc('check_my_direct_call', { p_ride: ativaId })
            }
            // aumento automático: na hora de subir, o banco sobe (com a tela fechada, a rotina de 1 em 1 minuto continua)
            if (novo.direct_state === 'open' && novo.direct_auto_at && Date.now() >= Date.parse(novo.direct_auto_at)) {
                await supabase.rpc('check_my_direct_call', { p_ride: ativaId })
            }
            if (!novo.direct_state) { const lista = await candidatosDaCorrida(ativaId); if (vivo) setCandidatos(lista) }
        }
        tick()
        const t = setInterval(tick, 4000)
        const aoMudar = () => { tick() }
        window.addEventListener(RIDE_CHANGED_EVENT, aoMudar)
        return () => { vivo = false; clearInterval(t); window.removeEventListener(RIDE_CHANGED_EVENT, aoMudar) }
    }, [ativaId, ativaStatus])

    // o chat DESTA corrida (o mesmo que o motorista abre no mapa dele); conta as mensagens que chegam com ele fechado
    const [chatAberto, setChatAberto] = useState(false)
    const [novasMsgs, setNovasMsgs] = useState(0)
    const chatAbertoRef = useRef(false)
    chatAbertoRef.current = chatAberto
    useEffect(() => {
        setNovasMsgs(0)
        if (!rideIdAtiva || !corridaAceita) { setChatAberto(false); setDetalhes(false); return }
        const canal = supabase.channel(`v4-chat-${rideIdAtiva}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_messages', filter: `ride_request_id=eq.${rideIdAtiva}` }, (p) => {
                if ((p.new as any)?.sender_id !== userId && !chatAbertoRef.current) setNovasMsgs((n) => n + 1)
            }).subscribe()
        return () => { void supabase.removeChannel(canal) }
    }, [rideIdAtiva, corridaAceita, userId])

    // o passageiro escolhe o motorista pelo valor que ele propôs (mesma chamada da home v4)
    const escolherMotorista = async (appId: string, preco: number) => {
        if (!ativaId) return
        setOcupadoCand(appId)
        const { error } = await supabase.rpc('select_ride_driver', { p_ride: ativaId, p_application: appId, p_price: preco })
        setOcupadoCand(null)
        if (error) { toast.error('Não deu para escolher agora: ' + error.message); return }
        window.dispatchEvent(new Event(RIDE_CHANGED_EVENT))
    }

    // tempo real: cada mudança da corrida chega na hora (a v3 usa o mesmo postgres_changes), além da leitura a cada 4 s
    useEffect(() => {
        if (!ativaId) return
        const canal = supabase
            .channel(`v4-corrida-${ativaId}`)
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ride_requests', filter: `id=eq.${ativaId}` }, (payload) => {
                const row = payload.new as any
                if (!row || !['pending', 'accepted'].includes(row.status)) { window.dispatchEvent(new Event(RIDE_CHANGED_EVENT)); return }
                setAtiva((prev) => (prev ? { ...prev, status: row.status, driver_en_route: row.driver_en_route, driver_arrived_at: row.driver_arrived_at, ride_started_at: row.ride_started_at } : prev))
                window.dispatchEvent(new Event(RIDE_CHANGED_EVENT))   // valor, motorista e estado da chamada vêm na leitura completa
            })
            .subscribe()
        return () => { void supabase.removeChannel(canal) }
    }, [ativaId])

    const cancelarAtiva = async () => {
        if (!ativa || enviando) return
        setEnviando(true)
        // quem pediu a corrida se identifica como 'requester' (o banco não aceita outro valor)
        const { data, error } = await supabase.from('ride_requests').update({ status: 'cancelled', cancelled_by: 'requester' }).eq('id', ativa.id).select('id')
        setEnviando(false)
        setCancelando(false)
        if (error) { toast.error(`Não deu para cancelar: ${error.message}`); return }
        if (!data || data.length === 0) { toast.error('Esta corrida já não pode ser cancelada.'); return }
        encerradaRef.current = ativa.id
        if (ativa.driver_id) notifyRideStatus(ativa.id, 'cancelled')   // o motorista que estava vindo é avisado no aparelho
        notifyRideChanged()
        setAtiva(null)
        limparPedido()
    }

    const curto = (t: string | null | undefined) => (t ?? '').split(',')[0].trim()
    const jaRespondido = etapa === 'partida' ? respondidas.partida : etapa === 'chegada' ? respondidas.chegada : false
    const recentesDaVez = (etapa === 'partida' ? recentes.partida : recentes.chegada).filter((l) => l.address !== (etapa === 'partida' ? chegada : partida)?.address)
    // o que o motorista já fez (mesmas etapas do acompanhamento da v3)
    // etapa da corrida: 0 aceito · 1 a caminho · 2 chegou na partida · 3 em viagem · 4 chegou ao destino (-1 = ainda escolhendo)
    const chegouAoDestino = !!ativa?.ride_started_at && !!motoristaPos && chegada?.lat != null && chegada?.lng != null
        && distanciaMetros(motoristaPos, { lat: chegada.lat, lng: chegada.lng }) <= 100
    const etapaCorrida = !ativa ? -1
        : ativa.status === 'pending' ? -1
        : chegouAoDestino ? 4
        : ativa.ride_started_at ? 3
        : ativa.driver_arrived_at ? 2
        : ativa.driver_en_route ? 1
        : 0
    // a faixa de cima é lima enquanto busca ou escolhe motorista: o texto é preto (nos outros estados, branco)
    const textoFaixa = ativa && (ativa.status === 'pending' || (!!ativa.ride_started_at && !chegouAoDestino)) ? '#000000' : '#ffffff'
    const estadoCor = (() => {
        if (!ativa) return { titulo: '', sub: '', cor: COR_PENDENTE }
        if (ativa.status === 'pending') return candidatos.length > 0
            ? { titulo: `${candidatos.length} ${candidatos.length > 1 ? 'carros' : 'carro'} pra escolher`, sub: 'Escolha um carro abaixo', cor: COR_PENDENTE }
            : { titulo: 'Buscando motorista', sub: 'Assim que alguém se candidatar, aparece aqui', cor: COR_PENDENTE }
        if (chegouAoDestino) return { titulo: 'Chegou ao destino', sub: 'Obrigado por viajar com o iUser', cor: COR_DESTINO }
        if (ativa.ride_started_at) return { titulo: 'Em viagem', sub: 'Aproveite a viagem!', cor: COR_EM_VIAGEM }
        if (ativa.driver_arrived_at) return { titulo: 'Motorista chegou!', sub: 'Confira a placa e a cor do carro antes de entrar', cor: COR_NO_LOCAL }
        if (ativa.driver_en_route) return { titulo: 'Motorista a caminho', sub: 'Ele já saiu para te buscar', cor: COR_A_CAMINHO }
        return { titulo: 'Motorista aceito', sub: 'Aguardando ele sair para te buscar', cor: COR_ACEITA }
    })()
    // o rosto (ou as iniciais) e o carro do motorista: no cartão da corrida e no topo da conversa
    const avatarMotorista = (lado: number) => motorista && (
        // sem foto não há o que ampliar: ficam só as iniciais
        <button type="button" disabled={!motorista.foto} onClick={() => { if (motorista.foto) setFotoAberta({ src: motorista.foto, alt: motorista.nome }) }} aria-label={`Ampliar a foto de ${motorista.nome}`}
            className="rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center text-[15px] font-black text-white" style={{ height: lado, width: lado, background: '#16a34a', boxShadow: `0 0 0 3px ${estadoCor.cor}` }}>
            {motorista.foto ? <img src={motorista.foto} alt="" className="h-full w-full object-cover" /> : motorista.nome.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
        </button>
    )
    const imagemCarro = (tamanho: string) => motorista && (
        <button type="button" onClick={() => setFotoAberta({ src: motorista.fotoCarro, alt: motorista.carro })} aria-label={`Ampliar a foto do veículo ${motorista.carro}`}
            className={`${tamanho} rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center`} style={{ background: cor.cinza }}>
            <img src={motorista.fotoCarro} alt="" className={`h-full w-full ${motorista.fotoCarro.startsWith('/icones/') ? 'object-contain p-1' : 'object-cover'}`} />
        </button>
    )
    // quanto falta para o motorista chegar na partida (linha reta x 1,3, a 30 km/h, como na estimativa do app)
    const etaTexto = (() => {
        const alvo = corridaIniciada ? chegada : partida   // na viagem conta até o destino
        if (!corridaAceita || !motoristaPos || !temPonto(alvo)) return null
        const m = Math.max(1, Math.round((distanciaMetros(motoristaPos, alvo) * 1.3) / 1000 / 30 * 60))
        return m <= 1 ? 'Agora' : `~${m} min`
    })()
    // nas perguntas o mapa só se move com "Marcar no mapa" aberto; com um motorista a caminho ele fica livre (e a câmera espera 20 s para voltar)
    useEffect(() => {
        const m = mapRef.current
        if (!m || !mapaPronto) return
        const gestos = [m.dragPan, m.scrollZoom, m.touchZoomRotate, m.doubleClickZoom, m.dragRotate, m.touchPitch]
        gestos.forEach((g) => (marcando || corridaAceita ? g.enable() : g.disable()))
        const soltar = (ev: any) => { if (ev.originalEvent && !marcandoRef.current) soltoAteRef.current = Date.now() + 20_000 }
        m.on('dragstart', soltar); m.on('zoomstart', soltar)
        return () => { m.off('dragstart', soltar); m.off('zoomstart', soltar) }
    }, [marcando, corridaAceita, mapaPronto])
    useEffect(() => { soltoAteRef.current = 0 }, [corridaAceita, etapaCorrida])
    // ao abrir, a câmera vai para o ponto que já existe (com a folha já pequena); ao fechar, o trajeto volta a caber na tela
    useEffect(() => {
        if (!mapaPronto) return
        if (!marcando) { enquadrarRef.current(); return }
        const alvo = etapaRef.current === 'partida' ? partida : chegada
        const perto = temPonto(alvo) ? alvo : etapaRef.current === 'partida' ? chegada : partida
        if (temPonto(perto)) voarPara(perto.lng, perto.lat)
    }, [marcando, mapaPronto])

    // "Usar este ponto": o ponto marcado é o que está embaixo da bandeira fixa
    const confirmarNoMapa = () => {
        const map = mapRef.current
        const a = alvoDoMapa()
        if (!map || !a) return
        const ll = map.unproject([a.x, a.y])
        const e = etapaRef.current
        void comTrava(() => pontoEscolhido(e, ll.lng, ll.lat))
    }

    return (
        <FrameV4>
            {/* o mapa ocupa a tela toda (de ponta a ponta); o voltar flutua sobre ele; as perguntas sobem como uma folha por baixo */}
            <div className="relative -mx-4 -mt-4 overflow-hidden" style={{ height: 'calc(100dvh - 4px - var(--v4-barra-h, 0px) - var(--staging-banner-h, 0px))' }}>
                {/* o CSS do Mapbox põe position: relative no contêiner do mapa; por isso a posição vai inline */}
                <div ref={mapaRef} className="overflow-hidden" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
                {/* marcando no mapa: a bandeira (chegada) ou o círculo verde (partida) fica parado no centro; quem se mexe é o mapa */}
                {marcando && (() => {
                    const a = alvoDoMapa()
                    if (!a) return null
                    return etapa === 'partida' ? (
                        <div className="absolute z-[6] pointer-events-none rounded-full border-2 border-white shadow" style={{ left: a.x - 8, top: a.y - 8, width: 16, height: 16, background: COR_PARTIDA }} />
                    ) : (
                        <div className="absolute z-[6] pointer-events-none" style={{ left: a.x - 4.2, top: a.y - 31, width: 28, height: 31 }}><BandeiraChegada /></div>
                    )
                })()}
                {/* marcando no mapa, só a marca do centro aparece: partida e chegada já escolhidas somem para não confundir */}
                {pinos.filter((p) => !(marcando && ((p.k === 'p' && etapa === 'partida') || (p.k === 'c' && etapa === 'chegada')))).map((p) => p.k === 'c' ? (
                    // o ponto de chegada é uma bandeira xadrez preta e branca
                    <div key={p.k} className="absolute z-[5] pointer-events-none" style={{ left: p.x - 4.2, top: p.y - 31, width: 28, height: 31 }}><BandeiraChegada /></div>
                ) : p.k === 'm' ? (
                    // o motorista aceito aparece só com a imagem 3D do veículo (sem círculo), girada no rumo em que anda
                    <div key={p.k} className="absolute z-[5] pointer-events-none" style={{ left: p.x - 24, top: p.y - 24, width: 48, height: 48 }}>
                        <span dangerouslySetInnerHTML={{ __html: iconeImagemHtml((motorista?.tipo ?? 'carro') as 'carro' | 'moto' | 'bicicleta', 48, transformDoIcone((motorista?.tipo ?? 'carro') as 'carro' | 'moto' | 'bicicleta', motoristaRumo)) }} />
                    </div>
                ) : (
                    <div key={p.k} className="absolute z-[5] pointer-events-none rounded-full" style={{ left: p.x - 9, top: p.y - 9, width: 18, height: 18, background: p.cor, border: '3px solid #ffffff' }} />
                ))}

                {/* a folha de perguntas, colada embaixo: o Outdoor de motoristas, as etapas e o input de busca */}
                <div ref={folhaRef} className={`absolute inset-x-0 z-10 flex flex-col gap-2 rounded-t-3xl overflow-y-auto overscroll-contain ${ativa || corridaConcluida ? 'px-0 pt-0 pb-0' : 'px-3 pt-3 pb-4'}`}
                    style={{ bottom: 0, maxHeight: '84%', background: ativa ? degradeDaCor(estadoCor.cor, true) : cor.fundo, boxShadow: '0 -8px 24px rgba(0,0,0,0.12)', borderTop: `1px solid ${cor.borda}` }}>

                {/* corrida pedida: o acompanhamento fica no próprio card de baixo, com o mapa por trás (não abre outra página) */}
                {ativa === undefined ? (
                    /* ainda conferindo se já existe uma corrida: só a forma da folha, sem perguntas que sumiriam em seguida */
                    <div className="p-4 flex flex-col gap-3" role="status" aria-label="Carregando">
                        {[40, 48, 40].map((h, i) => <span key={i} className="rounded-2xl animate-pulse" style={{ height: h, width: i === 0 ? '55%' : '100%', background: cor.cinza }} />)}
                    </div>
                ) : !ativa && corridaConcluida && !escolhendo ? (
                    <CorridaConcluidaV4 corrida={corridaConcluida} />
                ) : ativa ? (
                    /* flex-shrink-0: sem ele a folha espremia este bloco e cortava o fim, em vez de rolar */
                    <div className="overflow-hidden flex-shrink-0" style={{ background: ativa.status === 'pending' ? degradeDaCor(COR_PENDENTE, true) : cor.fundo }}>
                        {/* faixa de estado: a cor muda a cada etapa (cor do tipo de veículo → lima → roxo → ciano) */}
                        {ativa.status === 'pending' ? (
                            /* escolhendo o carro: o card inteiro na cor de busca (lima) com texto preto; a bandeira marca o local de chegada */
                            <div className="px-4 pt-3.5 pb-3 flex items-center justify-between gap-2" style={{ background: 'transparent' }}>
                                <span className="flex flex-col gap-1.5 min-w-0">
                                    <span className="flex items-center gap-2 min-w-0">
                                        <span className="h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ background: '#000000' }} />
                                        <span className="text-[18px] font-black leading-tight" style={{ color: '#000000' }}>{curto(partida?.address ?? ativa.origin_address)}</span>
                                    </span>
                                    <span className="flex items-center gap-2 min-w-0">
                                        <span className="h-4 w-3.5 flex-shrink-0"><BandeiraChegada /></span>
                                        <span className="text-[18px] font-black leading-tight" style={{ color: '#000000' }}>{curto(chegada?.address ?? ativa.destination_address)}</span>
                                    </span>
                                </span>
                                <button onClick={cancelarAtiva} disabled={enviando} className="h-9 px-4 rounded-full text-[12px] font-black flex-shrink-0 disabled:opacity-50" style={{ background: 'rgba(0,0,0,0.12)', color: '#000000' }}>
                                    Cancelar
                                </button>
                            </div>
                        ) : (
                        <div className="px-4 pt-3.5 pb-3 flex items-center justify-between gap-2" style={{ background: degradeDaCor(estadoCor.cor, true) }}>
                            <span className="flex items-center gap-2.5 min-w-0">
                                <span className="relative flex h-3 w-3 flex-shrink-0">
                                    <span className="absolute inset-0 rounded-full animate-ping" style={{ background: textoFaixa }} />
                                    <span className="relative h-3 w-3 rounded-full" style={{ background: textoFaixa }} />
                                </span>
                                <span className="flex flex-col min-w-0">
                                    <span className="text-[15px] font-black truncate" style={{ color: textoFaixa }}>{estadoCor.titulo}</span>
                                    <span className="text-[12px] font-semibold truncate" style={{ color: textoFaixa === '#000000' ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.9)' }}>{estadoCor.sub}</span>
                                </span>
                            </span>
                            {/* depois de entrar no carro não se cancela por aqui; antes, confirma (o motorista já está vindo) */}
                            {!ativa.ride_started_at && (
                                <button onClick={() => setCancelando(true)} className="h-8 px-3 rounded-full text-[12px] font-black flex-shrink-0" style={{ background: textoFaixa === '#000000' ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.22)', color: textoFaixa }}>
                                    Cancelar
                                </button>
                            )}
                        </div>
                        )}

                        <div className="p-4 flex flex-col gap-3 flex-shrink-0">
                            {/* as etapas: quem já passou fica colorido */}
                            {ativa.status !== 'pending' && (
                                <div className="flex items-start gap-1">
                                    {['Aceito', 'A caminho', 'Na partida', 'Em viagem', 'Destino'].map((nome, i) => (
                                        <div key={nome} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                                            <span className="h-1.5 w-full rounded-full" style={{ background: i <= etapaCorrida ? estadoCor.cor : cor.cinza }} />
                                            <span className="text-[10px] font-bold truncate" style={{ color: i <= etapaCorrida ? cor.texto : cor.sub }}>{nome}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {/* conversando: o chat toma o lugar do cartão do motorista; a faixa e as etapas continuam em cima, para saber como anda o trajeto */}
                            {corridaAceita && chatAberto && (
                                <div className="flex flex-col gap-3">
                                    <div className="flex items-center gap-3">
                                        <button type="button" onClick={() => setChatAberto(false)} aria-label="Voltar para a corrida" className="h-10 w-10 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: LARANJA }}><ChevronLeft size={22} color="#ffffff" /></button>
                                        {avatarMotorista(44)}
                                        <span className="min-w-0 flex-1 flex flex-col">
                                            <span className="text-[16px] font-black leading-tight truncate" style={{ color: cor.texto }}>{motorista?.nome ?? 'Motorista'}</span>
                                            {motorista && <span className="text-[12px] font-semibold truncate" style={{ color: cor.sub }}>{[motorista.carro, motorista.placa].filter(Boolean).join(' · ')}</span>}
                                        </span>
                                        {imagemCarro('h-[48px] w-[72px]')}
                                    </div>
                                    <RideChat rideId={ativa.id} quickReplies={PASSENGER_CHAT_QUICK_REPLIES} compacto />
                                </div>
                            )}
                            {/* o motorista que aceitou: foto, carro, nota e a placa em destaque */}
                            {motorista && ativa.status !== 'pending' && !chatAberto && !detalhes && (
                                <div className="flex items-center gap-3">
                                    {avatarMotorista(56)}
                                    <div className="min-w-0 flex-1">
                                        <div className="text-[16px] font-black truncate" style={{ color: cor.texto }}>{motorista.nome}</div>
                                        <div className="text-[13px] font-semibold truncate" style={{ color: cor.sub }}>{[motorista.carro, motorista.cor].filter(Boolean).join(' · ')}</div>
                                        <div className="text-[12px] font-bold" style={{ color: cor.sub }}>{motorista.corridas} {motorista.corridas === 1 ? 'corrida' : 'corridas'}</div>
                                    </div>
                                    <div className="flex flex-col items-center gap-1 flex-shrink-0">
                                        {imagemCarro('h-[58px] w-[88px]')}
                                        {motorista.placa && <span className="px-2 py-0.5 rounded-md text-[12px] font-black tracking-wider" style={{ background: '#000000', color: '#ffffff' }}>{motorista.placa}</span>}
                                    </div>
                                </div>
                            )}
                            {/* conversar e compartilhar lado a lado, em ícones, para ocupar menos espaço */}
                            {!chatAberto && !detalhes && (corridaAceita && ativa.driver_id || ativa.status !== 'pending') && (
                            <div className="flex gap-2">
                                {corridaAceita && ativa.driver_id && (
                                    <button onClick={() => { setChatAberto(true); setNovasMsgs(0) }} aria-label="Falar com o motorista" className="flex-1 h-14 rounded-full flex items-center justify-center gap-2 text-[15px] font-black text-white disabled:opacity-60" style={{ background: estadoCor.cor }}>
                                        <MessageCircle size={20} strokeWidth={2.4} />
                                        Falar com motorista
                                        {novasMsgs > 0 && <span className="min-w-[22px] h-[22px] px-1.5 rounded-full flex items-center justify-center text-[12px]" style={{ background: '#ffffff', color: '#dc2626' }}>{novasMsgs}</span>}
                                    </button>
                                )}
                                {ativa.status !== 'pending' && (
                                <button
                                    onClick={() => {
                                        const token = (ativa as { share_token?: string | null }).share_token
                                        void handleShareLink({
                                            title: 'Minha corrida no iUser',
                                            text: 'Acompanhe minha corrida pelo iUser',
                                            url: token ? `${window.location.origin}/acompanhar-corrida/${token}` : undefined,
                                        })
                                    }}
                                    aria-label="Compartilhar corrida"
                                    className={`${corridaAceita && ativa.driver_id ? 'w-14' : 'flex-1'} h-14 rounded-full flex items-center justify-center gap-2 text-[14px] font-black`}
                                    style={{ background: 'transparent', color: cor.texto, border: `1px solid ${cor.borda}` }}>
                                    <Share2 size={20} strokeWidth={2.2} />
                                    {!(corridaAceita && ativa.driver_id) && 'Compartilhar corrida'}
                                </button>
                                )}
                            </div>
                            )}
                            {/* avaliações (toque abre todas), quando chega e quanto custa, lado a lado: sempre inteiros na tela */}
                            {corridaAceita && !chatAberto && !detalhes && (
                                <div className="grid grid-cols-3 gap-2">
                                    <button type="button" disabled={!motorista} onClick={() => setVendoAvaliacoes(true)} aria-label="Ver as avaliações do motorista" className="rounded-2xl p-3 min-w-0 text-left flex flex-col items-start" style={{ background: cor.cinza }}>
                                        <span className="block text-[11px] font-black uppercase tracking-wide truncate" style={{ color: cor.sub }}>Avaliações</span>
                                        <span className="block text-[17px] font-black leading-tight" style={{ color: cor.texto }}><span style={{ color: '#eab308' }}>★</span> {motorista?.nota != null && motorista.notas > 0 ? motorista.nota.toFixed(1).replace('.', ',') : 'Novo'}</span>
                                        <span className="block text-[12px] font-bold underline underline-offset-2" style={{ color: LARANJA }}>{motorista && motorista.notas > 0 ? `Ver ${motorista.notas}` : 'Ver'}</span>
                                    </button>
                                    <div className="rounded-2xl p-3 min-w-0" style={{ background: cor.cinza }}>
                                        <div className="text-[11px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>{corridaIniciada ? 'No destino' : 'Na partida'}</div>
                                        <div className="text-[17px] font-black leading-tight" style={{ color: cor.texto }}>{chegouAoDestino || (ativa.driver_arrived_at && !corridaIniciada) ? 'Chegou' : etaTexto ?? 'Calculando…'}</div>
                                        <div className="text-[12px] font-bold" style={{ color: cor.sub }}>{!motoristaPos ? 'Sem sinal' : motoristaAndando ? 'Em movimento' : 'Parado'}</div>
                                    </div>
                                    <div className="rounded-2xl p-3 min-w-0" style={{ background: cor.cinza }}>
                                        <div className="text-[11px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Valor</div>
                                        <div className="text-[17px] font-black leading-tight" style={{ color: cor.texto }}>{ativa.agreed_price != null ? reais(ativa.agreed_price) : 'A combinar'}</div>
                                        <div className="text-[12px] font-bold" style={{ color: cor.sub }}>{ativa.payment_method ? `${NOME_PAGAMENTO[ativa.payment_method] ?? ativa.payment_method}` : 'Ao motorista'}</div>
                                    </div>
                                </div>
                            )}
                            {/* o resto (Pix, espera e trajeto) toma o lugar do cartão do motorista, como a conversa: assim aparece inteiro, sem rolar */}
                            {corridaAceita && detalhes && !chatAberto && (
                                <div className="flex items-center gap-3">
                                    <button type="button" onClick={() => setDetalhes(false)} aria-label="Voltar para a corrida" className="h-10 w-10 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: LARANJA }}><ChevronLeft size={22} color="#ffffff" /></button>
                                    <span className="text-[17px] font-black" style={{ color: cor.texto }}>{ativa.payment_method === 'pix' ? 'Pix, espera e trajeto' : 'Espera e trajeto'}</span>
                                </div>
                            )}
                            {corridaAceita && !chatAberto && !detalhes && (
                                <button type="button" onClick={() => setDetalhes(true)} className="text-[13px] font-bold underline underline-offset-4 self-center py-1" style={{ color: LARANJA }}>
                                    {ativa.payment_method === 'pix' ? 'Pix, espera e trajeto' : 'Espera e trajeto'}
                                </button>
                            )}
                            {corridaAceita && detalhes && !chatAberto && ativa.payment_method === 'pix' && <RideDriverPix rideId={ativa.id} driverName={motorista?.nome ?? null} amount={ativa.agreed_price ?? null} />}
                            {corridaAceita && detalhes && !chatAberto && <RideWaitBox rideId={ativa.id} role="passenger" rideStarted={!!ativa.ride_started_at} rideActive basePrice={ativa.agreed_price ?? null} />}
                            {/* o trajeto: partida e chegada (depois que um motorista é escolhido; enquanto escolhe, o endereço já está na faixa de cima) */}
                            {ativa.status !== 'pending' && detalhes && !chatAberto && (
                            <div className="flex flex-col gap-1.5">
                                <span className="flex items-center gap-2 text-[14px] font-bold min-w-0" style={{ color: cor.texto }}>
                                    <span className="h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ background: COR_PARTIDA }} />
                                    <span className="truncate">{partida?.address ?? ativa.origin_address}</span>
                                </span>
                                <span className="flex items-center gap-2 text-[14px] font-bold min-w-0" style={{ color: cor.texto }}>
                                    <span aria-hidden className="flex-shrink-0 w-[14px] h-[16px]"><BandeiraChegada /></span>
                                    <span className="truncate">{chegada?.address ?? ativa.destination_address}</span>
                                </span>
                            </div>
                            )}
                            {/* esperando: a chamada do carro (preço fechado). Só um pedido ANTIGO, que já recebeu candidatos, ainda mostra a lista deles */}
                            {ativa.status === 'pending' && (() => {
                                const podeTrocar = ativa.origin_lat != null && ativa.origin_lng != null && ativa.destination_lat != null && ativa.destination_lng != null && (ativa.ride_type ?? 'pessoa') === 'pessoa'
                                if (!ativa.direct_state && candidatos.length > 0) return null
                                if (trocando && podeTrocar && ativa.direct_state !== 'called') return (
                                    <div className="rounded-2xl p-3" style={{ background: cor.fundo }}>
                                        <ListaCarros cor={cor} rideId={ativa.id} origem={{ lat: ativa.origin_lat as number, lng: ativa.origin_lng as number }} destino={{ lat: ativa.destination_lat as number, lng: ativa.destination_lng as number }}
                                            tipo={VEICULOS.some((v) => v.id === ativa.vehicle_type) ? (ativa.vehicle_type as string) : 'carro'} busy={enviando} onEscolher={trocarCarro} onVoltar={() => setTrocando(false)} />
                                    </div>
                                )
                                return <ChamadaDireta ride={ativa} carro={ativa.direct_car && ativa.direct_car.driverId === ativa.preferred_driver_id ? ativa.direct_car.label : null} cor={cor} busy={enviando} podeTrocar={podeTrocar} onAumentar={aumentarValor} onAutomatico={ligarAutomatico} onPararAutomatico={pararAutomatico} onOutroCarro={() => setTrocando(true)} />
                            })()}
                            {ativa.status === 'pending' && !ativa.direct_state && candidatos.length > 0 && (
                                    <div className="flex gap-3 overflow-x-auto px-1 py-4 -mx-1" style={{ scrollbarWidth: 'none' }}>
                                        {candidatos.map((c) => {
                                            const principal = c.preco ?? c.precos[0] ?? null
                                            const ocupado = ocupadoCand === c.appId
                                            const aberto = editando === c.appId
                                            const enviada = enviadas[c.appId]
                                            const fmt = (x: number) => `R$ ${x.toFixed(2).replace('.', ',')}`
                                            return (
                                                <div key={c.appId} className="flex-shrink-0 w-[200px] rounded-3xl" style={{ background: cor.cinza }}>
                                                    <div className="relative h-44 w-full rounded-t-3xl overflow-hidden flex items-center justify-center" style={{ background: cor.borda }}>
                                                        {c.foto
                                                            ? <img src={c.foto} alt="" className="h-full w-full object-cover" />
                                                            : <img src={`/icones/${c.tipo === 'moto' ? 'moto' : c.tipo === 'bicicleta' ? 'bicicleta' : 'carro'}-3d.png`} alt="" className="h-36 w-36 object-contain" />}
                                                    </div>
                                                    <div className="p-3 flex flex-col gap-2">
                                                        {principal != null && (
                                                            <div className="flex items-center gap-2">
                                                                {/* o valor no centro, em destaque; o lápis abre a oferta */}
                                                                <button type="button" onClick={() => escolherMotorista(c.appId, principal)} disabled={ocupado} className="relative flex-1 overflow-hidden rounded-2xl disabled:opacity-60">
                                                                    <span className="absolute inset-0 rounded-2xl animate-ping opacity-60" style={{ background: LARANJA }} />
                                                                    <span className="relative block text-center px-3 py-2.5 rounded-2xl text-[24px] font-black text-white leading-none" style={{ background: GRADIENT }}>
                                                                        {ocupado ? '…' : fmt(principal)}
                                                                    </span>
                                                                </button>
                                                                <button type="button" aria-label="Oferecer outro valor" onClick={() => { setEditando(aberto ? null : c.appId); setValorEdit(principal.toFixed(2).replace('.', ',')) }}
                                                                    className="h-11 w-11 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: cor.fundo, border: `1px solid ${cor.borda}` }}>
                                                                    <Pencil size={17} color={cor.texto} />
                                                                </button>
                                                            </div>
                                                        )}
                                                        <div className="flex items-center justify-center text-[12px] font-bold" style={{ color: cor.sub }}>
                                                            ★ {c.nota != null ? c.nota.toFixed(1).replace('.', ',') : 'novo'}
                                                        </div>
                                                        {enviada != null && !aberto && (
                                                            <span className="text-[11px] font-bold" style={{ color: LARANJA }}>Sua oferta de {fmt(enviada)} foi enviada</span>
                                                        )}
                                                        {aberto && principal != null && (
                                                            <div className="flex flex-col gap-2">
                                                                <input inputMode="decimal" value={valorEdit} onChange={(e) => setValorEdit(e.target.value)}
                                                                    placeholder={`mínimo ${fmt(principal)}`}
                                                                    className="h-10 rounded-xl px-3 text-[14px] font-bold outline-none" style={{ background: cor.fundo, color: cor.texto, border: `2px solid ${bordaCampo}` }} />
                                                                <button type="button" onClick={() => oferecer(c.appId, principal)} disabled={ocupado} className="h-10 rounded-full text-[13px] font-black text-white disabled:opacity-60" style={{ background: GRADIENT }}>
                                                                    {ocupado ? 'Enviando…' : 'Oferecer'}
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                            )}
                        </div>
                    </div>
                ) : escolhendo && temPonto(partida) && temPonto(chegada) ? (
                /* escolhendo o carro: a folha mostra SÓ a lista de carros (sem o resumo da corrida nem o recado) */
                <div className="p-4 flex flex-col gap-3 flex-shrink-0">
                    <ListaCarros cor={cor} origem={partida} destino={chegada} tipo={veiculo ?? 'carro'} busy={enviando} onEscolher={pedirComCarro} onVoltar={() => setEscolhendo(false)} />
                </div>
                ) : (
                <>
                <div className="p-4 flex flex-col gap-3 flex-shrink-0">
                    {/* cabeçalho: voltar; de onde sai e para onde vai em texto; e, na mesma linha, os ícones já escolhidos */}
                    <div className="flex items-start gap-3">
                        <button type="button" onClick={() => router.push('/homepage')}
                            aria-label="Voltar" className="h-10 w-10 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: LARANJA }}>
                            <ChevronLeft size={22} color="#ffffff" />
                        </button>
                        {(!partida && !chegada) || etapa === 'chegada' || marcando ? (
                            <span className="text-[18px] font-black" style={{ color: pergunta }}>Pedir motorista</span>
                        ) : (
                            /* cada endereço escolhido é o seu próprio cartão; o que está sendo editado pulsa */
                            <div className="flex-1 min-w-0 flex flex-col gap-2">
                                {chegada && (
                                    <button type="button" onClick={() => irPara('chegada')} className="relative text-left min-w-0 flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.cinza, border: `1px solid ${cor.borda}` }}>
                                        <span aria-hidden className="relative flex-shrink-0 w-[14px] h-[16px]"><BandeiraChegada /></span>
                                        <span className="relative min-w-0 flex-1">
                                            <span className="block text-[10px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Para onde vai?</span>
                                            <span className="block text-[15px] font-bold truncate" style={{ color: cor.texto }}>{curto(chegada.address)}</span>
                                        </span>
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                    {/* (marcando no mapa, a folha fica só com a pergunta e os botões: o mapa ganha a tela) */}
                    {/* linha de baixo: a partida ocupa a largura toda; veículo e pagamento ficam lado a lado */}
                    {!marcando && (chegada || partida) && (
                        <div className="flex flex-col gap-2">
                            {partida && etapa !== 'partida' && (
                                <button type="button" onClick={() => irPara('partida')} className="relative text-left w-full min-w-0 flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.cinza, border: `1px solid ${cor.borda}` }}>
                                    <span className="relative h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ background: COR_PARTIDA }} />
                                    <span className="relative min-w-0 flex-1">
                                        <span className="block text-[10px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>De onde você sai?</span>
                                        <span className="block text-[15px] font-bold truncate" style={{ color: cor.texto }}>{curto(partida.address)}</span>
                                    </span>
                                </button>
                            )}
                            {((veiculo && etapa !== 'veiculo') || (pagamento && etapa !== 'pagamento')) && (
                                <div className="grid grid-cols-2 gap-2">
                                    {veiculo && etapa !== 'veiculo' && (
                                        <button type="button" onClick={() => irPara('veiculo')} aria-label="Trocar veículo" className="relative text-left min-w-0 flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.cinza, border: `1px solid ${cor.borda}` }}>
                                            <img src={`/icones/${veiculo === 'moto' ? 'moto' : veiculo === 'bicicleta' ? 'bicicleta' : veiculo === 'qualquer' ? 'todos' : 'carro'}-3d.png`} alt="" className="h-7 w-7 object-contain flex-shrink-0" />
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[10px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Veículo</span>
                                                <span className="block text-[15px] font-bold truncate" style={{ color: cor.texto }}>{veiculo === 'carro' ? 'Carro' : veiculo === 'moto' ? 'Moto' : veiculo === 'bicicleta' ? 'Bicicleta' : 'Tanto faz'}</span>
                                            </span>
                                        </button>
                                    )}
                                    {pagamento && etapa !== 'pagamento' && (
                                        <button type="button" onClick={() => irPara('pagamento')} aria-label="Trocar pagamento" className="relative text-left min-w-0 flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.cinza, border: `1px solid ${cor.borda}` }}>
                                            <img src={pagamento === 'pix' ? '/icones/pix-3d.png' : pagamento === 'dinheiro' ? '/icones/dinheiro-3d.png' : '/icones/cartao-3d.png'} alt="" className="h-7 w-7 object-contain flex-shrink-0" />
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[10px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Pagamento</span>
                                                <span className="block text-[15px] font-bold truncate" style={{ color: cor.texto }}>{pagamento === 'pix' ? 'Pix' : pagamento === 'dinheiro' ? 'Dinheiro' : 'Cartão'}</span>
                                            </span>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                    {etapa === 'partida' && (
                        <span className="text-[22px] font-black leading-tight" style={{ color: cor.texto }}>De onde você sai?</span>
                    )}
                    {etapa === 'chegada' && (
                        <span className="text-[22px] font-black leading-tight" style={{ color: cor.texto }}>Para onde vai?</span>
                    )}
                    {(etapa === 'partida' || etapa === 'chegada') && (
                        <>
                                {/* as sugestões ficam numa linha que desliza para o lado: só a rua e o número (sem bairro nem cidade) */}
                            {!marcando && busca.trim().length > 0 && busca.trim().length < 3 && (
                                <span className="text-[12px] font-bold px-1" style={{ color: cor.sub }}>Digite pelo menos 3 letras</span>
                            )}
                            {/* as sugestões da busca: uma lista vertical, com a rua e o número legíveis e o bairro embaixo (como antes) */}
                            {semResultado && busca.trim().length >= 3 && !marcando && (
                                <span className="text-[12px] font-bold px-1" style={{ color: cor.sub }}>Não achei esse endereço. Escreva a rua com o bairro, ou marque no mapa.</span>
                            )}
                            {!marcando && sugestoes.length > 0 && busca.trim().length >= 3 && (
                                <div className="flex flex-col rounded-2xl overflow-hidden" style={{ background: cor.fundo, border: `1px solid ${cor.borda}` }}>
                                    {sugestoes.slice(0, 6).map((s, i) => (
                                        <button key={`s-${i}`} type="button" disabled={resolvendo} onClick={() => escolherLugar(s)}
                                            className="flex items-start gap-3 px-3 py-2.5 text-left" style={{ borderTop: i > 0 ? `1px solid ${cor.borda}` : 'none' }}>
                                            <MapPin size={16} color={LARANJA} className="flex-shrink-0 mt-0.5" />
                                            <span className="min-w-0 flex flex-col">
                                                <span className="text-[15px] font-black leading-snug" style={{ color: cor.texto }}>{s.title}</span>
                                                {s.sub && <span className="text-[12px] font-semibold leading-snug" style={{ color: cor.sub }}>{s.sub}</span>}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                            {!marcando && (
                            <div className="flex items-center gap-2 rounded-2xl px-3 h-12" style={{ background: cor.fundo, border: `2px solid ${bordaCampo}` }}>
                                {/* à esquerda do campo: bolinha verde na partida, bandeira (como a do mapa) na chegada */}
                                {etapa === 'partida' ? (
                                    <span aria-hidden className="flex-shrink-0 h-3 w-3 rounded-full" style={{ background: COR_PARTIDA }} />
                                ) : (
                                    <span aria-hidden className="flex-shrink-0 w-[14px] h-[16px]"><BandeiraChegada /></span>
                                )}
                                <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} enterKeyHint="search" onKeyDown={(e) => { if (e.key === 'Enter' && sugestoes[0]) escolherLugar(sugestoes[0]) }} placeholder={etapa === 'partida' ? 'Endereço de partida' : 'Endereço de chegada'} className="flex-1 bg-transparent outline-none text-[15px] font-bold" style={{ color: bordaCampo }} />
                                {busca && <button onClick={() => setBusca('')} aria-label="Limpar"><X size={16} color={cor.sub} /></button>}
                            </div>
                            )}
                            {!marcando && busca.trim().length === 0 && recentesDaVez.length > 0 && (
                                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
                                    {recentesDaVez.map((l, i) => (
                                        <button key={`r-${i}`} type="button" disabled={resolvendo} onClick={() => escolherRecente(l)}
                                            className="flex-shrink-0 flex items-center gap-1.5 h-10 px-3 rounded-full text-[13px] font-bold max-w-[240px]" style={{ background: cor.fundo, border: `1px solid ${cor.borda}`, color: cor.texto }}>
                                            <Clock size={14} color={LARANJA} className="flex-shrink-0" />
                                            <span className="truncate">{l.address.split(',')[0]}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                            {marcando ? (
                                <div className="flex items-center gap-2">
                                    <button type="button" onClick={() => { marcandoRef.current = false; setMarcando(false) }} className="h-12 px-5 rounded-full text-[14px] font-black" style={{ background: 'transparent', color: cor.texto, border: `2px solid ${cor.borda}` }}>Cancelar</button>
                                    <button type="button" onClick={confirmarNoMapa} disabled={resolvendo} className="h-12 flex-1 rounded-full text-[15px] font-black text-white disabled:opacity-60" style={{ background: GRADIENT }}>{resolvendo ? 'Vendo o endereço…' : 'Usar este ponto'}</button>
                                </div>
                            ) : (
                                <div className="flex items-center justify-center gap-6 flex-wrap">
                                    <button type="button" onClick={usarGps} disabled={resolvendo} className="text-[13px] font-bold underline underline-offset-4 disabled:opacity-60" style={{ color: LARANJA }}>{resolvendo ? 'Localizando…' : 'Minha localização'}</button>
                                    <button type="button" onClick={() => { marcandoRef.current = true; setMarcando(true) }} className="text-[13px] font-bold underline underline-offset-4" style={{ color: LARANJA }}>Marcar no mapa</button>
                                    {etapa === 'chegada' && !chegada && (
                                        <button type="button" onClick={() => router.push('/pedir-motorista?tipo=objeto')} className="text-[13px] font-bold underline underline-offset-4" style={{ color: LARANJA }}>Enviar objeto ou animal</button>
                                    )}
                                    {jaRespondido && !pronto && (
                                        <button type="button" onClick={() => proxima(etapa)} className="text-[13px] font-bold underline underline-offset-4" style={{ color: LARANJA }}>Manter {curto((etapa === 'partida' ? partida : chegada)?.address).slice(0, 24)}</button>
                                    )}
                                </div>
                            )}
                        </>
                    )}

                    {etapa === 'veiculo' && (
                        <>
                            <span className="text-[20px] font-black leading-tight" style={{ color: pergunta }}>{TITULO.veiculo}</span>
                            <div className="grid grid-cols-4 gap-2">
                                {VEICULOS.map((v) => (
                                    <button key={v.id} onClick={() => { setVeiculo(v.id); proxima('veiculo') }}
                                        className="flex flex-col items-center justify-center gap-1 rounded-2xl py-2 transition-transform active:scale-95"
                                        style={{ background: cor.cinza, border: `2px solid ${veiculo === v.id ? LARANJA : 'transparent'}` }}>
                                        {v.kind ? (
                                            <img src={`/icones/${v.kind === 'carro' ? 'carro' : v.kind === 'moto' ? 'moto' : 'bicicleta'}-3d.png`} alt="" className="h-12 w-12 object-contain" />
                                        ) : (
                                            <img src="/icones/todos-3d.png" alt="" className="h-12 w-12 object-contain" />
                                        )}
                                        <span className="text-[12px] font-black" style={{ color: cor.texto }}>{v.label}</span>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}

                    {etapa === 'pagamento' && (
                        <>
                            <span className="text-[20px] font-black leading-tight" style={{ color: pergunta }}>{TITULO.pagamento}</span>
                            <div className="grid grid-cols-3 gap-2">
                                {PAGAMENTOS.map((pg) => (
                                    <button key={pg.id} onClick={() => { setPagamento(pg.id); proxima('pagamento') }}
                                        className="flex flex-col items-center justify-center gap-1 rounded-2xl py-3 transition-transform active:scale-95"
                                        style={{ background: cor.cinza, border: `2px solid ${pagamento === pg.id ? LARANJA : 'transparent'}` }}>
                                        <img src={pg.id === 'pix' ? '/icones/pix-3d.png' : pg.id === 'dinheiro' ? '/icones/dinheiro-3d.png' : '/icones/cartao-3d.png'} alt="" className="h-12 w-12 object-contain" />
                                        <span className="text-[12px] font-black" style={{ color: cor.texto }}>{pg.label}</span>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}

                    {etapa === 'recado' && (
                        <>
                            {/* observação: só um link, do mesmo estilo de "Minha localização"; o campo abre só se a pessoa tocar nele */}
                            <div className="flex items-center justify-center gap-6">
                                <button type="button" onClick={() => setObservacaoAberta((v) => !v)} className="text-[13px] font-bold underline underline-offset-4" style={{ color: LARANJA }}>
                                    {recado.trim() ? 'Observação ✓' : 'Observação'}
                                </button>
                            </div>
                            {observacaoAberta && (
                                <textarea value={recado} onChange={(e) => setRecado(e.target.value.slice(0, 200))} rows={2} placeholder="Ponto de referência, portaria…" autoFocus
                                    className="rounded-2xl p-3 text-[13px] font-semibold outline-none resize-none" style={{ background: cor.fundo, color: cor.texto, border: `1px solid ${bordaCampo}` }} />
                            )}
                        </>
                    )}
                    {/* com tudo respondido o botão fica à vista em QUALQUER pergunta: dá para voltar, conferir e seguir sem refazer nada */}
                    {(pronto || etapa === 'recado') && !marcando && (
                        <button type="button" onClick={verCarros} className="h-14 rounded-full text-[15px] font-black text-white" style={{ background: GRADIENT }}>
                            {!pronto ? 'Continuar' : userId ? 'Ver carros e preços' : 'Entrar e ver os preços'}
                        </button>
                    )}
                </div>
                </>)}

            </div>
            </div>
            {fotoAberta && <ImageZoomDialog src={fotoAberta.src} alt={fotoAberta.alt} onClose={fecharFoto} />}
            {vendoAvaliacoes && motorista && ativa?.driver_id && (
                <AvaliacoesMotoristaV4 driverId={ativa.driver_id} nome={motorista.nome} nota={motorista.nota} total={motorista.notas} cor={cor} onFechar={() => setVendoAvaliacoes(false)} />
            )}
            {cancelando && ativa && (
                <JanelaV4 cor={cor} label="Cancelar a corrida" travada={enviando} onFechar={() => setCancelando(false)}>
                    <span className="text-[17px] font-black" style={{ color: cor.texto }}>Cancelar a corrida?</span>
                    <span className="text-[13px] font-semibold" style={{ color: cor.sub }}>{ativa.driver_arrived_at ? 'O motorista já está na partida esperando você.' : ativa.driver_en_route ? 'O motorista já está vindo te buscar.' : 'O motorista já aceitou a sua corrida.'} Ele será avisado do cancelamento.</span>
                    <div className="flex gap-2">
                        <button type="button" disabled={enviando} onClick={() => setCancelando(false)} className="h-12 flex-1 rounded-full text-[14px] font-black text-white disabled:opacity-50" style={{ background: LARANJA }}>Manter a corrida</button>
                        <button type="button" disabled={enviando} onClick={cancelarAtiva} className="h-12 px-5 rounded-full text-[14px] font-black disabled:opacity-50" style={{ background: 'transparent', color: '#dc2626', border: '2px solid #dc2626' }}>{enviando ? 'Cancelando…' : 'Cancelar'}</button>
                    </div>
                </JanelaV4>
            )}
        </FrameV4>
    )
}
