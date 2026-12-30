'use client'
// "Chamar <motorista>" na v4 (/homepage/chamar/<driverSlug>): quem chama escolhe partida, chegada e pagamento, vê o valor pela
// tarifa DO motorista (a mesma conta da v3: quotePrice + piso da plataforma) e envia o pedido. O pedido é o mesmo caminho da v3:
// buildCallRide → ride_requests, depois setPassengerOffer com o valor mostrado.
// Paradas no caminho (até 2, entre a partida e a chegada), como na v3. Tarefas extras não têm tela em lugar nenhum hoje.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Car, Bike, MapPin, Star, Banknote, CreditCard, QrCode, Search, X } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import { getAvatarUrl } from '@/lib/avatar'
import { loadPlatformTariffs } from '@/lib/platformTariffs'
import { computeRideExtras, getEffectivePricing, type DriverPricingRow } from '@/lib/driverPricing'
import { notifyNewRide } from '@/lib/notifyRideStatus'
import { notifyRideChanged } from '@/lib/rideEvents'
import { loadMyLocation } from '@/lib/myLocation'
import { useDefaultMinHourly } from '@/hooks/useDefaultMinHourly'
import { useRideMinimum } from '@/hooks/useRideMinimum'
import { platformFloor } from '@/modules/negotiation/domain'
import { setPassengerOffer } from '@/modules/negotiation'
import { etaFromViewer, parseQuote, quotePrice, type DriverQuote } from '@/modules/driver-profile'
import { brl, buildCallRide, callCta, firstName, MAX_STOPS, placeFromParams, type CallPayment, type CallPlace, type CallVehicleKind } from '@/modules/driver-call'
import { fetchPlaceSuggestions, newSearchSession, retrievePlace, type PlaceSuggestion } from '@/lib/placeSearch'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const MAPBOX = process.env.NEXT_PUBLIC_MAPBOX_TOKEN

interface Motorista { id: string; name: string | null; slug: string; avatar: string | null; kind: CallVehicleKind; model: string | null; color: string | null; rating: number | null }

