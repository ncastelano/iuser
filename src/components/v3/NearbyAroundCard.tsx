// src/components/v3/NearbyAroundCard.tsx
//
// "Ver ao redor" da home 3.0: em vez de só chamar o mapa, mostra um de cada coisa que existe perto — loja, produto, serviço
// e pessoa — com a distância. Tocar em um item abre ele; tocar no título abre o radar (o mapa). Mesma fonte do Radar da home
// 2.0 (`fetchNearest`; os 3 mais perto de cada tipo, que se alternam a cada 5 s): sem local definido mostra os mais vistos e avisa que dá para ver o mais perto definindo o local.
'use client'

import PlanAvatarRing from '@/components/PlanAvatarRing'
import { HOME_ICON_BG } from './homeIcon'
import { useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import { addMapboxCredits } from '@/lib/mapCredits'
import { useRouter } from 'next/navigation'
import { Briefcase, ChevronRight, Home, MapPin, Package, Radar, Store as StoreIcon, User, Wrench } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { fetchNearest, formatDistance, type NearestItem, type NearestKind } from '@/lib/radarNearest'

const DEVICE_LOCATION_KEY = 'iuser_device_location'
const COLOR = '#0891b2'
const KINDS: { kind: NearestKind; label: string; icon: typeof StoreIcon; color: string }[] = [
    { kind: 'loja', label: 'Loja', icon: StoreIcon, color: '#2563eb' },
    { kind: 'produto', label: 'Produto', icon: Package, color: '#059669' },
    { kind: 'servico', label: 'Serviço', icon: Wrench, color: '#7c3aed' },
    { kind: 'pessoa', label: 'Pessoa', icon: User, color: '#db2777' },
    { kind: 'imovel', label: 'Aluguel', icon: Home, color: '#16a34a' },
    { kind: 'pedido', label: 'Pedido', icon: Briefcase, color: '#ea580c' },
]

export default function NearbyAroundCard({ userId }: { userId: string | null }) {
    const router = useRouter()
    const { colors } = useTheme()
    const [origin, setOrigin] = useState<{ lat: number; lng: number } | null | undefined>(undefined)
    const [nearest, setNearest] = useState<Record<NearestKind, NearestItem[]> | null>(null)
    // Qual dos (até) 3 de cada tipo está na tela: todos pulam para o próximo a cada 5 segundos
    const [tick, setTick] = useState(0)

    // Onde a pessoa está: o endereço salvo no perfil; visitante, o local definido neste aparelho
    const [locVersion, setLocVersion] = useState(0)
    useEffect(() => {
        const bump = () => setLocVersion((v) => v + 1)
        window.addEventListener('iuser-location-changed', bump)   // o chip "Perto de" da home trocou o local
        return () => window.removeEventListener('iuser-location-changed', bump)
    }, [])
    useEffect(() => {
        let cancelled = false
        const done = (o: { lat: number; lng: number } | null) => { if (!cancelled) setOrigin(o) }
        if (!userId) {
            try {
                const p = JSON.parse(localStorage.getItem(DEVICE_LOCATION_KEY) || 'null')
                done(p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: p.lat, lng: p.lng } : null)
            } catch { done(null) }
        } else {
            supabase.from('my_profile').select('store_lat, store_lng').eq('id', userId).maybeSingle().then(({ data }) => {
                const r = data as { store_lat: number | null; store_lng: number | null } | null
                done(r?.store_lat != null && r?.store_lng != null ? { lat: Number(r.store_lat), lng: Number(r.store_lng) } : null)
            })
        }
        return () => { cancelled = true }
    }, [userId, locVersion])

    useEffect(() => {
        if (origin === undefined) return
        let cancelled = false
        fetchNearest(origin, userId)
            
            .then((res) => { if (!cancelled) setNearest(res) })
            .catch(() => { if (!cancelled) setNearest({ loja: [], produto: [], servico: [], pessoa: [], imovel: [], pedido: [] }) })
        return () => { cancelled = true }
    }, [origin, userId])

    // Mini radar: os filtros trocam sozinhos (4 s) e o mapa mostra só os pontos do filtro atual
    useEffect(() => {
        if (!nearest || !KINDS.some((k) => nearest[k.kind].length > 0)) return
        const t = setInterval(() => { if (!document.hidden) setTick((n) => n + 1) }, 4000)
        return () => clearInterval(t)
    }, [nearest])
    const activeKinds = nearest ? KINDS.filter((k) => nearest[k.kind].length > 0) : []
    const activeKind = activeKinds.length ? activeKinds[tick % activeKinds.length] : null
    const activeItem = activeKind && nearest ? nearest[activeKind.kind][Math.floor(tick / activeKinds.length) % nearest[activeKind.kind].length] : null

    // Mapa bloqueado (só mostra): o mesmo mapa do /radar, sem arrastar nem dar zoom
    const mapBoxRef = useRef<HTMLDivElement>(null)
    const mapRef = useRef<mapboxgl.Map | null>(null)
    const markersRef = useRef<mapboxgl.Marker[]>([])
    const [expanding, setExpanding] = useState(false)
    const [cardH, setCardH] = useState<number | null>(null)
    const cardRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        if (!mapBoxRef.current || mapRef.current) return
        mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!
        const center: [number, number] = origin ? [origin.lng, origin.lat] : [-63.9004, -8.7612]
        const map = new mapboxgl.Map({
            container: mapBoxRef.current,
            style: 'mapbox://styles/mapbox/streets-v12',
            center,
            zoom: 13,
            interactive: false,
            attributionControl: false,
        })
        addMapboxCredits(mapboxgl, map)
        mapRef.current = map
        // o tamanho da área só fica certo depois do layout: o mapa acompanha a área do card
        const ro = new ResizeObserver(() => map.resize())
        ro.observe(mapBoxRef.current!)
        map.once('load', () => map.resize())
        return () => { ro.disconnect(); map.remove(); mapRef.current = null }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Marcadores do filtro atual + o seu ponto; enquadra tudo
    useEffect(() => {
        const map = mapRef.current
        if (!map) return
        markersRef.current.forEach((m) => m.remove())
        markersRef.current = []
        const bounds = new mapboxgl.LngLatBounds()
        let any = false
        if (origin) {
            const me = document.createElement('div')
            me.style.cssText = 'width:14px;height:14px;border-radius:50%;background:#f97316;border:2px solid #fff;box-shadow:0 0 0 4px #f9731640'
            markersRef.current.push(new mapboxgl.Marker({ element: me }).setLngLat([origin.lng, origin.lat]).addTo(map))
            bounds.extend([origin.lng, origin.lat]); any = true
        }
        if (activeKind && nearest) {
            for (const it of nearest[activeKind.kind]) {
                if (it.lat == null || it.lng == null) continue
                const el = document.createElement('div')
                const square = activeKind.kind !== 'pessoa'
                el.style.cssText = `width:30px;height:30px;${square ? 'border-radius:9px' : 'border-radius:50%'};background:#fff;border:2.5px solid ${activeKind.color};box-shadow:0 2px 6px rgba(0,0,0,.25);overflow:hidden;display:flex;align-items:center;justify-content:center;font:800 11px system-ui;color:${activeKind.color}`
                if (it.imageUrl) el.innerHTML = `<img src="${it.imageUrl}" alt="" style="width:100%;height:100%;object-fit:cover" />`
                else el.textContent = (it.name || '?').charAt(0).toUpperCase()
                markersRef.current.push(new mapboxgl.Marker({ element: el }).setLngLat([it.lng, it.lat]).addTo(map))
                bounds.extend([it.lng, it.lat]); any = true
            }
        }
        if (any && (bounds.getNorthEast().lng !== bounds.getSouthWest().lng || bounds.getNorthEast().lat !== bounds.getSouthWest().lat)) {
            map.fitBounds(bounds, { padding: 36, maxZoom: 15, duration: 600 })
        } else if (origin) {
            map.easeTo({ center: [origin.lng, origin.lat], zoom: 13, duration: 600 })
        }
    }, [activeKind?.kind, nearest, origin])

    // Clique: o card cresce até a tela inteira e só então abre o /radar
    const openRadar = () => {
        if (expanding) return
        const r = cardRef.current?.getBoundingClientRect()
        if (r) setCardH(r.height)
        setExpanding(true)
        setTimeout(() => router.push('/radar'), 420)
    }

    const soft = `${colors.border}40`

    return (
        <div style={{ height: cardH ?? undefined }} className="col-span-2 md:col-span-4">
        <div
            ref={cardRef}
            className="rounded-3xl border overflow-hidden"
            style={expanding
                ? { position: 'fixed', inset: 0, zIndex: 80, borderRadius: 0, background: colors.surface, transition: 'all .42s cubic-bezier(.2,.8,.2,1)' }
                : { background: colors.surface, borderColor: colors.border, boxShadow: colors.shadow, transition: 'all .42s cubic-bezier(.2,.8,.2,1)' }}
        >
            <button onClick={openRadar} className="w-full p-3.5 flex items-center gap-3 text-left transition active:opacity-80">
                <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: HOME_ICON_BG }}><Radar size={22} color="#fff" /></span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-black leading-tight" style={{ color: colors.textPrimary }}>Ver ao redor</span>
                    <span className="block text-xs mt-0.5 leading-snug" style={{ color: colors.textSecondary }}>
                        {origin ? 'O que tem perto de você agora' : origin === null ? 'Defina seu local para ver o mais perto' : 'Procurando ao redor...'}
                    </span>
                </span>
                <span className="flex items-center gap-0.5 text-xs font-black flex-shrink-0" style={{ color: COLOR }}>Radar <ChevronRight size={14} /></span>
            </button>

            {/* mapa bloqueado + filtros que trocam sozinhos */}
            <button onClick={openRadar} className="relative block w-full h-[150px]" style={{ background: soft }} aria-label="Abrir o radar">
                <div ref={mapBoxRef} className="pointer-events-none" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
                <div className="absolute left-2 right-2 top-2 flex gap-1.5 overflow-hidden">
                    {KINDS.map((k) => {
                        const on = activeKind?.kind === k.kind
                        return (
                            <span key={k.kind} className="text-[10px] font-black px-2 py-1 rounded-full whitespace-nowrap transition-all" style={{ background: on ? k.color : 'rgba(255,255,255,0.88)', color: on ? '#fff' : '#111827' }}>
                                {k.label}
                            </span>
                        )
                    })}
                </div>
            </button>

            <style jsx>{`
                .nearby-in { animation: nearbyIn .4s ease both; }
                @keyframes nearbyIn { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
                @media (prefers-reduced-motion: reduce) { .nearby-in { animation: none; } }
            `}</style>
        </div>
        </div>
    )
}
