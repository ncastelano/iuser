'use client'
// Pagamentos (Administrador, v4): assinaturas ativas, receita paga de verdade e o histórico de cada assinatura.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'

type Status = 'active' | 'pending' | 'past_due' | 'canceled'
type Origem = 'asaas' | 'admin_grant' | 'code' | 'leader_grant' | 'free_trial'
interface Assinatura {
    id: string
    status: Status
    source: Origem
    created_at: string
    postpaidDebt: number
    plans: { name: string | null; code: string | null; price: number } | { name: string | null; code: string | null; price: number }[] | null
    profiles: { name: string | null; profileSlug: string | null } | { name: string | null; profileSlug: string | null }[] | null
}
interface Resumo {
    subscriptions: Assinatura[]
    paid: { onceCount: number; multipleCount: number; activeCount: number; totalRevenue: number }
    activeSubscriptions: { count: number }
}

const STATUS: Record<Status, { rotulo: string; cor: string }> = {
    active: { rotulo: 'Ativa', cor: '#22c55e' },
    pending: { rotulo: 'Pendente', cor: '#a3a3a3' },
    past_due: { rotulo: 'Atrasada', cor: '#f59e0b' },
    canceled: { rotulo: 'Cancelada', cor: '#ef4444' },
}
const ORIGEM: Record<Origem, string> = {
    asaas: 'Pago via Asaas',
    admin_grant: 'Concedido pelo admin',
    code: 'Código promocional',
    leader_grant: 'Concedido por liderança',
    free_trial: 'Brinde (teste grátis)',
}

export default function PagamentosV4() {
    const cor = useCorAdmin()
    const [resumo, setResumo] = useState<Resumo | null>(null)

    const carregar = useCallback(async () => {
        try { setResumo(await callAdminApi<Resumo>('/api/admin/subscriptions/list')) }
        catch (e: any) { toast.error(e?.message || 'Erro ao carregar assinaturas') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    if (!resumo) return <Esqueleto className="h-60 w-full rounded-3xl" />

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="De qualquer origem — pago ou concedido">Assinaturas ativas</Titulo>
                <p className="text-[26px] font-black" style={{ color: cor.texto }}>{resumo.activeSubscriptions.count}</p>
            </Cartao>
            <Cartao>
                <Titulo sub={`${resumo.paid.activeCount} ativa${resumo.paid.activeCount !== 1 ? 's' : ''} via Asaas · ${resumo.paid.onceCount} pagou 1x · ${resumo.paid.multipleCount} pagou 2x ou mais`}>Pago de verdade</Titulo>
                <p className="text-[26px] font-black" style={{ color: cor.verde }}>R$ {resumo.paid.totalRevenue.toFixed(2)}</p>
            </Cartao>

            <p className="text-[11px] font-black uppercase tracking-wider px-1" style={{ color: cor.sub }}>Todas as assinaturas ({resumo.subscriptions.length})</p>
            {resumo.subscriptions.length === 0 ? <Cartao><Vazio texto="Nenhuma assinatura ainda." /></Cartao> : resumo.subscriptions.map((s) => {
                const plano = Array.isArray(s.plans) ? s.plans[0] : s.plans
                const perfil = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles
                const st = STATUS[s.status]
                return (
                    <Cartao key={s.id}>
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{perfil?.name || (perfil?.profileSlug ? `@${perfil.profileSlug}` : 'Usuário')} · {plano?.name || plano?.code}</p>
                                <p className="text-[11px]" style={{ color: cor.sub }}>R$ {plano ? Number(plano.price).toFixed(2) : '—'} · {ORIGEM[s.source]} · {new Date(s.created_at).toLocaleDateString('pt-BR')}</p>
                                {s.postpaidDebt > 0 && <p className="text-[10.5px] font-bold mt-0.5" style={{ color: '#f97316' }}>Deve R$ {s.postpaidDebt.toFixed(2)} no pós-pago</p>}
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full flex-shrink-0" style={{ background: `${st.cor}20`, color: st.cor }}>{st.rotulo}</span>
                        </div>
                    </Cartao>
                )
            })}
        </div>
    )
}
