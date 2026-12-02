// src/components/AdminDashboard/InvestorsSection.tsx
//
// Admin → Participações: a lista de quem você liberou, o valor fixo de cada um (R$ 3 a R$ 5, até 20 pessoas) e o registro do que você
// pagou por fora, por período. O sistema NÃO paga ninguém: você faz o Pix da sua conta e marca aqui como pago.
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { Spinner } from '@/components/Spinner'
import type { ThemeColors } from '@/app/contexts/theme'

interface Participant { id: string; profile_id: string; amount_cents: number; pix_key: string | null; note: string | null; status: 'active' | 'removed'; profiles: { name: string | null; profileSlug: string | null } | null }
interface Payout { id: string; participant_id: string; period: string; amount_cents: number; status: 'pending' | 'paid'; paid_at: string | null }

const money = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`
const thisPeriod = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

export default function InvestorsSection({ cardStyle, colors }: { cardStyle: React.CSSProperties; colors: ThemeColors }) {
    const [loading, setLoading] = useState(true)
    const [participants, setParticipants] = useState<Participant[]>([])
    const [payouts, setPayouts] = useState<Payout[]>([])
    const [slug, setSlug] = useState('')
    const [amount, setAmount] = useState('3')
    const [pix, setPix] = useState('')
    const [note, setNote] = useState('')
    const [period, setPeriod] = useState(thisPeriod())
    const [busy, setBusy] = useState(false)

    const load = useCallback(async () => {
        try {
            const r = await callAdminApi<{ participants: Participant[]; payouts: Payout[] }>('/api/admin/investors', { action: 'list' })
            setParticipants(r.participants); setPayouts(r.payouts)
        } catch (e: any) { toast.error(e?.message || 'Erro ao carregar') } finally { setLoading(false) }
    }, [])
    useEffect(() => { load() }, [load])

    const active = useMemo(() => participants.filter((p) => p.status === 'active'), [participants])
    const byParticipant = useMemo(() => {
        const m = new Map<string, Payout[]>()
        for (const p of payouts) m.set(p.participant_id, [...(m.get(p.participant_id) || []), p])
        return m
    }, [payouts])

    const run = async (action: string, body: Record<string, unknown>, ok: string) => {
        setBusy(true)
        try { await callAdminApi('/api/admin/investors', { action, ...body }); toast.success(ok); await load() }
        catch (e: any) { toast.error(e?.message || 'Não deu certo.') } finally { setBusy(false) }
    }

    if (loading) return <div className="p-8 flex justify-center"><Spinner size={22} /></div>
    const soft = `${colors.border}40`
    const field = { background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` } as React.CSSProperties

    return (
        <div className="flex flex-col gap-4">
            <div className="rounded-2xl p-4" style={cardStyle}>
                <h2 className="text-lg font-black" style={{ color: colors.textPrimary }}>Participações</h2>
                <p className="text-xs mt-1" style={{ color: colors.textSecondary }}>
                    Quem você liberou e o valor fixo de cada um, por período. {active.length} de 20 ativas. O sistema não paga ninguém: você faz o Pix e marca como pago.
                </p>
            </div>

            <div className="rounded-2xl p-4 flex flex-col gap-2" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Liberar uma pessoa</p>
                <div className="grid grid-cols-2 gap-2">
                    <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="@ da pessoa" className="rounded-xl px-3 py-2 text-sm" style={field} />
                    <select value={amount} onChange={(e) => setAmount(e.target.value)} className="rounded-xl px-3 py-2 text-sm" style={field}>
                        <option value="3">R$ 3,00 por período</option>
                        <option value="4">R$ 4,00 por período</option>
                        <option value="5">R$ 5,00 por período</option>
                    </select>
                </div>
                <input value={pix} onChange={(e) => setPix(e.target.value)} placeholder="Chave Pix (só você vê)" className="rounded-xl px-3 py-2 text-sm" style={field} />
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Observação (opcional)" className="rounded-xl px-3 py-2 text-sm" style={field} />
                <button disabled={busy || active.length >= 20 || !slug.trim()} onClick={() => run('add', { profileSlug: slug, amountCents: Number(amount) * 100, pixKey: pix, note }, 'Pessoa liberada.').then(() => { setSlug(''); setPix(''); setNote('') })}
                    className="rounded-full py-2 text-sm font-black text-white disabled:opacity-40" style={{ background: '#f97316' }}>
                    Liberar
                </button>
            </div>

            <div className="rounded-2xl p-4 flex flex-col gap-2" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Período</p>
                <div className="flex gap-2">
                    <input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="AAAA-MM" className="rounded-xl px-3 py-2 text-sm flex-1" style={field} />
                    <button disabled={busy || active.length === 0} onClick={() => run('generate', { period }, `Período ${period} gerado.`)}
                        className="rounded-full px-4 py-2 text-sm font-black text-white disabled:opacity-40" style={{ background: '#f97316' }}>Gerar</button>
                </div>
            </div>

            <div className="flex flex-col gap-2">
                {participants.length === 0 && <p className="text-sm text-center py-6" style={{ color: colors.textSecondary }}>Ninguém liberado ainda.</p>}
                {participants.map((p) => {
                    const rows = (byParticipant.get(p.id) || []).sort((a, b) => b.period.localeCompare(a.period))
                    const removed = p.status === 'removed'
                    return (
                        <div key={p.id} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: soft, opacity: removed ? 0.5 : 1 }}>
                            <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                    <p className="text-sm font-black truncate" style={{ color: colors.textPrimary }}>{p.profiles?.name || '—'} <span style={{ color: colors.textSecondary }}>@{p.profiles?.profileSlug}</span></p>
                                    <p className="text-xs" style={{ color: colors.textSecondary }}>{money(p.amount_cents)} por período{p.pix_key ? ` · Pix: ${p.pix_key}` : ' · sem Pix'}{removed ? ' · removida' : ''}</p>
                                </div>
                                {!removed && <button disabled={busy} onClick={() => run('remove', { id: p.id }, 'Pessoa tirada da lista.')} className="text-xs font-black px-3 py-1.5 rounded-full" style={{ color: '#ef4444', background: colors.surface }}>Tirar</button>}
                            </div>
                            {rows.map((r) => (
                                <div key={r.id} className="flex items-center justify-between rounded-xl px-3 py-2 text-xs" style={{ background: colors.surface, color: colors.textPrimary }}>
                                    <span>{r.period} · {money(r.amount_cents)} · {r.status === 'paid' ? `pago${r.paid_at ? ` em ${new Date(r.paid_at).toLocaleDateString('pt-BR')}` : ''}` : 'a pagar'}</span>
                                    {r.status === 'pending' && <button disabled={busy} onClick={() => run('paid', { payoutId: r.id }, 'Marcado como pago.')} className="font-black px-3 py-1 rounded-full text-white" style={{ background: '#16a34a' }}>Paguei</button>}
                                </div>
                            ))}
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
