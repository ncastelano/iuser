// components/DriverRidesWindow.tsx
'use client'

// Janela "Pedidos agora" (ver lib/driverRidesWindow): uma lista com todos os pedidos que esperam o motorista,
// os privados primeiro. Cada pedido é o mesmo cartão de sempre (NewRideAlertCard), com o valor e o deslizar;
// o botão do topo minimiza a janela inteira (a barra guarda a contagem dos privados).
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { ChevronDown, ChevronUp, ArrowRight, BellOff, X } from 'lucide-react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { RIDE_WINDOW_PREF_EVENT, driverRides, pedidosDaJanela, type DriverRidesSnapshot } from '@/lib/driverRidesWindow'
import { RideSummaryCard } from '@/components/AceitarCorridas/RideSummaryCard'
import RideMiniMap from '@/app/(main)/aceitar-corridas/RideMiniMap'

function useDriverRides(): DriverRidesSnapshot {
    const [snap, setSnap] = useState(driverRides.get())
    useEffect(() => driverRides.subscribe(() => setSnap(driverRides.get())), [])
    return snap
}

export function DriverRidesWindow() {
    const { colors } = useTheme()
    const router = useRouter()
    const todos = useDriverRides()
    const pathname = usePathname()
    const snap = { visible: pedidosDaJanela(todos.visible, pathname) }
    // recolher/abrir só a LISTA (o cabeçalho com a contagem e os botões fica)
    const [listOpen, setListOpen] = useState(true)

    // Silenciar: desliga o aviso na tela (a mesma opção do Painel do Canal do Motorista). Os pedidos seguem em "Corridas e entregas".
    const silence = async () => {
        driverRides.clear()
        window.dispatchEvent(new Event(RIDE_WINDOW_PREF_EVENT))
        const { data: { user } } = await supabase.auth.getUser()
        if (user) await supabase.from('driver_pricing').update({ alert_window_enabled: false }).eq('driver_id', user.id)
        toast.success('Avisos de corridas silenciados', { description: 'Você vê os pedidos em Corridas e entregas. Religue no Canal do Motorista → Painel.' })
    }
    const privates = snap.visible.filter((i) => i.isCalled).length
    const opens = snap.visible.length - privates
    const summary = [
        privates > 0 ? `${privates} privado${privates > 1 ? 's' : ''}` : null,
        opens > 0 ? `${opens} aberta${opens > 1 ? 's' : ''}` : null,
    ].filter(Boolean).join(' · ')

    return (
        <div className="w-full overflow-hidden rounded-2xl shadow-xl" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
            <div className="flex items-center gap-3 px-3.5 pt-3 pb-2">
                <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-black uppercase tracking-wide" style={{ color: colors.textPrimary }}>Pedidos agora</p>
                    <p className="text-[11px] font-bold" style={{ color: colors.textSecondary }}>{summary}</p>
                </div>
                <button
                    onClick={silence}
                    aria-label="Silenciar os avisos de corridas"
                    title="Silenciar: não receber mais estes avisos"
                    className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{ background: `${colors.border}35`, color: colors.textPrimary }}
                >
                    <BellOff size={16} />
                </button>
                <button
                    onClick={() => setListOpen((v) => !v)}
                    aria-label={listOpen ? 'Recolher a lista de pedidos' : 'Abrir a lista de pedidos'}
                    title={listOpen ? 'Recolher' : 'Abrir'}
                    className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{ background: `${colors.border}35`, color: colors.textPrimary }}
                >
                    {listOpen ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
                </button>
            </div>
            <div className="px-3.5 pb-2.5">
                <button
                    onClick={() => router.push(privates > 0 ? '/canal-do-motorista?aba=solicitacoes&tab=privado' : '/canal-do-motorista?aba=solicitacoes')}
                    className="h-10 w-full rounded-full text-[13px] font-black text-white flex items-center justify-center gap-2"
                    style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}
                >
                    Ir para as corridas <ArrowRight size={16} />
                </button>
            </div>
            {listOpen && (
            <div className="max-h-[58vh] overflow-y-auto px-2.5 pb-2.5 flex flex-col gap-2.5">
                {/* cada pedido é o MESMO card minimizado de Corridas e entregas (RideSummaryCard, variante "pedido") */}
                {snap.visible.map((item) => {
                    const c = item.card
                    const hasCoords = c.originLat != null && c.originLng != null && c.destLat != null && c.destLng != null
                    return (
                        <div key={item.id} className="shrink-0 flex items-stretch gap-1.5">
                            <div className="flex-1 min-w-0">
                                <RideSummaryCard
                                    variant="pedido"
                                    ride={c.ride}
                                    requester={c.requester}
                                    price={c.price}
                                    approx={c.approx}
                                    reference={c.reference}
                                    fromPassenger={c.fromPassenger}
                                    totalMin={c.totalMin}
                                    toPickup={c.toPickup}
                                    trip={c.trip}
                                    thumb={hasCoords ? (
                                        <RideMiniMap thumb originLat={c.originLat as number} originLng={c.originLng as number} destLat={c.destLat as number} destLng={c.destLng as number} driverLat={null} driverLng={null} />
                                    ) : undefined}
                                    details={null}
                                    onOpen={(valor) => router.push((item.isCalled ? `/aceitar-corridas?tab=privado&ride=${item.id}` : `/aceitar-corridas?ride=${item.id}`) + (valor ? `&valor=${valor}` : ''))}
                                />
                            </div>
                            <button
                                onClick={() => driverRides.dismiss(item.id)}
                                aria-label="Dispensar este pedido"
                                className="w-8 flex-shrink-0 rounded-2xl flex items-center justify-center"
                                style={{ background: `${colors.border}35`, color: colors.textSecondary }}
                            >
                                <X size={15} />
                            </button>
                        </div>
                    )
                })}
            </div>
            )}
        </div>
    )
}
