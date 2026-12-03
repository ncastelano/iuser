// Cartão "Anuncie sua entrada" (dono do perfil, da loja ou do veículo). Só aparece para o dono.
// Um anúncio por perfil, loja ou veículo. A fila envia um por minuto e mostra quanto falta.
'use client'

import { useEffect, useState } from 'react'
import { Megaphone } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'

type Kind = 'pessoa' | 'loja' | 'veiculo'
type Status = { status: 'none' } | { status: 'sent' } | { status: 'queued'; waitSeconds: number } | null

export default function AnunciarEntrada({ kind, subjectId, colors }: { kind: Kind; subjectId: string; colors: { background: string; border: string; textPrimary: string; textSecondary: string } }) {
    const [st, setSt] = useState<Status>(null)
    const [busy, setBusy] = useState(false)
    const [, tick] = useState(0)

    const authHeader = async () => {
        const { data: { session } } = await supabase.auth.getSession()
        return session ? { Authorization: `Bearer ${session.access_token}` } : null
    }

    const load = async () => {
        const h = await authHeader()
        if (!h) return
        const r = await fetch(`/api/anuncio-entrada?kind=${kind}&subjectId=${subjectId}`, { headers: h })
        if (r.ok) setSt(await r.json())
    }

    useEffect(() => { if (subjectId) load() }, [kind, subjectId]) // eslint-disable-line react-hooks/exhaustive-deps

    // enquanto estiver na fila, atualiza a contagem a cada segundo e pede o envio a cada 15 s
    useEffect(() => {
        if (st?.status !== 'queued') return
        const t = setInterval(() => { tick((n) => n + 1); if (st.waitSeconds <= 0) load() }, 1000)
        return () => clearInterval(t)
    }, [st]) // eslint-disable-line react-hooks/exhaustive-deps

    if (!st || st.status === 'none' && !subjectId) return null
    const card = { background: colors.background, border: `1px solid ${colors.border}` } as const
    const titulo = kind === 'loja' ? 'da loja' : kind === 'veiculo' ? 'do veículo' : 'do perfil'

    const anunciar = async () => {
        if (!window.confirm(`Enviar um aviso para todas as pessoas com o iUser no celular, anunciando a sua entrada ${titulo}? Só é possível uma vez.`)) return
        setBusy(true)
        try {
            const h = await authHeader()
            const r = await fetch('/api/anuncio-entrada', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: JSON.stringify({ kind, subjectId }) })
            const j = await r.json()
            if (!r.ok) throw new Error(j.error || 'Não foi possível anunciar agora.')
            setSt(j)
            toast.success(j.status === 'sent' ? 'Anúncio enviado!' : 'Anúncio na fila. Ele sai na sua vez.')
        } catch (e: any) {
            toast.error(e?.message || 'Não foi possível anunciar agora.')
        } finally {
            setBusy(false)
        }
    }

    if (st.status === 'sent') {
        return (
            <div className="rounded-2xl p-4 flex items-center gap-3" style={card}>
                <Megaphone size={18} style={{ color: '#16a34a' }} />
                <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>Anúncio de entrada enviado.</p>
            </div>
        )
    }
    if (st.status === 'queued') {
        const s = Math.max(0, Math.ceil(st.waitSeconds))
        return (
            <div className="rounded-2xl p-4" style={card}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Seu anúncio está na fila</p>
                <p className="text-xs mt-1" style={{ color: colors.textSecondary }}>
                    {s > 0 ? `Sai em ${s} s. Só um anúncio é enviado por minuto.` : 'Saindo agora…'}
                </p>
            </div>
        )
    }
    return (
        <div className="rounded-2xl p-4 flex flex-col gap-2" style={card}>
            <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Anuncie sua entrada</p>
            <p className="text-xs" style={{ color: colors.textSecondary }}>
                Avise todas as pessoas com o iUser no celular que você entrou {titulo}. Só dá para anunciar uma vez.
            </p>
            <button disabled={busy} onClick={anunciar} className="h-10 px-4 rounded-full text-sm font-black text-white disabled:opacity-60 self-start" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>
                {busy ? 'Enviando…' : 'Anunciar para todos'}
            </button>
        </div>
    )
}
