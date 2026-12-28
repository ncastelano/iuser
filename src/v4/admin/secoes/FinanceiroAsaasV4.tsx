'use client'
// Asaas (Financeiro, v4): de onde vem e para onde vai cada real — conta Asaas, aplicação, carteira e pós-pago em aberto.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, reais } from '../paletaAdmin'
import { Cartao, Titulo, Vazio, Entrada } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { RefreshCw, ArrowDownCircle, ArrowUpCircle, AlertTriangle } from 'lucide-react'

interface Pessoa { name: string; avatarUrl: string | null; profileSlug: string | null; linked: boolean; date: string; value: number; netValue: number; fee: number }
interface Atividade { kind: 'payment' | 'transfer'; status: string; date: string; value: number; netValue: number; personName: string | null; detail: string | null; linked: boolean; asaasId: string | null }
interface Visao {
    mrr: number; active_subscriptions: number; past_due_subscriptions: number; canceled_subscriptions: number
    subscription_revenue_total: number; subscription_revenue_this_month: number
    postpaid_collected_total: number; postpaid_collected_this_month: number
    wallet_liability_total: number; wallet_positive_users: number; pending_withdrawals_total: number; pending_withdrawals_count: number
    postpaid_debt_outstanding_total: number; postpaid_debt_users_count: number; postpaid_debt_blocked_count: number
    asaasBalance: number | null; asaasBalanceError: string | null; isSandbox: boolean
    receivedGrossTotal: number; receivedNetTotal: number; asaasFeesTotal: number; pendingPaymentsTotal: number; overduePaymentsTotal: number
    commissionTransfersTotal: number; unexplainedTotal: number; platformProfitTotal: number
    payers: Pessoa[]; commissionWithdrawers: Pessoa[]; otherWithdrawers: Pessoa[]
    asaasActivityError: string | null; activity: Atividade[]
}

const STATUS: Record<string, { rotulo: string; cor: string }> = {
    RECEIVED: { rotulo: 'recebido', cor: '#22c55e' }, CONFIRMED: { rotulo: 'confirmado', cor: '#22c55e' }, DONE: { rotulo: 'concluído', cor: '#22c55e' },
    PENDING: { rotulo: 'pendente', cor: '#94a3b8' }, OVERDUE: { rotulo: 'vencido', cor: '#ef4444' }, REFUNDED: { rotulo: 'estornado', cor: '#ef4444' }, FAILED: { rotulo: 'falhou', cor: '#ef4444' },
}
const dataHora = (s: string) => {
    const tem = s.includes(':')
    const d = new Date(tem ? s.replace(' ', 'T') : `${s}T00:00:00`)
    return tem ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('pt-BR')
}

