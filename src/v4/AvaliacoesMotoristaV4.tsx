'use client'
// As avaliações de um motorista (só como MOTORISTA), abertas na tela da corrida. Lê get_driver_reviews: até 30, as com comentário primeiro.
// O trajeto de quem avaliou não é mostrado aqui.
import { useCallback, useEffect, useState } from 'react'
import { Star, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { getAvatarUrl } from '@/lib/avatar'
import { JanelaV4, type CorV4 } from './screens/CarrosDiretosV4'

interface Avaliacao { rating: number; comment: string | null; rode_at: string; reviewer_name: string | null; reviewer_avatar: string | null }

const AMARELO = '#eab308'

function Estrelas({ nota, vazia }: { nota: number; vazia: string }) {
    return (
        <span className="flex gap-0.5" aria-label={`${nota} de 5`}>
            {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={14} color={i <= nota ? AMARELO : vazia} fill={i <= nota ? AMARELO : 'transparent'} />)}
        </span>
    )
}

export default function AvaliacoesMotoristaV4({ driverId, nome, nota, total, cor, onFechar }: {
    driverId: string; nome: string; nota: number | null; total: number; cor: CorV4; onFechar: () => void
}) {
    const [lista, setLista] = useState<Avaliacao[] | null>(null)
    const [erro, setErro] = useState(false)
    const carregar = useCallback(async () => {
        setErro(false)
        const { data, error } = await supabase.rpc('get_driver_reviews', { p_driver: driverId, p_limit: 30 })
        if (error) { setErro(true); return }
        setLista((data as Avaliacao[]) ?? [])
    }, [driverId])
    useEffect(() => { void carregar() }, [carregar])

    return (
        <JanelaV4 cor={cor} label={`Avaliações de ${nome}`} onFechar={onFechar}>
            <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 flex flex-col">
                    <span className="text-[17px] font-black truncate" style={{ color: cor.texto }}>{nome}</span>
                    <span className="text-[13px] font-bold" style={{ color: cor.sub }}>
                        {nota != null && total > 0 ? `★ ${nota.toFixed(1).replace('.', ',')} · ${total} ${total === 1 ? 'avaliação' : 'avaliações'} como motorista` : 'Ainda sem avaliações como motorista'}
                    </span>
                </span>
                <button type="button" onClick={onFechar} aria-label="Fechar avaliações" className="h-10 w-10 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: cor.borda }}><X size={18} color={cor.texto} /></button>
            </div>
            <div className="flex flex-col gap-3 overflow-y-auto overscroll-contain" style={{ maxHeight: '55vh' }}>
                {erro ? (
                    <button type="button" onClick={() => { void carregar() }} className="h-12 rounded-full text-[14px] font-black" style={{ background: '#f97316', color: '#ffffff' }}>Não deu para carregar. Tentar de novo</button>
                ) : lista === null ? (
                    [0, 1, 2].map((i) => <span key={i} className="h-16 rounded-2xl animate-pulse flex-shrink-0" style={{ background: cor.borda }} />)
                ) : lista.length === 0 ? (
                    <p className="text-[13px] font-semibold" style={{ color: cor.sub }}>Ninguém avaliou este motorista ainda.</p>
                ) : lista.map((a, i) => {
                    const foto = getAvatarUrl(supabase, a.reviewer_avatar)
                    const quem = a.reviewer_name || 'Passageiro'
                    return (
                        <div key={i} className="flex gap-3 rounded-2xl p-3 flex-shrink-0" style={{ border: `1px solid ${cor.borda}` }}>
                            <span className="h-9 w-9 rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center text-[13px] font-black text-white" style={{ background: '#64748b' }}>
                                {foto ? <img src={foto} alt="" className="h-full w-full object-cover" /> : quem.charAt(0).toUpperCase()}
                            </span>
                            <span className="min-w-0 flex-1 flex flex-col gap-1">
                                <span className="flex items-center justify-between gap-2">
                                    <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{quem}</span>
                                    <span className="text-[11px] font-semibold flex-shrink-0" style={{ color: cor.sub }}>{new Date(a.rode_at).toLocaleDateString('pt-BR')}</span>
                                </span>
                                <Estrelas nota={a.rating} vazia={cor.sub} />
                                {a.comment && <span className="text-[13px] font-semibold leading-snug break-words" style={{ color: cor.texto }}>{a.comment}</span>}
                            </span>
                        </div>
                    )
                })}
            </div>
        </JanelaV4>
    )
}
