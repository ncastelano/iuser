'use client'
// "Saldo iUser" da v4 no painel: o saldo, quanto dá para sacar por Pix, e as missões do nível atual.
// Tocar em "Ver detalhes" leva à tela de Indicar e ganhar (/homepage/saldo).
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, Target } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { gamificationTotals, missoesPendentes, type GamificationStatus } from '@/modules/gamification/status'
import { Esqueleto } from '../Esqueleto'

const brl = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function SaldoPerfilV4({ userId }: { userId: string }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [st, setSt] = useState<GamificationStatus | null | undefined>(undefined)
    const [explicando, setExplicando] = useState(false)

    useEffect(() => {
        let vivo = true
        void supabase.rpc('gamification_status').then(({ data, error }) => {
            if (vivo) setSt(!error && data ? (data as GamificationStatus) : null)
        })
        return () => { vivo = false }
    }, [userId])

    if (st === undefined) return <Esqueleto className="h-40 w-full rounded-3xl" />
    if (!st) return null

    const t = gamificationTotals(st)
    const pendentes = missoesPendentes(st)

    return (
        <div className="flex flex-col gap-3">
            <div className="relative rounded-3xl p-4 flex flex-col gap-2 text-white" style={{ background: 'linear-gradient(140deg, #16a34a, #7c3aed)' }}>
                <button type="button" aria-label="Como funciona o saque" aria-expanded={explicando} onClick={() => setExplicando((v) => !v)}
                    className="absolute top-3 right-3 w-6 h-6 rounded-full flex items-center justify-center text-[13px] font-black" style={{ background: 'rgba(255,255,255,0.25)' }}>!</button>
                <span className="text-[11px] font-black uppercase opacity-90">Saldo iUser</span>
                <span className="text-[30px] font-black leading-none">{brl(t.total)}</span>
                <span className="text-[12px] font-bold opacity-90">Para sacar por Pix: {brl(t.cashable)}</span>
                {explicando && (
                    <p className="text-[12px] font-bold mt-1">A cada nível completo entra {brl(t.levelBudget)} no saldo para sacar.</p>
                )}
            </div>

            <button onClick={() => router.push('/homepage/saldo')} className="h-11 rounded-full flex items-center justify-center gap-1 text-[13px] font-black text-white" style={{ background: '#7c3aed' }}>
                Ver detalhes <ChevronRight size={16} />
            </button>

            {pendentes.length > 0 && (
                <div className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                    <p className="text-[13px] font-black flex items-center gap-1.5" style={{ color: cor.texto }}><Target size={14} style={{ color: '#7c3aed' }} /> Missões do seu nível</p>
                    {pendentes.map((m) => (
                        <button key={m.code} onClick={() => router.push('/homepage/saldo')} className="w-full text-left rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2" style={{ background: cor.borda }}>
                            <span className="text-[12px] font-bold truncate" style={{ color: cor.texto }}>{m.label}</span>
                            <span className="text-[12px] font-black flex-shrink-0" style={{ color: '#16a34a' }}>{brl(m.amount_cents)}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