function Lista({ itens }: { itens: Pessoa[] }) {
    const cor = useCorAdmin()
    const [busca, setBusca] = useState('')
    const filtrados = useMemo(() => (busca.trim() ? itens.filter((p) => p.name.toLowerCase().includes(busca.trim().toLowerCase())) : itens), [itens, busca])
    return (
        <div className="flex flex-col gap-2">
            <Entrada value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={`Buscar entre ${itens.length} pessoa(s)…`} />
            <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto">
                {filtrados.length === 0 ? <Vazio texto="Nada encontrado." /> : filtrados.map((p, i) => {
                    const corpo = (
                        <>
                            {p.avatarUrl ? <img src={p.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" /> : <span className="w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-black flex-shrink-0" style={{ background: cor.borda, color: cor.sub }}>{p.name.charAt(0).toUpperCase()}</span>}
                            <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-black truncate" style={{ color: p.profileSlug ? '#f97316' : cor.texto }}>{p.name}</span>
                                <span className="block text-[10.5px]" style={{ color: cor.sub }}>{dataHora(p.date)}</span>
                            </span>
                            <span className="text-right flex-shrink-0">
                                <span className="block text-[13px] font-black" style={{ color: cor.texto }}>{reais(p.netValue)}</span>
                                <span className="block text-[10px]" style={{ color: cor.sub }}>bruto {reais(p.value)}{p.fee > 0.001 ? ` · taxa -${reais(p.fee)}` : ''}</span>
                            </span>
                        </>
                    )
                    const estilo = { background: cor.borda }
                    return p.profileSlug
                        ? <a key={i} href={`/${p.profileSlug}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 px-3 py-2 rounded-2xl" style={estilo}>{corpo}</a>
                        : <div key={i} className="flex items-center gap-2.5 px-3 py-2 rounded-2xl" style={estilo}>{corpo}</div>
                })}
            </div>
        </div>
    )
}

function Pilula({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
    const c = useCorAdmin()
    return <span className="text-[11px] font-bold px-3 py-1.5 rounded-full" style={{ background: cor ? `${cor}20` : c.borda, color: cor || c.sub }}>{rotulo}: {valor}</span>
}

export default function FinanceiroAsaasV4() {
    const cor = useCorAdmin()
    const [visao, setVisao] = useState<Visao | null>(null)
    const [carregando, setCarregando] = useState(false)

    const carregar = useCallback(async () => {
        setCarregando(true)
        try { setVisao(await callAdminApi<Visao>('/api/admin/expenses/asaas-overview')) }
        catch (e: any) { toast.error(e?.message || 'Erro ao carregar o Asaas') }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    if (!visao) return <Esqueleto className="h-60 w-full rounded-3xl" />

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Asaas — mapeamento financeiro</p>
                <button onClick={carregar} disabled={carregando} aria-label="Atualizar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.cinza, color: cor.texto }}><RefreshCw size={14} className={carregando ? 'animate-spin' : ''} /></button>
            </div>
            {visao.isSandbox && <Cartao><p className="text-[12px]" style={{ color: cor.texto }}><strong>Ambiente sandbox</strong> — os valores do nosso banco são reais, mas nenhum PIX de verdade circula na Asaas ainda.</p></Cartao>}

            <Cartao>
                <Titulo sub="Saldo que a Asaas informa agora">Saldo na conta Asaas</Titulo>
                {visao.asaasBalance !== null ? <p className="text-[24px] font-black" style={{ color: cor.texto }}>{reais(visao.asaasBalance)}</p> : <p className="text-[12px]" style={{ color: cor.sub }}>{visao.asaasBalanceError || 'Não configurado'}</p>}
                <div className="flex flex-wrap gap-1.5">
                    <Pilula rotulo="Bruto recebido" valor={reais(visao.receivedGrossTotal)} />
                    <Pilula rotulo="Taxa Asaas" valor={`-${reais(visao.asaasFeesTotal)}`} cor="#ef4444" />
                    <Pilula rotulo="Líquido" valor={reais(visao.receivedNetTotal)} cor="#22c55e" />
                    {visao.pendingPaymentsTotal > 0 && <Pilula rotulo="Pendente" valor={reais(visao.pendingPaymentsTotal)} />}
                    {visao.overduePaymentsTotal > 0 && <Pilula rotulo="Vencido" valor={reais(visao.overduePaymentsTotal)} cor="#ef4444" />}
                </div>
            </Cartao>

            {visao.payers.length > 0 && <Cartao><Titulo>Quem pagou ({visao.payers.length})</Titulo><Lista itens={visao.payers} /></Cartao>}

            {visao.receivedNetTotal > 0 && (
                <Cartao>
                    <Titulo sub="Já sacado pelo dono — fora do fluxo de comissão">Lucro da plataforma</Titulo>
                    <p className="text-[24px] font-black" style={{ color: cor.verde }}>{reais(visao.platformProfitTotal)}</p>
                    <div className="flex flex-wrap gap-1.5">
                        <Pilula rotulo="Líquido recebido" valor={reais(visao.receivedNetTotal)} />
                        <Pilula rotulo="Comissão repassada" valor={`-${reais(visao.commissionTransfersTotal)}`} cor="#ef4444" />
                        <Pilula rotulo="Outro custo Asaas" valor={`-${reais(visao.unexplainedTotal)}`} cor="#94a3b8" />
                    </div>
                    <p className="text-[10.5px]" style={{ color: cor.sub }}>Lucro = líquido − comissão − outro custo. A comissão nunca foi dinheiro da iUser (repasse para quem indicou).</p>
                </Cartao>
            )}

            {visao.commissionWithdrawers.length > 0 && <Cartao><Titulo sub="Repasse de comissão">Quem recebeu comissão ({visao.commissionWithdrawers.length})</Titulo><Lista itens={visao.commissionWithdrawers} /></Cartao>}
            {visao.otherWithdrawers.length > 0 && <Cartao><Titulo sub="Ex.: o dono da conta sacando para si, fora do fluxo de comissão">Outras retiradas ({visao.otherWithdrawers.length})</Titulo><Lista itens={visao.otherWithdrawers} /></Cartao>}

            <Cartao>
                <Titulo sub="Na aplicação (banco)">Assinaturas e pós-pago</Titulo>
                <p className="text-[24px] font-black" style={{ color: cor.texto }}>{reais(visao.mrr)} <span className="text-[12px] font-bold" style={{ color: cor.sub }}>MRR</span></p>
                <p className="text-[11px]" style={{ color: cor.sub }}>{visao.active_subscriptions} ativa{visao.active_subscriptions !== 1 ? 's' : ''} · {visao.past_due_subscriptions} atrasada{visao.past_due_subscriptions !== 1 ? 's' : ''} · {visao.canceled_subscriptions} cancelada{visao.canceled_subscriptions !== 1 ? 's' : ''}</p>
                <div className="flex flex-wrap gap-1.5">
                    <Pilula rotulo="Assinatura (total)" valor={reais(visao.subscription_revenue_total)} />
                    <Pilula rotulo="Assinatura (mês)" valor={reais(visao.subscription_revenue_this_month)} cor="#22c55e" />
                    <Pilula rotulo="Pós-pago (total)" valor={reais(visao.postpaid_collected_total)} />
                    <Pilula rotulo="Pós-pago (mês)" valor={reais(visao.postpaid_collected_this_month)} cor="#22c55e" />
                </div>
            </Cartao>

            <Cartao>
                <Titulo sub="Carteira das pessoas — o que devemos">Carteira</Titulo>
                <p className="text-[24px] font-black" style={{ color: visao.wallet_liability_total > 0 ? cor.vermelho : cor.texto }}>{reais(visao.wallet_liability_total)}</p>
                <p className="text-[11px]" style={{ color: cor.sub }}>{visao.wallet_positive_users} pessoa{visao.wallet_positive_users !== 1 ? 's' : ''} com saldo para sacar</p>
                {visao.pending_withdrawals_count > 0 && <Pilula rotulo="Saques pendentes" valor={`${reais(visao.pending_withdrawals_total)} · ${visao.pending_withdrawals_count} pedido(s)`} cor="#f97316" />}
            </Cartao>

            <Cartao>
                <Titulo sub="Pós-pago em aberto">O que nos devem</Titulo>
                <p className="text-[24px] font-black" style={{ color: cor.verde }}>{reais(visao.postpaid_debt_outstanding_total)}</p>
                <p className="text-[11px]" style={{ color: cor.sub }}>{visao.postpaid_debt_users_count} pessoa{visao.postpaid_debt_users_count !== 1 ? 's' : ''} devendo</p>
                {visao.postpaid_debt_blocked_count > 0 && <p className="flex items-center gap-1.5 text-[11.5px] font-bold" style={{ color: cor.vermelho }}><AlertTriangle size={13} /> {visao.postpaid_debt_blocked_count} pessoa{visao.postpaid_debt_blocked_count !== 1 ? 's' : ''} bloqueada{visao.postpaid_debt_blocked_count !== 1 ? 's' : ''} pela dívida</p>}
            </Cartao>

            <Cartao>
                <Titulo sub="Direto da Asaas — inclui cobrança criada no painel deles. “Fora do app” não bate com nada registrado aqui.">Atividade recente na Asaas ({visao.activity.length})</Titulo>
                {visao.asaasActivityError && <p className="text-[12px]" style={{ color: cor.vermelho }}>{visao.asaasActivityError}</p>}
                {visao.activity.length === 0 ? <Vazio texto="Nenhuma atividade ainda." /> : visao.activity.map((a, i) => {
                    const saida = a.kind === 'transfer'
                    const Icone = saida ? ArrowUpCircle : ArrowDownCircle
                    const st = STATUS[a.status] || { rotulo: a.status.toLowerCase(), cor: cor.sub }
                    const recebido = a.status === 'RECEIVED' || a.status === 'CONFIRMED' || a.status === 'DONE'
                    return (
                        <div key={`${a.kind}-${a.asaasId}-${i}`} className="flex items-center justify-between gap-3 rounded-2xl p-3" style={{ background: cor.borda }}>
                            <div className="flex items-center gap-3 min-w-0">
                                <Icone size={20} style={{ color: st.cor, flexShrink: 0 }} />
                                <div className="min-w-0">
                                    <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{saida ? 'Transferência' : 'Cobrança'}{a.personName && ` · ${a.personName}`}</p>
                                    <p className="text-[10.5px] truncate" style={{ color: cor.sub }}>{new Date(a.date + 'T00:00:00').toLocaleDateString('pt-BR')}{a.detail && ` · ${a.detail}`}</p>
                                    <div className="flex items-center gap-1.5 mt-1">
                                        <span className="text-[9.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full" style={{ background: `${st.cor}20`, color: st.cor }}>{st.rotulo}</span>
                                        {!a.linked && <span className="text-[9.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full" style={{ background: cor.cinza, color: cor.sub }}>fora do app</span>}
                                    </div>
                                </div>
                            </div>
                            <div className="text-right flex-shrink-0">
                                <p className="text-[13px] font-black" style={{ color: saida ? cor.vermelho : recebido ? cor.verde : cor.sub }}>{saida ? '-' : '+'}{reais(a.value)}</p>
                                {!saida && a.value !== a.netValue && <p className="text-[10px]" style={{ color: cor.sub }}>líquido {reais(a.netValue)}</p>}
                            </div>
                        </div>
                    )
                })}
            </Cartao>
        </div>
    )
}
