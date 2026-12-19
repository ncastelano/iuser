'use client'
// Página de um veículo na v4 (/homepage/veiculo/<vehicleSlug>; o endereço público iuser.com.br/<vehicleSlug> cai aqui): a foto do carro,
// o motorista (avaliação, corridas, desde quando), quanto custa a corrida pelo modo que ele escolheu, o que o carro oferece (comodidades,
// lugares, bagageiro) e o botão para chamar. A EDIÇÃO do veículo fica no painel do motorista (Canal do Motorista), não aqui.
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Star, Users, Baby, ShoppingBag, Luggage, Calendar } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { getAvatarUrl } from '@/lib/avatar'
import { vehicleName } from '@/lib/vehicleName'
import { DRIVER_SERVICE_OPTIONS, driverServiceLabel } from '@/lib/driverServices'
import { loadPlatformTariffs } from '@/lib/platformTariffs'
import { getEffectivePricing, type DriverPricingRow } from '@/lib/driverPricing'
import { parseQuote, quoteExamples, quoteModeClientLabel, quoteRule, type DriverQuote } from '@/modules/driver-profile'
import { useDefaultMinHourly } from '@/hooks/useDefaultMinHourly'
import { useRideMinimum } from '@/hooks/useRideMinimum'
import { Esqueleto } from '@/v4/Esqueleto'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const KIND_LABEL: Record<string, string> = { carro: 'Carro', moto: 'Moto', bicicleta: 'Bicicleta' }
const brl = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`

interface Veiculo {
    id: string; driver_id: string; vehicle_kind: 'carro' | 'moto' | 'bicicleta'; vehicle_slug: string
    car_brand: string | null; car_model: string | null; car_color: string | null; car_photo_url: string | null
    services: string[] | null; passenger_capacity: number | null; has_baby_seat: boolean | null
    trunk_bags_pequena: number | null; trunk_bags_media: number | null; trunk_bags_grande: number | null
    trunk_suitcases_pequena: number | null; trunk_suitcases_media: number | null; trunk_suitcases_grande: number | null
}
const SELECT = 'id, driver_id, vehicle_kind, vehicle_slug, car_brand, car_model, car_color, car_photo_url, services, passenger_capacity, has_baby_seat, trunk_bags_pequena, trunk_bags_media, trunk_bags_grande, trunk_suitcases_pequena, trunk_suitcases_media, trunk_suitcases_grande'

export default function VeiculoV4() {
    const router = useRouter()
    const params = useParams()
    const slug = (Array.isArray(params.vehicleSlug) ? params.vehicleSlug[0] : params.vehicleSlug) || ''
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId } = useProfile()
    const defaultHourly = useDefaultMinHourly()
    const minPerMinute = useRideMinimum()

    const [veiculo, setVeiculo] = useState<Veiculo | null | undefined>(undefined)
    const [motorista, setMotorista] = useState<{ id: string; slug: string; name: string | null; avatar: string | null } | null>(null)
    const [estatisticas, setEstatisticas] = useState<{ rides: number; rating: number | null; ratingCount: number; since: string | null } | null>(null)
    const [cotacao, setCotacao] = useState<DriverQuote | null>(null)
    const [tarifasProntas, setTarifasProntas] = useState(false)

    useEffect(() => {
        let vivo = true
        ;(async () => {
            const { data } = await supabase.from('driver_vehicles').select(SELECT).ilike('vehicle_slug', slug).maybeSingle()
            if (!vivo) return
            if (!data) { setVeiculo(null); return }
            const v = data as Veiculo
            setVeiculo(v)
            const [{ data: perfil }, { data: st }, { data: cot }] = await Promise.all([
                supabase.from('profiles').select('id, profileSlug, name, avatar_url').eq('id', v.driver_id).maybeSingle(),
                supabase.rpc('get_driver_public_stats', { p_driver: v.driver_id }),
                supabase.rpc('get_driver_public_quote', { p_driver: v.driver_id }),
                loadPlatformTariffs(supabase), // a tarifa da plataforma vem do banco: sempre carregar antes de calcular preço
            ])
            if (!vivo) return
            setTarifasProntas(true)
            if (perfil) {
                const p = perfil as { id: string; profileSlug: string; name: string | null; avatar_url: string | null }
                setMotorista({ id: p.id, slug: p.profileSlug, name: p.name, avatar: getAvatarUrl(supabase, p.avatar_url) || null })
            }
            setCotacao(parseQuote(cot) || parseQuote({ mode: 'platform' }))
            const linha = Array.isArray(st) ? st[0] : st
            if (linha) setEstatisticas({ rides: Number(linha.rides_completed) || 0, rating: linha.rating_avg != null ? Number(linha.rating_avg) : null, ratingCount: Number(linha.rating_count) || 0, since: linha.member_since || null })
        })()
        return () => { vivo = false }
    }, [slug])

    // a tarifa que vale para o modo que o motorista escolheu (por km, por tempo ou a da plataforma)
    const tarifa = useMemo(
        () => (veiculo && cotacao && tarifasProntas ? getEffectivePricing(cotacao.row as unknown as DriverPricingRow, veiculo.vehicle_kind) : null),
        [veiculo, cotacao, tarifasProntas],
    )
    const exemplos = cotacao && tarifa ? quoteExamples(cotacao, tarifa, defaultHourly, minPerMinute) : []
    const desdeR = exemplos.length ? Math.min(...exemplos.map((e) => e.price)) : null

    if (veiculo === undefined) {
        return <FrameV4><div className="flex flex-col gap-3 mt-4"><Esqueleto className="h-[260px] w-full rounded-3xl" /><Esqueleto className="h-[90px] w-full rounded-3xl" /></div></FrameV4>
    }
    if (veiculo === null) {
        return (
            <FrameV4>
                <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[14px] font-black">Veículo não encontrado.</p>
                    <button type="button" onClick={() => router.push('/homepage')} className="mt-3 px-5 py-2.5 rounded-full text-[13px] font-black text-white" style={{ background: GRADIENT }}>Voltar</button>
                </div>
            </FrameV4>
        )
    }

    const titulo = vehicleName(veiculo, KIND_LABEL[veiculo.vehicle_kind] || 'Veículo')
    const foto = veiculo.car_photo_url ? (veiculo.car_photo_url.startsWith('http') ? veiculo.car_photo_url : supabase.storage.from('driver-car-photos').getPublicUrl(veiculo.car_photo_url).data.publicUrl) : null
    const desde = estatisticas?.since ? new Date(estatisticas.since).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }) : null
    const dono = !!userId && !!motorista && userId === motorista.id
    const tamanhos = (p: number | null, m: number | null, g: number | null) => [p ? `${p}P` : null, m ? `${m}M` : null, g ? `${g}G` : null].filter(Boolean).join(' · ')
    const bolsas = tamanhos(veiculo.trunk_bags_pequena, veiculo.trunk_bags_media, veiculo.trunk_bags_grande)
    const malas = tamanhos(veiculo.trunk_suitcases_pequena, veiculo.trunk_suitcases_media, veiculo.trunk_suitcases_grande)
    const comodidades = (veiculo.services || []).map((id) => ({ id, label: driverServiceLabel(id), Icone: DRIVER_SERVICE_OPTIONS.find((o) => o.id === id)?.icon }))
    const chip = { background: `${LARANJA}26`, color: LARANJA }

    return (
        <FrameV4>
            <div className="flex items-center gap-3 mt-2 mb-3 pr-14">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}>
                    <ChevronLeft size={20} />
                </button>
                <p className="text-[16px] font-black truncate">{titulo}</p>
            </div>

            {/* foto do carro e o motorista */}
            <section className="rounded-3xl overflow-hidden" style={{ background: cor.cinza }}>
                <div className="w-full h-[200px] flex items-center justify-center" style={{ background: cor.borda }}>
                    {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : <span className="text-[13px] font-semibold" style={{ color: cor.sub }}>Sem foto do veículo</span>}
                </div>
                <div className="p-4 flex items-center gap-3">
                    <span className="w-14 h-14 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-[18px] font-black" style={{ background: cor.borda, color: cor.texto }}>
                        {motorista?.avatar ? <img src={motorista.avatar} alt="" className="w-full h-full object-cover" /> : (motorista?.name || '?').charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-black truncate">{motorista?.name || 'Motorista'}</span>
                        <span className="block text-[12px] font-semibold truncate" style={{ color: cor.sub }}>{motorista?.slug ? `@${motorista.slug}` : ''}{desde ? ` · desde ${desde}` : ''}</span>
                    </span>
                    {estatisticas?.rating != null && (
                        <span className="flex items-center gap-1 text-[13px] font-black flex-shrink-0"><Star size={14} style={{ color: '#eab308' }} fill="#eab308" /> {estatisticas.rating.toFixed(1)}</span>
                    )}
                </div>
            </section>

            {/* números do motorista */}
            {estatisticas && (
                <div className="grid grid-cols-3 gap-2 mt-3">
                    {[[String(estatisticas.rides), 'corridas'], [estatisticas.ratingCount ? String(estatisticas.ratingCount) : '—', 'avaliações'], [desde ?? '—', 'desde']].map(([v, l]) => (
                        <div key={l} className="rounded-2xl p-3 text-center" style={{ background: cor.cinza }}>
                            <p className="text-[16px] font-black">{v}</p>
                            <p className="text-[11px] font-semibold" style={{ color: cor.sub }}>{l}</p>
                        </div>
                    ))}
                </div>
            )}

            {/* quanto custa, pelo modo que o motorista escolheu */}
            <section className="rounded-3xl p-4 mt-3" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Quanto custa</p>
                {cotacao && tarifa ? (
                    <>
                        <p className="text-[20px] font-black mt-1" style={{ color: LARANJA }}>{desdeR != null ? `a partir de ${brl(desdeR)}` : 'Consulte'}</p>
                        <p className="text-[12.5px] font-semibold mt-1" style={{ color: cor.sub }}>Cobrando por {quoteModeClientLabel(cotacao.mode)}: {quoteRule(cotacao, tarifa, defaultHourly)}</p>
                    </>
                ) : (
                    <Esqueleto className="h-[46px] w-full rounded-xl mt-2" />
                )}
            </section>

            {/* o que o carro oferece */}
            <section className="rounded-3xl p-4 mt-3" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>O que o carro tem</p>
                <div className="flex flex-wrap gap-2 mt-2">
                    {comodidades.map((c) => (
                        <span key={c.id} className="h-7 px-2.5 rounded-full text-[12px] font-black flex items-center gap-1" style={chip}>
                            {c.Icone ? <c.Icone size={13} /> : null} {c.label}
                        </span>
                    ))}
                    {veiculo.passenger_capacity != null && <span className="h-7 px-2.5 rounded-full text-[12px] font-black flex items-center gap-1" style={chip}><Users size={13} /> {veiculo.passenger_capacity} passageiros</span>}
                    {veiculo.vehicle_kind === 'carro' && veiculo.has_baby_seat && <span className="h-7 px-2.5 rounded-full text-[12px] font-black flex items-center gap-1" style={chip}><Baby size={13} /> Cadeirinha</span>}
                    {bolsas && <span className="h-7 px-2.5 rounded-full text-[12px] font-black flex items-center gap-1" style={chip}><ShoppingBag size={13} /> Bolsas {bolsas}</span>}
                    {malas && <span className="h-7 px-2.5 rounded-full text-[12px] font-black flex items-center gap-1" style={chip}><Luggage size={13} /> Malas {malas}</span>}
                    {comodidades.length === 0 && !veiculo.passenger_capacity && !bolsas && !malas && <span className="text-[12.5px] font-semibold" style={{ color: cor.sub }}>O motorista ainda não informou.</span>}
                </div>
            </section>

            {/* chamar (o dono vê a nota de onde editar) */}
            {dono ? (
                <p className="text-[12.5px] font-semibold text-center mt-4 px-2" style={{ color: cor.sub }}>Você está vendo a página do seu veículo. Para editar, use o Canal do Motorista.</p>
            ) : (
                <button type="button" disabled={!motorista?.slug} onClick={() => motorista?.slug && router.push(`/chamar/${motorista.slug}`)}
                    className="w-full h-12 mt-4 rounded-full text-[14px] font-black text-white flex items-center justify-center gap-2 disabled:opacity-50" style={{ background: GRADIENT }}>
                    <Calendar size={16} /> Chamar {motorista?.name?.split(' ')[0] || 'o motorista'}
                </button>
            )}
        </FrameV4>
    )
}
