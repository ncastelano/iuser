// Compra de multiplicador do Outdoor (na folha "Como pontua"). A pessoa escolhe o item dela, o período e paga na fatura
// do Asaas (Pix ou cartão). O multiplicador é ativado pelo webhook quando o pagamento é confirmado.
'use client'

import { useEffect, useState } from 'react'
import { Zap } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import type { OutdoorKind } from '@/modules/outdoor/domain'

const PERIOD_LABEL: Record<string, string> = { day: '1 dia', week: '1 semana', month: '1 mês' }
const ORANGE = '#f97316'
type Price = { outdoor_kind: string; period: string; amount_cents: number; multiplier: number }
type Item = { id: string; name: string }

export default function MultiplierShop({ kind, colors }: { kind: OutdoorKind; colors: any }) {
    const [prices, setPrices] = useState<Price[] | null>(null)
    const [items, setItems] = useState<Item[] | null>(null)
    const [me, setMe] = useState<string | null>(null)
    const [subject, setSubject] = useState<string | null>(null)
    const [busy, setBusy] = useState<string | null>(null)
    const [active, setActive] = useState<{ subject_id: string; ends_at: string; multiplier: number }[]>([])

    useEffect(() => {
        let live = true
        ;(async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!live || !user) return
            setMe(user.id)
            const { data: pr } = await supabase.rpc('get_multiplier_prices')
            if (live) setPrices(((pr as Price[]) || []).filter((p) => p.outdoor_kind === kind))
            if (kind === 'pessoas' || kind === 'motoristas') {
                if (live) { setItems([{ id: user.id, name: 'Meu perfil' }]); setSubject(user.id) }
            } else if (kind === 'lojas') {
                const { data } = await supabase.from('stores').select('id, name').eq('owner_id', user.id)
                if (live) { setItems((data as Item[]) || []); setSubject(((data as Item[]) || [])[0]?.id ?? null) }
            } else if (kind === 'imoveis') {
                const { data } = await supabase.from('rental_listings').select('id, title').eq('owner_id', user.id)
                const rows = ((data as { id: string; title: string }[]) || []).map((r) => ({ id: r.id, name: r.title }))
                if (live) { setItems(rows); setSubject(rows[0]?.id ?? null) }
            } else {
                const type = kind === 'produtos' ? 'physical' : kind === 'servicos' ? 'service' : 'digital'
                const { data } = await supabase.from('products').select('id, name').eq('owner_id', user.id).eq('type', type)
                if (live) { setItems((data as Item[]) || []); setSubject(((data as Item[]) || [])[0]?.id ?? null) }
            }
            const { data: mine } = await supabase.from('outdoor_multipliers').select('subject_id, ends_at, multiplier, outdoor_kind').eq('outdoor_kind', kind).gt('ends_at', new Date().toISOString())
            if (live) setActive(((mine as any[]) || []).map((m) => ({ subject_id: m.subject_id, ends_at: m.ends_at, multiplier: Number(m.multiplier) })))
        })()
        return () => { live = false }
    }, [kind])

    const buy = async (period: string) => {
        if (!subject || busy) return
        setBusy(period)
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const r = await fetch('/api/purchases/create', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
                body: JSON.stringify({ outdoor: kind, period, subject }),
            })
            const j = await r.json().catch(() => ({}))
            if (!r.ok || !j.invoiceUrl) { toast.error(j.error || 'Não foi possível criar o pagamento'); return }
            window.location.href = j.invoiceUrl as string
        } catch {
            toast.error('Sem conexão. Tente de novo.')
        } finally {
            setBusy(null)
        }
    }

    if (!me) return null
    const label = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`
    return (
        <div className="mt-5 rounded-2xl p-3.5" style={{ background: `${ORANGE}12`, border: `1px solid ${ORANGE}40` }}>
            <p className="text-sm font-black flex items-center gap-1.5" style={{ color: colors.textPrimary }}><Zap size={16} style={{ color: ORANGE }} /> Multiplicar meus pontos</p>
            <p className="text-xs mt-1" style={{ color: colors.textSecondary }}>Seus pontos neste Outdoor valem mais pelo período escolhido. Pague por Pix ou cartão.</p>

            {items === null || prices === null ? <p className="text-xs mt-3" style={{ color: colors.textSecondary }}>Carregando…</p>
                : items.length === 0 ? <p className="text-xs mt-3" style={{ color: colors.textSecondary }}>Você ainda não tem nada neste Outdoor para multiplicar.</p>
                    : (
                        <>
                            {items.length > 1 && (
                                <select value={subject ?? ''} onChange={(e) => setSubject(e.target.value)} className="mt-3 w-full h-10 px-3 rounded-xl text-sm" style={{ background: colors.background, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                                    {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                                </select>
                            )}
                            <div className="mt-3 grid grid-cols-3 gap-2">
                                {prices.map((p) => (
                                    <button key={p.period} onClick={() => buy(p.period)} disabled={!!busy || !subject}
                                        className="rounded-2xl py-2.5 px-2 text-center disabled:opacity-50" style={{ background: ORANGE, color: '#fff' }}>
                                        <span className="block text-[11px] font-bold opacity-90">{PERIOD_LABEL[p.period]}</span>
                                        <span className="block text-[15px] font-black">{busy === p.period ? '…' : label(p.amount_cents)}</span>
                                        <span className="block text-[10px] font-bold opacity-90">x{Number(p.multiplier)} pontos</span>
                                    </button>
                                ))}
                            </div>
                        </>
                    )}

            {active.length > 0 && (
                <p className="text-[11px] mt-3" style={{ color: colors.textSecondary }}>
                    Ativo: {active.map((a) => `x${a.multiplier} até ${new Date(a.ends_at).toLocaleDateString('pt-BR')}`).join(' · ')}
                </p>
            )}
        </div>
    )
}
