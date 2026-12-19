'use client'
import { TituloV4 } from './BlocoV4'
// Canal do Motorista da home v4: cópia do DriverChannelCard da v3, com o desenho da v4 (fundo escuro, texto branco,
// botão padrão da v4). A lógica (corridas abertas, valores, rodízio de 5 s) é a mesma.
import { useEffect, useState } from 'react'
import { photoPct } from '@/components/v3/bannerPhoto'
import { useRouter } from '@/v4/useRouterV4'
import { Car, Check, ChevronRight, Flame, Package } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { useRideMinimum } from '@/hooks/useRideMinimum'
import { supabase } from '@/lib/supabase/client'
import { useMyVehicles } from '@/lib/vehicleHeaderTabs'
import type { VehicleKind } from '@/lib/rideVehicle'
import { brl, kmText, loadChannelTiles, type ChannelTile } from '@/modules/driver-channel'

const SHOWN = 4
// bônus inteiro sai como "R$ 10" (sem ",00"); com centavos, sai "R$ 10,50"
const valorBonus = (cents: number) => (cents % 100 === 0 ? `R$ ${cents / 100}` : brl(cents / 100))
const VERDE = '#16a34a'
const KIND = {
    valorizada: { label: 'Valorizada', color: '#ea580c', icon: Flame },
    corrida: { label: 'Corrida', color: '#16a34a', icon: Car },
    entrega: { label: 'Entrega', color: '#7c3aed', icon: Package },
} as const

