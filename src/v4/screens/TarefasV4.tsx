'use client'
// "Tarefas" da v4: as entregas que a pessoa faz como funcionário de uma ou mais lojas (aparece só para quem tem tarefa),
// e o "Entregador na loja": o código de retirada que a equipe informa ao entregador que chegou.
import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, KeyRound, MapPin, Store } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useTheme } from '@/app/contexts/theme'
import { paymentMethodLabel } from '@/lib/payment'
import { Esqueleto } from '../Esqueleto'

const GRADIENTE = 'linear-gradient(135deg, #f97316, #dc2626)'

interface Parada {
    assignmentId: string
    sequence: number
    status: 'pending' | 'in_transit' | 'delivered'
    orderStatus: string
    address: string
    buyerName: string
    paymentMethod: string
    cashChangeFor: number | null
    totalAmount: number
    deliveryFee: number
    items: { productName: string; quantity: number }[]
}
interface Trabalho { employeeId: string; storeId: string; storeName: string; stops: Parada[] }
interface Codigo { store_id: string; store_name: string; driver_name: string | null; code: string; expires_at: string; rides: number; ready: number; locked: boolean }

const STATUS: Record<Parada['status'], { label: string; cor: string }> = {
    pending: { label: 'Pendente', cor: '#94a3b8' },
    in_transit: { label: 'A caminho', cor: '#f59e0b' },
    delivered: { label: 'Entregue', cor: '#22c55e' },
}

