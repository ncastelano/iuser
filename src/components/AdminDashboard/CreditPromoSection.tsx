'use client'
// Admin → Crédito promocional: orçamento disponível, regras de ganho, mínimo do saque e saques por Pix.
// Toda ação passa pela rota /api/admin/credit-promo (que confere o admin no servidor e o banco).
import { useCallback, useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { callAdminApi } from '@/lib/callAdminApi'
import { toast } from '@/lib/toast'
import type { ThemeColors } from '@/app/contexts/theme'

type Rule = { code: string; label: string; amount_cents: number; once_per_profile: boolean; is_active: boolean; sort_order: number }
type Cashout = { id: string; amount_cents: number; pix_key: string; pix_key_type: string; requested_at: string; profiles: { name: string | null; profileSlug: string | null } | null }
type Loaded = {
    settings: { enabled: boolean; cashout_min_cents: number; monthly_cap_cents: number }
    rules: Rule[]
    pending: Cashout[]
    budgetAvailableCents: number
}

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function CreditPromoSection({ cardStyle, colors }: { cardStyle: React.CSSProperties; colors: ThemeColors }) {
    const [data, setData] = useState<Loaded | null>(null)
    const [enabled, setEnabled] = useState(true)
    const [minReais, setMinReais] = useState('100')
    const [capReais, setCapReais] = useState('300')
    const [rules, setRules] = useState<Rule[]>([])
    const [busy, setBusy] = useState<string | null>(null)

    const apply = useCallback((r: Loaded) => {
        setData(r)
        setEnabled(r.settings.enabled)
        setMinReais(String(r.settings.cashout_min_cents / 100))
        setCapReais(String(r.settings.monthly_cap_cents / 100))
        setRules(r.rules)
    }, [])

    useEffect(() => {
        let alive = true
        callAdminApi<Loaded>('/api/admin/credit-promo', { action: 'load' })
            .then((r) => { if (alive) apply(r) })
            .catch((e: unknown) => { if (alive) toast.error(e instanceof Error ? e.message : 'Não consegui carregar o crédito promocional') })
        return () => { alive = false }
    }, [apply])

    const save = async () => {
        const min = Math.round(Number(minReais.replace(',', '.')) * 100)
        if (!Number.isFinite(min) || min < 1000) { toast.error('O saque mínimo é de pelo menos R$ 10'); return }
        const cap = Math.round(Number(capReais.replace(',', '.')) * 100)
        if (!Number.isFinite(cap) || cap < 1000) { toast.error('O teto mensal é de pelo menos R$ 10'); return }
        setBusy('save')
        try {
            const r = await callAdminApi<Loaded & { ok: boolean }>('/api/admin/credit-promo', {
                action: 'save', enabled, cashoutMinCents: min, monthlyCapCents: cap,
                rules: rules.map((x) => ({ code: x.code, amount_cents: x.amount_cents, is_active: x.is_active })),
            })
            apply(r)
            toast.success('Regras salvas')
        } catch (e: unknown) { toast.error(e instanceof Error ? e.message : 'Não salvei') }
        finally { setBusy(null) }
    }

    const decide = async (c: Cashout, action: 'pay' | 'reject') => {
        const who = c.profiles?.name || c.profiles?.profileSlug || 'esta pessoa'
        const msg = action === 'pay'
            ? `Pagar ${brl(c.amount_cents)} por Pix para ${who}? A transferência sai da conta do iUser.`
            : `Recusar o saque de ${who}? O saldo volta para a pessoa.`
        if (!window.confirm(msg)) return
        setBusy(c.id)
        try {
            apply(await callAdminApi<Loaded>('/api/admin/credit-promo', { action, id: c.id }))
            toast.success(action === 'pay' ? 'Pix enviado' : 'Saque recusado')
        } catch (e: unknown) { toast.error(e instanceof Error ? e.message : 'Não consegui') }
        finally { setBusy(null) }
    }

    const setRule = (code: string, patch: Partial<Rule>) => setRules((rs) => rs.map((x) => (x.code === code ? { ...x, ...patch } : x)))

    return (
        <div className="flex flex-col gap-4">
            <div style={cardStyle} className="p-4">
                <div className="flex items-center gap-2 mb-1"><Send size={16} /><h3 className="font-black text-[15px]">Crédito promocional</h3></div>
                <p className="text-[12px]" style={{ color: colors.textSecondary }}>
                    Orçamento disponível para novos ganhos: <b>{data ? brl(data.budgetAvailableCents) : '…'}</b>. Cada ganho reserva o valor no orçamento; sem saldo, ninguém recebe.
                </p>
            </div>

            <div style={cardStyle} className="p-4 flex flex-col gap-3">
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                    Ganhos e saques ligados
                </label>
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    Saque mínimo (R$)
                    <input value={minReais} onChange={(e) => setMinReais(e.target.value)} className="w-24 rounded-lg border px-2 py-1 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                </label>
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    Teto mensal por pessoa (R$)
                    <input value={capReais} onChange={(e) => setCapReais(e.target.value)} className="w-24 rounded-lg border px-2 py-1 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                </label>
                <div className="flex flex-col gap-2">
                    {rules.map((r) => (
                        <div key={r.code} className="flex items-center justify-between gap-2 text-[13px]">
                            <label className="flex items-center gap-2 min-w-0">
                                <input type="checkbox" checked={r.is_active} onChange={(e) => setRule(r.code, { is_active: e.target.checked })} />
                                <span className="truncate">{r.label}</span>
                            </label>
                            <span className="flex items-center gap-1 flex-shrink-0">
                                R$
                                <input
                                    value={(r.amount_cents / 100).toString()}
                                    onChange={(e) => setRule(r.code, { amount_cents: Math.round(Number(e.target.value.replace(',', '.')) * 100) || 0 })}
                                    className="w-20 rounded-lg border px-2 py-1 text-[13px]"
                                    style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }}
                                />
                            </span>
                        </div>
                    ))}
                </div>
                <button onClick={save} disabled={busy === 'save'} className="self-start px-4 py-2 rounded-xl text-[13px] font-black text-white disabled:opacity-60" style={{ background: '#f97316' }}>
                    {busy === 'save' ? 'Salvando…' : 'Salvar regras'}
                </button>
            </div>

            <div style={cardStyle} className="p-4 flex flex-col gap-3">
                <h4 className="font-black text-[14px]">Saques aguardando Pix ({data?.pending.length ?? 0})</h4>
                {data && data.pending.length === 0 && <p className="text-[12px]" style={{ color: colors.textSecondary }}>Nenhum saque pendente.</p>}
                {data?.pending.map((c) => (
                    <div key={c.id} className="flex flex-col gap-2 rounded-xl border p-3" style={{ borderColor: colors.border }}>
                        <div className="text-[13px]">
                            <b>{c.profiles?.name || c.profiles?.profileSlug || 'Pessoa'}</b> · {brl(c.amount_cents)}
                            <div className="text-[12px]" style={{ color: colors.textSecondary }}>
                                Chave ({c.pix_key_type}): {c.pix_key} · pedido em {new Date(c.requested_at).toLocaleDateString('pt-BR')}
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <button onClick={() => decide(c, 'pay')} disabled={busy === c.id} className="px-3 py-1.5 rounded-lg text-[12px] font-black text-white disabled:opacity-60" style={{ background: '#16a34a' }}>Pagar por Pix</button>
                            <button onClick={() => decide(c, 'reject')} disabled={busy === c.id} className="px-3 py-1.5 rounded-lg text-[12px] font-black disabled:opacity-60" style={{ color: '#dc2626', border: '1px solid #dc2626' }}>Recusar</button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}
