'use client'
// Pergunta ao prestador: "Ana agendou um serviço com você. Mostrar no Flash?" (regra 10 de docs/decisions/0010).
// Aparece no topo do Flash para quem tem perguntas abertas. As três escolhas: mostrar, tirar do público, decidir depois.
import { useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { fetchBookingAsks, decideBookingAsk, BOOKING_DECISION_LABEL, type BookingAsk, type BookingDecision } from '@/modules/stories'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
export function PerguntasHistoriaV4({ logado }: { logado: boolean }) {
    const [perguntas, setPerguntas] = useState<BookingAsk[]>([])
    const [ocupado, setOcupado] = useState(false)

    useEffect(() => {
        if (!logado) return
        let vivo = true
        void fetchBookingAsks().then((r) => { if (vivo) setPerguntas(r) })
        return () => { vivo = false }
    }, [logado])

    if (!logado || perguntas.length === 0) return null
    const p = perguntas[0]

    async function decidir(d: BookingDecision) {
        if (ocupado) return
        setOcupado(true)
        const ok = await decideBookingAsk(p.appointmentId, d)
        setOcupado(false)
        if (!ok) { toast.error('Não deu para responder agora. Tente de novo.'); return }
        // "decidir depois" mantém a pergunta na lista para a próxima visita; as outras saem
        if (d !== 'later') setPerguntas((prev) => prev.filter((x) => x.appointmentId !== p.appointmentId))
        if (d === 'show') toast.success('Vai aparecer no Flash.')
        if (d === 'remove') toast.success('Não vai aparecer no público. O agendamento continua.')
    }

    const botao = { height: 34, padding: '0 12px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 900 } as const

    return (
        <div role="dialog" aria-label="Agendamento para mostrar no Flash"
            style={{ position: 'absolute', zIndex: 25, top: 96, left: 14, right: 14, padding: 14, borderRadius: 18, background: 'rgba(17,24,39,0.96)', color: '#fff', boxShadow: '0 12px 30px rgba(0,0,0,0.45)' }}>
            <p style={{ fontSize: 14, fontWeight: 900 }}>{p.actorName} agendou {p.serviceName} com você</p>
            <p style={{ fontSize: 12, opacity: 0.8, marginTop: 4 }}>Quer que isso apareça no Flash?{perguntas.length > 1 ? ` (mais ${perguntas.length - 1} pergunta${perguntas.length > 2 ? 's' : ''})` : ''}</p>
            <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" disabled={ocupado} onClick={() => decidir('show')} style={{ ...botao, background: DEGRADE_LARANJA_VERMELHO, color: '#fff' }}>{BOOKING_DECISION_LABEL.show}</button>
                <button type="button" disabled={ocupado} onClick={() => decidir('remove')} style={{ ...botao, background: '#fff', color: '#111827' }}>{BOOKING_DECISION_LABEL.remove}</button>
                <button type="button" disabled={ocupado} onClick={() => decidir('later')} style={{ ...botao, background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,0.6)' }}>{BOOKING_DECISION_LABEL.later}</button>
            </div>
        </div>
    )
}
