// Compra de PACOTES DE PONTOS do Outdoor (na folha "Como pontua"). A pessoa escolhe o item dela e o pacote e paga por Pix
// (QR Code aqui dentro) ou cartão (página segura do Asaas). Os pontos não vencem e entram assim que o pagamento é confirmado
// (o webhook chama purchase_fulfill). Substitui os multiplicadores (29/11/2026, decisão do dono).
'use client'

import { useDigitalHidden } from "@/lib/iosDigital"
import { useEffect, useState } from 'react'
import { Gem } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import type { OutdoorKind } from '@/modules/outdoor/domain'

const ORANGE = '#f97316'
type Pkg = { code: string; label: string; amount_cents: number; points: number; sort_order: number }
type Item = { id: string; name: string }
type Pix = { purchaseId: string; qr: string; copy: string; amount: number; points: number }

const brl = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`
/** bônus do pacote sobre o preço base (R$ 10 = 100 pontos) */
const bonusOf = (p: Pkg) => Math.round((p.points / (p.amount_cents / 10) - 1) * 100)

function PointsShopInner({ kind, colors }: { kind: OutdoorKind; colors: any }) {
    const [packages, setPackages] = useState<Pkg[] | null>(null)
    const [items, setItems] = useState<Item[] | null>(null)
    const [me, setMe] = useState<string | null>(null)
    const [subject, setSubject] = useState<string | null>(null)
    const [pkg, setPkg] = useState<Pkg | null>(null)
    const [busy, setBusy] = useState<string | null>(null)
    const [pix, setPix] = useState<Pix | null>(null)
    const [paid, setPaid] = useState(false)

    useEffect(() => {
        let live = true
        ;(async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!live || !user) return
            setMe(user.id)
            const { data: pk } = await supabase.from('outdoor_point_packages').select('code, label, amount_cents, points, sort_order').order('sort_order')
            if (live) setPackages((pk as Pkg[]) || [])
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
                const { data } = await supabase.from('products').select('id, name').eq('owner_id', user.id).eq('type', type).eq('is_active', true)
                if (live) { setItems((data as Item[]) || []); setSubject(((data as Item[]) || [])[0]?.id ?? null) }
            }
        })()
        return () => { live = false }
    }, [kind])

    const buy = async (method: 'pix' | 'card') => {
        if (!subject || !pkg || busy) return
        setBusy(method)
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const r = await fetch('/api/purchases/create', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
                body: JSON.stringify({ outdoor: kind, package: pkg.code, subject, method }),
            })
            const j = await r.json().catch(() => ({}))
            if (!r.ok) { toast.error(j.error || 'Não foi possível criar o pagamento'); return }
            if (method === 'card' || !j.pixQrCodeImage) { window.location.href = j.invoiceUrl as string; return }
            setPix({ purchaseId: j.purchaseId, qr: j.pixQrCodeImage, copy: j.pixCopyPaste, amount: j.amount, points: pkg.points })
        } catch {
            toast.error('Sem conexão. Tente de novo.')
        } finally {
            setBusy(null)
        }
    }

    // enquanto o Pix não é pago, confere a compra a cada 5 s
    useEffect(() => {
        if (!pix || paid) return
        const t = setInterval(async () => {
            const { data } = await supabase.from('purchases').select('status').eq('id', pix.purchaseId).maybeSingle()
            if (data?.status === 'paid') { setPaid(true); toast.success(`Pagamento confirmado: +${pix.points} pontos`) }
        }, 5000)
        return () => clearInterval(t)
    }, [pix, paid])

    if (!me) return null
    return (
        <div className="mt-5 rounded-2xl p-3.5" style={{ background: `${ORANGE}12`, border: `1px solid ${ORANGE}40` }}>
            <p className="text-sm font-black flex items-center gap-1.5" style={{ color: colors.textPrimary }}><Gem size={16} style={{ color: ORANGE }} /> Comprar pontos</p>
            <p className="text-xs mt-1" style={{ color: colors.textSecondary }}>Os pontos entram no seu item, somam com os que você já tem e nunca vencem. Quem tem mais pontos aparece primeiro.</p>

            {items === null || packages === null ? <p className="text-xs mt-3" style={{ color: colors.textSecondary }}>Carregando…</p>
                : items.length === 0 ? <p className="text-xs mt-3" style={{ color: colors.textSecondary }}>Você ainda não tem nada neste Outdoor.</p>
                    : (
                        <>
                            {items.length > 1 && (
                                <select value={subject ?? ''} onChange={(e) => setSubject(e.target.value)} className="mt-3 w-full h-10 px-3 rounded-xl text-sm" style={{ background: colors.background, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                                    {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                                </select>
                            )}
                            {!pkg && !pix && (
                                <div className="mt-3 grid grid-cols-2 gap-2">
                                    {packages.map((p) => {
                                        const bonus = bonusOf(p)
                                        return (
                                            <button key={p.code} onClick={() => setPkg(p)} disabled={!subject}
                                                className="rounded-2xl py-2.5 px-2 text-center disabled:opacity-50" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}>
                                                <span className="block text-[11px] font-bold opacity-90">{p.label}</span>
                                                <span className="block text-[16px] font-black">{p.points.toLocaleString('pt-BR')} pts</span>
                                                <span className="block text-[11px] font-bold opacity-95">{brl(p.amount_cents)}{bonus > 0 ? ` · +${bonus}%` : ''}</span>
                                            </button>
                                        )
                                    })}
                                </div>
                            )}
                            {pkg && !pix && (
                                <div className="mt-3 flex flex-col gap-2">
                                    <p className="text-sm font-black" style={{ color: colors.textPrimary }}>{pkg.label} · {pkg.points.toLocaleString('pt-BR')} pontos · {brl(pkg.amount_cents)}</p>
                                    <button onClick={() => buy('pix')} disabled={!!busy} className="h-11 rounded-full text-sm font-black text-white disabled:opacity-60" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>
                                        {busy === 'pix' ? 'Gerando Pix…' : 'Pagar com Pix'}
                                    </button>
                                    <button onClick={() => buy('card')} disabled={!!busy} className="h-11 rounded-full text-sm font-black disabled:opacity-60" style={{ background: `${colors.border}50`, color: colors.textPrimary }}>
                                        {busy === 'card' ? 'Abrindo…' : 'Pagar com cartão'}
                                    </button>
                                    <button onClick={() => setPkg(null)} className="text-xs font-bold" style={{ color: colors.textSecondary }}>Voltar</button>
                                </div>
                            )}
                            {pix && (
                                <div className="mt-3 flex flex-col items-center gap-2 rounded-2xl p-3" style={{ background: colors.background }}>
                                    {paid ? (
                                        <p className="text-sm font-black" style={{ color: '#16a34a' }}>Pagamento confirmado: +{pix.points.toLocaleString('pt-BR')} pontos!</p>
                                    ) : (
                                        <>
                                            <p className="text-xs font-bold text-center" style={{ color: colors.textSecondary }}>Pague {brl(Math.round(pix.amount * 100))} no Pix. Os pontos entram quando o pagamento cair.</p>
                                            {pix.qr && <img src={`data:image/png;base64,${pix.qr}`} alt="QR Code do Pix" className="w-48 h-48 rounded-xl bg-white p-2" />}
                                            <button onClick={() => { void navigator.clipboard?.writeText(pix.copy); toast.success('Código Pix copiado') }}
                                                className="h-10 px-4 rounded-full text-xs font-black" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}>Copiar código Pix</button>
                                            <p className="text-[11px]" style={{ color: colors.textSecondary }}>Esperando o pagamento… a tela se atualiza sozinha.</p>
                                        </>
                                    )}
                                    <button onClick={() => { setPix(null); setPkg(null); setPaid(false) }} className="text-xs font-bold" style={{ color: colors.textSecondary }}>Fechar</button>
                                </div>
                            )}
                        </>
                    )}
        </div>
    )
}

export default function PointsShop({ kind, colors }: { kind: OutdoorKind; colors: any }) {
    // Compra de pontos é um recurso do app: no iPhone não aparece (regra 3.1.1 da App Store).
    const hidden = useDigitalHidden()
    if (hidden) return null
    return <PointsShopInner kind={kind} colors={colors} />
}