export default function DriverChannelCardV4() {
    // cores conforme o tema da v4 (claro ou escuro)
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const FUNDO = claro ? '#f4f5f7' : '#161a20'
    const BORDA = claro ? '#e4e4e7' : '#2a2f38'
    const TEXTO = claro ? '#0b0d10' : '#ffffff'
    const TEXTO_SUAVE = claro ? '#71717a' : '#a1a1aa'
    const [vw, setVw] = useState<number | null>(null)
    useEffect(() => {
        const read = () => setVw(window.innerWidth)
        read()
        window.addEventListener('resize', read)
        return () => window.removeEventListener('resize', read)
    }, [])
    const router = useRouter()
    const { userId, loading } = useProfile()
    const minPerMinute = useRideMinimum()
    const { vehicles, loaded } = useMyVehicles(userId)
    const [data, setData] = useState<{ tiles: ChannelTile[]; total: number } | null | undefined>(undefined)
    // Valor do bônus de cadastro do veículo: vem da regra de missões do banco (nível 1), nunca fixo no código
    const [bonusCadastro, setBonusCadastro] = useState<number | null>(null)
    useEffect(() => {
        let alive = true
        supabase.from('gamification_missions').select('value_cents').eq('code', 'cadastro_veiculo').eq('level', 1).eq('is_active', true).maybeSingle()
            .then(({ data: row }) => { if (alive && row?.value_cents) setBonusCadastro(Number(row.value_cents)) })
        return () => { alive = false }
    }, [])
    const [tick, setTick] = useState(0)
    const kindsKey = vehicles.map((v) => v.kind).filter(Boolean).sort().join(',')

    useEffect(() => {
        if (loading) return
        if (!userId) { setData(null); return }
        if (!loaded) return
        let alive = true
        const run = () => loadChannelTiles({ userId, minPerMinute, myKinds: (kindsKey ? kindsKey.split(',') : []) as VehicleKind[] }).then((d) => { if (alive) setData(d) })
        run()
        const t = setInterval(() => { if (!document.hidden) run() }, 30000)
        return () => { alive = false; clearInterval(t) }
    }, [loading, userId, loaded, kindsKey, minPerMinute])

    useEffect(() => {
        if (!data || data.tiles.length <= SHOWN) return
        const t = setInterval(() => { if (!document.hidden) setTick((n) => n + 1) }, 5000)
        return () => clearInterval(t)
    }, [data])

    const list = data?.tiles || []
    const start = list.length > SHOWN ? (tick * SHOWN) % list.length : 0
    const shown = list.length <= SHOWN ? list : Array.from({ length: SHOWN }, (_, i) => list[(start + i) % list.length])
    const sub = data === null && !userId ? 'Veja quanto dá para ganhar dirigindo'
        : data && data.total > 0 ? `${data.total} ${data.total === 1 ? 'corrida aberta' : 'corridas abertas'} agora · valor, tempo e distância`
            : 'Corridas, entregas e quanto cada uma paga'

    return (
        <div className="col-span-2 md:col-span-4 flex flex-col gap-3">
            {/* Banner "Quer ser motorista?" */}
            <div>
                <button onClick={() => router.push('/homepage/aceitar-corridas?aba=veiculo')} className="relative w-[calc(100%+2rem)] -mx-4 pr-4 min-h-[150px] max-h-[190px] overflow-hidden flex items-stretch text-left transition active:scale-[0.98]" style={{ background: 'transparent', color: '#ffffff' }}>
                    <span className="flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col justify-center gap-1 sm:gap-1.5">
                        <span className="text-[17px] sm:text-[20px] font-black leading-tight">Quer ser motorista?</span>
                        <span className="flex flex-col gap-0.5 text-[11px] sm:text-[12px] font-bold leading-snug">
                            <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" style={{ color: '#16a34a' }} />Taxa 0% no pré-pago</span>
                            <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" style={{ color: '#16a34a' }} />Taxa de R$ 0,50 no pós-pago</span>
                            <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" style={{ color: '#16a34a' }} />Você determina o valor da corrida</span>
                        </span>
                        <span className="mt-1 self-start">
                            <span className="inline-flex items-center justify-center h-9 px-4 rounded-full text-[12px] font-black" style={{ background: 'linear-gradient(90deg,#f97316,#dc2626)', color: '#ffffff', boxShadow: '0 6px 16px -8px #dc2626' }}>{bonusCadastro ? `Cadastre e ganhe ${valorBonus(bonusCadastro)}` : 'Cadastre e ganhe'}</span>
                        </span>
                    </span>
                    <span className="flex flex-shrink-0" style={{ width: `${photoPct(vw)}%` }}>
                        {[{ src: '/motoristas/carro.jpg', alt: 'Motorista no carro' }, { src: '/motoristas/moto.jpg', alt: 'Motoqueiro' }, { src: '/motoristas/bicicleta.jpg', alt: 'Ciclista' }].map((f) => (
                            <img key={f.src} src={f.src} alt={f.alt} className="h-full flex-1 min-w-0 object-cover object-[50%_18%]" />
                        ))}
                    </span>
                </button>
            </div>

            {/* Canal do Motorista: some enquanto não há corrida aberta */}
            {data && shown.length > 0 && (
                <div>
                    <TituloV4 tipo="motorista" sub={sub} acao={{ label: 'Abrir', onClick: () => router.push('/canal-do-motorista') }}>Canal do Motorista</TituloV4>
                    <div className="px-1 pb-3.5 grid grid-cols-2 md:grid-cols-4 gap-2.5">
                        {shown.map((t, i) => {
                            const k = KIND[t.kind]
                            const Icon = k.icon
                            return (
                                <button key={`${t.id}-${tick}-${i}`} onClick={() => router.push(t.href)} className="driver-in min-w-0 rounded-2xl p-2.5 text-left transition active:scale-[0.98]" style={{ background: t.kind === 'valorizada' ? `${k.color}22` : '#1f242c', border: t.kind === 'valorizada' ? `1px solid ${k.color}77` : '1px solid transparent' }}>
                                    <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wide" style={{ color: k.color }}>
                                        <Icon size={12} />{t.kind === 'corrida' ? t.vehicle : k.label}
                                    </span>
                                    <span className="block mt-1 leading-none" style={{ color: TEXTO }}>
                                        {t.approx && <span className="text-[10px] font-bold mr-1" style={{ color: TEXTO_SUAVE }}>a partir de</span>}
                                        <span className="text-[18px] font-black">{brl(t.value)}</span>
                                    </span>
                                    <span className="block text-[11px] font-bold mt-1 truncate" style={{ color: TEXTO }}>
                                        {[t.minutes ? `${t.minutes} min` : '', kmText(t.km)].filter(Boolean).join(' · ')}
                                        {t.perHour ? <span style={{ color: VERDE }}> · ≈ R$ {t.perHour}/h</span> : null}
                                    </span>
                                    <span className="block text-[11px] truncate mt-0.5" style={{ color: TEXTO_SUAVE }}>{t.route}</span>
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}
            <style jsx>{`
                .driver-in { animation: driverIn .4s ease both; }
                @keyframes driverIn { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
                @media (prefers-reduced-motion: reduce) { .driver-in { animation: none; } }
            `}</style>
        </div>
    )
}
