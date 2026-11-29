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
type Pix = { purchaseId: string; qr: string; copy: string; expires?: string | null; amount: number }

export default function MultiplierShop({ kind, colors }: { kind: OutdoorKind; colors: any }) {
    const [prices, setPrices] = useState<Price[] | null>(null)
    const [items, setItems] = useState<Item[] | null>(null)
    const [me, setMe] = useState<string | null>(null)
    const [subject, setSubject] = useState<string | null>(null)
    const [busy, setBusy] = useState<string | null>(null)
    const [active, setActive] = useState<{ subject_id: string; ends_at: string; multiplier: number }[]>([])
    // escolha do pagamento: o período escolhido e, no Pix, a cobrança aberta (QR Code na própria tela)
    const [period, setPeriod] = useState<string | null>(null)
    const [pix, setPix] = useState<Pix | null>(null)
    const [paid, setPaid] = useState(false)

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

    // cria a cobrança: Pix (QR Code aqui dentro) ou cartão (página segura do Asaas)
    const buy = async (method: 'pix' | 'card') => {
        if (!subject || !period || busy) return
        setBusy(method)
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const r = await fetch('/api/purchases/create', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
                body: JSON.stringify({ outdoor: kind, period, subject, method }),
            })
            const j = await r.json().catch(() => ({}))
            if (!r.ok) { toast.error(j.error || 'Não foi possível criar o pagamento'); return }
            // cartão, ou Pix sem QR Code: vai para a página segura do Asaas (que também mostra o Pix)
            if (method === 'card' || !j.pixQrCodeImage) { window.location.href = j.invoiceUrl as string; return }
            setPix({ purchaseId: j.purchaseId, qr: j.pixQrCodeImage, copy: j.pixCopyPaste, expires: j.expirationDate, amount: j.amount })
        } catch {
            toast.error('Sem conexão. Tente de novo.')
        } finally {
            setBusy(null)
        }
    }

    // enquanto o Pix não é pago, confere a compra a cada 5 s; quando vira "paid", ativa o multiplicador na tela
    useEffect(() => {
        if (!pix || paid) return
        const t = setInterval(async () => {
            const { data } = await supabase.from('purchases').select('status').eq('id', pix.purchaseId).maybeSingle()
            if (data?.status === 'paid') {
                setPaid(true)
                toast.success('Pagamento confirmado: seu multiplicador está ativo')
                const { data: mine } = await supabase.from('outdoor_multipliers').select('subject_id, ends_at, multiplier, outdoor_kind').eq('outdoor_kind', kind).gt('ends_at', new Date().toISOString())
                setActive(((mine as any[]) || []).map((m) => ({ subject_id: m.subject_id, ends_at: m.ends_at, multiplier: Number(m.multiplier) })))
            }
        }, 5000)
        return () => clearInterval(t)
    }, [pix, paid, kind])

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
                            {!period && (
                                <div className="mt-3 grid grid-cols-3 gap-2">
                                    {prices.map((p) => (
                                        <button key={p.period} onClick={() => setPeriod(p.period)} disabled={!subject}
                                            className="rounded-2xl py-2.5 px-2 text-center disabled:opacity-50" style={{ background: ORANGE, color: '#fff' }}>
                                            <span className="block text-[11px] font-bold opacity-90">{PERIOD_LABEL[p.period]}</span>
                                            <span className="block text-[15px] font-black">{label(p.amount_cents)}</span>
                                            <span className="block text-[10px] font-bold opacity-90">x{Number(p.multiplier)} pontos</span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {period && !pix && (
                                <div className="mt-3 flex flex-col gap-2">
                                    <p className="text-sm font-black" style={{ color: colors.textPrimary }}>
                                        {PERIOD_LABEL[period]} · {label(prices.find((p) => p.period === period)?.amount_cents ?? 0)}
                                    </p>
                                    <button onClick={() => buy('pix')} disabled={!!busy} className="h-11 rounded-full text-sm font-black text-white disabled:opacity-60" style={{ background: ORANGE }}>
                                        {busy === 'pix' ? 'Gerando Pix…' : 'Pagar com Pix'}
                                    </button>
                                    <button onClick={() => buy('card')} disabled={!!busy} className="h-11 rounded-full text-sm font-black disabled:opacity-60" style={{ background: `${colors.border}50`, color: colors.textPrimary }}>
                                        {busy === 'card' ? 'Abrindo…' : 'Pagar com cartão'}
                                    </button>
                                    <button onClick={() => setPeriod(null)} className="text-xs font-bold" style={{ color: colors.textSecondary }}>Voltar</button>
                                </div>
                            )}

                            {pix && (
                                <div className="mt-3 flex flex-col items-center gap-2 rounded-2xl p-3" style={{ background: colors.background }}>
                                    {paid ? (
                                        <p className="text-sm font-black" style={{ color: '#16a34a' }}>Pagamento confirmado. Multiplicador ativo!</p>
                                    ) : (
                                        <>
                                            <p className="text-xs font-bold" style={{ color: colors.textSecondary }}>Pague {label(pix.amount * 100)} no Pix. Ative o multiplicador quando o pagamento cair.</p>
                                            {pix.qr && <img src={`data:image/png;base64,${pix.qr}`} alt="QR Code do Pix" className="w-48 h-48 rounded-xl bg-white p-2" />}
                                            <button onClick={() => { void navigator.clipboard?.writeText(pix.copy); toast.success('Código Pix copiado') }}
                                                className="h-10 px-4 rounded-full text-xs font-black" style={{ background: ORANGE, color: '#fff' }}>Copiar código Pix</button>
                                            <p className="text-[11px]" style={{ color: colors.textSecondary }}>Esperando o pagamento… a tela se atualiza sozinha.</p>
                                        </>
                                    )}
                                    <button onClick={() => { setPix(null); setPeriod(null); setPaid(false) }} className="text-xs font-bold" style={{ color: colors.textSecondary }}>Fechar</button>
                                </div>
                            )}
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