// Distância e tempo pela rua (Mapbox Directions), passando pelas paradas, igual à v3; sem resposta = null (o valor espera a rota)
async function rota(pontos: [number, number][]): Promise<{ distanceKm: number; durationMin: number } | null> {
    if (!MAPBOX || pontos.length < 2) return null
    try {
        const r = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${pontos.map((c) => `${c[0]},${c[1]}`).join(';')}?overview=false&access_token=${MAPBOX}`)
        const route = (await r.json()).routes?.[0]
        return route ? { distanceKm: route.distance / 1000, durationMin: route.duration / 60 } : null
    } catch { return null }
}

export default function ChamarMotoristaV4() {
    const router = useRouter()
    const params = useParams()
    const driverSlug = (Array.isArray(params.driverSlug) ? params.driverSlug[0] : params.driverSlug) || ''
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading: carregandoPerfil } = useProfile()
    const hourly = useDefaultMinHourly()
    const minPerMinute = useRideMinimum()

    const [motorista, setMotorista] = useState<Motorista | null | undefined>(undefined)
    const [quote, setQuote] = useState<DriverQuote | null>(null)
    const [tarifasProntas, setTarifasProntas] = useState(false)
    const [partida, setPartida] = useState<CallPlace | null>(null)
    const [chegada, setChegada] = useState<CallPlace | null>(null)
    const [paradas, setParadas] = useState<CallPlace[]>([])
    const [rotaAtual, setRotaAtual] = useState<{ distanceKm: number; durationMin: number } | null>(null)
    const [pagamento, setPagamento] = useState<CallPayment | null>(null)
    const [troco, setTroco] = useState('')
    const [complemento, setComplemento] = useState('')
    const [recado, setRecado] = useState('')
    const [enviando, setEnviando] = useState(false)
    const [campo, setCampo] = useState<'origem' | 'chegada' | 'parada' | null>(null)
    const [busca, setBusca] = useState('')
    const [sugestoes, setSugestoes] = useState<PlaceSuggestion[]>([])
    const sessao = useRef('')
    const lidas = useRef(false)

    // ===== o motorista e a tarifa dele (só dados públicos) =====
    useEffect(() => {
        let vivo = true
        ;(async () => {
            const { data: pr } = await supabase.from('profiles').select('id, name, profileSlug, avatar_url').eq('profileSlug', driverSlug).maybeSingle()
            if (!vivo) return
            if (!pr) { setMotorista(null); return }
            const id = (pr as any).id as string
            const [{ data: v }, { data: st }, { data: q }] = await Promise.all([
                supabase.from('driver_vehicles').select('vehicle_kind, car_model, car_color').eq('driver_id', id).limit(1),
                supabase.rpc('get_driver_public_stats', { p_driver: id }),
                supabase.rpc('get_driver_public_quote', { p_driver: id }),
                loadPlatformTariffs(supabase),
            ])
            if (!vivo) return
            setTarifasProntas(true)
            const vv = (Array.isArray(v) ? v[0] : v) as any
            if (!vv) { setMotorista(null); return }
            const s = Array.isArray(st) ? st[0] : st
            setQuote(parseQuote(q) || parseQuote({ mode: 'platform' }))
            setMotorista({
                id, name: (pr as any).name, slug: (pr as any).profileSlug, avatar: getAvatarUrl(supabase, (pr as any).avatar_url) || null,
                kind: (vv.vehicle_kind || 'carro') as CallVehicleKind, model: vv.car_model, color: vv.car_color,
                rating: s?.rating_avg != null ? Number(s.rating_avg) : null,
            })
        })()
        return () => { vivo = false }
    }, [driverSlug])

    // ===== partida e chegada: da URL (o perfil manda), senão o local salvo da pessoa =====
    useEffect(() => {
        if (lidas.current) return
        lidas.current = true
        const p = new URLSearchParams(window.location.search)
        const o = placeFromParams(p, 'origem'), d = placeFromParams(p, 'chegada')
        if (o) setPartida(o)
        if (d) setChegada(d)
    }, [])
    useEffect(() => {
        if (carregandoPerfil || partida) return
        let vivo = true
        void loadMyLocation(supabase, userId).then((salvo) => { if (vivo && salvo) setPartida((cur) => cur || { address: salvo.address, coords: [salvo.lng, salvo.lat] }) }).catch(() => {})
        return () => { vivo = false }
    }, [carregandoPerfil, userId, partida])

    // a rota refaz quando partida e chegada mudam
    const chaveRota = `${partida?.coords?.join(',') ?? ''}|${paradas.map((p) => p.coords?.join(',') ?? '').join('|')}|${chegada?.coords?.join(',') ?? ''}`
    useEffect(() => {
        if (!partida?.coords || !chegada?.coords || paradas.some((p) => !p.coords)) { setRotaAtual(null); return }
        let vivo = true
        const pontos = [partida.coords, ...paradas.map((p) => p.coords as [number, number]), chegada.coords]
        void rota(pontos).then((r) => { if (vivo) setRotaAtual(r) })
        return () => { vivo = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chaveRota])

    // ===== PREÇO FECHADO: o valor que o servidor calcula para ESTE motorista agora (null = ele não pode vir). Com parada no caminho, ou sem conta, vale a conta daqui =====
    const [fechado, setFechado] = useState<number | null | undefined>(undefined)
    const [vez, setVez] = useState(0)
    const direto = !!userId && paradas.length === 0
    useEffect(() => {
        setFechado(undefined)
        if (!direto || !motorista || userId === motorista.id || !partida?.coords || !chegada?.coords) return
        let vivo = true
        const ler = async () => {
            const res = await fetch('/api/rides/direct-cars', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
                origin: { lat: partida.coords![1], lng: partida.coords![0] }, destination: { lat: chegada.coords![1], lng: chegada.coords![0] }, vehicleKind: motorista.kind, driverId: motorista.id }) }).catch(() => null)
            const j = await res?.json().catch(() => null)
            if (vivo && res?.ok) setFechado(j?.cars?.[0]?.price ?? null)
            else if (vivo && res && res.status === 422) toast.error(j?.error || 'Confira a partida e a chegada.')
        }
        void ler()
        const t = setInterval(() => { if (!document.hidden) void ler() }, 20000)
        return () => { vivo = false; clearInterval(t) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [direto, motorista, chaveRota, userId, vez])

    // ===== o valor pela tarifa DO motorista (a mesma conta da v3) =====
    const tipo: CallVehicleKind = motorista?.kind || 'carro'
    const forma = useMemo(() => (quote && tarifasProntas ? getEffectivePricing(quote.row as unknown as DriverPricingRow, tipo) : null), [quote, tarifasProntas, tipo])
    const valorDaqui = useMemo(() => {
        if (!quote || !forma || !rotaAtual) return null
        const extras = computeRideExtras('pessoa', {}, forma)
        const bruto = quotePrice(quote, forma, { km: rotaAtual.distanceKm, minutes: rotaAtual.durationMin }, hourly, extras)
        if (bruto == null) return null
        return Math.round(Math.max(bruto, platformFloor(rotaAtual.durationMin, minPerMinute, undefined, rotaAtual.distanceKm)) * 100) / 100
    }, [quote, forma, rotaAtual, hourly, minPerMinute])
    const valor = direto ? fechado ?? null : valorDaqui
    const chegaEm = etaFromViewer(partida?.coords ? { lat: partida.coords[1], lng: partida.coords[0] } : null, quote?.live ?? null)
    const eta = chegaEm ? `chega em ~${Math.max(1, Math.round(chegaEm.minutes))} min` : null
    const primeiro = firstName(motorista?.name)
    const euMesmo = !!(userId && motorista && userId === motorista.id)
    const cta = callCta({ driverName: motorista?.name ?? null, isSelf: euMesmo, hasOrigin: !!partida?.address, hasDestination: !!chegada?.address, payment: pagamento, price: valor, submitting: enviando })
    const outrosCarros = `/pedir-motorista?${new URLSearchParams({ ...(chegada?.coords ? { destino: chegada.address, lat: String(chegada.coords[1]), lng: String(chegada.coords[0]) } : {}), ...(partida?.coords ? { origem: partida.address, origem_lat: String(partida.coords[1]), origem_lng: String(partida.coords[0]) } : {}) })}`
    const KindIcon = tipo === 'carro' ? Car : Bike

    // ===== busca de lugares (a mesma Search Box do app, perto da partida) =====
    useEffect(() => {
        if (!campo) return
        const termo = busca.trim()
        if (termo.length < 3) { setSugestoes([]); return }
        const t = setTimeout(async () => {
            const lista = await fetchPlaceSuggestions(termo, partida?.coords ? { lat: partida.coords[1], lng: partida.coords[0] } : null, sessao.current).catch(() => [])
            setSugestoes(lista)
        }, 300)
        return () => clearTimeout(t)
    }, [busca, campo, partida])

    const abrirBusca = (c: 'origem' | 'chegada' | 'parada') => { setCampo(c); setBusca(''); setSugestoes([]); sessao.current = newSearchSession() }
    const escolher = async (s: PlaceSuggestion) => {
        const lugar = await retrievePlace(s, sessao.current).catch(() => null)
        const p: CallPlace = lugar ? { address: lugar.label, coords: [lugar.lng, lugar.lat] } : { address: s.title, coords: null }
        if (campo === 'origem') setPartida(p)
        else if (campo === 'parada') setParadas((cur) => (cur.length < MAX_STOPS ? [...cur, p] : cur))
        else setChegada(p)
        setCampo(null)
    }

    // ===== chamar (o mesmo caminho da v3) =====
    const chamar = async () => {
        if (cta.disabled || !motorista) return
        if (!userId) { router.push(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`); return }
        setEnviando(true)
        if (direto) {
            const notas = [complemento.trim() && `Partida: ${complemento.trim()}`, pagamento === 'dinheiro' && troco.trim() && `Troco para ${troco.trim()}`, recado.trim()].filter(Boolean).join(' · ').slice(0, 200)
            const lugar = (p: CallPlace) => ({ address: p.address, lat: p.coords?.[1], lng: p.coords?.[0] })
            const res = await fetch('/api/rides/direct-request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
                origin: lugar(partida!), destination: lugar(chegada!), driverId: motorista.id, vehicleKind: tipo, payment: pagamento, notes: notas, shownPrice: valor }) }).catch(() => null)
            const j = await res?.json().catch(() => null)
            setEnviando(false)
            if (res?.ok) { notifyRideChanged(); router.replace('/pedir-motorista'); return }
            if (j?.code === 'price_changed') { setFechado(Number(j.price)); toast.info('O valor mudou', { description: `Agora é ${brl(Number(j.price))}. Toque de novo para chamar.` }); return }
            toast.error(j?.code === 'unavailable' ? `${primeiro} não pode atender agora.` : j?.error || 'Sem conexão. Confira a internet e tente de novo.')
            if (j?.code === 'already_active') router.push('/pedir-motorista')
            else setVez((n) => n + 1)
            return
        }
        try {
            const { data, error } = await supabase.from('ride_requests').insert(buildCallRide({
                requesterId: userId, driverId: motorista.id, vehicleKind: tipo, origin: partida!, destination: chegada!,
                originComplement: complemento, notes: recado, payment: pagamento!, cashChange: troco, contactless: null,
                route: rotaAtual ? { distanceKm: rotaAtual.distanceKm, durationMin: rotaAtual.durationMin } : null, stops: paradas,
            })).select('id').single()
            if (error) throw error
            if (valor != null) {
                try { await setPassengerOffer((data as any).id, valor) }
                catch { toast.info(`Pedido enviado, mas não deu para registrar o valor. ${primeiro} vai propor o valor.`) }
            }
            notifyNewRide((data as any).id)
            notifyRideChanged()
            toast.success(`${primeiro} foi avisado`, { description: 'Acompanhe a corrida por aqui.' })
            router.replace('/pedir-motorista')
        } catch (err: any) {
            if (err?.code === '23505') { toast.error('Você já tem um pedido de corrida em andamento.'); router.push('/pedir-motorista') }
            else toast.error('Não deu para chamar agora: ' + (err?.message || 'tente de novo'))
            setEnviando(false)
        }
    }

    if (motorista === undefined) {
        return <FrameV4><div className="flex flex-col gap-3 mt-4"><Esqueleto className="h-[120px] w-full rounded-3xl" /><Esqueleto className="h-[180px] w-full rounded-3xl" /></div></FrameV4>
    }
    if (motorista === null) {
        return (
            <FrameV4>
                <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[14px] font-black">Motorista não encontrado.</p>
                    <button type="button" onClick={() => router.push('/homepage')} className="mt-3 px-5 py-2.5 rounded-full text-[13px] font-black text-white" style={{ background: GRADIENT }}>Voltar</button>
                </div>
            </FrameV4>
        )
    }

    const pagamentos: { id: CallPayment; label: string; Icone: typeof Banknote }[] = [
        { id: 'pix', label: 'Pix', Icone: QrCode }, { id: 'dinheiro', label: 'Dinheiro', Icone: Banknote }, { id: 'cartao', label: 'Cartão', Icone: CreditCard },
    ]

    return (
        <FrameV4>
            <div className="flex items-center gap-3 mt-2 mb-3 pr-14">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}>
                    <ChevronLeft size={20} />
                </button>
                <p className="text-[16px] font-black truncate">Chamar {primeiro}</p>
            </div>

            {/* quem vai buscar */}
            <section className="rounded-3xl p-4 flex items-center gap-3" style={{ background: cor.cinza }}>
                <span className="w-14 h-14 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-[18px] font-black" style={{ background: cor.borda, color: cor.texto }}>
                    {motorista.avatar ? <img src={motorista.avatar} alt="" className="w-full h-full object-cover" /> : (motorista.name || '?').charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-black truncate">{motorista.name || 'Motorista'}</span>
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: cor.sub }}>
                        <KindIcon size={13} /> {[motorista.model, motorista.color].filter(Boolean).join(' · ') || 'Veículo'}
                        {motorista.rating != null ? <><Star size={12} style={{ color: '#eab308' }} fill="#eab308" /> {motorista.rating.toFixed(1)}</> : null}
                    </span>
                    {eta && <span className="block text-[12px] font-black mt-0.5" style={{ color: LARANJA }}>{eta}</span>}
                </span>
            </section>

            {/* trajeto */}
            <section className="rounded-3xl p-4 mt-3 flex flex-col gap-2" style={{ background: cor.cinza }}>
                {(['origem', 'chegada'] as const).map((c) => {
                    const lugar = c === 'origem' ? partida : chegada
                    return (
                        <React.Fragment key={c}>
                        {c === 'chegada' && paradas.map((st, i) => (
                            <div key={`p${i}`} className="flex items-center gap-3 rounded-2xl px-3 py-2.5" style={{ background: cor.borda }}>
                                <span className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black text-white flex-shrink-0" style={{ background: DEGRADE_LARANJA_VERMELHO }}>{i + 1}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Parada {i + 1}</span>
                                    <span className="block text-[13px] font-bold truncate">{st.address}</span>
                                </span>
                                <button type="button" onClick={() => setParadas((cur) => cur.filter((_, k) => k !== i))} aria-label="Tirar a parada" className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><X size={14} /></button>
                            </div>
                        ))}
                        {c === 'chegada' && partida && chegada && paradas.length < MAX_STOPS && (
                            <button type="button" onClick={() => abrirBusca('parada')} className="self-start h-9 px-3 rounded-full text-[12.5px] font-black" style={{ background: `${LARANJA}22`, color: LARANJA }}>+ Parada no caminho</button>
                        )}
                        <button type="button" onClick={() => abrirBusca(c)} className="flex items-center gap-3 text-left rounded-2xl px-3 py-2.5" style={{ background: cor.borda }}>
                            <MapPin size={16} style={{ color: c === 'origem' ? '#16a34a' : '#dc2626' }} />
                            <span className="min-w-0 flex-1">
                                <span className="block text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{c === 'origem' ? 'De onde você sai' : 'Para onde vai'}</span>
                                <span className="block text-[13.5px] font-bold truncate">{lugar?.address || (c === 'origem' ? 'Escolha a partida' : 'Escolha o destino')}</span>
                            </span>
                            <Search size={15} style={{ color: cor.sub }} />
                        </button>
                        </React.Fragment>
                    )
                })}
                {rotaAtual && <p className="text-[12px] font-semibold px-1" style={{ color: cor.sub }}>{rotaAtual.distanceKm.toFixed(1).replace('.', ',')} km · cerca de {Math.round(rotaAtual.durationMin)} min</p>}
            </section>

            {/* valor */}
            <section className="rounded-3xl p-4 mt-3" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Valor da corrida</p>
                {direto && fechado === null ? (
                    <>
                        <p className="text-[14px] font-black mt-1">{primeiro} não pode atender agora</p>
                        <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Está fora do ar, em outra corrida ou longe da partida.</p>
                        <button type="button" onClick={() => router.push(outrosCarros)} className="h-11 w-full mt-3 rounded-full text-[14px] font-black text-white" style={{ background: LARANJA }}>Ver outros carros</button>
                    </>
                ) : valor != null ? (
                    <>
                        <p className="text-[24px] font-black mt-1" style={{ color: LARANJA }}>{brl(valor)}</p>
                        <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Valor fechado, pela tarifa de {primeiro}. Pago no fim, do jeito que você escolher abaixo.</p>
                    </>
                ) : (
                    <p className="text-[13px] font-semibold mt-1" style={{ color: cor.sub }}>{rotaAtual ? 'Calculando o valor…' : 'Escolha partida e destino para ver o valor.'}</p>
                )}
            </section>

            {/* pagamento (obrigatório) */}
            <section className="rounded-3xl p-4 mt-3" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Como você paga</p>
                <div className="grid grid-cols-3 gap-2 mt-2">
                    {pagamentos.map(({ id, label, Icone }) => {
                        const on = pagamento === id
                        return (
                            <button key={id} type="button" onClick={() => setPagamento(id)} aria-pressed={on}
                                className="h-14 rounded-2xl flex flex-col items-center justify-center gap-1 text-[12px] font-black"
                                style={on ? { background: LARANJA, color: '#ffffff' } : { background: cor.borda, color: cor.texto }}>
                                <Icone size={16} />{label}
                            </button>
                        )
                    })}
                </div>
                {pagamento === 'dinheiro' && (
                    <input value={troco} onChange={(e) => setTroco(e.target.value)} placeholder="Troco para quanto? (opcional)" className="w-full h-11 mt-2 rounded-2xl px-3 text-[13px] font-semibold outline-none" style={{ background: cor.borda, color: cor.texto }} />
                )}
            </section>

            {/* detalhes */}
            <section className="rounded-3xl p-4 mt-3 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <input value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="Complemento da partida (apto, portaria…)" className="w-full h-11 rounded-2xl px-3 text-[13px] font-semibold outline-none" style={{ background: cor.borda, color: cor.texto }} />
                <textarea value={recado} onChange={(e) => setRecado(e.target.value.slice(0, 200))} rows={2} placeholder="Recado para o motorista (opcional)" className="w-full rounded-2xl px-3 py-2 text-[13px] font-semibold outline-none resize-none" style={{ background: cor.borda, color: cor.texto }} />
            </section>

            <button type="button" disabled={cta.disabled || (direto && !!partida?.coords && !!chegada?.coords && fechado == null)} onClick={() => { if (cta.missing === 'origin') abrirBusca('origem'); else if (cta.missing === 'destination') abrirBusca('chegada'); else if (!cta.missing) void chamar() }}
                className="w-full h-12 mt-4 rounded-full text-[14px] font-black text-white disabled:opacity-50" style={{ background: GRADIENT }}>
                {cta.label}
            </button>

            {/* busca de lugar (folha) */}
            {campo && (
                <div className="fixed inset-0 z-[80] flex flex-col" style={{ background: claro ? '#ffffff' : '#0b0d10' }} role="dialog" aria-label={campo === 'origem' ? 'De onde você sai' : campo === 'parada' ? 'Parada no caminho' : 'Para onde vai'}>
                    <div className="flex items-center gap-2 px-4 pt-4 pb-3">
                        <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={campo === 'origem' ? 'De onde você sai?' : campo === 'parada' ? 'Qual é a parada?' : 'Para onde você vai?'} className="flex-1 h-12 rounded-2xl px-4 text-[14px] font-semibold outline-none" style={{ background: cor.cinza, color: cor.texto }} />
                        <button type="button" onClick={() => setCampo(null)} aria-label="Fechar" className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: cor.cinza, color: cor.texto }}><X size={18} /></button>
                    </div>
                    <div className="flex-1 overflow-y-auto px-4 pb-6 flex flex-col gap-2">
                        {sugestoes.map((s) => (
                            <button key={s.id} type="button" onClick={() => void escolher(s)} className="text-left rounded-2xl px-4 py-3" style={{ background: cor.cinza }}>
                                <span className="block text-[14px] font-black">{s.title}</span>
                                {(s as any).subtitle && <span className="block text-[12px] font-semibold" style={{ color: cor.sub }}>{(s as any).subtitle}</span>}
                            </button>
                        ))}
                        {busca.trim().length >= 3 && sugestoes.length === 0 && <p className="text-[13px] font-semibold text-center mt-6" style={{ color: cor.sub }}>Nenhum lugar encontrado.</p>}
                    </div>
                </div>
            )}
        </FrameV4>
    )
}
