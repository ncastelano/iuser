// src/components/profile/blocks/DriverBlock.tsx
//
// BLOCO "MOTORISTA" do perfil (29/11/2026, decisão do dono: o perfil não tem mais TIPO; cada coisa que a pessoa TEM vira um bloco).
// Aparece em qualquer perfil com veículo cadastrado. Antes era a página própria do motorista (DriverProfile); agora o topo (capa, foto,
// nome, seguir, conversar) é o mesmo de todo perfil e aqui fica só o que é do motorista:
//   - a situação (dirigindo agora / fora do ar) e o mapa de onde ele está (posição APROXIMADA, ~330 m, só com o local visível) ou a foto do carro
//   - o veículo e o que ele tem, os números (nota, corridas, desde quando)
//   - o botão "Chamar" com o valor (o dono vê "Editar a minha tarifa") e em quanto tempo ele chega até quem vê
//   - Como cobro (recolhido) e as avaliações dos passageiros
// Carregado SÓ quando a pessoa tem veículo (next/dynamic no Profile): o mapa e as contas de tarifa não pesam nos outros perfis.
// Os dados vêm de funções públicas (get_driver_public_quote, get_driver_public_stats, get_driver_reviews); a conta do valor é de modules/driver-profile.
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createPortal } from 'react-dom'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import { Bike, Calendar, Car, ChevronDown, MapPin, Navigation, Pencil, Route, Star, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { getAvatarUrl } from '@/lib/avatar'
import { loadPlatformTariffs } from '@/lib/platformTariffs'
import { getEffectivePricing, type DriverPricingRow } from '@/lib/driverPricing'
import { addMapboxCredits } from '@/lib/mapCredits'
import { vehicleMarkerHtml } from '@/lib/vehicleMarkerIcon'
import { useDefaultMinHourly } from '@/hooks/useDefaultMinHourly'
import { useRideMinimum } from '@/hooks/useRideMinimum'
import { vehicleName } from '@/lib/vehicleName'
import { etaFromViewer, etaText, parseQuote, quoteModeClientLabel, quoteExamples, quoteModeLabel, quoteRule, type DriverQuote, type QuoteMode } from '@/modules/driver-profile'
import { loadMyLocation } from '@/lib/myLocation'
import { getCurrentPosition } from '@/lib/nativeGeolocation'
import { isGeoPermissionGranted } from '@/components/AceitarCorridas/LocationAskDialog'
import CarAmenities from '@/components/ride/CarAmenities'
import ImageZoomDialog from '@/components/ImageZoomDialog'

const GREEN = '#16a34a'
const GREEN_DARK = '#15803d'
const KIND_LABEL = { carro: 'Carro', moto: 'Moto', bicicleta: 'Bicicleta' } as const
type Kind = keyof typeof KIND_LABEL

interface Vehicle { kind: Kind; brand: string | null; model: string | null; color: string | null; photo: string | null; services: string[]; seats: number | null; babySeat: boolean | null; posX: number; posY: number; zoom: number }
interface Stats { rides: number; rating: number | null; ratingCount: number; since: string | null }
interface Review { rating: number | null; comment: string | null; at: string; name: string | null; slug: string | null; avatar: string | null }

const brl = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`
const carPhoto = (p: string | null) => (p ? (p.startsWith('http') ? p : supabase.storage.from('driver-car-photos').getPublicUrl(p).data.publicUrl) : null)
const monthYear = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '').replace(' de ', '/') : null)
const ago = (iso: string) => {
    const d = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000))
    return d === 0 ? 'hoje' : d === 1 ? 'ontem' : d < 30 ? `há ${d} dias` : new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')
}

function Stars({ value, size = 12 }: { value: number; size?: number }) {
    return (
        <span className="inline-flex items-center gap-0.5" aria-label={`${value} de 5 estrelas`}>
            {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} className={i <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-gray-300'} />)}
        </span>
    )
}

// o mapa: posição aproximada (círculo de ~330 m) com o ícone do veículo; sem interação, para não brigar com a rolagem
function ApproxMap({ lat, lng, kind }: { lat: number; lng: number; kind: Kind }) {
    const ref = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (!ref.current || !process.env.NEXT_PUBLIC_MAPBOX_TOKEN) return
        mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN
        const map = new mapboxgl.Map({ container: ref.current, style: 'mapbox://styles/mapbox/streets-v12', center: [lng, lat], zoom: 14.2, interactive: false, attributionControl: false, logoPosition: 'bottom-right' })
        addMapboxCredits(mapboxgl, map, 'bottom-right')
        const el = document.createElement('div')
        el.innerHTML = vehicleMarkerHtml(kind, GREEN)
        const marker = new mapboxgl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map)
        map.on('load', () => {
            map.addSource('approx', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lng, lat] } } })
            const px = 330 / (78271.517 * Math.cos((lat * Math.PI) / 180) / Math.pow(2, 14.2))
            map.addLayer({ id: 'approx', type: 'circle', source: 'approx', paint: { 'circle-radius': px, 'circle-color': GREEN, 'circle-opacity': 0.14, 'circle-stroke-color': GREEN, 'circle-stroke-width': 1.5, 'circle-stroke-opacity': 0.5 } })
        })
        return () => { marker.remove(); map.remove() }
    }, [lat, lng, kind])
    // posição e tamanho INLINE: o CSS do mapbox-gl põe `position: relative` em .mapboxgl-map e, só com classe, a altura vira zero
    return <div ref={ref} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
}

export default function DriverBlock({ driverId, slug, name, colors, isOwner, loggedIn, viewerId }: {
    driverId: string; slug: string; name: string; colors: any; isOwner: boolean; loggedIn: boolean; viewerId: string | null
}) {
    const router = useRouter()
    const hourly = useDefaultMinHourly()
    const minPerMinute = useRideMinimum()
    const [quote, setQuote] = useState<DriverQuote | null>(null)
    const [vehicle, setVehicle] = useState<Vehicle | null | undefined>(undefined)
    const [stats, setStats] = useState<Stats | null>(null)
    const [reviews, setReviews] = useState<Review[] | null>(null)
    const [tariffsReady, setTariffsReady] = useState(false)
    const [zoomPhoto, setZoomPhoto] = useState(false)
    const [pricesOpen, setPricesOpen] = useState(false)
    const firstName = (name || '').split(' ')[0]

    useEffect(() => {
        let alive = true
        void (async () => {
            const [{ data: q }, { data: v }, { data: st }, { data: rv }] = await Promise.all([
                supabase.rpc('get_driver_public_quote', { p_driver: driverId }),
                supabase.from('driver_vehicles').select('vehicle_kind, car_brand, car_model, car_color, car_photo_url, services, passenger_capacity, has_baby_seat, car_photo_pos_x, car_photo_pos_y, car_photo_zoom').eq('driver_id', driverId).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
                supabase.rpc('get_driver_public_stats', { p_driver: driverId }),
                supabase.rpc('get_driver_reviews', { p_driver: driverId, p_limit: 30 }),
                loadPlatformTariffs(supabase).then(() => { if (alive) setTariffsReady(true) }),
            ])
            if (!alive) return
            setQuote(parseQuote(q) || parseQuote({ mode: 'platform' }))
            const vv = v as any
            setVehicle(vv ? { kind: (vv.vehicle_kind || 'carro') as Kind, brand: vv.car_brand || null, model: vv.car_model, color: vv.car_color, photo: carPhoto(vv.car_photo_url), services: vv.services || [], seats: vv.passenger_capacity, babySeat: vv.has_baby_seat, posX: vv.car_photo_pos_x ?? 50, posY: vv.car_photo_pos_y ?? 50, zoom: Math.min(3, Math.max(0.6, Number(vv.car_photo_zoom) || 1)) } : null)
            const s = Array.isArray(st) ? st[0] : st
            setStats(s ? { rides: Number(s.rides_completed) || 0, rating: s.rating_avg != null ? Number(s.rating_avg) : null, ratingCount: Number(s.rating_count) || 0, since: s.member_since || null } : { rides: 0, rating: null, ratingCount: 0, since: null })
            setReviews(((rv as any[]) || []).map((r) => ({ rating: r.rating, comment: r.comment, at: r.rode_at, name: r.reviewer_name, slug: r.reviewer_slug, avatar: r.reviewer_avatar ? getAvatarUrl(supabase, r.reviewer_avatar) || null : null })))
        })()
        return () => { alive = false }
    }, [driverId])

    // ONDE ESTÁ QUEM VÊ: para o botão dizer em quanto tempo ele chega e o pedido já sair daqui (partida preenchida). GPS sem perguntar se o
    // navegador já deixou; senão o local salvo e a folha que pergunta (uma vez por visita). Nada é gravado.
    const [viewerPos, setViewerPos] = useState<{ lat: number; lng: number } | null>(null)
    const [viewerSource, setViewerSource] = useState<'gps' | 'saved' | null>(null)
    const [savedPlace, setSavedPlace] = useState<{ lat: number; lng: number; address: string } | null>(null)
    const [askLoc, setAskLoc] = useState(false)
    const [locStatus, setLocStatus] = useState<'idle' | 'asking' | 'denied'>('idle')
    const askKey = 'iuser_driver_page_loc_ask'
    const locateMe = () => {
        setLocStatus('asking')
        getCurrentPosition((pos) => {
            setViewerPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setViewerSource('gps'); setLocStatus('idle'); setAskLoc(false)
        }, () => setLocStatus('denied'), { timeout: 10000, maximumAge: 120000 })
    }
    useEffect(() => {
        if (isOwner || quote === null) return
        let alive = true
        void (async () => {
            const saved = await loadMyLocation(supabase, viewerId).catch(() => null)
            if (!alive) return
            if (saved) { setSavedPlace({ lat: saved.lat, lng: saved.lng, address: saved.address }); setViewerPos({ lat: saved.lat, lng: saved.lng }); setViewerSource('saved') }
            if (await isGeoPermissionGranted()) { if (alive) locateMe(); return }
        })()
        return () => { alive = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quote === null, isOwner, viewerId])
    const dismissAsk = () => { setAskLoc(false); setLocStatus('idle'); try { sessionStorage.setItem(askKey, '1') } catch { /* só esta vez */ } }

    const kind: Kind = vehicle?.kind || 'carro'
    const shape = useMemo(() => (quote && tariffsReady ? getEffectivePricing(quote.row as unknown as DriverPricingRow, kind) : null), [quote, tariffsReady, kind])
    const examples = quote && shape ? quoteExamples(quote, shape, hourly, minPerMinute) : []
    const fromPrice = examples.length ? examples[0].price : null
    // QUANTO CUSTA: todos os jeitos que ele cobra, o do botão primeiro
    const priceModes: { mode: QuoteMode; rule: string; examples: { label: string; price: number }[] }[] = (() => {
        if (!quote || !tariffsReady) return []
        const modes: QuoteMode[] = []
        if (quote.pricing_mode === 'custom') modes.push('km')
        if (quote.price_per_minute != null) modes.push('time')
        if (!modes.length || quote.mode === 'platform') modes.unshift('platform')
        if (!modes.includes(quote.mode)) modes.unshift(quote.mode)
        return modes.map((m) => {
            const q2: DriverQuote = { ...quote, mode: m, row: { ...quote.row, pricing_mode: m === 'km' ? 'custom' : 'platform' } }
            const sh = getEffectivePricing(q2.row as unknown as DriverPricingRow, kind)
            return { mode: m, rule: quoteRule(q2, sh, hourly), examples: quoteExamples(q2, sh, hourly, minPerMinute) }
        }).sort((x, y) => Number(y.mode === quote.mode) - Number(x.mode === quote.mode))
    })()
    const soft = `${colors.border}30`
    const Icon = kind === 'carro' ? Car : Bike
    const active = !!quote?.active
    const eta = etaFromViewer(viewerPos, quote?.live ?? null)
    const list = [...(reviews || [])].sort((a, b) => Number(!!b.comment) - Number(!!a.comment) || (b.at ? new Date(b.at).getTime() : 0) - (a.at ? new Date(a.at).getTime() : 0))

    const call = () => {
        if (!viewerPos) {
            // sem a posição de quem pede: pergunta uma vez (dá para seguir sem ela)
            let dismissed = false
            try { dismissed = sessionStorage.getItem(askKey) === '1' } catch { /* sem armazenamento */ }
            if (!dismissed) { setAskLoc(true); return }
        }
        const qs = new URLSearchParams()
        if (viewerPos) {
            qs.set('origem', viewerSource === 'saved' && savedPlace?.address ? savedPlace.address : 'Minha localização')
            qs.set('origem_lat', String(viewerPos.lat)); qs.set('origem_lng', String(viewerPos.lng))
        }
        router.push(`/chamar/${encodeURIComponent(slug)}${qs.toString() ? `?${qs}` : ''}`)
    }

    if (quote === null || vehicle === undefined || stats === null) {
        return <section aria-hidden className="rounded-[28px] h-[360px] animate-pulse" style={{ background: `${colors.border}40` }} />
    }
    if (!vehicle) return null

    return (
        <section id="bloco-motorista" className="rounded-[28px] overflow-hidden scroll-mt-24" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
            {askLoc && !isOwner && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[96] flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={dismissAsk}>
                    <div className="w-full max-w-md rounded-t-[28px] p-5 flex flex-col gap-3" style={{ background: colors.background, paddingBottom: 'calc(28px + env(safe-area-inset-bottom, 0px))' }} onClick={(e) => e.stopPropagation()}>
                        <span className="w-12 h-12 rounded-2xl flex items-center justify-center text-white" style={{ background: GREEN }}>{locStatus === 'asking' ? <Navigation size={22} className="animate-pulse" /> : <MapPin size={22} />}</span>
                        <div>
                            <h2 className="text-[18px] font-black leading-tight" style={{ color: colors.textPrimary }}>{locStatus === 'asking' ? 'Localizando você…' : 'Onde você está?'}</h2>
                            <p className="text-[13px] mt-1 leading-snug" style={{ color: colors.textSecondary }}>Com a sua localização mostramos em quanto tempo {firstName} chega e o pedido já sai daí. Ela não fica salva.</p>
                            {locStatus === 'denied' && <p className="text-[12px] font-bold mt-2" style={{ color: '#ca8a04' }}>A localização está bloqueada ou não respondeu. Libere nas configurações do navegador e tente de novo.</p>}
                        </div>
                        <button onClick={locateMe} disabled={locStatus === 'asking'} className="h-12 rounded-full text-[14px] font-black text-white flex items-center justify-center gap-2 disabled:opacity-60" style={{ background: GREEN }}><Navigation size={17} /> {locStatus === 'denied' ? 'Tentar de novo' : 'Usar minha localização'}</button>
                        <button onClick={() => { dismissAsk(); router.push(`/chamar/${encodeURIComponent(slug)}`) }} className="h-10 text-[13px] font-bold" style={{ color: colors.textSecondary }}>Seguir sem a localização</button>
                    </div>
                </div>,
                document.body,
            )}

            {/* o botão de chamar, no topo do cartão (era o cabeçalho) */}
            <div className="px-4 pt-3.5 pb-4 flex flex-col gap-2">
                {/* o botão: chamar (com o valor) ou, para o dono, a tarifa */}
                {isOwner ? (
                    <button onClick={() => router.push('/canal-do-motorista?aba=plano')} className="h-12 rounded-full text-[14px] font-black text-white flex items-center justify-center gap-2 transition active:scale-[0.99]" style={{ background: GREEN }}>
                        <Pencil size={16} /> Editar a minha tarifa{fromPrice != null ? <span className="font-bold opacity-90"> · a partir de {brl(fromPrice)}</span> : null}
                    </button>
                ) : (
                    <button onClick={call} className="min-h-[56px] rounded-[22px] pl-4 pr-2 py-2 flex items-center gap-3 text-left text-white transition active:scale-[0.99]" style={{ background: `linear-gradient(135deg, ${GREEN}, ${GREEN_DARK})` }}>
                        <Icon size={20} className="flex-shrink-0" />
                        <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-black leading-tight">Chamar {firstName}</span>
                            <span className="block text-[11.5px] font-bold leading-tight opacity-90 truncate">{[eta ? `chega em ~${eta.minutes} min` : null, quoteModeClientLabel(quote.mode)].filter(Boolean).join(' · ')}</span>
                        </span>
                        {fromPrice != null && (
                            <span className="flex-shrink-0 rounded-2xl px-3 py-1.5 flex flex-col items-end leading-none bg-white">
                                <span className="text-[9px] font-black uppercase" style={{ color: '#ea580c' }}>a partir de</span>
                                <span className="mt-0.5 text-[17px] font-black" style={{ color: '#f97316' }}>{brl(fromPrice)}</span>
                            </span>
                        )}
                    </button>
                )}
                {!isOwner && (quote.live ? (eta ? <p className="text-[12px] font-bold flex items-center gap-1 -mt-1" style={{ color: GREEN }}><Navigation size={13} /> {etaText(eta)}</p> : null)
                    : !loggedIn && active ? <p className="text-[11.5px] -mt-1" style={{ color: colors.textSecondary }}>Entre na sua conta para ver por onde o motorista está agora.</p> : null)}
            </div>

            {/* o mapa de onde ele está (com o local visível) ou a foto do carro */}
            {(quote.live || vehicle.photo) && (
                <div className="relative h-[170px] mx-3 rounded-[22px] overflow-hidden" style={{ background: soft }}>
                    {quote.live ? <ApproxMap lat={quote.live.lat} lng={quote.live.lng} kind={kind} /> : (
                        <button onClick={() => setZoomPhoto(true)} aria-label="Ampliar a foto do veículo" className="absolute inset-0">
                            <img src={vehicle.photo!} alt={vehicle.model || 'Foto do veículo'} className="w-full h-full object-cover"
                                style={{ objectPosition: `${vehicle.posX}% ${vehicle.posY}%`, transform: `scale(${vehicle.zoom})`, transformOrigin: `${vehicle.posX}% ${vehicle.posY}%` }} />
                        </button>
                    )}
                                    <span className="absolute top-2.5 right-2.5 z-[2] h-7 px-2.5 rounded-full text-[11px] font-black flex items-center gap-1.5 shadow-sm" style={active ? { background: '#ffffff', color: GREEN } : { background: 'rgba(255,255,255,0.92)', color: colors.textSecondary }}>
                    <span className={`w-1.5 h-1.5 rounded-full ${active ? 'animate-pulse' : ''}`} style={{ background: active ? GREEN : colors.textSecondary }} />{active ? 'Dirigindo agora' : 'Fora do ar'}
                </span>
                </div>
            )}
            {!(quote.live || vehicle.photo) && <div className="px-4 pt-3 flex justify-end">                <span className="h-7 px-2.5 rounded-full text-[11px] font-black flex items-center gap-1.5 shadow-sm" style={active ? { background: '#ffffff', color: GREEN } : { background: 'rgba(255,255,255,0.92)', color: colors.textSecondary }}>
                    <span className={`w-1.5 h-1.5 rounded-full ${active ? 'animate-pulse' : ''}`} style={{ background: active ? GREEN : colors.textSecondary }} />{active ? 'Dirigindo agora' : 'Fora do ar'}
                </span></div>}

            <div className="px-4 pt-3 pb-4 flex flex-col gap-3">
                <div>
                    <p className="text-[15px] font-black leading-tight" style={{ color: colors.textPrimary }}>{vehicleName(vehicle, KIND_LABEL[kind])}{vehicle.color ? <span className="font-bold" style={{ color: colors.textSecondary }}> · {vehicle.color}</span> : null}</p>
                    {kind !== 'carro' && <p className="text-[11.5px] mt-0.5 flex items-center gap-1" style={{ color: colors.textSecondary }}><Users size={12} /> leva 1 pessoa ou 1 objeto</p>}
                </div>
                {kind === 'carro' && <CarAmenities services={vehicle.services} seats={vehicle.seats} babySeat={vehicle.babySeat} compact />}

                <div className="grid grid-cols-3 gap-2">
                    {[
                        { icon: <Star size={14} className="fill-amber-400 text-amber-400" />, v: stats.rating != null ? stats.rating.toFixed(1).replace('.', ',') : 'Novo', l: stats.ratingCount > 0 ? `${stats.ratingCount} ${stats.ratingCount === 1 ? 'avaliação' : 'avaliações'}` : 'sem avaliações' },
                        { icon: <Route size={14} style={{ color: GREEN }} />, v: String(stats.rides), l: stats.rides === 1 ? 'corrida' : 'corridas' },
                        { icon: <Calendar size={14} style={{ color: GREEN }} />, v: monthYear(stats.since) ?? 'Novo', l: 'no iUser' },
                    ].map((x) => (
                        <div key={x.l} className="rounded-2xl px-2 py-2.5 flex flex-col items-center text-center" style={{ background: soft }}>
                            <span className="flex items-center gap-1 text-[15px] font-black leading-none" style={{ color: colors.textPrimary }}>{x.icon}{x.v}</span>
                            <span className="mt-1 text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>{x.l}</span>
                        </div>
                    ))}
                </div>

                {/* QUANTO CUSTA: recolhido, abre ao tocar */}
                {priceModes.length > 0 && (
                    <div className="rounded-2xl" style={{ background: soft }}>
                        <button onClick={() => setPricesOpen((v) => !v)} aria-expanded={pricesOpen} className="w-full h-11 px-3.5 flex items-center justify-between text-[13px] font-black" style={{ color: colors.textPrimary }}>
                            Como cobro <ChevronDown size={17} className="transition-transform" style={{ transform: pricesOpen ? 'rotate(180deg)' : undefined, color: colors.textSecondary }} />
                        </button>
                        {pricesOpen && (
                            <div className="px-3 pb-3 flex flex-col gap-2">
                                {priceModes.map((pm) => {
                                    const main = pm.mode === quote.mode
                                    return (
                                        <div key={pm.mode} className="rounded-2xl p-3" style={{ background: colors.surface, border: main ? `1.5px solid ${GREEN}66` : `1px solid ${colors.border}` }}>
                                            <p className="text-[13px] font-black flex items-center gap-2" style={{ color: colors.textPrimary }}>{quoteModeLabel(pm.mode)}{main && <span className="h-5 px-2 rounded-full text-[10px] font-black flex items-center text-white" style={{ background: GREEN }}>valor do botão</span>}</p>
                                            <p className="text-[11.5px] leading-snug mt-0.5" style={{ color: colors.textSecondary }}>{pm.rule}</p>
                                            <div className="mt-2 grid grid-cols-3 gap-1.5">
                                                {pm.examples.map((e) => (
                                                    <div key={e.label} className="rounded-xl py-1.5 text-center" style={{ background: soft }}>
                                                        <span className="block text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>{e.label}</span>
                                                        <span className="block text-[13.5px] font-black" style={{ color: main ? GREEN : colors.textPrimary }}>{brl(e.price)}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* o que dizem os passageiros (os com comentário primeiro) */}
                {list.length > 0 && (
                    <div>
                        <p className="text-[13px] font-black" style={{ color: colors.textPrimary }}>O que dizem os passageiros</p>
                        <div className="mt-2 flex gap-2 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 scroll-px-4 pb-1" style={{ scrollbarWidth: 'none' }}>
                            {list.map((r, i) => (
                                <article key={i} className="snap-start flex-shrink-0 w-[78%] max-w-[300px] rounded-2xl p-3" style={{ background: soft }}>
                                    <div className="flex items-center gap-2">
                                        <button onClick={() => r.slug && router.push(`/${r.slug}`)} disabled={!r.slug} className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-white text-[12px] font-black" style={{ background: '#f97316' }}>
                                            {r.avatar ? <img src={r.avatar} alt="" className="w-full h-full object-cover" /> : (r.name || '?').charAt(0).toUpperCase()}
                                        </button>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[12.5px] font-black truncate" style={{ color: colors.textPrimary }}>{r.name || 'Passageiro'}</span>
                                            <span className="block text-[10.5px]" style={{ color: colors.textSecondary }}>{ago(r.at)}</span>
                                        </span>
                                        {r.rating != null && <Stars value={r.rating} />}
                                    </div>
                                    {r.comment && <p className="mt-1.5 text-[12.5px] leading-snug line-clamp-3" style={{ color: colors.textPrimary }}>“{r.comment}”</p>}
                                </article>
                            ))}
                        </div>
                    </div>
                )}
            </div>
            {zoomPhoto && vehicle.photo && <ImageZoomDialog src={vehicle.photo} alt={vehicle.model || 'Foto do veículo'} onClose={() => setZoomPhoto(false)} />}
        </section>
    )
}
