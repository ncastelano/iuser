'use client'
// Canal do motorista da v4 (/homepage/canal-do-motorista), remodelado no desenho v4.
// Mostra o estado do modo motorista (ligado ou desligado), os veículos cadastrados e os atalhos do dia a dia.
// Ligar/desligar o modo, cadastrar veículo e editar a tarifa continuam nas telas da v3 por enquanto (têm regras próprias).
import { useEffect, useState, type ReactNode } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import Link from 'next/link'
import { Car, Bike, Bus, CircleDollarSign, Package, Truck, ChevronRight, Power, Wallet, ListChecks, Star } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '../Esqueleto'
import FrameV4 from './FrameV4'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

interface VeiculoRow { vehicle_kind: string; car_model: string | null; car_photo_url: string | null; vehicle_slug: string | null }

const ICONE_TIPO: Record<string, ReactNode> = { carro: <Car size={18} />, moto: <Bike size={18} />, bicicleta: <Bike size={18} />, van: <Bus size={18} /> }
const NOME_TIPO: Record<string, string> = { carro: 'Carro', moto: 'Moto', bicicleta: 'Bicicleta', van: 'Van' }

export default function CanalMotoristaV4() {
    const router = useRouter()
    const tema = useTheme((s) => s.current)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()

    const [modoLigado, setModoLigado] = useState<boolean | null>(null)
    const [veiculos, setVeiculos] = useState<VeiculoRow[] | null>(null)

    useEffect(() => {
        if (!userId) return
        let vivo = true
        supabase.from('driver_pricing').select('driver_mode_active').eq('driver_id', userId).maybeSingle()
            .then(({ data }) => { if (vivo) setModoLigado(!!(data as any)?.driver_mode_active) })
        supabase.from('driver_vehicles').select('vehicle_kind, car_model, car_photo_url, vehicle_slug').eq('driver_id', userId)
            .then(({ data }) => { if (vivo) setVeiculos(((data as VeiculoRow[]) || [])) })
        return () => { vivo = false }
    }, [userId])

    const atalhos = [
        { icone: <Car size={18} />, t: 'Corridas', sub: 'Pedidos de passageiros e os valores', ir: '/aceitar-corridas', cor: LARANJA },
        { icone: <Package size={18} />, t: 'Entregas', sub: 'Entregas de lojas e a sua rota', ir: '/entregas', cor: '#3b82f6' },
        { icone: <Wallet size={18} />, t: 'Ganhos', sub: 'Hoje, semana e mês', ir: '/entregas#ganhos', cor: '#16a34a' },
        { icone: <CircleDollarSign size={18} />, t: 'Minha tarifa', sub: 'Quanto cobrar por km e por tempo', ir: '/homepage/aceitar-corridas?aba=plano', cor: '#eab308' },
        { icone: <Truck size={18} />, t: 'Meus veículos', sub: 'Cadastre ou edite seu veículo', ir: '/homepage/aceitar-corridas?aba=veiculo', cor: '#8b5cf6' },
        { icone: <Star size={18} />, t: 'Avaliações', sub: 'O que passageiros e lojas dizem', ir: '/homepage/aceitar-corridas?aba=avaliacoes', cor: '#f59e0b' },
        { icone: <ListChecks size={18} />, t: 'Solicitações', sub: 'Corridas e entregas que chegaram', ir: '/aceitar-corridas', cor: '#0891b2' },
    ]

    return (
        <FrameV4>
            {loading ? (
                <div className="flex flex-col gap-3 mt-4">
                    <Esqueleto className="h-[96px] w-full rounded-3xl" />
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                </div>
            ) : !userId ? (
                <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-sm font-bold mb-3">Entre na sua conta para ver o canal do motorista.</p>
                    <button onClick={() => router.push('/login')} className="px-5 py-2.5 rounded-full text-sm font-black text-white" style={{ background: GRADIENT }}>Entrar</button>
                </div>
            ) : (
                <div className="flex flex-col gap-1">
                    {/* estado do modo */}
                    <div className="rounded-3xl p-4 flex items-center gap-3.5" style={{ background: cor.cinza }}>
                        <span className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: modoLigado ? '#16a34a26' : `${cor.sub}26`, color: modoLigado ? '#16a34a' : cor.sub }}>
                            <Power size={22} />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[16px] font-black leading-tight">
                                {modoLigado === null ? 'Verificando…' : modoLigado ? 'Modo motorista ligado' : 'Modo motorista desligado'}
                            </span>
                            <span className="block text-[12px] font-semibold mt-0.5" style={{ color: cor.sub }}>
                                {modoLigado ? 'Você recebe corridas e entregas agora' : 'Ligue para receber corridas e entregas'}
                            </span>
                        </span>
                    </div>
                    {modoLigado === false && (
                        <Link href="/homepage/aceitar-corridas" className="mt-2 h-11 rounded-full text-[13.5px] font-black flex items-center justify-center text-white" style={{ background: GRADIENT }}>Ligar o modo motorista</Link>
                    )}

                    {/* veículos */}
                    <div className="mt-6 mb-2 px-1">
                        <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Seus veículos</p>
                    </div>
                    {veiculos === null ? (
                        <Esqueleto className="h-[68px] w-full rounded-2xl" />
                    ) : veiculos.length === 0 ? (
                        <Link href="/homepage/aceitar-corridas?aba=veiculo" className="rounded-2xl p-4 flex items-center gap-3" style={{ background: cor.cinza }}>
                            <span className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: `${LARANJA}26`, color: LARANJA }}><Car size={18} /></span>
                            <span className="text-[13.5px] font-black flex-1">Cadastrar meu veículo</span>
                            <ChevronRight size={16} style={{ color: cor.sub }} />
                        </Link>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {veiculos.map((v) => (
                                <div key={v.vehicle_kind} className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.cinza }}>
                                    <span className="w-12 h-12 rounded-2xl overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                                        {v.car_photo_url ? <img src={v.car_photo_url} alt="" className="w-full h-full object-cover" /> : (ICONE_TIPO[v.vehicle_kind] || <Car size={18} />)}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[14px] font-black truncate">{NOME_TIPO[v.vehicle_kind] || v.vehicle_kind}{v.car_model ? ` · ${v.car_model}` : ''}</span>
                                        <span className="block text-[11.5px] font-semibold mt-0.5" style={{ color: cor.sub }}>Veículo cadastrado</span>
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* atalhos */}
                    <div className="mt-6 mb-2 px-1">
                        <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Seu dia</p>
                    </div>
                    <div className="flex flex-col gap-2">
                        {atalhos.map((a) => (
                            <Link key={a.t} href={a.ir} className="flex items-center gap-3 rounded-2xl p-3 transition active:scale-[0.99]" style={{ background: cor.cinza }}>
                                <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${a.cor}26`, color: a.cor }}>{a.icone}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>{a.t}</span>
                                    <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>{a.sub}</span>
                                </span>
                                <ChevronRight size={16} style={{ color: cor.sub }} />
                            </Link>
                        ))}
                    </div>
                </div>
            )}
        </FrameV4>
    )
}
