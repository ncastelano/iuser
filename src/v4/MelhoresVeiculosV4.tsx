'use client'
// Os melhores veículos por perto, no lugar do Outdoor de motoristas da tela de pedir motorista (v4).
// Cada cartão: a foto do veículo e o preço do jeito que ele cobra — por km (R$/km) ou por tempo (R$/min e por hora).
// O preço vem da mesma conta do perfil do motorista (get_driver_public_quote + getEffectivePricing + quoteTimeRate).
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { loadPlatformTariffs } from '@/lib/platformTariffs'
import { getEffectivePricing, type DriverPricingRow } from '@/lib/driverPricing'
import { useDefaultMinHourly } from '@/hooks/useDefaultMinHourly'
import { parseQuote, quoteTimeRate, type DriverQuote } from '@/modules/driver-profile'
import type { RadarDriverItem } from '@/lib/radarDrivers'
import { Car } from 'lucide-react'

const MAX = 8

type Preco = { porKm: number | null; baseFee: number | null; baseKm: number | null; porMin: number | null; porHora: number | null; modo: 'km' | 'time' }

const brl = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`

export default function MelhoresVeiculosV4({ drivers, onOpen }: { drivers: RadarDriverItem[]; onOpen: (d: RadarDriverItem) => void }) {
    const hourly = useDefaultMinHourly()
    const [precos, setPrecos] = useState<Record<string, Preco>>({})
    const [tarifasOk, setTarifasOk] = useState(false)

    // os melhores: nota primeiro, depois corridas, e os que têm foto
    const melhores = useMemo(() => [...drivers]
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.rides - a.rides || Number(!!b.photoUrl) - Number(!!a.photoUrl))
        .slice(0, MAX), [drivers])

    useEffect(() => { loadPlatformTariffs(supabase).then(() => setTarifasOk(true)).catch(() => setTarifasOk(true)) }, [])

    useEffect(() => {
        if (!tarifasOk || melhores.length === 0) return
        let vivo = true
        void (async () => {
            const faltam = melhores.filter((d) => !precos[d.id])
            const novos: Record<string, Preco> = {}
            await Promise.all(faltam.map(async (d) => {
                const { data } = await supabase.rpc('get_driver_public_quote', { p_driver: d.id })
                const q: DriverQuote | null = parseQuote(data) || parseQuote({ mode: 'platform' })
                if (!q) return
                const shape = getEffectivePricing(q.row as unknown as DriverPricingRow, d.kind)
                // o valor de tempo sai sempre: o do motorista ou, se ele não definiu, o padrão do iUser
                const rate = quoteTimeRate(q, hourly)
                novos[d.id] = {
                    modo: q.mode === 'time' ? 'time' : 'km',
                    porKm: q.mode === 'time' ? null : shape.pricePerKmAfterBase,
                    baseFee: q.mode === 'time' ? null : shape.baseFee,
                    baseKm: q.mode === 'time' ? null : shape.baseDistanceKm,
                    porMin: rate,
                    porHora: rate ? rate * 60 : null,
                }
            }))
            if (vivo && Object.keys(novos).length) setPrecos((p) => ({ ...p, ...novos }))
        })()
        return () => { vivo = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [melhores, tarifasOk, hourly])

    if (melhores.length === 0) return null

    return (
        <>
        {/* a fileira rola para o lado, sem a barra de rolagem aparecer */}
        <style>{'.v4-melhores-veiculos::-webkit-scrollbar{display:none}'}</style>
        <div className="v4-melhores-veiculos flex gap-3 overflow-x-auto pb-1" style={{ scrollSnapType: 'x mandatory', scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
            {melhores.map((d) => {
                const p = precos[d.id]
                return (
                    <button key={d.id} type="button" onClick={() => onOpen(d)}
                        className="relative flex-shrink-0 w-[150px] h-[170px] rounded-[20px] overflow-hidden text-left active:scale-[0.98] transition"
                        style={{ scrollSnapAlign: 'start', background: '#0b0d10', boxShadow: '0 10px 28px rgba(0,0,0,0.28)' }}>
                        {d.photoUrl
                            ? <img src={d.photoUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
                            : <div className="absolute inset-0 flex items-center justify-center text-white/50"><Car size={40} /></div>}
                        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0) 35%, rgba(0,0,0,0.82) 100%)' }} />
                        <div className="absolute left-2.5 right-2.5 bottom-2.5">
                            {/* só os valores, no mesmo cartão verde-limão: o de km (ou de tempo, se o motorista cobra assim) e o de tempo */}
                            <div className="rounded-lg px-2 py-1 text-[12px] font-black" style={{ background: '#bef264', color: '#000000' }}>
                                {!p ? '…' : (
                                    <>
                                        <div>{p.modo === 'time' ? (p.porMin != null ? `${brl(p.porMin)}/min` : 'Por tempo') : (p.porKm != null ? `${brl(p.porKm)}/km` : 'A combinar')}</div>
                                        {p.modo === 'km' && p.porMin != null && <div className="text-[10.5px] font-bold">{brl(p.porMin)}/min</div>}
                                    </>
                                )}
                            </div>
                        </div>
                    </button>
                )
            })}
        </div>
        </>
    )
}
