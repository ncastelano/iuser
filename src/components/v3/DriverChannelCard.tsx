'use client'

// "Canal do Motorista" da home 3.0, no molde do card "Social": cabeçalho que abre a página do canal (/canal-do-motorista) e uma grade de
// CORRIDAS ABERTAS — cada uma com o valor, o tempo, a distância, quanto rende por hora e o trajeto (bairro → bairro). Mostra 4 por vez e,
// havendo mais, passa para as próximas a cada 5 s; tocar numa abre a corrida em /aceitar-corridas. Visitante (ride_offers não é público)
// vê o convite para entrar. O valor de cada uma é a MESMA conta de /aceitar-corridas (lib/rideQuote, em modules/driver-channel/load.ts).
import { useEffect, useState } from 'react'
import { HOME_ICON_BG } from './homeIcon'
import { photoPct } from './bannerPhoto'
import { useRouter } from 'next/navigation'
import { Car, Check, ChevronRight, Flame, Package } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useRideMinimum } from '@/hooks/useRideMinimum'
import { supabase } from '@/lib/supabase/client'
import { useMyVehicles } from '@/lib/vehicleHeaderTabs'
import type { VehicleKind } from '@/lib/rideVehicle'
import { brl, kmText, loadChannelTiles, type ChannelTile } from '@/modules/driver-channel'

const COLOR = '#16a34a'
const SHOWN = 4
const KIND = {
    valorizada: { label: 'Valorizada', color: '#ea580c', icon: Flame },
    corrida: { label: 'Corrida', color: '#16a34a', icon: Car },
    entrega: { label: 'Entrega', color: '#7c3aed', icon: Package },
} as const

export default function DriverChannelCard() {
    // largura da tela (px), ao vivo: a foto cresce de forma contínua a partir de 456 px
    const [vw, setVw] = useState<number | null>(null)
    useEffect(() => {
        const read = () => setVw(window.innerWidth)
        read()
        window.addEventListener('resize', read)
        return () => window.removeEventListener('resize', read)
    }, [])
    const router = useRouter()
    const { colors } = useTheme()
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
    const soft = `${colors.border}40`
    const sub = data === null && !userId ? 'Veja quanto dá para ganhar dirigindo'
        : data && data.total > 0 ? `${data.total} ${data.total === 1 ? 'corrida aberta' : 'corridas abertas'} agora · valor, tempo e distância`
            : 'Corridas, entregas e quanto cada uma paga'

    return (
        <div className="col-span-2 md:col-span-4 flex flex-col gap-3">
            {/* Banner "Quer ser motorista?": sempre visível, só com as pontas arredondadas (sem cartão em volta) */}
            <div>
                <button onClick={() => router.push('/painel-motorista?aba=veiculo')} className="relative w-full min-h-[150px] max-h-[190px] rounded-2xl overflow-hidden flex items-stretch text-left text-white transition active:scale-[0.98]" style={{ background: 'linear-gradient(135deg, #06b6d4 0%, #0891b2 50%, #0e7490 100%)', boxShadow: '0 10px 24px -12px #0e7490' }}>
                        <span className="flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col justify-center gap-1 sm:gap-1.5">
                            <span className="text-[17px] sm:text-[20px] font-black leading-tight">Quer ser motorista?</span>
                            <span className="flex flex-col gap-0.5 text-[11px] sm:text-[12px] font-bold leading-snug">
                                <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" />Taxa 0% no pré-pago</span>
                                <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" />Taxa de R$ 0,50 no pós-pago</span>
                                <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" />Você determina o valor da corrida</span>
                            </span>
                            <span className="self-start mt-1 h-7 px-3 rounded-full flex items-center text-[11px] font-black" style={{ background: '#fff', color: '#dc2626' }}>{bonusCadastro ? `Cadastre e ganhe ${brl(bonusCadastro / 100)}` : 'Cadastre e ganhe'}</span>
                        </span>
                        <span className="flex flex-shrink-0" style={{ width: `${photoPct(vw)}%` }}>
                            {[{ src: '/motoristas/carro.jpg', alt: 'Motorista no carro' }, { src: '/motoristas/moto.jpg', alt: 'Motoqueiro' }, { src: '/motoristas/bicicleta.jpg', alt: 'Ciclista' }].map((f) => (
                                <img key={f.src} src={f.src} alt={f.alt} className="h-full flex-1 min-w-0 object-cover object-[50%_18%]" />
                            ))}
                        </span>
                    </button>
            </div>

            {/* Canal do Motorista: invisível enquanto não há corrida aberta; quando há, mostra o cartão com as corridas */}
            {data && shown.length > 0 && (
                <div className="rounded-3xl border" style={{ background: colors.surface, borderColor: colors.border, boxShadow: colors.shadow }}>
                                <button onClick={() => router.push('/canal-do-motorista')} className="w-full p-3.5 flex items-center gap-3 text-left transition active:opacity-80">
                <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: HOME_ICON_BG }}><Car size={22} color="#fff" /></span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-black leading-tight" style={{ color: colors.textPrimary }}>Canal do Motorista</span>
                    <span className="block text-xs mt-0.5 leading-snug" style={{ color: colors.textSecondary }}>{sub}</span>
                </span>
                <span className="flex items-center gap-0.5 text-xs font-black flex-shrink-0" style={{ color: COLOR }}>Abrir <ChevronRight size={14} /></span>
            </button>
                <div className="px-3.5 pb-3.5 grid grid-cols-2 md:grid-cols-4 gap-2.5">
                        {shown.map((t, i) => {
                            const k = KIND[t.kind]
                            const Icon = k.icon
                            return (
                                <button key={`${t.id}-${tick}-${i}`} onClick={() => router.push(t.href)} className="driver-in min-w-0 rounded-2xl p-2.5 text-left transition active:scale-[0.98]" style={{ background: t.kind === 'valorizada' ? `${k.color}14` : soft, border: t.kind === 'valorizada' ? `1px solid ${k.color}55` : '1px solid transparent' }}>
                                    <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wide" style={{ color: k.color }}>
                                        <Icon size={12} />{t.kind === 'corrida' ? t.vehicle : k.label}
                                    </span>
                                    <span className="block mt-1 leading-none" style={{ color: colors.textPrimary }}>
                                        {t.approx && <span className="text-[10px] font-bold mr-1" style={{ color: colors.textSecondary }}>a partir de</span>}
                                        <span className="text-[18px] font-black">{brl(t.value)}</span>
                                    </span>
                                    <span className="block text-[11px] font-bold mt-1 truncate" style={{ color: colors.textPrimary }}>
                                        {[t.minutes ? `${t.minutes} min` : '', kmText(t.km)].filter(Boolean).join(' · ')}
                                        {t.perHour ? <span style={{ color: COLOR }}> · ≈ R$ {t.perHour}/h</span> : null}
                                    </span>
                                    <span className="block text-[11px] truncate mt-0.5" style={{ color: colors.textSecondary }}>{t.route}</span>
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