export default function TarefasV4() {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [trabalhos, setTrabalhos] = useState<Trabalho[] | null>(null)
    const [codigos, setCodigos] = useState<Codigo[]>([])
    const [atualizando, setAtualizando] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) { setTrabalhos([]); return }
        try {
            const res = await fetch('/api/employee/my-tasks', { headers: { Authorization: `Bearer ${session.access_token}` } })
            const json = await res.json()
            setTrabalhos(json.jobs || [])
        } catch {
            setTrabalhos([])
        }
        if (!document.hidden) {
            const { data, error } = await supabase.rpc('get_my_staff_pickup_codes')
            if (!error) setCodigos((data as Codigo[]) || [])
        }
    }, [])

    useEffect(() => {
        void carregar()
        const t = setInterval(() => { void carregar() }, 30000)
        return () => clearInterval(t)
    }, [carregar])

    const mudarStatus = async (p: Parada, proximo: 'in_transit' | 'delivered') => {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) return
        setAtualizando(p.assignmentId)
        try {
            const res = await fetch('/api/employee/my-tasks/status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
                body: JSON.stringify({ assignmentId: p.assignmentId, status: proximo }),
            })
            if (!res.ok) {
                const json = await res.json().catch(() => ({}))
                throw new Error(json.error || '')
            }
            await carregar()
        } catch (e: any) {
            toast.error(e?.message || 'Não foi possível atualizar. Tente de novo.')
        } finally { setAtualizando(null) }
    }

    if (trabalhos === null) return <Esqueleto className="h-40 w-full rounded-3xl" />
    const abertas = trabalhos.reduce((soma, t) => soma + t.stops.filter((s) => s.status !== 'delivered').length, 0)

    return (
        <div className="flex flex-col gap-3">
            {codigos.length > 0 && (
                <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                    <p className="text-[14px] font-black flex items-center gap-2" style={{ color: cor.texto }}><KeyRound size={16} color="#22c55e" /> Entregador na loja</p>
                    {codigos.map((c) => (
                        <div key={c.store_id + c.code} className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5" style={{ background: '#22c55e14', border: '1px solid #22c55e55' }}>
                            <div className="min-w-0">
                                <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{c.driver_name?.split(' ')[0] || 'Entregador'} · {c.store_name}</p>
                                <p className="text-[11px] font-bold" style={{ color: cor.sub }}>
                                    {c.ready} de {c.rides} pedido{c.rides > 1 ? 's' : ''} pronto{c.rides > 1 ? 's' : ''}{c.locked ? ' · código travado por erros' : ''} · confira e informe o código
                                </p>
                            </div>
                            <span className="text-[22px] font-black tracking-[0.2em] flex-shrink-0" style={{ color: '#16a34a' }}>{c.code}</span>
                        </div>
                    ))}
                </section>
            )}

            {trabalhos.length === 0 ? (
                <p className="text-sm text-center py-8" style={{ color: cor.sub }}>Você não tem tarefas de loja agora.</p>
            ) : (
                <section className="rounded-3xl p-4 flex flex-col gap-4" style={{ background: cor.cinza }}>
                    <div className="flex items-center justify-between">
                        <p className="text-[14px] font-black" style={{ color: cor.texto }}>Tarefas</p>
                        <span className="text-[12px] font-bold" style={{ color: cor.sub }}>{abertas} entrega{abertas === 1 ? '' : 's'} pra fazer</span>
                    </div>
                    {trabalhos.map((t) => (
                        <div key={t.employeeId} className="flex flex-col gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}><Store size={13} /> {t.storeName}</div>
                            {t.stops.length === 0 ? (
                                <p className="text-[12px]" style={{ color: cor.sub }}>Nenhuma entrega no momento.</p>
                            ) : t.stops.map((p) => {
                                const pagamento = paymentMethodLabel(p.paymentMethod)
                                const st = STATUS[p.status]
                                const ocupado = atualizando === p.assignmentId
                                const prontoParaRetirar = p.orderStatus === 'ready' || p.status !== 'pending'
                                const troco = p.cashChangeFor != null ? p.cashChangeFor - Number(p.totalAmount || 0) : null
                                return (
                                    <div key={p.assignmentId} className="rounded-2xl p-3" style={{ background: cor.borda }}>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <span className="flex items-center gap-2">
                                                <span className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black text-white" style={{ background: '#f97316' }}>{p.sequence}</span>
                                                <span className="text-[12px] font-bold" style={{ color: cor.texto }}>{p.buyerName}</span>
                                            </span>
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold" style={{ background: `${st.cor}20`, color: st.cor }}>{st.label}</span>
                                        </div>
                                        <div className="flex items-start gap-1.5 text-[11px] mb-1.5" style={{ color: cor.texto }}>
                                            <MapPin size={12} className="flex-shrink-0 mt-0.5" style={{ color: '#f97316' }} /><span>{p.address}</span>
                                        </div>
                                        {p.items.length > 0 && (
                                            <ul className="text-[10px] list-disc list-inside mb-1.5" style={{ color: cor.sub }}>
                                                {p.items.map((i, k) => <li key={k}>{i.quantity}x {i.productName}</li>)}
                                            </ul>
                                        )}
                                        <div className="text-[10px] mb-2" style={{ color: cor.sub }}>
                                            {pagamento.text} · Total R$ {Number(p.totalAmount || 0).toFixed(2)}{p.deliveryFee > 0 && ` · Frete R$ ${Number(p.deliveryFee).toFixed(2)}`}
                                        </div>
                                        {pagamento.warning && (
                                            <div className="text-[10px] font-bold mb-2" style={{ color: '#ef4444' }}>
                                                {pagamento.warning}{troco != null && troco > 0 && ` · Levar R$ ${troco.toFixed(2)} de troco`}
                                            </div>
                                        )}
                                        {p.status !== 'delivered' && (
                                            <div className="flex gap-2">
                                                {p.status === 'pending' && !prontoParaRetirar && (
                                                    <div className="flex-1 py-2 rounded-full text-[10px] font-bold text-center opacity-70" style={{ background: cor.cinza, color: cor.sub }}>Aguardando a loja preparar</div>
                                                )}
                                                {p.status === 'pending' && prontoParaRetirar && (
                                                    <button onClick={() => mudarStatus(p, 'in_transit')} disabled={ocupado} className="flex-1 py-2 rounded-full text-[11px] font-bold disabled:opacity-50" style={{ background: cor.cinza, color: cor.texto }}>
                                                        {ocupado ? '…' : 'Peguei o pedido'}
                                                    </button>
                                                )}
                                                {prontoParaRetirar && (
                                                    <button onClick={() => mudarStatus(p, 'delivered')} disabled={ocupado} className="flex-1 py-2 rounded-full text-[11px] font-bold text-white disabled:opacity-50 flex items-center justify-center gap-1" style={{ background: GRADIENTE }}>
                                                        {ocupado ? '…' : <><CheckCircle2 size={12} /> Entreguei</>}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    ))}
                </section>
            )}
        </div>
    )
}
