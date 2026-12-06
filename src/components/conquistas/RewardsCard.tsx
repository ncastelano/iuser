// src/components/conquistas/RewardsCard.tsx
//
// Recompensas (iUser Conquistas, etapa 8): o saldo de crédito promocional (não é dinheiro: não sai, não se transfere), o catálogo
// e o resgate. Tudo pelo banco (my_rewards, redeem_reward); a regra (estoque, orçamento, conquista exigida) é conferida lá.
'use client'

import { useEffect, useState } from 'react'
import { Gift } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import type { ThemeColors } from '@/app/contexts/theme'

interface RewardItem { code: string; kind: 'credito' | 'conquista' | 'fisico'; name: string; description: string | null; color: string; value_cents: number; cost_cents: number; stock_left: number | null; valid_until: string | null; redeemed: boolean }
interface MyRewardsData { promo_balance_cents: number; catalog: RewardItem[]; history: { reward_code: string; kind: string; status: string; created_at: string }[] }

const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`

export default function RewardsCard({ colors }: { colors: ThemeColors }) {
    const [data, setData] = useState<MyRewardsData | null>(null)
    const [busy, setBusy] = useState<string | null>(null)

    const load = async () => {
        const { data: raw, error } = await supabase.rpc('my_rewards')
        setData(!error && raw && typeof raw === 'object' ? (raw as MyRewardsData) : null)
    }
    useEffect(() => {
        let alive = true
        supabase.rpc('my_rewards').then(({ data: raw, error }) => {
            if (alive) setData(!error && raw && typeof raw === 'object' ? (raw as MyRewardsData) : null)
        }, () => { if (alive) setData(null) })
        return () => { alive = false }
    }, [])

    if (!data) return null

    const redeem = async (code: string, name: string) => {
        setBusy(code)
        const { error } = await supabase.rpc('redeem_reward', { p_code: code })
        setBusy(null)
        if (error) { toast.error(error.message || 'Não deu para resgatar.'); return }
        toast.success(`${name}: resgatado.`)
        await load()
    }

    return (
        <div className="flex flex-col gap-3 rounded-2xl p-4" style={{ border: `1px solid ${colors.border}` }} aria-label="Recompensas">
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Recompensas</p>
                <p className="text-sm font-black" style={{ color: '#f97316' }}>{brl(data.promo_balance_cents)} <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>de crédito promocional</span></p>
            </div>
            <p className="text-[11px] leading-snug" style={{ color: colors.textSecondary }}>
                O crédito promocional é só para usar no iUser. Não é dinheiro: não sai nem se transfere.
            </p>
            {data.catalog.length === 0 && <p className="text-[11px]" style={{ color: colors.textSecondary }}>Nenhuma recompensa disponível agora.</p>}
            {data.catalog.map((r) => (
                <div key={r.code} className="flex items-center gap-3 rounded-xl p-3" style={{ background: colors.background }}>
                    <span className="w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0" style={{ background: r.color }} data-keep-color><Gift size={16} /></span>
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-black truncate" style={{ color: colors.textPrimary }}>{r.name}</p>
                        <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                            {r.description}{r.stock_left !== null ? ` · restam ${r.stock_left}` : ''}
                        </p>
                    </div>
                    {r.redeemed ? (
                        <span className="text-[11px] font-black" style={{ color: colors.textSecondary }}>já resgatado</span>
                    ) : (
                        <button disabled={busy !== null} onClick={() => redeem(r.code, r.name)}
                            className="text-xs font-black px-3 py-1.5 rounded-full text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>
                            {busy === r.code ? '…' : 'Resgatar'}
                        </button>
                    )}
                </div>
            ))}
        </div>
    )
}
