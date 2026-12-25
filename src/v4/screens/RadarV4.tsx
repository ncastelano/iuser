'use client'
import { origemSeItem } from '@/lib/itemVisit'
// Radar da v4 (/homepage/radar), remodelado a partir do Radar da v3 (RadarScreen).
// Tudo junto: lojas, produtos, pessoas, motoristas e flashes no mesmo mapa e na mesma fileira, do mais perto ao mais longe.
// Cada marcador tem a borda na cor do seu tipo (laranja loja, azul produto, roxo pessoa, verde motorista, rosa flash).
// Itens no MESMO ponto empilham como na v3: a foto da frente, as outras em leque atrás e um "+N" quando passa de três.
// Os marcadores são desenhados dentro do próprio mapa (camada de ícones), então ficam presos aos locais ao dar zoom.
// Tocar num ponto empilhado filtra a fileira de baixo para os itens daquele ponto. O mapa ocupa a tela toda, no tema da v4.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import Link from 'next/link'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import { Crosshair, Search, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { addMapboxCredits } from '@/lib/mapCredits'
import { parseCoords } from '@/lib/geoParse'
import { haversineKm } from '@/lib/mapboxRoute'
import { loadMyLocation } from '@/lib/myLocation'
import { STORE_PUBLIC_SELECT } from '@/lib/publicColumns'
import { fetchRadarDrivers, type RadarDriverItem } from '@/lib/radarDrivers'
import { fetchRadarFlashes, type RadarFlash } from '@/modules/flash/load'
import { Esqueleto } from '../Esqueleto'
import Outdoor from '@/components/outdoor/Outdoor'
import FrameV4 from './FrameV4'

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const PORTO_VELHO: [number, number] = [-63.9039, -8.7612] // [lng, lat]
const RAIO_KM = 30
const CAMADA = 'radar-grupos'
const FONTE = 'radar-grupos'

type Modo = 'lojas' | 'produtos' | 'pessoas' | 'motoristas' | 'flash'
type Forma = 'quadrado' | 'losango' | 'circulo' | 'triangulo' | 'estrela'
// cada tipo: rótulo, cor da borda no mapa e na fileira, e o formato usado na legenda
const TIPOS: Record<Modo, { rotulo: string; cor: string; forma: Forma; redondo: boolean }> = {
    lojas: { rotulo: 'Loja', cor: LARANJA, forma: 'quadrado', redondo: false },
    produtos: { rotulo: 'Produto', cor: '#3b82f6', forma: 'losango', redondo: false },
    pessoas: { rotulo: 'Pessoa', cor: '#8b5cf6', forma: 'circulo', redondo: true },
    motoristas: { rotulo: 'Motorista', cor: '#16a34a', forma: 'triangulo', redondo: true },
    flash: { rotulo: 'Flash', cor: '#ec4899', forma: 'estrela', redondo: false },
}
const MODOS = Object.keys(TIPOS) as Modo[]

interface Item { id: string; modo: Modo; titulo: string; sub: string; foto: string | null; coords: [number, number]; href: string; km: number | null }

