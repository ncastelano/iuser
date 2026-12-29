'use client'
// Meus imóveis na v4 (/homepage/meus-imoveis). Mesmas ações da v3 (pausar, reativar, marcar como alugado, editar, apagar) e os mesmos
// dados (loadMyRentalListings). Apagar pede confirmação em dois toques (sem confirm() do navegador, regra do projeto).
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { CalendarCheck, Check, ChevronLeft, Eye, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import RentalCardView from '@/components/rentals/RentalCardView'
import { loadMyRentalListings, type RentalCard } from '@/modules/rentals/load'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

export default function MeusImoveisV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, profileSlug, loading: carregandoPerfil } = useProfile()
    const [itens, setItens] = useState<RentalCard[] | null>(null)
    const [apagarId, setApagarId] = useState<string | null>(null)

    const carregar = useCallback(() => {
        if (userId) loadMyRentalListings(supabase, userId).then(setItens).catch(() => setItens([]))
    }, [userId])

    useEffect(() => {
        if (carregandoPerfil) return
        if (!userId) { router.replace(`/login?redirect=${encodeURIComponent('/homepage/meus-imoveis')}`); return }
        carregar()
    }, [userId, carregandoPerfil, carregar, router])

    const mudarStatus = async (l: RentalCard, status: 'active' | 'paused' | 'rented') => {
        const { error } = await supabase.from('rental_listings').update({ status }).eq('id', l.id)
        if (error) { toast.error(error.message); return }
        toast.success(status === 'rented' ? 'Marcado como alugado' : status === 'paused' ? 'Anúncio pausado' : 'Anúncio reativado')
        carregar()
    }

    const apagar = async (l: RentalCard) => {
        if (apagarId !== l.id) { setApagarId(l.id); return } // 1º toque: pede confirmação
        setApagarId(null)
        const { error } = await supabase.from('rental_listings').delete().eq('id', l.id)
        if (error) { toast.error(error.message); return }
        toast.success('Anúncio apagado')
        carregar()
    }

    const botao = 'flex-1 h-10 rounded-full text-[12px] font-black flex items-center justify-center gap-1.5 transition active:scale-95'

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage/imoveis'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <p className="flex-1 text-[18px] font-black">Meus imóveis</p>
                <button type="button" onClick={() => router.push('/homepage/anunciar-imovel')} className="h-11 px-4 rounded-full flex items-center gap-1.5 text-white text-[13px] font-black" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                    <Plus size={16} /> Anunciar
                </button>
            </div>

            {profileSlug && (
                <button type="button" onClick={() => router.push(`/homepage/compromissos/${profileSlug}`)} className="h-12 rounded-full flex items-center justify-center gap-2 text-[13px] font-black" style={{ background: cor.cinza, color: cor.texto }}>
                    <CalendarCheck size={16} style={{ color: LARANJA }} /> Ver quem pediu visita
                </button>
            )}

            {itens === null ? (
                <div className="flex flex-col gap-3">{[0, 1].map((i) => <Esqueleto key={i} className="h-[260px] rounded-3xl" />)}</div>
            ) : itens.length === 0 ? (
                <div className="rounded-3xl p-8 text-center flex flex-col items-center gap-2" style={{ background: cor.cinza }}>
                    <p className="text-[14px] font-black">Você ainda não anunciou nenhum imóvel</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Anunciar leva poucos minutos e o interessado já agenda a visita pelo iUser.</p>
                    <button type="button" onClick={() => router.push('/homepage/anunciar-imovel')} className="mt-2 h-11 px-6 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Anunciar meu primeiro imóvel</button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {itens.map((l) => (
                        <RentalCardView
                            key={l.id}
                            l={l}
                            onOpen={() => router.push(`/homepage/imoveis/${l.slug}`)}
                            trailing={(
                                <div className="mt-2 flex flex-col gap-2">
                                    <p className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: cor.sub }}><Eye size={12} /> {l.viewCount} {l.viewCount === 1 ? 'visualização' : 'visualizações'}</p>
                                    <div className="flex gap-2">
                                        {l.status === 'active' && <button type="button" onClick={() => mudarStatus(l, 'paused')} className={botao} style={{ background: cor.cinza, color: cor.texto }}><Pause size={13} /> Pausar</button>}
                                        {l.status !== 'active' && <button type="button" onClick={() => mudarStatus(l, 'active')} className={botao} style={{ background: cor.cinza, color: cor.texto }}><Play size={13} /> Reativar</button>}
                                        {l.status !== 'rented' && <button type="button" onClick={() => mudarStatus(l, 'rented')} className={botao} style={{ background: '#16a34a', color: '#fff' }}><Check size={13} /> Alugado</button>}
                                    </div>
                                    <div className="flex gap-2">
                                        <button type="button" onClick={() => router.push(`/homepage/anunciar-imovel?editar=${l.id}`)} className={botao} style={{ background: cor.cinza, color: cor.texto }}><Pencil size={13} /> Editar</button>
                                        <button type="button" onClick={() => apagar(l)} className={botao} style={{ background: 'rgba(239,68,68,0.12)', color: '#ef4444' }}>
                                            <Trash2 size={13} /> {apagarId === l.id ? 'Confirmar apagar' : 'Apagar'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        />
                    ))}
                </div>
            )}
        </div>
    )
}
