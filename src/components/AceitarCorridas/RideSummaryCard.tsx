// components/AceitarCorridas/RideSummaryCard.tsx
//
// Card ENXUTO de uma corrida (Canal do Motorista da home): em linguagem simples e com o VALOR em destaque — quem pediu, quanto rende, de onde até onde,
// quanto falta — e, quando o passageiro paga acima da Tarifa iUser, o selo de corrida valorizada (regra em modules/negotiation: `rideValuation`).
// Todo o técnico (Tarifa iUser, Minha tarifa, pisos, mapa grande) fica no botão "Detalhes", que abre `details` (o RideOfferCard completo, só leitura).
// Desenho aprovado em /paginateste?lab=corrida.
'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowRight, Banknote, Bike, Car, ChevronDown, Clock, CreditCard, Flame, Package, PawPrint, Pencil, QrCode, Store, TrendingUp, Truck, User, type LucideIcon } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useThemeV4 } from '@/lib/useThemeV4'
import PlanAvatarRing from '@/components/PlanAvatarRing'
import SlideToConfirm from '@/components/SlideToConfirm'
import { placeLabel } from '@/lib/serviceBoard'
import { humanizeRideSpecs } from '@/lib/rideSpecs'
import type { VehicleType } from '@/lib/rideVehicle'
import { useRouter } from 'next/navigation'
import { perHour as perHourOf, rideValuation } from '@/modules/negotiation/domain'
import type { OfferRide, OfferRequester } from './RideOfferCard'
import { RideValuePickContext } from './rideValuePick'

const ORANGE = '#f97316'
const GREEN = '#16a34a'
const GRADIENT = 'linear-gradient(90deg, #f97316, #ef4444)'

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
const kmText = (v: number) => `${v.toFixed(1).replace('.', ',')} km`
const minText = (v: number) => `${Math.round(v)} min`

function Money({ value, color, size = 44 }: { value: number; color: string; size?: number }) {
    const [int, cents] = value.toFixed(2).split('.')
    return (
        <span className="inline-flex items-baseline font-black leading-none tabular-nums" style={{ color }}>
            <span style={{ fontSize: size * 0.4, marginRight: 3 }}>R$</span>
            <span style={{ fontSize: size, letterSpacing: '-0.03em' }}>{int}</span>
            <span style={{ fontSize: size * 0.4 }}>,{cents}</span>
        </span>
    )
}

const ASKED_FOR: Record<VehicleType, string> = { carro: 'um carro', van: 'uma van', 'van-grande': 'uma van grande', moto: 'uma moto', bicicleta: 'uma bicicleta', qualquer: 'uma corrida' }
// O TIPO do pedido, para saber em um olhar o que se está escolhendo (23/11/2026, decisão do dono): cada um com cor e ícone próprios
const KIND_STYLE = {
    store: { label: 'Entrega de loja', color: '#16a34a', icon: Store },
    pessoa: { label: 'Corrida · passageiro', color: '#f97316', icon: User },
    objeto: { label: 'Levar um objeto', color: '#2563eb', icon: Package },
    animal: { label: 'Levar um animal', color: '#9333ea', icon: PawPrint },
} as const
const VEHICLE_ICON: Record<VehicleType, LucideIcon> = { carro: Car, van: Car, 'van-grande': Car, moto: Bike, bicicleta: Bike, qualquer: Car }

function ago(iso: string): string {
    const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
    if (m < 1) return 'agora há pouco'
    if (m < 60) return `há ${m} min`
    const h = Math.floor(m / 60)
    return h < 24 ? `há ${h}h` : `há ${Math.floor(h / 24)}d`
}

interface RideSummaryCardProps {
    ride: OfferRide
    requester: OfferRequester
    /** o que o motorista recebe: a oferta do passageiro, o frete da loja ou o valor da tarifa que vale para ele */
    price: number
    /** só uma estimativa (ainda não dá para somar o deslocamento até a partida) */
    approx?: boolean
    /** a Tarifa iUser desta corrida (com o deslocamento): base para dizer que está valorizada */
    reference: number
    /** quando o valor do card é a oferta do passageiro (só aí faz sentido falar em "valorizada") */
    fromPassenger: boolean
    /** minutos de trabalho (ir buscar + corrida); null = ainda não dá para dizer quanto rende por hora */
    totalMin: number | null
    toPickup: { km: number | null; min: number | null; hasGps: boolean }
    trip: { km: number | null; min: number | null }
    /** miniatura do mapa (RideMiniMap thumb) */
    thumb?: ReactNode
    /** abre a corrida; no card da Pedidos agora, o valor tocado vem junto */
    onOpen: (valor?: number) => void
    /** valor que já vem escolhido (o que a pessoa tocou no Pedidos agora) */
    initialPick?: number | null
    /** o card completo (na home só leitura, em /aceitar-corridas com os botões de candidatar): aparece no "Detalhes" */
    details: ReactNode
    /** texto do botão grande (padrão: "Ver corrida e me candidatar") */
    ctaLabel?: string
    /** "Detalhes" controlado por quem usa (ex.: /aceitar-corridas abre pelo botão grande ou pelo link da home); sem isso o card cuida sozinho */
    open?: boolean
    onOpenChange?: (open: boolean) => void
    /** faixa extra no topo (ex.: "Chamou você") */
    topBadge?: ReactNode
    /** candidatar DESLIZANDO (/aceitar-corridas): no lugar do botão grande aparece o deslizar, que se candidata pelo valor do card; "Detalhes" é só para ver melhor */
    onApply?: (price: number, alts?: number[]) => void | Promise<void>
    applying?: boolean
    /** por que não dá para se candidatar agora (ex.: valor ainda aproximado): aparece no lugar do deslizar */
    applyBlocked?: string | null
    /** o dedo está no deslizar (a página trava a ordem da lista enquanto isso, para o card não trocar debaixo do dedo) */
    onInteract?: (active: boolean) => void
    /** 'pedido': o desenho de lista de pedidos (Solicitações do canal): nota e avaliações, pagamento em destaque e km de cada trecho */
    variant?: 'pedido'
    /** mapa grande da rota (só na variante 'pedido', quando os detalhes estão abertos) */
    mapNode?: ReactNode
}