const publicUrl = (bucket: string, path: string | null) => {
    if (!path) return null
    return path.startsWith('http') ? path : supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

// Itens no mesmo ponto (mesma coordenada) viram um grupo; o grupo é chaveado pela coordenada
const chaveDoPonto = (c: [number, number]) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`

export default function RadarV4() {
    const router = useRouter()
    const tema = useTheme((s) => s.current)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7', fundo: '#ffffff' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c', fundo: '#0b0d10' }
    const { userId, loading } = useProfile()

    const [busca, setBusca] = useState('')
    const [grupoAtivo, setGrupoAtivo] = useState<string | null>(null) // ponto empilhado escolhido (filtra a fileira)
    const [tiposAtivos, setTiposAtivos] = useState<Modo[]>(MODOS) // filtros por tipo: começam todos marcados
    const [centro, setCentro] = useState<[number, number] | null>(null) // null = ainda buscando o local
    const [itens, setItens] = useState<Record<Modo, Item[] | null>>({ lojas: null, produtos: null, pessoas: null, motoristas: null, flash: null })
    const mapaEl = useRef<HTMLDivElement>(null)
    const mapa = useRef<mapboxgl.Map | null>(null)
    // grupos atuais, lidos pelos eventos do mapa (inclusive depois de trocar o estilo)
    const gruposRef = useRef<Map<string, Item[]>>(new Map())
    const versaoRef = useRef(0)
    const imagensRef = useRef<Set<string>>(new Set())
    const fotosRef = useRef<Map<string, HTMLImageElement | null>>(new Map())

    // local de referência: o salvo na conta, senão Porto Velho
    useEffect(() => {
        if (loading) return
        let vivo = true
        loadMyLocation(supabase, userId).then((l) => { if (vivo) setCentro(l ? [l.lng, l.lat] : PORTO_VELHO) }).catch(() => { if (vivo) setCentro(PORTO_VELHO) })
        return () => { vivo = false }
    }, [loading, userId])

    // carrega todos os tipos de uma vez; cada um aparece assim que chega
    useEffect(() => {
        if (!centro) return
        let vivo = true
        MODOS.forEach((modo) => {
            carregar(modo, centro, userId)
                .then((lista) => { if (vivo) setItens((s) => ({ ...s, [modo]: lista })) })
                .catch(() => { if (vivo) setItens((s) => ({ ...s, [modo]: [] })) })
        })
        return () => { vivo = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [centro, userId])

    // cria o mapa uma vez; cliques nos grupos e o redesenho ao trocar de estilo
    useEffect(() => {
        if (!mapaEl.current || !centro || mapa.current) return
        const m = new mapboxgl.Map({
            container: mapaEl.current,
            style: claro ? 'mapbox://styles/mapbox/streets-v12' : 'mapbox://styles/mapbox/dark-v11',
            center: centro,
            zoom: 12.5,
            attributionControl: false,
        })
        addMapboxCredits(mapboxgl, m)
        mapa.current = m
        m.on('style.load', () => { imagensRef.current = new Set(); sincronizar(m, gruposRef.current, versaoRef, imagensRef, fotosRef) })
        m.on('click', CAMADA, (e) => {
            const f = e.features?.[0]
            if (!f) return
            const grupo = gruposRef.current.get(String(f.properties?.chave))
            if (!grupo) return
            // tocar num ponto (ou num cluster) mostra o que tem ali embaixo, no lugar do outdoor
            setGrupoAtivo((atual) => (atual === String(f.properties?.chave) ? null : String(f.properties?.chave)))
        })
        m.on('mouseenter', CAMADA, () => { m.getCanvas().style.cursor = 'pointer' })
        m.on('mouseleave', CAMADA, () => { m.getCanvas().style.cursor = '' })
        return () => { m.remove(); mapa.current = null; imagensRef.current = new Set() }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [centro])

    // troca o estilo do mapa com o tema
    useEffect(() => {
        const m = mapa.current
        if (!m) return
        m.setStyle(claro ? 'mapbox://styles/mapbox/streets-v12' : 'mapbox://styles/mapbox/dark-v11')
    }, [claro])

    // todos os tipos juntos
    const todos = useMemo(() => MODOS.filter((m) => tiposAtivos.includes(m)).flatMap((m) => itens[m] || []), [itens, tiposAtivos])
    const carregando = MODOS.some((m) => itens[m] === null)

    // grupos por ponto (a ordem de entrada segue a de `todos`, então o da frente é o mais perto de quem carregou primeiro)
    const grupos = useMemo(() => {
        const porPonto = new Map<string, Item[]>()
        todos.forEach((it) => {
            const k = chaveDoPonto(it.coords)
            porPonto.set(k, [...(porPonto.get(k) || []), it])
        })
        return porPonto
    }, [todos])

    // desenha os grupos no mapa (imagem do grupo + camada de ícones)
    useEffect(() => {
        gruposRef.current = grupos
        const m = mapa.current
        if (!m) return
        // se o estilo ainda está carregando (ou trocando de tema), tenta de novo logo que ele estiver pronto
        let tentativas = 0
        const desenhar = () => {
            if (m.isStyleLoaded()) sincronizar(m, gruposRef.current, versaoRef, imagensRef, fotosRef)
            else if (tentativas++ < 100) setTimeout(desenhar, 150)
        }
        desenhar()
    }, [grupos])

    const ordenados = useMemo(() => {
        const base = !centro ? todos : todos.map((it) => ({ ...it, km: haversineKm(centro, it.coords) })).sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
        const doGrupo = grupoAtivo ? base.filter((it) => chaveDoPonto(it.coords) === grupoAtivo) : base
        const termo = busca.trim().toLowerCase()
        return termo ? doGrupo.filter((it) => it.titulo.toLowerCase().includes(termo) || it.sub.toLowerCase().includes(termo)) : doGrupo
    }, [todos, centro, busca, grupoAtivo])
    const mostrarFileira = Boolean(grupoAtivo || busca.trim())

    const minhaPosicao = () => { if (centro && mapa.current) mapa.current.flyTo({ center: centro, zoom: 13 }) }

    return (
        <FrameV4>
            {/* mapa de fundo: a tela toda */}
            <div className="fixed inset-0 z-0" style={{ background: cor.cinza }}>
                {/* posição e tamanho no estilo: o CSS do Mapbox põe position: relative no mapa e zera a altura se for só classe */}
                <div ref={mapaEl} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
                {!centro && <div className="absolute inset-0"><Esqueleto className="w-full h-full rounded-none" /></div>}
            </div>

            {/* busca no topo */}
            <div className="fixed left-0 right-0 z-[30] px-4 mx-auto max-w-[720px] flex items-center gap-2" style={{ top: 'max(env(safe-area-inset-top), 12px)' }}>
                <label className="flex-1 flex items-center gap-2 h-12 rounded-full px-4 shadow-lg" style={{ background: cor.fundo, border: `1px solid ${cor.borda}` }}>
                    <Search size={18} style={{ color: cor.sub }} />
                    <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar no mapa"
                        aria-label="Buscar no mapa" className="flex-1 bg-transparent outline-none text-[14.5px]" style={{ color: cor.texto }} />
                    {busca && <button onClick={() => setBusca('')} aria-label="Limpar busca" className="w-8 h-8 rounded-full flex items-center justify-center" style={{ color: cor.sub }}><X size={16} /></button>}
                </label>
                <button onClick={minhaPosicao} aria-label="Centralizar no meu local" className="w-12 h-12 rounded-full flex items-center justify-center shadow-lg flex-shrink-0" style={{ background: cor.fundo, color: cor.texto, border: `1px solid ${cor.borda}` }}>
                    <Crosshair size={18} />
                </button>
            </div>

            {/* folha embaixo: o outdoor de lojas por padrão; ao escolher um ponto/cluster (ou buscar), mostra o que tem ali em fileira */}
            <div className="fixed left-0 right-0 z-[40] mx-auto max-w-[720px] rounded-t-3xl shadow-2xl flex flex-col"
                style={{ background: cor.fundo, bottom: 'calc(env(safe-area-inset-bottom) + 72px + var(--staging-banner-h, 0px))' }}>
                {grupoAtivo && (
                    <div className="px-4 pb-2">
                        <button onClick={() => setGrupoAtivo(null)} className="h-8 px-3 rounded-full text-[12px] font-black flex items-center gap-1.5" style={{ background: cor.cinza, color: cor.texto, border: `1px solid ${cor.borda}` }}>
                            Neste ponto · {ordenados.length} <X size={13} />
                        </button>
                    </div>
                )}

                {/* padrão: só o outdoor de lojas */}
                {!mostrarFileira && (
                    <div className="px-4 pb-4">
                        <Outdoor kind="lojas" v4 bare />
                    </div>
                )}

                {/* ponto/cluster escolhido ou busca: o que tem ali, em fileira horizontal, do mais perto ao mais longe */}
                {mostrarFileira && <div className="flex gap-3 overflow-x-auto px-4 pb-3" style={{ scrollbarWidth: 'none', scrollSnapType: 'x mandatory' }}>
                    {carregando && todos.length === 0 ? (
                        [0, 1, 2].map((i) => <Esqueleto key={i} className="h-[112px] w-[200px] flex-shrink-0 rounded-2xl" />)
                    ) : ordenados.length === 0 ? (
                        <div className="rounded-2xl p-5 text-center w-full" style={{ background: cor.cinza }}>
                            <p className="text-[14px] font-black" style={{ color: cor.texto }}>Nada por aqui ainda</p>
                            <p className="text-[12px] mt-1" style={{ color: cor.sub }}>Tente outra busca ou amplie a sua área.</p>
                        </div>
                    ) : ordenados.slice(0, 60).map((it) => {
                        const tipo = TIPOS[it.modo]
                        return (
                            <Link key={`${it.modo}-${it.id}`} href={origemSeItem(it.href, 'radar')} className="flex flex-col gap-2 rounded-2xl p-3 w-[200px] flex-shrink-0 transition active:scale-[0.98]" style={{ background: cor.cinza, scrollSnapAlign: 'start' }}>
                                <span className="flex items-center gap-2.5">
                                    <span className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-white font-black" style={{ background: GRADIENT, border: `2px solid ${tipo.cor}` }}>
                                        {it.foto ? <img src={it.foto} alt="" className="w-full h-full object-cover" loading="lazy" /> : it.titulo.charAt(0).toUpperCase()}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[13.5px] font-black truncate" style={{ color: cor.texto }}>{it.titulo}</span>
                                        <span className="block text-[11.5px] font-semibold truncate" style={{ color: cor.sub }}>{it.sub}</span>
                                    </span>
                                </span>
                                <span className="flex items-center justify-between gap-2">
                                    <span className="flex items-center gap-1.5 text-[11px] font-black" style={{ color: tipo.cor }}>
                                        <Forma forma={tipo.forma} cor={tipo.cor} /> {tipo.rotulo}
                                    </span>
                                    {it.km != null && <span className="text-[12px] font-black" style={{ color: LARANJA }}>{it.km < 1 ? `${Math.round(it.km * 1000)} m` : `${it.km.toFixed(1)} km`}</span>}
                                </span>
                            </Link>
                        )
                    })}
                </div>}

                {/* filtros por tipo: marcados = aparecem no mapa e na fileira; começam todos marcados */}
                <div className="flex items-center gap-2 overflow-x-auto px-4 pb-4" style={{ scrollbarWidth: 'none' }} role="group" aria-label="Filtrar por tipo">
                    {MODOS.map((m) => {
                        const marcado = tiposAtivos.includes(m)
                        const alternar = () => setTiposAtivos((atual) => (atual.includes(m) ? atual.filter((x) => x !== m) : MODOS.filter((x) => x === m || atual.includes(x))))
                        return (
                            <button key={m} type="button" onClick={alternar} aria-pressed={marcado}
                                className="h-9 px-3 rounded-full flex items-center gap-1.5 text-[12px] font-black flex-shrink-0 transition active:scale-[0.97]"
                                style={marcado
                                    ? { background: TIPOS[m].cor, color: '#ffffff', border: `1px solid ${TIPOS[m].cor}` }
                                    : { background: cor.cinza, color: cor.sub, border: `1px solid ${cor.borda}` }}>
                                <Forma forma={TIPOS[m].forma} cor={marcado ? '#ffffff' : TIPOS[m].cor} /> {TIPOS[m].rotulo}
                            </button>
                        )
                    })}
                </div>
            </div>
        </FrameV4>
    )
}

// ===== desenho dos grupos no mapa =====

// Desenha no canvas a imagem de um grupo: a frente (foto ou inicial, borda na cor do tipo), até duas fotos em leque atrás e o "+N"
async function desenharGrupo(grupo: Item[], fotos: Map<string, HTMLImageElement | null>): Promise<ImageData> {
    const W = 120, H = 110
    const c = document.createElement('canvas')
    c.width = W; c.height = H
    const x = c.getContext('2d')!
    const frente = grupo[0]
    const tipo = TIPOS[frente.modo]

    const caixa = async (cx: number, base: number, lado: number, tam: number, item: Item, angulo: number, borda: number, redondo: boolean) => {
        x.save()
        x.translate(cx, base)
        x.rotate(angulo)
        const r = redondo ? tam / 2 : tam * 0.25
        x.beginPath()
        x.roundRect(-tam / 2, -tam, tam, tam, r)
        x.closePath()
        x.save()
        x.clip()
        x.fillStyle = '#ffffff'
        x.fillRect(-tam / 2, -tam, tam, tam)
        const img = item.foto ? await carregarFoto(item.foto, fotos) : null
        if (img) {
            const s = Math.max(tam / img.width, tam / img.height)
            x.drawImage(img, -tam / 2 + (tam - img.width * s) / 2, -tam + (tam - img.height * s) / 2, img.width * s, img.height * s)
        } else {
            x.fillStyle = TIPOS[item.modo].cor
            x.font = `900 ${Math.round(tam * 0.42)}px system-ui, sans-serif`
            x.textAlign = 'center'
            x.textBaseline = 'middle'
            x.fillText(item.titulo.charAt(0).toUpperCase(), 0, -tam / 2)
        }
        x.restore()
        x.lineWidth = borda
        x.strokeStyle = TIPOS[item.modo].cor
        x.beginPath()
        x.roundRect(-tam / 2, -tam, tam, tam, r)
        x.stroke()
        x.restore()
    }

    // os de trás primeiro (ficam embaixo), em leque
    const atras = grupo.slice(1, 3)
    for (let k = 0; k < atras.length; k++) {
        const lado = k === 0 ? -1 : 1
        await caixa(W / 2 + lado * 16, H - 6, lado, 76, atras[k], lado * 0.21, 5, TIPOS[atras[k].modo].redondo)
    }
    await caixa(W / 2, H - 6, 0, 92, frente, 0, 7, tipo.redondo)

    if (grupo.length > 3) {
        x.beginPath()
        x.arc(W - 20, 20, 16, 0, Math.PI * 2)
        x.fillStyle = tipo.cor
        x.fill()
        x.lineWidth = 4
        x.strokeStyle = '#ffffff'
        x.stroke()
        x.fillStyle = '#ffffff'
        x.font = '800 15px system-ui, sans-serif'
        x.textAlign = 'center'
        x.textBaseline = 'middle'
        x.fillText(`+${grupo.length - 3}`, W - 20, 21)
    }
    return x.getImageData(0, 0, W, H)
}

function carregarFoto(url: string, cache: Map<string, HTMLImageElement | null>): Promise<HTMLImageElement | null> {
    if (cache.has(url)) return Promise.resolve(cache.get(url) ?? null)
    return new Promise((resolve) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        // uma foto que demora não pode travar o desenho do mapa: depois de 4 s usa a inicial
        const limite = setTimeout(() => { cache.set(url, null); resolve(null) }, 4000)
        img.onload = () => { clearTimeout(limite); cache.set(url, img); resolve(img) }
        img.onerror = () => { clearTimeout(limite); cache.set(url, null); resolve(null) }
        img.src = url
    })
}

// Registra a imagem de cada grupo no mapa e atualiza a camada de ícones com os pontos
async function sincronizar(
    m: mapboxgl.Map,
    grupos: Map<string, Item[]>,
    versaoRef: React.MutableRefObject<number>,
    imagensRef: React.MutableRefObject<Set<string>>,
    fotosRef: React.MutableRefObject<Map<string, HTMLImageElement | null>>,
) {
    const versao = ++versaoRef.current
    const novas = new Set<string>()
    const pontos: GeoJSON.Feature<GeoJSON.Point>[] = []
    for (const [chave, grupo] of grupos) {
        const id = `radar-grupo-${chave}-${grupo.length}-${grupo[0].foto ? 'f' : 'n'}-${grupo.map((g) => g.modo).join('')}`
        novas.add(id)
        if (!m.hasImage(id)) {
            const img = await desenharGrupo(grupo, fotosRef.current)
            if (versao !== versaoRef.current) return
            m.addImage(id, img, { pixelRatio: 2 })
        }
        pontos.push({ type: 'Feature', geometry: { type: 'Point', coordinates: grupo[0].coords }, properties: { chave, icone: id } })
    }
    if (versao !== versaoRef.current) return
    // tira as imagens de grupos que não existem mais
    imagensRef.current.forEach((id) => { if (!novas.has(id) && m.hasImage(id)) m.removeImage(id) })
    imagensRef.current = novas

    const dados: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: pontos }
    const fonte = m.getSource(FONTE) as mapboxgl.GeoJSONSource | undefined
    if (fonte) {
        fonte.setData(dados)
    } else {
        m.addSource(FONTE, { type: 'geojson', data: dados })
        m.addLayer({
            id: CAMADA, type: 'symbol', source: FONTE,
            layout: { 'icon-image': ['get', 'icone'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
        })
    }
}

// Formato do tipo, em SVG pequeno, para a legenda e o cartão
function Forma({ forma, cor }: { forma: Forma; cor: string }) {
    const d = {
        quadrado: <rect x="2" y="2" width="12" height="12" rx="3" />,
        losango: <path d="M8 1 L15 8 L8 15 L1 8 Z" />,
        circulo: <circle cx="8" cy="8" r="6.5" />,
        triangulo: <path d="M8 1.5 L15 14.5 L1 14.5 Z" />,
        estrela: <path d="M8 1 L9.9 5.9 L15 6.2 L11 9.4 L12.4 14.5 L8 11.7 L3.6 14.5 L5 9.4 L1 6.2 L6.1 5.9 Z" />,
    }[forma]
    return <svg width="12" height="12" viewBox="0 0 16 16" fill={cor} aria-hidden="true">{d}</svg>
}

async function carregar(modo: Modo, centro: [number, number], userId: string | null): Promise<Item[]> {
    const [lng, lat] = centro
    if (modo === 'lojas') {
        const { data } = await supabase.from('stores').select(STORE_PUBLIC_SELECT).eq('is_active', true).limit(200)
        return ((data as any[]) || []).flatMap((s) => {
            const coords = parseCoords(s.location)
            if (!coords) return []
            return [{ id: s.id, modo, titulo: s.name, sub: 'Loja', foto: publicUrl('store-logos', s.logo_url), coords, href: `/${s.storeSlug}`, km: null }]
        })
    }
    if (modo === 'produtos') {
        const { data } = await supabase.from('products').select('id, name, slug, price, image_url, store_id, stores(storeSlug, location)').eq('is_active', true).limit(200)
        return ((data as any[]) || []).flatMap((p) => {
            const coords = parseCoords(p.stores?.location)
            if (!coords || !p.stores?.storeSlug) return []
            return [{ id: p.id, modo, titulo: p.name, sub: `R$ ${Number(p.price).toFixed(2).replace('.', ',')}`, foto: publicUrl('product-images', p.image_url), coords, href: `/${p.stores.storeSlug}/${p.slug}`, km: null }]
        })
    }
    if (modo === 'pessoas') {
        const { data } = await supabase.rpc('get_people_on_map', { p_limit: 200 })
        return ((data as any[]) || []).flatMap((r) => {
            const coords = parseCoords(r.location)
            if (!coords || r.id === userId || !r.profileSlug) return []
            return [{ id: r.id, modo, titulo: r.name || `@${r.profileSlug}`, sub: `@${r.profileSlug}`, foto: publicUrl('avatars', r.avatar_url), coords, href: `/${r.profileSlug}`, km: null }]
        })
    }
    if (modo === 'motoristas') {
        const motoristas = (await fetchRadarDrivers(supabase, lat, lng, RAIO_KM)) || []
        return motoristas.flatMap((d: RadarDriverItem & { location?: any }) => {
            const coords = parseCoords(d.location)
            if (!coords) return []
            return [{ id: d.id, modo, titulo: d.name, sub: d.model || 'Motorista', foto: d.avatarUrl, coords, href: `/${d.vehicleSlug}`, km: null }]
        })
    }
    const flashes: RadarFlash[] = await fetchRadarFlashes(lat, lng, RAIO_KM)
    return flashes.map((f) => ({ id: f.id, modo, titulo: f.authorName, sub: f.content.slice(0, 60) || 'Flash', foto: f.mediaType === 'image' ? f.mediaUrl : f.authorAvatar, coords: [f.lng, f.lat] as [number, number], href: `/flash?de=${f.id}`, km: null }))
}
