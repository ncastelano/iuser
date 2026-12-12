'use client'
// Aba "Rede" do saldo: as pessoas que a conta trouxe, o plano de cada uma, quanto já gastou no pós-pago
// e quanto a conta já ganhou com ela. Os números vêm do banco (get_my_referrals); aqui só se mostra.
import { useEffect, useState } from 'react'
import { useTheme } from '@/app/contexts/theme'
import { supabase } from '@/lib/supabase/client'

type Pessoa = { name: string | null; profileSlug: string | null; avatar_url: string | null; plano_ativo: string | null; pos_gasto_cents: number; ganho_cents: number }

function reais(cents: number): string {
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export default function RedeIndicados() {
    const { colors } = useTheme()
    const [pessoas, setPessoas] = useState<Pessoa[] | null>(null)
    const [ganhoTotal, setGanhoTotal] = useState(0)

    useEffect(() => {
        let vivo = true
        supabase.rpc('get_my_referrals').then(({ data, error }) => {
            if (!vivo) return
            if (error || !data) { setPessoas([]); return }
            const d = data as { pessoas: Pessoa[]; ganho_total_cents: number }
            setPessoas(d.pessoas ?? [])
            setGanhoTotal(d.ganho_total_cents ?? 0)
        })
        return () => { vivo = false }
    }, [])

    if (pessoas === null) {
        return <p className="text-[13px] font-bold text-center py-6" style={{ color: colors.textSecondary }}>Carregando sua rede…</p>
    }

    return (
        <div className="flex flex-col gap-3">
            <div className="rounded-2xl p-4 flex items-center justify-between gap-3" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                <div>
                    <p className="text-[12px] font-black uppercase tracking-wide" style={{ color: colors.textSecondary }}>Você já ganhou com sua rede</p>
                    <p className="text-[22px] font-black" style={{ color: '#16a34a' }}>{reais(ganhoTotal)}</p>
                </div>
            </div>

            {pessoas.length === 0 ? (
                <p className="text-[13px] font-bold text-center py-6" style={{ color: colors.textSecondary }}>Você ainda não trouxe ninguém. Quando alguém entrar pelo seu convite, aparece aqui.</p>
            ) : pessoas.map((p, i) => (
                <div key={`${p.profileSlug ?? i}`} className="rounded-2xl p-3 flex items-center gap-3" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                    <span className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-[14px] font-black" style={{ background: '#e5e7eb', color: '#374151' }}>
                        {p.avatar_url ? <img src={p.avatar_url} alt="" className="w-full h-full object-cover" /> : (p.name?.[0] ?? '?').toUpperCase()}
                    </span>
                    <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-black truncate" style={{ color: colors.textPrimary }}>{p.name ?? 'Sem nome'}</p>
                        <p className="text-[12px] font-bold" style={{ color: colors.textSecondary }}>
                            {p.plano_ativo ? `Plano: ${p.plano_ativo}` : 'Ainda sem plano'}
                        </p>
                        <p className="text-[12px] font-bold" style={{ color: colors.textSecondary }}>
                            Gastou no pós: {reais(p.pos_gasto_cents)}
                        </p>
                    </div>
                    <div className="text-right flex-shrink-0">
                        <p className="text-[11px] font-black uppercase" style={{ color: colors.textSecondary }}>Você ganhou</p>
                        <p className="text-[15px] font-black" style={{ color: p.ganho_cents > 0 ? '#16a34a' : colors.textSecondary }}>{reais(p.ganho_cents)}</p>
                    </div>
                </div>
            ))}
        </div>
    )
}
