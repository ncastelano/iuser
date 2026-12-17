'use client'
// Saldo iUser (gamificação de níveis): total ganho, quanto dá para sacar e o pedido de saque por Pix.
// Tudo vem de funções do banco que conferem a pessoa logada: gamification_status e gamification_cashout.
// variant="hero": o card de destaque no topo da página /saldo (fundo colorido, texto claro).
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { toast } from '@/lib/toast'
import { gamificationTotals, type GamificationStatus } from '@/modules/gamification/status'

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const PIX_TYPES = [
    { id: 'cpf', label: 'CPF' }, { id: 'cnpj', label: 'CNPJ' }, { id: 'email', label: 'E-mail' },
    { id: 'phone', label: 'Telefone' }, { id: 'random', label: 'Chave aleatória' },
]

export default function MyCreditCard({ variant = 'default' }: { variant?: 'default' | 'hero' }) {
    const { colors } = useTheme()
    const [st, setSt] = useState<GamificationStatus | null>(null)
    const [key, setKey] = useState('')
    const [keyType, setKeyType] = useState('cpf')
    const [busy, setBusy] = useState(false)
    // CPF/CNPJ não é pedido no cadastro: a conta que ainda não tem um informa na hora de sacar
    const [temCpf, setTemCpf] = useState<boolean | null>(null)
    const [cpfSaque, setCpfSaque] = useState('')
    const hero = variant === 'hero'

    useEffect(() => {
        let vivo = true
        supabase.from('my_profile').select('cpf_cnpj').maybeSingle().then(({ data }) => {
            if (vivo) setTemCpf(!!(data as { cpf_cnpj?: string | null } | null)?.cpf_cnpj)
        })
        return () => { vivo = false }
    }, [])

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('gamification_status')
        if (!error && data) setSt(data as GamificationStatus)
    }, [])

    useEffect(() => {
        let alive = true
        supabase.rpc('gamification_status').then(({ data, error }) => {
            if (alive && !error && data) setSt(data as GamificationStatus)
        })
        return () => { alive = false }
    }, [])

    if (!st) return null
    const t = gamificationTotals(st)

    const tp = hero ? '#fff' : colors.textPrimary
    const ts = hero ? 'rgba(255,255,255,0.88)' : colors.textSecondary
    const fundo = hero
        ? { background: 'linear-gradient(140deg, #16a34a, #7c3aed)', boxShadow: '0 12px 30px -12px #16a34a88', border: 'none' }
        : { background: colors.surface, border: `1px solid ${colors.border}` }

    const sacar = async () => {
        if (!key.trim()) { toast.error('Informe a chave Pix'); return }
        const cpfLimpo = cpfSaque.replace(/\D/g, '')
        if (temCpf === false && cpfLimpo.length !== 11 && cpfLimpo.length !== 14) {
            toast.error('Informe o seu CPF (11 números) ou CNPJ (14 números) para sacar')
            return
        }
        setBusy(true)
        const { error } = await supabase.rpc('gamification_cashout', {
            p_pix_key: key.trim(),
            p_pix_type: keyType,
            p_cpf_cnpj: temCpf === false ? cpfLimpo : null,
        })
        setBusy(false)
        if (error) { toast.error(error.message || 'Não consegui pedir o saque'); return }
        toast.success('Saque pedido. Ele vai para a sua chave Pix depois da conferência.')
        if (temCpf === false) setTemCpf(true)
        setKey('')
        setCpfSaque('')
        load()
    }

    return (
        <section className="relative rounded-3xl p-5 flex flex-col gap-3" style={fundo}>
            <span className="absolute top-3 right-3 text-[11px] font-black text-white px-3 py-1 rounded-full shadow-md" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>Nível {t.current}</span>
            <div className="text-[30px] font-black leading-none" style={{ color: tp }}>{brl(t.total)}</div>
            <span className="text-[12px] font-bold" style={{ color: tp }}>Saque disponível: {brl(t.cashable)} · cada nível completo vale {brl(t.levelBudget)}</span>
            <div className="flex gap-1">
                {t.levels.map((l) => {
                    const preenchido = Math.max(0, Math.min(1, l.money / l.budget))
                    const feito = l.complete
                    return (
                        <div key={l.level} className="flex-1 min-w-0 flex flex-col items-center gap-1.5">
                            <div className="relative w-full h-3 rounded-full overflow-hidden" style={{ background: hero ? 'rgba(255,255,255,0.22)' : colors.border }}>
                                <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${preenchido * 100}%`, background: feito ? (hero ? '#fff' : '#16a34a') : (hero ? 'rgba(255,255,255,0.85)' : '#f97316') }} />
                            </div>
                            <span className="text-[9px] font-black leading-none" style={{ color: feito || l.level === t.current ? tp : ts }}>{l.level}</span>
                        </div>
                    )
                })}
            </div>
            {st.pending_cashout && (
                <p className="text-[12px]" style={{ color: ts }}>Você já tem um saque aguardando pagamento.</p>
            )}
            {t.cashable > 0 && !st.pending_cashout && (
                <div className="flex flex-col gap-2">
                    {temCpf === false && (
                        <input value={cpfSaque} onChange={(e) => setCpfSaque(e.target.value)} inputMode="numeric" placeholder="Seu CPF ou CNPJ (só números)"
                            className="rounded-xl border px-3 py-2 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                    )}
                    <div className="flex gap-2">
                        <select value={keyType} onChange={(e) => setKeyType(e.target.value)} className="rounded-xl border px-2 py-2 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }}>
                            {PIX_TYPES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                        </select>
                        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="Chave Pix" className="flex-1 min-w-0 rounded-xl border px-3 py-2 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                    </div>
                    <button onClick={sacar} disabled={busy} className="self-start px-4 py-2 rounded-xl text-[13px] font-black disabled:opacity-60" style={{ background: hero ? '#fff' : '#f97316', color: hero ? '#16a34a' : '#fff' }}>
                        {busy ? 'Pedindo…' : `Sacar ${brl(t.cashable)} por Pix`}
                    </button>
                </div>
            )}
        </section>
    )
}
