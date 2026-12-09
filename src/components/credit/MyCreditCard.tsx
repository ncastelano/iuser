'use client'
// Meu crédito promocional: saldo, quanto falta para o saque e o pedido de saque por Pix.
// Tudo passa por funções do banco que conferem a pessoa logada (get_my_promo_credit, request_promo_cashout).
// variant="hero": o card de destaque no topo da página de convidados (fundo colorido, texto claro).
import { useCallback, useEffect, useState } from 'react'
import { Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { toast } from '@/lib/toast'

type Info = { balance_cents: number; cashout_min_cents: number; can_cashout: boolean; pending: boolean }

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const PIX_TYPES = [
    { id: 'cpf', label: 'CPF' }, { id: 'cnpj', label: 'CNPJ' }, { id: 'email', label: 'E-mail' },
    { id: 'phone', label: 'Telefone' }, { id: 'random', label: 'Chave aleatória' },
]

export default function MyCreditCard({ variant = 'default' }: { variant?: 'default' | 'hero' }) {
    const { colors } = useTheme()
    const [info, setInfo] = useState<Info | null>(null)
    const [key, setKey] = useState('')
    const [keyType, setKeyType] = useState('cpf')
    const [busy, setBusy] = useState(false)
    const hero = variant === 'hero'

    const load = useCallback(() => {
        supabase.rpc('get_my_promo_credit').then(({ data, error }) => {
            if (!error && data) setInfo(data as Info)
        })
    }, [])

    useEffect(() => {
        let alive = true
        supabase.rpc('get_my_promo_credit').then(({ data, error }) => {
            if (alive && !error && data) setInfo(data as Info)
        })
        return () => { alive = false }
    }, [])

    if (!info) return null
    const pct = Math.min(100, Math.round((info.balance_cents / info.cashout_min_cents) * 100))

    // No destaque o texto é claro sobre o fundo colorido; no normal segue o tema
    const tp = hero ? '#fff' : colors.textPrimary
    const ts = hero ? 'rgba(255,255,255,0.88)' : colors.textSecondary
    const fundo = hero
        ? { background: 'linear-gradient(140deg, #16a34a, #7c3aed)', boxShadow: '0 12px 30px -12px #16a34a88', border: 'none' }
        : { background: colors.surface, border: `1px solid ${colors.border}` }

    const sacar = async () => {
        if (!key.trim()) { toast.error('Informe a chave Pix'); return }
        setBusy(true)
        const { error } = await supabase.rpc('request_promo_cashout', { p_pix_key: key.trim(), p_pix_type: keyType })
        setBusy(false)
        if (error) { toast.error(error.message || 'Não consegui pedir o saque'); return }
        toast.success('Saque pedido. Ele vai para a sua chave Pix depois da conferência.')
        setKey('')
        load()
    }

    return (
        <section className="rounded-3xl p-5 flex flex-col gap-3" style={fundo}>
            <div className="flex items-center gap-2">
                <Wallet size={18} style={{ color: hero ? '#fff' : '#f97316' }} />
                <h3 className="font-black text-[15px]" style={{ color: tp }}>Saldo resgatável</h3>
            </div>
            <div className="text-[30px] font-black leading-none" style={{ color: tp }}>{brl(info.balance_cents)}</div>
            <div className="h-2 rounded-full overflow-hidden" style={{ background: hero ? 'rgba(255,255,255,0.3)' : colors.border }}>
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: hero ? '#fff' : '#f97316' }} />
            </div>
            <p className="text-[12px]" style={{ color: ts }}>
                {info.can_cashout || info.pending
                    ? (info.pending ? 'Você já tem um saque aguardando pagamento.' : 'Você já pode sacar o saldo por Pix.')
                    : `O saque libera a partir de ${brl(info.cashout_min_cents)}.`}
            </p>
            {info.can_cashout && (
                <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                        <select value={keyType} onChange={(e) => setKeyType(e.target.value)} className="rounded-xl border px-2 py-2 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }}>
                            {PIX_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="Chave Pix" className="flex-1 min-w-0 rounded-xl border px-3 py-2 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                    </div>
                    <button onClick={sacar} disabled={busy} className="self-start px-4 py-2 rounded-xl text-[13px] font-black disabled:opacity-60" style={{ background: hero ? '#fff' : '#f97316', color: hero ? '#16a34a' : '#fff' }}>
                        {busy ? 'Pedindo…' : `Sacar ${brl(info.balance_cents)} por Pix`}
                    </button>
                </div>
            )}
        </section>
    )
}
