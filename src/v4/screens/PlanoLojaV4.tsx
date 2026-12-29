'use client'
// "Seu plano" da loja na v4 (painel → Plano e cobranças, /homepage/painel-loja/<loja>/configurar?secao=plano): Pós-pago ou Pré-pago, a
// dívida contra o limite e o que foi cobrado por tipo. Lê as mesmas fontes do painel (is_postpaid_user e driver_postpaid_charges) e o
// limite do banco (usePostpaidLimit). Quitar a dívida continua na tela de planos (pagamento Pix pela Asaas).
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, CreditCard } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { limitText, usePostpaidLimit } from '@/lib/postpaid'
import { TYPE_INFO } from '@/components/planos/PostpaidFees'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const brl = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`

export default function PlanoLojaV4({ cor }: { cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const router = useRouter()
    const { userId } = useProfile()
    const limite = usePostpaidLimit()
    const [plano, setPlano] = useState<{ posPago: boolean; divida: number; porTipo: [string, { n: number; total: number }][] } | null | undefined>(undefined)

    useEffect(() => {
        if (!userId) { setPlano(null); return }
        let vivo = true
        Promise.all([
            supabase.rpc('is_postpaid_user', { p_user_id: userId }),
            supabase.from('driver_postpaid_charges').select('amount, type').eq('driver_id', userId),
        ]).then(([p, c]) => {
            if (!vivo) return
            const linhas = (c.data || []) as { amount: number; type: string }[]
            const por = new Map<string, { n: number; total: number }>()
            linhas.filter((r) => r.type !== 'payment').forEach((r) => {
                const x = por.get(r.type) || { n: 0, total: 0 }
                por.set(r.type, { n: x.n + 1, total: x.total + Number(r.amount || 0) })
            })
            setPlano({
                posPago: !!p.data,
                divida: linhas.reduce((t, r) => t + Number(r.amount || 0), 0),
                porTipo: [...por.entries()].sort((a, b) => b[1].total - a[1].total),
            })
        }).catch(() => { if (vivo) setPlano(null) })
        return () => { vivo = false }
    }, [userId])

    if (plano === undefined) return <Esqueleto className="h-[200px] w-full rounded-3xl" />
    if (plano === null) return <div className="rounded-3xl p-5 text-center" style={{ background: cor.cinza }}><p className="text-[13.5px] font-black">Não deu para carregar o plano agora.</p></div>

    const pct = plano.posPago && limite > 0 ? Math.min(100, Math.round((plano.divida / limite) * 100)) : 0
    const cheio = plano.posPago && plano.divida >= limite

    return (
        <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
            <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${LARANJA}22`, color: LARANJA }}><CreditCard size={18} /></span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-black">{plano.posPago ? 'Pós-pago' : 'Pré-pago'}</span>
                    <span className="block text-[12px] font-semibold" style={{ color: cor.sub }}>
                        {plano.posPago ? 'Você paga só pelo que usa.' : 'Mensalidade · sem taxa por venda, pedido ou agendamento.'}
                    </span>
                </span>
            </div>

            {plano.posPago && (
                <>
                    <div className="flex items-baseline justify-between">
                        <span className="text-[22px] font-black leading-none">{brl(plano.divida)}</span>
                        <span className="text-[11.5px] font-bold" style={{ color: cor.sub }}>de {limitText(limite)} de limite</span>
                    </div>
                    <span className="block h-2.5 rounded-full overflow-hidden" style={{ background: cor.borda }}>
                        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: cheio ? '#dc2626' : LARANJA }} />
                    </span>
                    {cheio && <p className="text-[12px] font-black" style={{ color: '#dc2626' }}>O limite chegou. Quite para continuar vendendo.</p>}
                    {plano.porTipo.length > 0 && (
                        <div className="flex flex-col gap-1.5 mt-1">
                            <p className="text-[10.5px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>O que foi cobrado</p>
                            {plano.porTipo.map(([t, v]) => (
                                <div key={t} className="flex items-center justify-between text-[12.5px]">
                                    <span>{v.n} × {(TYPE_INFO as Record<string, { label: string }>)[t]?.label?.toLowerCase() || t}</span>
                                    <span className="font-black">{brl(v.total)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}

            <button type="button" onClick={() => router.push(plano.posPago ? '/planos/pos-pago' : '/planos')} className="h-11 rounded-full text-[13px] font-black text-white flex items-center justify-center gap-1" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                {plano.posPago ? 'Ver tudo e quitar agora' : 'Ver o plano'} <ChevronRight size={15} />
            </button>
        </section>
    )
}