export function RideSummaryCard({ ride, requester, price, approx = false, reference, fromPassenger, totalMin, toPickup, trip, thumb, onOpen, details, ctaLabel = 'Ver corrida e me candidatar', open: openProp, onOpenChange, topBadge, onApply, applying = false, applyBlocked = null, onInteract, variant, mapNode , initialPick }: RideSummaryCardProps) {
    const { colors } = useThemeV4()
    const router = useRouter()
    const [openOwn, setOpenOwn] = useState(false)
    // canetinha: digitar outro valor (só para cima), ao lado de +3
    const [customOpen, setCustomOpen] = useState(false)
    const open = openProp ?? openOwn
    const setOpen = (fn: boolean | ((v: boolean) => boolean)) => { const next = typeof fn === 'function' ? fn(open) : fn; if (onOpenChange) onOpenChange(next); else setOpenOwn(next) }
    const isStore = !!ride.order_id
    const { tier, extra } = fromPassenger && !isStore ? rideValuation(price, reference) : { tier: 'none' as const, extra: 0 }
    const hot = tier === 'great'
    const accent = tier === 'none' ? colors.textPrimary : hot ? '#ea580c' : GREEN
    // o valor ESCOLHIDO na lista do card aberto (RideOfferCard dentro do "Detalhes"): passa a ser o valor grande e o do deslizar
    const [picked, setPicked] = useState<{ prices: number[] | null; blocked: string | null; own: boolean } | null>(() => (initialPick != null && initialPick > 0 ? { prices: [initialPick], blocked: null, own: false } : null))
    // o valor que veio pela URL (tocado no Pedidos agora) também vale se o card chega depois de montado
    useEffect(() => {
        if (initialPick != null && initialPick > 0) setPicked({ prices: [initialPick], blocked: null, own: false })
    }, [initialPick])
    const onPick = useCallback((p: number[] | null, b: string | null, own: boolean) => setPicked((cur) => (cur && String(cur.prices) === String(p) && cur.blocked === b && cur.own === own ? cur : { prices: p, blocked: b, own })), [])
    const pickCtx = useMemo(() => ({ initial: price, viewOnly: !onApply, set: onPick }), [price, onApply, onPick])
    const pickedPrices = picked?.prices ?? null
    const shownPrice = pickedPrices?.[0] ?? price
    const extraCount = pickedPrices ? pickedPrices.length - 1 : 0
    const name = requester.name || (requester.slug ? `@${requester.slug}` : 'Passageiro')
    const KindIcon = isStore ? Truck : VEHICLE_ICON[ride.vehicle_type] ?? Car
    const kind = KIND_STYLE[isStore ? 'store' : ((ride as { ride_type?: string }).ride_type === 'objeto' ? 'objeto' : (ride as { ride_type?: string }).ride_type === 'animal' ? 'animal' : 'pessoa')]
    const KIcon = kind.icon
    const pay = (ride as { payment_method?: string | null }).payment_method
    // cada forma de pagamento tem o seu ícone e a sua cor (Pix, dinheiro e cartão)
    const payVisual = pay === 'pix' ? { color: '#0d9488', Icon: QrCode, label: 'Pix' }
        : pay === 'dinheiro' ? { color: '#16a34a', Icon: Banknote, label: 'Dinheiro' }
        : pay === 'cartao' || pay === 'card' ? { color: '#2563eb', Icon: CreditCard, label: 'Cartão' }
        : null
    const PayPill = ({ small = false }: { small?: boolean }) => payVisual ? (
        <span className={`self-center inline-flex items-center gap-1 rounded-lg font-black ${small ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[12px]'}`} style={{ background: `${payVisual.color}1f`, color: payVisual.color, border: `1px solid ${payVisual.color}55` }}>
            <payVisual.Icon size={small ? 11 : 14} />
            {payVisual.label}
        </span>
    ) : null
    const waited = Math.floor((Date.now() - new Date(ride.created_at).getTime()) / 60000)
    const perHour = perHourOf(shownPrice, totalMin)
    // o tempo do trecho e o total entram na linha de km de todos os cards
    const totMinLine = totalMin ?? (toPickup.min != null && trip.min != null ? toPickup.min + trip.min : null)
    const spec = humanizeRideSpecs(ride)[0]
    const when = ride.scheduled_for
        ? `agendada para ${new Date(ride.scheduled_for).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
        : ago(ride.created_at)

    const valueChoices = (
        <div className="flex flex-col gap-2">
                {/* a Tarifa iUser arredondada PARA CIMA em reais inteiros; +1, +2 e +3 somam em cima dela (sempre valor redondo) */}
                <div className="flex gap-2 flex-wrap items-center">
                    {(() => {
                        const base = Math.ceil(Math.round(reference * 100) / 100)
                        return [0, 1, 2, 3].map((n) => {
                            const v = base + n
                            const on = pickedPrices ? pickedPrices[0] === v : n === 0
                            return (
                                <button key={n} onClick={() => (onApply && !applyBlocked && !applying ? onApply(v) : variant === 'pedido' ? onOpen(v) : pickCtx.set([v], null, false))} disabled={applying} className="h-11 px-4 rounded-full text-[14px] font-black active:scale-[0.98] transition" style={{ background: on ? GREEN : `${colors.border}40`, color: on ? '#0a0a0a' : colors.textPrimary }}>
                                    {`R$ ${v}`}
                                </button>
                            )
                        })
                    })()}
                    <button onClick={() => setCustomOpen((v) => !v)} aria-label="Digitar outro valor" className="h-11 w-11 rounded-full flex items-center justify-center active:scale-[0.98] transition" style={{ background: customOpen ? GREEN : `${colors.border}40`, color: customOpen ? '#0a0a0a' : colors.textPrimary }}>
                        <Pencil size={17} />
                    </button>
                </div>
                {customOpen && (
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const raw = String(new FormData(e.currentTarget).get('valor') ?? '').replace(',', '.'); const v = Math.ceil(Number(raw)); if (v > 0) { setCustomOpen(false); if (onApply && !applyBlocked && !applying) onApply(v); else pickCtx.set([v], null, false) } }}>
                        <input name="valor" inputMode="numeric" autoFocus defaultValue={Math.ceil(reference)} className="h-11 flex-1 rounded-full px-4 text-[14px] font-black outline-none" style={{ background: `${colors.border}30`, color: colors.textPrimary }} />
                        <button type="submit" className="h-11 px-5 rounded-full text-[13.5px] font-black" style={{ background: GREEN, color: '#0a0a0a' }}>Usar</button>
                    </form>
                )}
        </div>
    )
    const cta = onApply ? (
                        <SlideToConfirm label={extraCount > 0 ? `Deslize para enviar ${extraCount + 1} valores` : `Deslize para se candidatar · ${brl(shownPrice)}`} ariaLabel={extraCount > 0 ? `Enviar ${extraCount + 1} valores, a partir de ${brl(shownPrice)}` : `Candidatar por ${brl(shownPrice)}`} busy={applying}
                            blocked={picked ? (picked.prices == null ? 'Escolha um valor' : picked.blocked) : applyBlocked}
                            onConfirm={() => onApply(pickedPrices?.[0] ?? price, pickedPrices ? pickedPrices.slice(1) : undefined)} onDragChange={onInteract} />
                    ) : variant === 'pedido' ? (
                        valueChoices
                    ) : (
                        <button onClick={() => onOpen()} className="h-12 rounded-full text-white text-[14px] font-black flex items-center justify-center gap-2 active:scale-[0.98] transition" style={{ background: (colors as { v4Solid?: boolean }).v4Solid ? ORANGE : hot ? GRADIENT : ORANGE }}>
                            {ctaLabel} <ArrowRight size={17} />
                        </button>
                    )

    // VALORES para candidatar: a Tarifa iUser arredondada PARA CIMA e +1, +2, +3 (um toque já envia), e a canetinha para digitar outro valor
    if (variant === 'pedido') {
        // desenho de LISTA (Solicitações do canal): quem pediu com a nota, valor e km por trecho, rota, pagamento em destaque
        const totKm = toPickup.km != null && trip.km != null ? toPickup.km + trip.km : null
        const totMinShown = totalMin ?? (toPickup.min != null && trip.min != null ? toPickup.min + trip.min : null)
        const stops = [(ride as { stop1_lat?: number | null }).stop1_lat, (ride as { stop2_lat?: number | null }).stop2_lat].filter((v) => v != null).length
        const perKm = totKm && totKm > 0 ? shownPrice / totKm : null
        const payLabel = pay === 'pix' ? 'PIX' : pay === 'dinheiro' ? 'Dinheiro' : pay === 'cartao' || pay === 'card' ? 'Cartão' : pay ? String(pay) : null
        const valueTag = tier === 'great'
            ? { text: 'Corrida valorizada', bg: GRADIENT, color: '#fff' }
            : tier === 'good' ? { text: 'Paga acima do normal', bg: `${GREEN}1f`, color: GREEN }
            : { text: 'Preço justo', bg: '#c026d31f', color: '#c026d3' }
        const rows: { label: string; km: number | null; min: number | null; strong?: boolean }[] = [
            { label: 'Até você', km: toPickup.km, min: toPickup.min },
            { label: stops > 0 ? `Corrida (com ${stops} ${stops === 1 ? 'parada' : 'paradas'})` : 'Corrida', km: trip.km, min: trip.min },
            { label: 'Total', km: totKm, min: totMinShown, strong: true },
        ]
        if (open) {
            // TELA DE DETALHES (como o pedido de viagem do app de referência): mapa grande, quem pediu, valor,
            // paradas com A/B, km de cada trecho, o botão de aceitar e as opções de tarifa
            const stopsList = [(ride as { stop1_address?: string | null }).stop1_address, (ride as { stop2_address?: string | null }).stop2_address].filter(Boolean) as string[]
            const totKm = toPickup.km != null && trip.km != null ? toPickup.km + trip.km : null
            const totMinShown = totalMin ?? (toPickup.min != null && trip.min != null ? toPickup.min + trip.min : null)
            const perKm = totKm && totKm > 0 ? shownPrice / totKm : null
            const payLabel = pay === 'pix' ? 'PIX' : pay === 'dinheiro' ? 'Dinheiro' : pay === 'cartao' || pay === 'card' ? 'Cartão' : pay ? String(pay) : null
            // "Até você" e "Corrida" já aparecem embaixo de A e de B; aqui fica só o total
            const legs: { label: string; km: number | null; min: number | null; strong?: boolean }[] = [
                { label: 'Total', km: totKm, min: totMinShown, strong: true },
            ]
            return (
                <article className="relative overflow-hidden rounded-2xl border-2 flex flex-col" style={{ borderColor: kind.color, background: colors.surface }}>
                    {/* o MESMO mapa do minimizado (mesma posição na árvore): ao abrir ele cresce, sem sumir */}
                    {null}
                    {(mapNode ?? thumb) && <div className="relative -mx-2.5 -mt-3 overflow-hidden transition-[height] duration-500 ease-out" style={{ height: 230, background: `${colors.border}30` }}>{mapNode ?? thumb}</div>}
                    <div className="p-4 flex flex-col gap-3.5">
                        <div className="flex gap-3">
                            <div className="w-[72px] flex-shrink-0 flex flex-col items-center text-center">
                                <PlanAvatarRing userId={requester.id}>
                                    {requester.avatarUrl ? (
                                        <img src={requester.avatarUrl} className="w-12 h-12 rounded-full object-cover" alt="" />
                                    ) : (
                                        <span className="w-12 h-12 rounded-full flex items-center justify-center text-white" style={{ background: kind.color }}>{isStore ? <Store size={20} /> : name === 'Passageiro' ? <User size={20} /> : <span className="text-[16px] font-black">{name.charAt(0).toUpperCase()}</span>}</span>
                                    )}
                                </PlanAvatarRing>
                                <span className="mt-1 text-[11px] font-bold leading-tight truncate w-full" style={{ color: colors.textPrimary }}>{name}</span>
                                {!isStore && (requester.rating.count > 0
                                    ? <><span className="text-[11px] font-black leading-tight" style={{ color: '#f59e0b' }}>★ {requester.rating.avg.toFixed(2).replace('.', ',')}</span><span className="text-[10px] font-bold leading-tight" style={{ color: colors.textSecondary }}>({requester.rating.count} {requester.rating.count === 1 ? 'avaliação' : 'avaliações'})</span></>
                                    : <span className="text-[10px] font-bold leading-tight" style={{ color: colors.textSecondary }}>Sem avaliações ainda</span>)}
                                <span className="text-[10px] font-bold leading-tight" style={{ color: colors.textSecondary }}>{when}</span>
                                <PayPill small />
                            </div>
                            <div className="min-w-0 flex-1 flex flex-col gap-1">
                                {approx && !picked && <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>a partir de</span>}
                                {/* o valor grande à esquerda; à direita, o valor por km em cima do valor por hora */}
                                <span className="flex items-center justify-between gap-3">
                                    <span className="text-[30px] font-black leading-none" style={{ color: accent }}>{brl(shownPrice)}</span>
                                    <span className="flex flex-col items-end gap-0.5">
                                        {perKm != null && <span className="text-[13px] font-black" style={{ color: colors.textSecondary }}>R$ {perKm.toFixed(2).replace('.', ',')}/km</span>}
                                        {perHour != null && <span className="text-[15px] font-black" style={{ color: colors.textPrimary }}>R$ {Math.round(perHour)}/h</span>}
                                    </span>
                                </span>
                                {/* a rota em km: partida → chegada (com uma parada, um traço no lugar da seta) = total */}
                                <span className="flex items-center gap-1.5 flex-wrap text-[12.5px] font-black" style={{ color: colors.textPrimary }}>
                                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#22c55e' }} />
                                    <span className="flex flex-col items-start leading-tight">{toPickup.min != null && <span className="text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>{minText(toPickup.min)}</span>}<span>{toPickup.km != null ? kmText(toPickup.km) : '—'}</span></span>
                                    {stopsList.length > 0 ? <span className="w-[2px] h-3.5 rounded-full" style={{ background: colors.textSecondary }} /> : <span style={{ color: colors.textSecondary }}>→</span>}
                                    {stopsList.length > 0 && <><span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#eab308' }} /><span className="w-[2px] h-3.5 rounded-full" style={{ background: colors.textSecondary }} /></>}
                                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#dc2626' }} />
                                    <span className="flex flex-col items-start leading-tight">{trip.min != null && <span className="text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>{minText(trip.min)}</span>}<span>{trip.km != null ? kmText(trip.km) : '—'}</span></span>
                                    {totKm != null && <span className="font-black flex flex-col items-start leading-tight" style={{ color: colors.textSecondary }}>{totMinLine != null && <span className="text-[10.5px] font-bold">{minText(totMinLine)}</span>}<span>= {kmText(totKm)}</span></span>}
                                </span>
                                {extraCount > 0 && pickedPrices && <span className="text-[12px] font-black" style={{ color: ORANGE }}>ou {pickedPrices.slice(1).map(brl).join(' ou ')}</span>}
                                {/* o desenho completo: a etiqueta do valor e quanto rende por hora */}
                                <span className="text-[11px] font-black px-2 py-0.5 rounded-full self-start" style={{ background: valueTag.bg, color: valueTag.color }}>{valueTag.text}</span>
                            </div>
                        </div>

                        {/* os pontos: A (partida), paradas e B (chegada), cada um com o endereço completo */}
                        <div className="flex flex-col gap-3 text-[14px] leading-snug">
                            <div className="flex gap-3 items-start">
                                <span className="w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-black text-white flex-shrink-0" style={{ background: '#22c55e' }}>A</span>
                                <span className="flex flex-col">
                                    <span className="font-bold">{ride.origin_address}</span>
                                    {toPickup.km != null && <span className="text-[12px] font-bold" style={{ color: colors.textSecondary }}>{kmText(toPickup.km)}{toPickup.min != null ? ` · ${Math.round(toPickup.min)} min` : ''} até você</span>}
                                </span>
                            </div>
                            {stopsList.map((s, i) => (
                                <div key={i} className="flex gap-3 items-start">
                                    <span className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 border-[3px]" style={{ borderColor: '#eab308' }} />
                                    <span className="font-bold">{s}</span>
                                </div>
                            ))}
                            <div className="flex gap-3 items-start">
                                <span className="w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-black text-white flex-shrink-0" style={{ background: '#dc2626' }}>B</span>
                                <span className="flex flex-col">
                                    <span className="font-bold">{ride.destination_address}</span>
                                    {trip.km != null && <span className="text-[12px] font-bold" style={{ color: colors.textSecondary }}>{kmText(trip.km)}{trip.min != null ? ` · ${Math.round(trip.min)} min` : ''} da partida</span>}
                                </span>
                            </div>
                        </div>

                        {/* km e tempo de cada trecho, e o total */}
                        <div className="rounded-2xl px-3 py-2 text-[12.5px] flex flex-col gap-1" style={{ background: `${colors.border}14` }}>
                            {legs.filter((r) => r.km != null || r.min != null).map((r) => (
                                <div key={r.label} className={`flex items-center justify-between gap-2 ${r.strong ? 'font-black pt-1 border-t' : 'font-bold'}`} style={{ color: r.strong ? colors.textPrimary : colors.textSecondary, borderColor: colors.border }}>
                                    <span>{r.label}</span>
                                    <span className="whitespace-nowrap">{[r.km != null ? kmText(r.km) : null, r.min != null ? `${Math.round(r.min)} min` : null].filter(Boolean).join(' · ')}</span>
                                </div>
                            ))}
                        </div>

                        {/* valores: a Tarifa iUser e +1, +2, +3 reais; ou digitar outro valor (só para cima) */}
                        <div className="flex flex-col gap-2" data-ride-pick>
                            <p className="text-[12.5px] font-bold" style={{ color: colors.textSecondary }}>Escolha o seu valor</p>
                            {valueChoices}
                        </div>
                        <button onClick={() => { setOpen(false); requestAnimationFrame(() => document.getElementById(`ride-card-${ride.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }} aria-expanded={true} className="h-11 rounded-full text-[14px] font-black" style={{ background: `${colors.border}40`, color: colors.textPrimary }}>Fechar detalhes</button>
                        {/* deixar os valores automáticos, ou customizar a sua tarifa */}
                        <button onClick={() => router.push(`/painel-motorista?aba=plano&veiculo=${encodeURIComponent(ride.vehicle_type ?? '')}`)} className="text-center text-[12.5px] font-bold py-1" style={{ color: colors.textSecondary }}>
                            Quer deixar os valores automáticos? <span className="underline" style={{ color: ORANGE }}>Configurar minha tarifa</span>
                        </button>
                    </div>
                </article>
            )
        }
        return (
            <article className="relative rounded-2xl border-2 px-2.5 py-3 flex flex-col gap-2.5" style={{ borderColor: kind.color, background: colors.surface }}>
                {/* o tipo do pedido no fundo do card: grande e discreto, para ver de longe se é pessoa, animal ou objeto */}
                <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[14px]">
                    <span className="absolute -right-3 -bottom-3 flex flex-col items-end gap-1" style={{ color: kind.color, opacity: 0.16 }}>
                        <KIcon size={104} strokeWidth={1.6} />
                    </span>
                </span>
                {/* mini mapa da rota no topo: dá para ver a corrida sem abrir */}
                {/* o mapa da rota no topo: é o mesmo que cresce nos detalhes (sem trocar de elemento) */}
                {(mapNode ?? thumb) && <div className="relative -mx-2.5 -mt-3 overflow-hidden rounded-t-[14px] transition-[height] duration-500 ease-out" style={{ height: 120, background: `${colors.border}30` }}>{mapNode ?? thumb}</div>}
                {/* o tipo do pedido como selo no canto de cima, em cima do mapa (economiza espaço) */}
                <span className="absolute -left-0.5 -top-0.5 z-10 inline-flex items-center gap-1.5 pl-2.5 pr-3 py-1 rounded-br-xl rounded-tl-2xl text-[12px] font-black" style={{ background: kind.color, color: colors.surface }}>
                    <KIcon size={14} />
                    {kind.label}
                </span>
                <div className="relative flex gap-3">
                    {/* quem pediu: foto, nota e quando */}
                    <div className="w-[72px] flex-shrink-0 flex flex-col items-center text-center">
                        <PlanAvatarRing userId={requester.id}>
                            {requester.avatarUrl ? (
                                <img src={requester.avatarUrl} className="w-11 h-11 rounded-full object-cover" alt="" />
                            ) : (
                                <span className="w-11 h-11 rounded-full flex items-center justify-center text-white" style={{ background: kind.color }}>{isStore ? <Store size={20} /> : name === 'Passageiro' ? <User size={20} /> : <span className="text-[16px] font-black">{name.charAt(0).toUpperCase()}</span>}</span>
                            )}
                        </PlanAvatarRing>
                        <span className="mt-1 text-[11px] font-bold leading-tight truncate w-full" style={{ color: colors.textPrimary }}>{name}</span>
                        {!isStore && requester.rating.count > 0 && (
                            <span className="text-[11px] font-black leading-tight" style={{ color: '#f59e0b' }}>★ {requester.rating.avg.toFixed(2).replace('.', ',')}</span>
                        )}
                        {!isStore && requester.rating.count > 0 && <span className="text-[10px] font-bold leading-tight" style={{ color: colors.textSecondary }}>({requester.rating.count})</span>}
                        <span className="text-[10px] font-bold leading-tight" style={{ color: colors.textSecondary }}>{when}</span>
                        <PayPill small />
                    </div>

                    <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                        {/* o VALOR à esquerda (grande); à direita, o R$/km em cima do R$/hora (igual ao card expandido) */}
                        <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                                {approx && !picked && <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>a partir de</span>}
                                <span className="text-[22px] font-black leading-none" style={{ color: accent }}>{brl(shownPrice)}</span>
                                {extraCount > 0 && pickedPrices && <span className="text-[11px] font-black" style={{ color: ORANGE }}>ou {pickedPrices.slice(1).map(brl).join(' ou ')}</span>}
                            </div>
                            <div className="flex flex-col items-end gap-0.5 flex-shrink-0">
                                {perKm != null && <span className="text-[12.5px] font-black" style={{ color: colors.textSecondary }}>R$ {perKm.toFixed(2).replace('.', ',')}/km</span>}
                                {perHour != null && <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>R$ {Math.round(perHour)}/h</span>}
                            </div>
                        </div>
                        {/* a rota em km: partida → chegada (com parada, um traço no lugar da seta) = total */}
                        <span className="flex items-center gap-1.5 flex-wrap text-[12.5px] font-black" style={{ color: colors.textPrimary }}>
                            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#22c55e' }} />
                            <span className="flex flex-col items-start leading-tight">{toPickup.min != null && <span className="text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>{minText(toPickup.min)}</span>}<span>{toPickup.km != null ? kmText(toPickup.km) : '—'}</span></span>
                            {stops > 0 ? <span className="w-[2px] h-3.5 rounded-full" style={{ background: colors.textSecondary }} /> : <span style={{ color: colors.textSecondary }}>→</span>}
                            {stops > 0 && <><span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#eab308' }} /><span className="w-[2px] h-3.5 rounded-full" style={{ background: colors.textSecondary }} /></>}
                            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#dc2626' }} />
                            <span className="flex flex-col items-start leading-tight">{trip.min != null && <span className="text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>{minText(trip.min)}</span>}<span>{trip.km != null ? kmText(trip.km) : '—'}</span></span>
                            {totKm != null && <span className="font-black flex flex-col items-start leading-tight" style={{ color: colors.textSecondary }}>{totMinLine != null && <span className="text-[10.5px] font-bold">{minText(totMinLine)}</span>}<span>= {kmText(totKm)}</span></span>}
                        </span>
                        {/* a rota: de onde, para onde */}
                        {/* a rota: cada ponto com a cor do pino no mapa (verde partida, vermelho chegada) */}
                        <div className="text-[13.5px] leading-snug flex flex-col gap-1">
                            <p className="flex items-center gap-2 min-w-0"><span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#22c55e' }} /><span className="font-black truncate">{placeLabel(ride.origin_address)}</span></p>
                            <p className="flex items-center gap-2 min-w-0"><span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: '#dc2626' }} /><span className="font-black truncate">{placeLabel(ride.destination_address)}</span></p>
                        </div>
                    </div>
                </div>

                {/* candidatar pelos valores só onde há candidatura (/aceitar-corridas); na home o botão abre a corrida */}
                {!open && (onApply ? valueChoices : cta)}
                <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center justify-center gap-1 text-[12px] font-bold py-0.5" style={{ color: colors.textSecondary }}>
                    {open ? 'Fechar' : onApply ? 'Escolher outro valor · detalhes' : 'Valores e detalhes'} <ChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 200ms' }} />
                </button>
                {open && <div className="rounded-2xl p-3" style={{ background: `${colors.border}14`, border: `1px solid ${colors.border}` }}><RideValuePickContext.Provider value={pickCtx}>{details}</RideValuePickContext.Provider></div>}
                {open && !picked?.own && cta}
            </article>
        )
    }

    return (
        <article className="rounded-3xl overflow-hidden" style={{ background: colors.surface, border: `1px solid ${hot ? `${ORANGE}66` : `${kind.color}55`}`, borderLeft: `5px solid ${kind.color}`, boxShadow: hot ? `0 10px 30px ${ORANGE}26` : colors.shadow }}>
            <div className="flex items-center gap-2 px-4 py-2 text-[12px] font-black" style={{ background: `${kind.color}14`, color: kind.color }}>
                <KIcon size={15} />
                <span>{kind.label}</span>
                {pay && <span className="ml-auto font-bold opacity-90">{pay === 'pix' ? 'Pix' : pay === 'dinheiro' ? 'Dinheiro' : pay === 'cartao' || pay === 'card' ? 'Cartão' : pay}</span>}
            </div>
            {tier !== 'none' && (
                <div className="flex items-center gap-2 px-4 py-2 text-[12px] font-black" style={{ background: hot ? GRADIENT : `${GREEN}1a`, color: hot ? '#fff' : GREEN }}>
                    {hot ? <Flame size={15} /> : <TrendingUp size={15} />}
                    <span>{hot ? 'Corrida valorizada' : 'Paga acima do normal'}</span>
                    <span className="ml-auto font-bold opacity-90">{brl(extra)} a mais</span>
                </div>
            )}

            {topBadge && <div className="px-4 pt-3">{topBadge}</div>}
            <div className="p-4 flex flex-col gap-3">
                {/* quem pediu, em uma linha */}
                <div className="flex items-center gap-2.5">
                    <PlanAvatarRing userId={requester.id}>
                        {requester.avatarUrl ? (
                            <img src={requester.avatarUrl} className="w-9 h-9 rounded-full object-cover flex-shrink-0" alt="" />
                        ) : (
                            <span className="w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0" style={{ background: kind.color }}>{isStore ? <Store size={17} /> : name === 'Passageiro' ? <User size={17} /> : <span className="text-[14px] font-black">{name.charAt(0).toUpperCase()}</span>}</span>
                        )}
                    </PlanAvatarRing>
                    <p className="min-w-0 text-[13px] leading-tight">
                        <strong className="font-black">{name}</strong>{' '}
                        <span style={{ color: colors.textSecondary }}>{isStore ? 'pediu uma entrega' : `pediu ${ASKED_FOR[ride.vehicle_type] ?? 'uma corrida'}`}{!isStore && requester.rating.count > 0 ? ` · ★ ${requester.rating.avg.toFixed(1).replace('.', ',')}` : ''} · {when}</span>
                    </p>
                </div>

                {/* O VALOR */}
                <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0">
                        {approx && !picked && <p className="text-[11px] font-bold mb-0.5" style={{ color: colors.textSecondary }}>a partir de</p>}
                        <Money value={shownPrice} color={accent} />
                        {extraCount > 0 && pickedPrices && <p className="text-[12px] font-black mt-1" style={{ color: ORANGE }}>ou {pickedPrices.slice(1).map(brl).join(' ou ')}</p>}
                        <p className="text-[13px] font-black mt-1.5" style={{ color: tier === 'none' ? colors.textSecondary : accent }}>
                            {perHour != null ? `R$ ${Math.round(perHour)} por hora` : toPickup.hasGps ? 'calculando quanto rende…' : 'ative o GPS para ver quanto rende por hora'}
                        </p>
                        {/* como vai pagar: em destaque, perto do valor */}
                        {pay && (
                            <span className="inline-flex items-center gap-1 mt-2 px-2.5 py-1 rounded-full text-[12px] font-black" style={{ background: `${GREEN}1f`, color: GREEN }}>
                                {pay === 'pix' ? 'Pagamento por Pix' : pay === 'dinheiro' ? 'Pagamento em dinheiro' : pay === 'cartao' || pay === 'card' ? 'Pagamento no cartão' : `Pagamento: ${pay}`}
                            </span>
                        )}
                    </div>
                    {thumb && <div className="w-[118px] h-[78px] rounded-2xl overflow-hidden flex-shrink-0" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>{thumb}</div>}
                </div>

                {/* o trajeto, como se contaria a um amigo */}
                <p className="text-[14px] leading-snug">
                    <span className="font-black">{placeLabel(ride.origin_address)}</span>
                    <span style={{ color: colors.textSecondary }}> até </span>
                    <span className="font-black">{placeLabel(ride.destination_address)}</span>
                </p>
                {/* os trechos, cada um com a sua distância e o tempo; o total no fim */}
                {(() => {
                    const stops = [(ride as { stop1_lat?: number | null }).stop1_lat, (ride as { stop2_lat?: number | null }).stop2_lat].filter((v) => v != null).length
                    const totMin = totalMin ?? (toPickup.min != null && trip.min != null ? toPickup.min + trip.min : null)
                    const totKm = toPickup.km != null && trip.km != null ? toPickup.km + trip.km : null
                    const rows: { label: string; km: number | null; min: number | null; strong?: boolean }[] = [
                        { label: 'Até você', km: toPickup.km, min: toPickup.min },
                        { label: stops > 0 ? `Corrida (com ${stops} ${stops === 1 ? 'parada' : 'paradas'})` : 'Corrida', km: trip.km, min: trip.min },
                        { label: 'Total', km: totKm, min: totMin, strong: true },
                    ]
                    return (
                        <div className="rounded-2xl px-3 py-2 text-[12.5px] flex flex-col gap-1" style={{ background: `${colors.border}14` }}>
                            {rows.filter((r) => r.km != null || r.min != null).map((r) => (
                                <div key={r.label} className={`flex items-center justify-between gap-2 ${r.strong ? 'font-black pt-1 border-t' : 'font-bold'}`} style={{ color: r.strong ? colors.textPrimary : colors.textSecondary, borderColor: colors.border }}>
                                    <span>{r.label}</span>
                                    <span className="whitespace-nowrap">{[r.km != null ? kmText(r.km) : null, r.min != null ? `${Math.round(r.min)} min` : null].filter(Boolean).join(' · ')}</span>
                                </div>
                            ))}
                        </div>
                    )
                })()}
                {spec && <p className="text-[12px] font-bold truncate" style={{ color: colors.textSecondary }}>{spec.text}</p>}

                {tier !== 'none' && (
                    <p className="text-[12.5px] leading-snug rounded-2xl px-3 py-2" style={{ background: hot ? `${ORANGE}14` : `${GREEN}12` }}>
                        {name} está pagando <strong>{brl(extra)} a mais</strong> que a tarifa do iUser{waited >= 10 ? ` — e espera há ${waited < 60 ? `${waited} min` : `${Math.floor(waited / 60)}h`}` : ''}.
                    </p>
                )}

                {!open && cta}
                <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center justify-center gap-1 text-[12px] font-bold py-0.5" style={{ color: colors.textSecondary }}>
                    {open ? 'Fechar' : onApply ? 'Escolher outro valor · detalhes' : 'Valores e detalhes'} <ChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 200ms' }} />
                </button>
                {open && <div className="rounded-2xl p-3" style={{ background: `${colors.border}14`, border: `1px solid ${colors.border}` }}><RideValuePickContext.Provider value={pickCtx}>{details}</RideValuePickContext.Provider></div>}
                {/* aberto: a lista de valores vem ANTES do deslizar (escolhe e desliza logo embaixo) */}
                {open && !picked?.own && cta}
            </div>
        </article>
    )
}
