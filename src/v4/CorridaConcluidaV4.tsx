'use client'
// O cartão da corrida que chegou ao destino, na tela de pedir motorista: quanto deu e como pagar, e a avaliação do motorista.
// Só some pelo botão de fechar (X). Sair da página deixa ele (e o aviso da navbar) para a pessoa avaliar depois.
import { useEffect, useState } from 'react'
import { Star, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import RideDriverPix from '@/components/ride/RideDriverPix'
import { loadRideWaits, totalWaitCents } from '@/modules/ridewait'
import { closeAllReviews } from '@/lib/reviewPrompt'
import { useCoresV4 } from './paletaV4'
import { fecharCorridaConcluida, marcarCorridaAvaliada, type CorridaConcluida } from './pedidosVivosV4'

const reais = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
const FORMA: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', card: 'Cartão', cash: 'Dinheiro' }

export default function CorridaConcluidaV4({ corrida, laboratorio = false }: { corrida: CorridaConcluida; laboratorio?: boolean }) {
    const { colors } = useCoresV4()
    const { userId } = useProfile()
    const [nota, setNota] = useState(0)
    const [comentario, setComentario] = useState('')
    const [enviando, setEnviando] = useState(false)
    const [avaliada, setAvaliada] = useState(corrida.avaliada)
    const forma = corrida.pagamento ? (FORMA[corrida.pagamento] ?? corrida.pagamento) : null
    // a espera pedida durante a corrida é paga junto: entra no total e no Pix
    const [espera, setEspera] = useState(0)
    useEffect(() => {
        if (laboratorio) return
        let vivo = true
        void loadRideWaits(corrida.id).then((v) => { if (vivo && v) setEspera(totalWaitCents(v.waits, Date.now(), v.offsetMs) / 100) }).catch(() => {})
        return () => { vivo = false }
    }, [corrida.id, laboratorio])
    const total = corrida.preco != null ? Math.round((corrida.preco + espera) * 100) / 100 : null
    const valor = total != null ? reais(total) : 'A combinar'

    const avaliar = async () => {
        if (laboratorio) { setAvaliada(true); return }
        if (!userId || !corrida.driverId || nota < 1) return
        setEnviando(true)
        const { error } = await supabase.from('ride_reviews').insert({ ride_request_id: corrida.id, reviewer_id: userId, reviewee_id: corrida.driverId, rating: nota, comment: comentario.trim() || null })
        setEnviando(false)
        if (error && error.code !== '23505') { toast.error('Não deu para enviar a avaliação: ' + error.message); return }
        marcarCorridaAvaliada(corrida.id)
        closeAllReviews(userId)
        toast.success('Obrigado pela avaliação!')
        // avaliada: o cartão e o aviso da navbar fecham sozinhos, e a pessoa pode sair da página
        fecharCorridaConcluida(corrida.id)
    }

    return (
        <div data-corrida-concluida className="relative w-full rounded-t-3xl px-4 pt-4 pb-5" style={{ background: colors.surface, color: colors.textPrimary }}>
            <button type="button" onClick={() => { if (laboratorio) return; if (userId) closeAllReviews(userId); fecharCorridaConcluida(corrida.id) }} aria-label="Fechar"
                className="absolute top-3 right-3 h-9 w-9 rounded-full flex items-center justify-center active:scale-95 transition"
                style={{ background: colors.border, color: colors.textPrimary }}>
                <X size={18} />
            </button>

            <div className="text-[12px] font-black uppercase tracking-wide" style={{ color: '#0891b2' }}>Corrida concluída</div>
            <div className="mt-1 text-[13px] font-semibold" style={{ color: colors.textSecondary }}>
                {corrida.driverNome ? `Motorista: ${corrida.driverNome}` : 'Obrigado por viajar com o iUser'}
            </div>

            <div className="mt-3">
                <div className="text-[11px] font-bold" style={{ color: colors.textSecondary }}>Valor da corrida</div>
                <div className="text-[30px] font-black leading-none">{valor}</div>
                {espera > 0 && corrida.preco != null && <div className="mt-1 text-[12px] font-bold" style={{ color: colors.textSecondary }}>Corrida {reais(corrida.preco)} + espera {reais(espera)}</div>}
            </div>

            {/* o que fazer com o pagamento, de acordo com a forma escolhida */}
            <div className="mt-3 rounded-2xl p-3" style={{ background: colors.background, border: `1px solid ${colors.border}` }}>
                {corrida.pagamento === 'pix' && (
                    <>
                        <div className="text-[13px] font-black">Pague pelo Pix</div>
                        <div className="text-[12px] font-semibold mt-0.5" style={{ color: colors.textSecondary }}>Copie a chave do motorista e pague o valor da corrida.</div>
                        <div className="mt-2">
                            <RideDriverPix rideId={corrida.id} driverName={corrida.driverNome} amount={total} concluida />
                        </div>
                    </>
                )}
                {corrida.pagamento === 'dinheiro' && (
                    <>
                        <div className="text-[13px] font-black">Pagamento em dinheiro</div>
                        <div className="text-[12px] font-semibold mt-0.5" style={{ color: colors.textSecondary }}>Pode oferecer o valor da corrida ao motorista e pagar em dinheiro.</div>
                    </>
                )}
                {corrida.pagamento === 'cartao' && (
                    <>
                        <div className="text-[13px] font-black">Pagamento com cartão</div>
                        <div className="text-[12px] font-semibold mt-0.5" style={{ color: colors.textSecondary }}>Peça ao motorista a máquina para pagar com o cartão.</div>
                    </>
                )}
                {!corrida.pagamento && (
                    <div className="text-[12px] font-semibold" style={{ color: colors.textSecondary }}>Combine a forma de pagamento com o motorista.</div>
                )}
            </div>

            <div className="mt-4 pt-3" style={{ borderTop: `1px solid ${colors.border}` }}>
                {avaliada ? (
                    <p className="text-[13px] font-bold" style={{ color: colors.textSecondary }}>Você já avaliou esta corrida. Obrigado!</p>
                ) : (
                    <>
                        <div className="text-[13px] font-black">Como foi a corrida?</div>
                        <div className="mt-2 flex gap-1.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                                <button key={n} type="button" onClick={() => setNota(n)} aria-label={`${n} estrelas`} className="active:scale-90 transition">
                                    <Star size={30} fill={n <= nota ? '#eab308' : 'transparent'} color={n <= nota ? '#eab308' : colors.textSecondary} strokeWidth={2} />
                                </button>
                            ))}
                        </div>
                        <textarea value={comentario} onChange={(e) => setComentario(e.target.value.slice(0, 300))} rows={2} placeholder="Comentário (opcional)"
                            className="mt-2 w-full rounded-xl px-3 py-2 text-[13px] outline-none" style={{ background: colors.background, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
                        <button type="button" onClick={avaliar} disabled={nota < 1 || enviando}
                            className="mt-2 w-full h-11 rounded-xl text-[14px] font-black transition active:scale-[0.99] disabled:opacity-40"
                            style={{ background: '#f97316', color: '#ffffff' }}>
                            {enviando ? 'Enviando…' : 'Enviar avaliação'}
                        </button>
                    </>
                )}
            </div>
        </div>
    )
}
