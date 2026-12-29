'use client'
// "Pedir motorista" da home (/homepage/pedir-motorista), na v4: o mapa em cima (partida, chegada, rota e motoristas por perto)
// e UMA pergunta por vez embaixo. O pedido vai aos motoristas da região (sem motorista escolhido), como na v3.
import React, { useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
// sem o CSS do Mapbox os marcadores (motoristas, rota) não se posicionam sobre o mapa
import 'mapbox-gl/dist/mapbox-gl.css'
import { iconeImagemHtml } from '@/lib/vehicleMarkerIcon'
import { rumoEntre, transformDoIcone } from '@/lib/radarDrivers'
import { ChevronLeft, Car, Bike, Clock, MapPin, Search, X, Banknote, CreditCard, QrCode, Check, Pencil, MessageCircle, Share2 } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import { notifyNewRide } from '@/lib/notifyRideStatus'
import { notifyRideChanged, RIDE_CHANGED_EVENT } from '@/lib/rideEvents'
import { handleShareLink } from '@/lib/share'
import { passengerCounter, NegotiationError } from '@/modules/negotiation'
import { candidatosDaCorrida, useEstadoPedidosV4, degradeDaCor, type Candidato } from '@/v4/pedidosVivosV4'
import CorridaConcluidaV4 from '@/v4/CorridaConcluidaV4'
import { addMapboxCredits } from '@/lib/mapCredits'
import { useActiveDriversLayer } from '@/lib/useActiveDriversLayer'
import { fetchPlaceSuggestions, newSearchSession, retrievePlace, type PlaceSuggestion } from '@/lib/placeSearch'
import { useThemeV4 } from '@/lib/useThemeV4'
import MelhoresVeiculosV4 from '@/v4/MelhoresVeiculosV4'
import { useRouter } from '@/v4/useRouterV4'

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN
const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const CENTRO_PADRAO: [number, number] = [-63.9040, -8.7619] // Porto Velho

type Veiculo = 'carro' | 'moto' | 'bicicleta' | 'qualquer'
type Pagamento = 'pix' | 'dinheiro' | 'cartao'
type Etapa = 'partida' | 'chegada' | 'veiculo' | 'pagamento' | 'recado'
interface Lugar { address: string; lng: number | null; lat: number | null }

const ORDEM: Etapa[] = ['chegada', 'partida', 'veiculo', 'pagamento', 'recado']
const TITULO: Record<Etapa, string> = {
    partida: 'De onde você sai?',
    chegada: 'Para onde vai?',
    veiculo: 'Preferência de veículo?',
    pagamento: 'Como você paga?',
    recado: 'Algum recado para o motorista?',
}
const VEICULOS: { id: Veiculo; label: string; icon: typeof Car; kind: 'carro' | 'moto' | 'bicicleta' | null }[] = [
    { id: 'carro', label: 'Carro', icon: Car, kind: 'carro' },
    { id: 'moto', label: 'Moto', icon: Bike, kind: 'moto' },
    { id: 'bicicleta', label: 'Bicicleta', icon: Bike, kind: 'bicicleta' },
    { id: 'qualquer', label: 'Tanto faz', icon: Car, kind: null },
]
const PAGAMENTOS: { id: Pagamento; label: string; icon: typeof Car }[] = [
    { id: 'pix', label: 'Pix', icon: QrCode },
    { id: 'dinheiro', label: 'Dinheiro', icon: Banknote },
    { id: 'cartao', label: 'Cartão', icon: CreditCard },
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
const CORES_VEICULO: Record<Veiculo, string> = { carro: '#3b82f6', moto: '#a855f7', bicicleta: '#eab308', qualquer: '#64748b' }
const CORES_PAGAMENTO: Record<Pagamento, string> = { pix: '#14b8a6', dinheiro: '#84cc16', cartao: '#6366f1' }

// distância, tempo e o desenho da rota pela rua (Mapbox Directions); sem resposta = null
// nome do ponto tocado no mapa (rua, bairro); sem resposta, fica "Ponto no mapa"
// posição de um endereço digitado (Geocoding), perto de Porto Velho; usada quando a busca não devolve a coordenada
async function geocodificar(texto: string): Promise<{ lat: number; lng: number } | null> {
    if (!TOKEN || !texto.trim()) return null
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
    const { userId } = useProfile()
    // a corrida que chegou ao destino (e ainda não foi fechada): o cartão fica até a pessoa tocar em fechar
    const { concluida: corridaConcluida } = useEstadoPedidosV4()

    const folhaRef = useRef<HTMLDivElement>(null)
    const trajetoRef = useRef<[number, number][] | null>(null)
    const [partida, setPartida] = useState<Lugar | null>(null)
    const [chegada, setChegada] = useState<Lugar | null>(null)
    const [veiculo, setVeiculo] = useState<Veiculo | null>(null)
    const [pagamento, setPagamento] = useState<Pagamento | null>(null)
    const [recado, setRecado] = useState('')
    const [etapa, setEtapa] = useState<Etapa>('chegada')
    // "Marcar no mapa": a próxima toque no mapa vira o ponto da pergunta da vez
    const [marcando, setMarcando] = useState(false)
    const marcandoRef = useRef(false)
    marcandoRef.current = marcando
    const etapaRef = useRef<Etapa>('chegada')
    etapaRef.current = etapa
    const [busca, setBusca] = useState('')
    const [sugestoes, setSugestoes] = useState<PlaceSuggestion[]>([])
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
    const [ativa, setAtiva] = useState<{ id: string; origin_address: string; destination_address: string; status: string; driver_en_route?: boolean; driver_arrived_at?: string | null; ride_started_at?: string | null; driver_id?: string | null; share_token?: string | null; origin_lat?: number | null; origin_lng?: number | null; destination_lat?: number | null; destination_lng?: number | null } | null | undefined>(undefined)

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

    const { counts, drivers: motoristasNoMapa } = useActiveDriversLayer({ map: mapa, mapReady: mapaPronto, enabled: ativa?.status !== 'accepted', corDoTipo: (k) => COR_POR_TIPO[k] ?? COR_POR_TIPO.carro, focus: partida?.lng != null && partida?.lat != null ? [partida.lng, partida.lat] : null })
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

    // toque no mapa, com "Marcar no mapa" ligado, escolhe o ponto da pergunta da vez
    useEffect(() => {
        const map = mapRef.current
        if (!map || !mapaPronto) return
        const aoTocar = (ev: mapboxgl.MapMouseEvent) => {
            if (!marcandoRef.current) return
            void pontoEscolhido(ev.lngLat.lng, ev.lngLat.lat)
        }
        map.on('click', aoTocar)
        return () => { map.off('click', aoTocar) }
    }, [mapaPronto])

    // leva o ponto para o centro da área que sobra acima da folha (não para o centro da tela, que a folha cobre)
    const voarPara = (lng: number, lat: number) => {
        const map = mapRef.current
        if (!map) return
        // a folha pode ser mais alta que o mapa: a reserva de baixo fica no máximo na metade, para o ponto sempre caber em cima
        const alturaMapa = map.getContainer().clientHeight
        const folha = Math.min(folhaRef.current?.offsetHeight ?? 320, alturaMapa * (ativa ? 0.66 : 0.5))
        map.flyTo({ center: [lng, lat], zoom: 15, duration: 600, padding: { top: 72, bottom: folha + 12, left: 24, right: 24 } })
    }

    // enquadramento: o trajeto inteiro cabe na área do mapa que sobra entre o topo (Outdoor e título)
    // e a folha de baixo (medida de verdade, porque ela muda de altura a cada pergunta)
    const enquadrar = () => {
        const map = mapRef.current
        if (!map || !mapaPronto || partida?.lng == null || partida?.lat == null || chegada?.lng == null || chegada?.lat == null) return
        const b = new mapboxgl.LngLatBounds([partida.lng, partida.lat], [partida.lng, partida.lat]).extend([chegada.lng, chegada.lat])
        trajetoRef.current?.forEach((c) => b.extend(c))
        // o motorista entra no enquadramento quando já está no mapa (a câmera não o persegue a cada 4 s)
        if (motoristaPosRef.current) b.extend([motoristaPosRef.current.lng, motoristaPosRef.current.lat])
        // a altura de verdade da folha (sem limite): o trajeto cabe no que sobra acima dela
        const folha = folhaRef.current?.offsetHeight ?? 320
        // sem o Outdoor o topo fica livre: o trajeto sobe e cresce; a folha embaixo continua reservada
        // com uma corrida não há Outdoor: o topo fica mais livre e o trajeto ocupa o que sobrou do mapa
        const topo = ativa ? 56 : ORDEM.indexOf(etapaRef.current) < ORDEM.indexOf('partida') ? 130 : 72
        map.fitBounds(b, { padding: { top: topo, bottom: folha + 64, left: 24, right: 24 }, maxZoom: 17, duration: 600 })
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
            rota(partida, chegada).then((r) => {
                if (!r) return
                fonte?.setData({ type: 'Feature', properties: {}, geometry: r.geojson })
                trajetoRef.current = r.geojson.coordinates as [number, number][]
                enquadrarRef.current()
            })
        } else {
            trajetoRef.current = null
            fonte?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } })
            if (partida?.lng != null && partida?.lat != null) voarPara(partida.lng, partida.lat)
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
    type FichaMotorista = { nome: string; foto?: string; corridas: number; nota: number | null; notas: number; carro: string; cor: string | null; placa: string | null; tipo: string }
    const [motorista, setMotorista] = useState<FichaMotorista | null>(null)
    const corTipo = corDoTipo(motorista?.tipo)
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
            const veiculo = (veiculos as any[] | null)?.[0]
            const st = Array.isArray(stats) ? (stats as any[])[0] : null
            const avatar = (perfil as any)?.avatar_url as string | undefined
            setMotorista({
                nome: (perfil as any)?.name || 'Motorista',
                foto: avatar ? supabase.storage.from('avatars').getPublicUrl(avatar).data.publicUrl : undefined,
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
    }, [ativa?.driver_id])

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

    // a folha muda de altura a cada pergunta: refaz o enquadramento para o trajeto não ficar escondido embaixo dela
    useEffect(() => {
        const el = folhaRef.current
        if (!el || typeof ResizeObserver === 'undefined') return
        const ro = new ResizeObserver(() => enquadrarRef.current())
        ro.observe(el)
        return () => ro.disconnect()
    }, [mapaPronto])

    // sugestões de endereço
    useEffect(() => {
        if (etapa !== 'partida' && etapa !== 'chegada') return
        const termo = busca.trim()
        if (termo.length < 3) { setSugestoes([]); return }
        const t = setTimeout(async () => {
            const lista = await fetchPlaceSuggestions(termo, partida?.lng != null && partida?.lat != null ? { lat: partida.lat as number, lng: partida.lng as number } : null, sessao.current).catch(() => [])
            setSugestoes(lista)
        }, 300)
        return () => clearTimeout(t)
    }, [busca, etapa, partida])

    // uma corrida em andamento: mostra o estado em vez das perguntas
    useEffect(() => {
        if (!userId) { setAtiva(null); return }
        supabase.from('ride_requests').select('id, origin_address, destination_address, origin_lat, origin_lng, destination_lat, destination_lng, status, driver_en_route, driver_arrived_at, ride_started_at, driver_id, share_token')
            .eq('requester_id', userId).in('status', ['pending', 'accepted']).is('order_id', null)
            .order('created_at', { ascending: false }).limit(1).maybeSingle()
            .then(({ data }) => {
                const d = (data as any) ?? null
                setAtiva(d)
                // a corrida pedida volta com o trajeto (partida e chegada) no mapa, mesmo depois de recarregar a página
                if (d?.origin_lat != null && d?.origin_lng != null) setPartida({ address: d.origin_address, lat: d.origin_lat, lng: d.origin_lng })
                if (d?.destination_lat != null && d?.destination_lng != null) setChegada({ address: d.destination_address, lat: d.destination_lat, lng: d.destination_lng })
            })
    }, [userId])


    const irPara = (e: Etapa) => { setEtapa(e); setBusca(''); setSugestoes([]); sessao.current = newSearchSession() }
    const proxima = (atual: Etapa) => { const i = ORDEM.indexOf(atual); if (i < ORDEM.length - 1) irPara(ORDEM[i + 1]) }

    // o ponto escolhido (toque no mapa ou GPS) vira partida ou chegada, com o nome da rua quando o mapa conhece
    const pontoEscolhido = async (lng: number, lat: number, gps = false) => {
        const e = etapaRef.current
        const address = await enderecoDoPonto(lng, lat)
        const p: Lugar = { address: gps && address === 'Ponto no mapa' ? 'Minha localização' : address, lng, lat }
        marcandoRef.current = false
        setMarcando(false)
        if (e === 'partida') setPartida(p)
        else setChegada(p)
        voarPara(lng, lat)
        proxima(e)
    }
    const usarGps = () => {
        if (!navigator.geolocation) { toast.error('Este aparelho não informou a localização'); return }
        navigator.geolocation.getCurrentPosition(
            (pos) => { void pontoEscolhido(pos.coords.longitude, pos.coords.latitude, true) },
            () => toast.error('Não consegui sua localização. Permita o acesso ou marque no mapa.'),
            { enableHighAccuracy: true, timeout: 10000 },
        )
    }

    const escolherLugar = async (s: PlaceSuggestion) => {
        const lugar = await retrievePlace(s, sessao.current).catch(() => null)
        // sem a posição do Search Box, usa a do Geocoding (já vinda na sugestão ou buscada pelo nome)
        let lat: number | null = lugar?.lat ?? s.lat ?? null
        let lng: number | null = lugar?.lng ?? s.lng ?? null
        if (lat == null || lng == null) {
            const pos = await geocodificar(s.label).catch(() => null)
            lat = pos?.lat ?? null
            lng = pos?.lng ?? null
        }
        const p: Lugar = { address: lugar?.label ?? s.label ?? s.title, lng, lat }
        if (etapa === 'partida') setPartida(p)
        else setChegada(p)
        if (lat != null && lng != null) voarPara(lng, lat)
        proxima(etapa)
    }

    const pronto = !!partida && !!chegada && !!veiculo && !!pagamento
    const enviar = async () => {
        if (!pronto || !partida || !chegada || !veiculo || !pagamento) return
        if (!userId) { router.push(`/login?redirect=${encodeURIComponent('/homepage/pedir-motorista')}`); return }
        setEnviando(true)
        try {
            const km = await rota(partida, chegada)
            const { data, error } = await supabase.from('ride_requests').insert({
                requester_id: userId,
                ride_type: 'pessoa',
                origin_address: partida.address,
                destination_address: chegada.address,
                origin_lat: partida.lat, origin_lng: partida.lng,
                destination_lat: chegada.lat, destination_lng: chegada.lng,
                notes: recado.trim() || null,
                status: 'pending',
                passenger_count: 1,
                vehicle_type: veiculo,
                payment_method: pagamento,
                distance_km: km?.distanceKm ?? null,
                duration_min: km?.durationMin ?? null,
            }).select('id').single()
            if (error) throw error
            notifyNewRide((data as any).id)
            notifyRideChanged()
            toast.success('Pedido enviado', { description: 'Assim que um motorista se candidatar, você escolhe.' })
            setAtiva({ id: (data as any).id, origin_address: partida.address, destination_address: chegada.address, status: 'pending' })
        } catch (err: any) {
            if (err?.code === '23505') toast.error('Você já tem um pedido de corrida em andamento.')
            else toast.error('Não deu para pedir agora: ' + (err?.message || 'tente de novo'))
        } finally {
            setEnviando(false)
        }
    }

    // candidatos da corrida pedida: atualiza a cada 4 s e quando a corrida muda (um motorista se candidata, é escolhido, cancela)
    const [candidatos, setCandidatos] = useState<Candidato[]>([])
    const [ocupadoCand, setOcupadoCand] = useState<string | null>(null)
    const ativaId = ativa?.id ?? null
    const ativaStatus = ativa?.status ?? null
    useEffect(() => {
        if (!ativaId) { setCandidatos([]); return }
        let vivo = true
        const tick = async () => {
            const { data } = await supabase.from('ride_requests').select('id, origin_address, destination_address, origin_lat, origin_lng, destination_lat, destination_lng, status, driver_en_route, driver_arrived_at, ride_started_at, driver_id, share_token').eq('id', ativaId).maybeSingle()
            if (!vivo) return
            if (!data || !['pending', 'accepted'].includes((data as any).status)) { setAtiva(null); return }
            const novo = data as any
            setAtiva((prev) => (prev && JSON.stringify(prev) === JSON.stringify(novo) ? prev : novo))
            if ((data as any).status === 'pending') {
                const lista = await candidatosDaCorrida(ativaId)
                if (vivo) setCandidatos(lista)
            }
        }
        tick()
        const t = setInterval(tick, 4000)
        const aoMudar = () => { tick() }
        window.addEventListener(RIDE_CHANGED_EVENT, aoMudar)
        return () => { vivo = false; clearInterval(t); window.removeEventListener(RIDE_CHANGED_EVENT, aoMudar) }
    }, [ativaId, ativaStatus])

    // conversa com o motorista escolhido (a mesma função de conversa do resto do app)
    const [conversando, setConversando] = useState(false)
    const conversarMotorista = async () => {
        if (!ativa?.driver_id) return
        setConversando(true)
        const { data, error } = await supabase.rpc('start_conversation', { p_owner_profile: ativa.driver_id, p_store: null })
        setConversando(false)
        if (error || !data) { toast.error(error?.message || 'Não foi possível abrir a conversa'); return }
        router.push(`/conversas?c=${data}`)
    }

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
                if (!row || !['pending', 'accepted'].includes(row.status)) { setAtiva(null); return }
                setAtiva((prev) => (prev ? { ...prev, status: row.status, driver_en_route: row.driver_en_route, driver_arrived_at: row.driver_arrived_at, ride_started_at: row.ride_started_at } : prev))
            })
            .subscribe()
        return () => { void supabase.removeChannel(canal) }
    }, [ativaId])

    const cancelarAtiva = async () => {
        if (!ativa) return
        // quem pediu a corrida se identifica como 'requester' (o banco não aceita outro valor)
        const { data, error } = await supabase.from('ride_requests').update({ status: 'cancelled', cancelled_by: 'requester' }).eq('id', ativa.id).select('id')
        if (error) { toast.error(`Não deu para cancelar: ${error.message}`); return }
        if (!data || data.length === 0) { toast.error('Esta corrida já não pode ser cancelada.'); return }
        notifyRideChanged()
        // a corrida cancelada sai do mapa (trajeto e pontos) e a câmera volta para os motoristas disponíveis
        setPartida(null)
        setChegada(null)
        // as respostas do pedido também voltam ao início (veículo, pagamento e recado), senão o cabeçalho continua mostrando-as
        setVeiculo(null)
        setPagamento(null)
        setRecado('')
        setBusca('')
        setSugestoes([])
        irPara('partida')
        enquadrouMotoristasRef.current = false
        setAtiva(null)
    }

    // resumo de cada resposta (toque volta para a pergunta)
    const resposta: Record<Etapa, string | null> = {
        partida: partida?.address ?? null,
        chegada: chegada?.address ?? null,
        veiculo: veiculo ? VEICULOS.find((v) => v.id === veiculo)?.label ?? null : null,
        pagamento: pagamento ? PAGAMENTOS.find((p) => p.id === pagamento)?.label ?? null : null,
        recado: recado.trim() || null,
    }
    const contagemVeiculo = (k: 'carro' | 'moto' | 'bicicleta' | null) => (k ? counts[k] : (counts.carro ?? 0) + (counts.moto ?? 0) + (counts.bicicleta ?? 0))

    // respostas já dadas, só o texto (sem a pergunta), uma por cartão; toque volta para a pergunta
    const curto = (t: string | null | undefined) => (t ?? '').split(',')[0].trim()
    const respostasDadas = ORDEM.filter((e) => e !== etapa && resposta[e]).map((e) => ({
        vai: e,
        texto: e === 'partida' || e === 'chegada' ? curto(resposta[e]) : (resposta[e] as string),
    }))
    const cartaoPartida = respostasDadas.find((r) => r.vai === 'partida') ?? null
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
    // quanto falta para o motorista chegar na partida (linha reta x 1,3, a 30 km/h, como na estimativa do app)
    const etaTexto = (() => {
        if (!corridaAceita || corridaIniciada || !motoristaPos || partida?.lat == null || partida?.lng == null) return null
        const m = Math.max(1, Math.round((distanciaMetros(motoristaPos, { lat: partida.lat, lng: partida.lng }) * 1.3) / 1000 / 30 * 60))
        return m <= 1 ? 'Chega agora' : `Chega em ~${m} min`
    })()
    // o Outdoor some assim que a pessoa começa a escrever o destino (ou depois)
    // e some assim que algo é digitado em qualquer campo
    // com um motorista aceito o mapa mostra só os dois e o trajeto: sem o Outdoor nem os outros motoristas
    const outdoorVisivel = ORDEM.indexOf(etapa) < ORDEM.indexOf('partida') && busca.trim().length === 0 && !ativa


    return (
        <FrameV4>
            {/* o mapa ocupa a tela toda (de ponta a ponta); o voltar flutua sobre ele; as perguntas sobem como uma folha por baixo */}
            <div className="relative -mx-4 -mt-4 overflow-hidden" style={{ height: 'calc(100dvh - 4px - var(--v4-barra-h, 0px) - var(--staging-banner-h, 0px))' }}>
                {/* o CSS do Mapbox põe position: relative no contêiner do mapa; por isso a posição vai inline */}
                <div ref={mapaRef} className="overflow-hidden" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
                {pinos.map((p) => p.k === 'c' ? (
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

                {/* os melhores veículos por perto flutuam em cima do mapa; tocar num leva à página do veículo */}
                {/* a faixa de motoristas (só as fotos) flutua em cima do mapa */}
                {outdoorVisivel && motoristasNoMapa.length > 0 && (
                    <div className="absolute z-10 overflow-hidden" style={{ left: 16, right: 0, top: 12, maxWidth: 'calc(100% - 16px)' }}>
                        <MelhoresVeiculosV4 drivers={motoristasNoMapa} onOpen={(d) => { if (d.vehicleSlug) router.push(`/${d.vehicleSlug}`) }} />
                    </div>
                )}

                {/* a folha de perguntas, colada embaixo: o Outdoor de motoristas, as etapas e o input de busca */}
                <div ref={folhaRef} className={`absolute inset-x-0 z-10 flex flex-col gap-2 rounded-t-3xl overflow-hidden ${ativa || corridaConcluida ? 'px-0 pt-0 pb-0' : 'px-3 pt-3 pb-4'}`}
                    style={{ bottom: 0, background: ativa ? degradeDaCor(estadoCor.cor, true) : cor.fundo, boxShadow: '0 -8px 24px rgba(0,0,0,0.12)', borderTop: `1px solid ${cor.borda}` }}>

                {/* corrida pedida: o acompanhamento fica no próprio card de baixo, com o mapa por trás (não abre outra página) */}
                {!ativa && corridaConcluida ? (
                    <CorridaConcluidaV4 corrida={corridaConcluida} />
                ) : ativa ? (
                    <div className="overflow-hidden" style={{ background: ativa.status === 'pending' ? degradeDaCor(COR_PENDENTE, true) : cor.fundo }}>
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
                                <button onClick={cancelarAtiva} className="h-8 px-3 rounded-full text-[12px] font-black flex-shrink-0" style={{ background: 'rgba(0,0,0,0.12)', color: '#000000' }}>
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
                            {ativa.status !== 'completed' && (
                                <button onClick={cancelarAtiva} className="h-8 px-3 rounded-full text-[12px] font-black flex-shrink-0" style={{ background: textoFaixa === '#000000' ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.22)', color: textoFaixa }}>
                                    Cancelar
                                </button>
                            )}
                        </div>
                        )}

                        <div className="p-4 flex flex-col gap-3">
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
                            {/* o motorista que aceitou: foto, carro, nota e a placa em destaque */}
                            {motorista && ativa.status !== 'pending' && (
                                <div className="flex items-center gap-3">
                                    <div className="h-14 w-14 rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center text-[16px] font-black text-white" style={{ background: '#16a34a', boxShadow: `0 0 0 3px ${estadoCor.cor}` }}>
                                        {motorista.foto ? <img src={motorista.foto} alt="" className="h-full w-full object-cover" /> : motorista.nome.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="text-[16px] font-black truncate" style={{ color: cor.texto }}>{motorista.nome}</div>
                                        <div className="text-[13px] font-semibold truncate" style={{ color: cor.sub }}>{[motorista.carro, motorista.cor].filter(Boolean).join(' · ')}</div>
                                        <div className="text-[12px] font-bold" style={{ color: cor.sub }}>★ {motorista.nota != null ? motorista.nota.toFixed(1).replace('.', ',') : 'novo'}{motorista.notas > 0 ? ` (${motorista.notas})` : ''} · {motorista.corridas} corridas</div>
                                    </div>
                                    {motorista.placa && (
                                        <span className="px-2.5 py-1 rounded-md text-[13px] font-black tracking-wider flex-shrink-0" style={{ background: '#000000', color: '#ffffff' }}>{motorista.placa}</span>
                                    )}
                                </div>
                            )}
                            {/* chegada na partida e situação do carro agora */}
                            {corridaAceita && (
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="rounded-2xl p-3" style={{ background: cor.cinza }}>
                                        <div className="text-[11px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Chegada na partida</div>
                                        <div className="text-[18px] font-black" style={{ color: cor.texto }}>{ativa.driver_arrived_at ? 'Chegou' : etaTexto ?? 'Calculando…'}</div>
                                    </div>
                                    <div className="rounded-2xl p-3" style={{ background: cor.cinza }}>
                                        <div className="text-[11px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Situação</div>
                                        <div className="text-[18px] font-black" style={{ color: cor.texto }}>{!motoristaPos ? 'Sem sinal' : motoristaAndando ? 'Em movimento' : 'Parado'}</div>
                                    </div>
                                </div>
                            )}
                            {/* o trajeto: partida e chegada (depois que um motorista é escolhido; enquanto escolhe, o endereço já está na faixa de cima) */}
                            {ativa.status !== 'pending' && (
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
                            {/* conversar e compartilhar lado a lado, em ícones, para ocupar menos espaço */}
                            {(corridaAceita && ativa.driver_id || ativa.status !== 'pending') && (
                            <div className="flex gap-2">
                                {corridaAceita && ativa.driver_id && (
                                    <button onClick={conversarMotorista} disabled={conversando} aria-label="Falar com o motorista" className="flex-1 h-14 rounded-full flex items-center justify-center gap-2 text-[15px] font-black text-white disabled:opacity-60" style={{ background: estadoCor.cor }}>
                                        <MessageCircle size={20} strokeWidth={2.4} />
                                        {conversando ? 'Abrindo…' : 'Falar com motorista'}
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
                            {/* enquanto ninguém é escolhido: os carros que se candidataram, com o valor de cada um */}
                            {ativa.status === 'pending' && (
                                candidatos.length === 0 ? (
                                    <p className="text-[13px] font-semibold" style={{ color: 'rgba(0,0,0,0.75)' }}>Ainda ninguém se candidatou. Assim que alguém se candidatar, aparece aqui.</p>
                                ) : (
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
                                )
                            )}
                        </div>
                    </div>
                ) : (
                <>
                <div className="p-4 flex flex-col gap-3">
                    {/* cabeçalho: voltar; de onde sai e para onde vai em texto; e, na mesma linha, os ícones já escolhidos */}
                    <div className="flex items-center gap-3">
                        <button type="button" onClick={() => router.push('/homepage')}
                            aria-label="Voltar" className="h-10 w-10 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: LARANJA }}>
                            <ChevronLeft size={22} color="#ffffff" />
                        </button>
                        {!partida && !chegada ? (
                            <span className="text-[18px] font-black" style={{ color: pergunta }}>Pedir motorista</span>
                        ) : (
                            /* cada endereço escolhido é o seu próprio cartão; o que está sendo editado pulsa */
                            <div className="flex-1 min-w-0 flex flex-col gap-2">
                                {chegada && (
                                    <button type="button" onClick={() => irPara('chegada')} className="relative text-left min-w-0 flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.cinza, border: `1px solid ${cor.borda}` }}>
                                        {etapa === 'chegada' && <span className="absolute inset-0 rounded-2xl animate-ping opacity-25" style={{ background: COR_CHEGADA }} />}
                                        <span aria-hidden className="relative flex-shrink-0 w-[14px] h-[16px]"><BandeiraChegada /></span>
                                        <span className="relative min-w-0 flex-1">
                                            <span className="block text-[10px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Para onde vai?</span>
                                            <span className="block text-[15px] font-bold truncate" style={{ color: cor.texto }}>{curto(chegada.address)}</span>
                                        </span>
                                    </button>
                                )}
                                <button type="button" onClick={() => irPara('partida')} className="relative text-left min-w-0 flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.cinza, border: `1px solid ${cor.borda}`, display: partida ? undefined : 'none' }}>
                                    {etapa === 'partida' && <span className="absolute inset-0 rounded-2xl animate-ping opacity-25" style={{ background: COR_PARTIDA }} />}
                                    <span className="relative h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ background: COR_PARTIDA }} />
                                    <span className="relative min-w-0 flex-1">
                                        <span className="block text-[10px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>De onde você sai?</span>
                                        <span className="block text-[15px] font-bold truncate" style={{ color: partida ? cor.texto : cor.sub }}>{partida ? curto(partida.address) : 'Escolha de onde você sai'}</span>
                                    </span>
                                </button>
                            </div>
                        )}
                        {/* ícones já escolhidos: tocar volta para a pergunta daquele item */}
                        {veiculo && etapa !== 'veiculo' && (
                            <button type="button" onClick={() => irPara('veiculo')} aria-label="Trocar veículo" className="h-11 w-11 flex-shrink-0 rounded-xl flex items-center justify-center" style={{ background: cor.cinza }}>
                                <img src={`/icones/${veiculo === 'moto' ? 'moto' : veiculo === 'bicicleta' ? 'bicicleta' : veiculo === 'qualquer' ? 'todos' : 'carro'}-3d.png`} alt="" className="h-9 w-9 object-contain" />
                            </button>
                        )}
                        {pagamento && etapa !== 'pagamento' && (
                            <button type="button" onClick={() => irPara('pagamento')} aria-label="Trocar pagamento" className="h-11 w-11 flex-shrink-0 rounded-xl flex items-center justify-center" style={{ background: cor.cinza }}>
                                <img src={pagamento === 'pix' ? '/icones/pix-3d.png' : pagamento === 'dinheiro' ? '/icones/dinheiro-3d.png' : '/icones/cartao-3d.png'} alt="" className="h-9 w-9 object-contain" />
                            </button>
                        )}
                    </div>
                    {etapa === 'partida' && partida && (
                        <span className="text-[22px] font-black leading-tight" style={{ color: cor.texto }}>De onde você sai?</span>
                    )}
                    {etapa === 'chegada' && (
                        <span className="text-[22px] font-black leading-tight" style={{ color: cor.texto }}>Para onde vai?</span>
                    )}
                    {(etapa === 'partida' || etapa === 'chegada') && (
                        <>
                                {/* as sugestões ficam numa linha que desliza para o lado: só a rua e o número (sem bairro nem cidade) */}
                            {busca.trim().length > 0 && busca.trim().length < 3 && (
                                <span className="text-[12px] font-bold px-1" style={{ color: cor.sub }}>Digite pelo menos 3 letras</span>
                            )}
                            {/* as sugestões da busca: uma lista vertical, com a rua e o número legíveis e o bairro embaixo (como antes) */}
                            {sugestoes.length > 0 && busca.trim().length >= 3 && (
                                <div className="flex flex-col rounded-2xl overflow-hidden" style={{ background: cor.fundo, border: `1px solid ${cor.borda}` }}>
                                    {sugestoes.slice(0, 6).map((s, i) => (
                                        <button key={`s-${i}`} type="button" onClick={() => escolherLugar(s)}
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
                            <div className="flex items-center gap-2 rounded-2xl px-3 h-12" style={{ background: cor.fundo, border: `2px solid ${bordaCampo}` }}>
                                <Search size={18} color={cor.texto} />
                                <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={etapa === 'partida' ? 'De onde você sai?' : 'Para onde vai?'} className="flex-1 bg-transparent outline-none text-[15px] font-bold" style={{ color: bordaCampo }} />
                                {busca && <button onClick={() => setBusca('')} aria-label="Limpar"><X size={16} color={cor.sub} /></button>}
                            </div>
                            {busca.trim().length === 0 && (etapa === 'partida' ? recentes.partida : recentes.chegada.filter((l) => l.address !== partida?.address)).length > 0 && (
                                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
                                    {(etapa === 'partida' ? recentes.partida : recentes.chegada.filter((l) => l.address !== partida?.address)).map((l, i) => (
                                        <button key={`r-${i}`} onClick={() => { if (etapa === 'partida') setPartida(l); else setChegada(l); if (l.lat != null && l.lng != null) voarPara(l.lng, l.lat); proxima(etapa) }}
                                            className="flex-shrink-0 flex items-center gap-1.5 h-10 px-3 rounded-full text-[13px] font-bold max-w-[240px]" style={{ background: cor.fundo, border: `1px solid ${cor.borda}`, color: cor.texto }}>
                                            <Clock size={14} color={LARANJA} className="flex-shrink-0" />
                                            <span className="truncate">{l.address.split(',')[0]}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                            <div className="flex items-center justify-center gap-6">
                                <button type="button" onClick={usarGps} className="text-[13px] font-bold underline underline-offset-4" style={{ color: LARANJA }}>Minha localização</button>
                                <button type="button" onClick={() => setMarcando((v) => !v)} className="text-[13px] font-bold underline underline-offset-4" style={{ color: LARANJA }}>
                                    {marcando ? 'Cancelar' : 'Marcar no mapa'}
                                </button>
                            </div>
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
                            <textarea value={recado} onChange={(e) => setRecado(e.target.value.slice(0, 200))} rows={2} placeholder="Opcional: ponto de referência, portaria…"
                                className="rounded-2xl p-3 text-[14px] font-bold outline-none resize-none" style={{ background: cor.fundo, color: cor.texto, border: `2px solid ${bordaCampo}` }} />
                            <button onClick={enviar} disabled={!pronto || enviando} className="h-14 rounded-full text-[15px] font-black text-white disabled:opacity-50" style={{ background: GRADIENT }}>
                                {enviando ? 'Enviando…' : pronto ? 'Pedir motorista' : 'Falta responder algo acima'}
                            </button>
                        </>
                    )}
                </div>
                </>)}

                {/* as etapas seguintes só aparecem se já foram respondidas; as que ainda faltam ficam escondidas até chegar a vez */}
            </div>
            </div>
        </FrameV4>
    )
}
