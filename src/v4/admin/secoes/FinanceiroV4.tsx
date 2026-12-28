'use client'
// Financeiro (Administrador, v4): gastos com serviços pagos x receita. Tudo em cards na vertical, sem abas.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, reais } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Vazio, Campo, Entrada } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { AlertTriangle, Pencil, Plus, Trash2, ExternalLink } from 'lucide-react'
import AsaasV4 from './FinanceiroAsaasV4'
import UsoServicosV4 from './FinanceiroUsoV4'

export interface Gasto {
    id: string
    service_name: string
    category: string | null
    plan_name: string | null
    monthly_cost: number
    billing_cycle: 'monthly' | 'yearly' | 'usage' | 'one_time'
    currency: string
    next_due_date: string | null
    billing_url: string | null
    notes: string | null
    is_active: boolean
}

export const CICLO: Record<Gasto['billing_cycle'], string> = { monthly: 'Mensal', yearly: 'Anual', usage: 'Por uso (variável)', one_time: 'Pagamento único' }
export function mensalNormalizado(g: Gasto): number {
    if (g.billing_cycle === 'yearly') return Number(g.monthly_cost) / 12
    if (g.billing_cycle === 'usage' || g.billing_cycle === 'one_time') return 0
    return Number(g.monthly_cost)
}
export function diasAte(data: string | null): number | null {
    if (!data) return null
    const diff = new Date(data + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()
    return Math.round(diff / 86400000)
}
const SERVICOS_COM_ABA = ['Supabase', 'Asaas', 'Mapbox', 'Firebase']

export default function FinanceiroV4() {
    const cor = useCorAdmin()
    const [gastos, setGastos] = useState<Gasto[] | null>(null)
    const [asaas, setAsaas] = useState<{ receivedGrossTotal: number; commissionTransfersTotal: number; unexplainedTotal: number; platformProfitTotal: number } | null>(null)
    const [editando, setEditando] = useState<Gasto | 'novo' | null>(null)
    const [remover, setRemover] = useState<Gasto | null>(null)
    const [removendo, setRemovendo] = useState(false)

    const carregar = useCallback(async () => {
        try {
            const [g, a] = await Promise.all([
                callAdminApi<{ expenses: Gasto[] }>('/api/admin/expenses/list'),
                callAdminApi<typeof asaas>('/api/admin/expenses/asaas-overview'),
            ])
            setGastos(g.expenses)
            setAsaas(a)
        } catch (e: any) { toast.error(e?.message || 'Erro ao carregar gastos') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const apagar = async () => {
        if (!remover) return
        setRemovendo(true)
        try {
            await callAdminApi('/api/admin/expenses/delete', { id: remover.id })
            toast.success('Removido!')
            setRemover(null)
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Erro ao remover') }
        setRemovendo(false)
    }

    if (!gastos || !asaas) return <Esqueleto className="h-60 w-full rounded-3xl" />

    const ativos = gastos.filter((g) => g.is_active)
    const fixoMensal = ativos.reduce((s, g) => s + mensalNormalizado(g), 0)
    const usoVariavel = ativos.filter((g) => g.billing_cycle === 'usage').length
    const lucro = asaas.platformProfitTotal || 0
    const saldo = lucro - fixoMensal
    const vencendo = ativos.map((g) => ({ g, d: diasAte(g.next_due_date) })).filter((x): x is { g: Gasto; d: number } => x.d !== null && x.d <= 7).sort((a, b) => a.d - b.d)
    const outros = gastos.filter((g) => !SERVICOS_COM_ABA.includes(g.service_name))

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Entrou x saiu (Asaas) — últimas 20 cobranças">Resumo do mês</Titulo>
                <div className="flex flex-wrap gap-1.5">
                    <span className="text-[11px] font-bold px-3 py-1.5 rounded-full" style={{ background: cor.borda, color: cor.sub }}>Recebido (bruto): {reais(asaas.receivedGrossTotal)}</span>
                    <span className="text-[11px] font-bold px-3 py-1.5 rounded-full" style={{ background: '#ef444420', color: cor.vermelho }}>Repasse de comissão: -{reais(asaas.commissionTransfersTotal)}</span>
                    <span className="text-[11px] font-bold px-3 py-1.5 rounded-full" style={{ background: cor.borda, color: cor.sub }}>Custo Asaas: -{reais(asaas.unexplainedTotal)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-2xl p-3" style={{ background: cor.borda }}>
                        <p className="text-[11px] font-bold" style={{ color: cor.sub }}>Lucro da plataforma</p>
                        <p className="text-[17px] font-black" style={{ color: cor.verde }}>{reais(lucro)}</p>
                        <p className="text-[10px]" style={{ color: cor.sub }}>já sacado pelo dono</p>
                    </div>
                    <div className="rounded-2xl p-3" style={{ background: cor.borda }}>
                        <p className="text-[11px] font-bold" style={{ color: cor.sub }}>Gasto fixo/mês</p>
                        <p className="text-[17px] font-black" style={{ color: cor.texto }}>{reais(fixoMensal)}</p>
                        {usoVariavel > 0 && <p className="text-[10px]" style={{ color: cor.sub }}>+{usoVariavel} de uso variável</p>}
                    </div>
                    <div className="rounded-2xl p-3 col-span-2" style={{ background: saldo >= 0 ? '#22c55e14' : '#ef444414' }}>
                        <p className="text-[11px] font-bold" style={{ color: cor.sub }}>Saldo estimado</p>
                        <p className="text-[17px] font-black" style={{ color: saldo >= 0 ? cor.verde : cor.vermelho }}>{saldo >= 0 ? '+' : ''}{reais(saldo)}</p>
                        <p className="text-[10px]" style={{ color: cor.sub }}>lucro da plataforma − gasto fixo</p>
                    </div>
                </div>
                {vencendo.length > 0 && (
                    <div className="rounded-2xl p-3 flex flex-col gap-1" style={{ background: '#f9731616' }}>
                        <p className="text-[12px] font-black flex items-center gap-1.5" style={{ color: '#f97316' }}><AlertTriangle size={13} /> Vencendo em breve</p>
                        {vencendo.map(({ g, d }) => (
                            <p key={g.id} className="text-[11.5px]" style={{ color: cor.texto }}><strong>{g.service_name}</strong> — {d < 0 ? `venceu há ${Math.abs(d)} dia${Math.abs(d) !== 1 ? 's' : ''}` : d === 0 ? 'vence hoje' : `vence em ${d} dia${d !== 1 ? 's' : ''}`}</p>
                        ))}
                    </div>
                )}
            </Cartao>

            <AsaasV4 />
            <UsoServicosV4 />

            <Cartao>
                <div className="flex items-center justify-between gap-2">
                    <Titulo sub="Serviços sem painel próprio (Supabase, Asaas, Mapbox e Firebase têm card dedicado acima)">Outros serviços ({outros.length})</Titulo>
                    <Botao onClick={() => setEditando('novo')}><span className="flex items-center gap-1"><Plus size={13} /> Adicionar</span></Botao>
                </div>
                {editando && <FormularioGasto inicial={editando === 'novo' ? null : editando} onFechar={() => setEditando(null)} onSalvo={async () => { setEditando(null); await carregar() }} />}
                {outros.length === 0 ? <Vazio texto="Nenhum outro serviço cadastrado ainda." /> : outros.map((g) => {
                    const d = diasAte(g.next_due_date)
                    return (
                        <div key={g.id} className="flex items-center justify-between gap-3 rounded-2xl p-3" style={{ background: cor.borda }}>
                            <div className="min-w-0">
                                <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{g.service_name}{g.plan_name ? <span className="font-normal text-[11px]" style={{ color: cor.sub }}> ({g.plan_name})</span> : null}{!g.is_active && <span className="ml-1.5 text-[9px] font-black uppercase">· inativo</span>}</p>
                                <p className="text-[11px]" style={{ color: cor.sub }}>
                                    {g.category || 'Sem categoria'} · {CICLO[g.billing_cycle]}
                                    {g.billing_cycle !== 'usage' && g.billing_cycle !== 'one_time' && ` · ${reais(g.monthly_cost)}`}
                                    {g.next_due_date && <> · vence {new Date(g.next_due_date + 'T00:00:00').toLocaleDateString('pt-BR')}{d !== null && d <= 7 && <span style={{ color: '#f97316', fontWeight: 700 }}> ({d < 0 ? 'atrasado' : d === 0 ? 'hoje' : `${d}d`})</span>}</>}
                                </p>
                                {g.notes && <p className="text-[10.5px] mt-0.5" style={{ color: cor.sub }}>{g.notes}</p>}
                            </div>
                            <div className="flex gap-1.5 flex-shrink-0">
                                {g.billing_url && <a href={g.billing_url} target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: cor.cinza, color: cor.sub }}><ExternalLink size={13} /></a>}
                                <button onClick={() => setEditando(g)} className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: cor.cinza, color: cor.texto }}><Pencil size={13} /></button>
                                <button onClick={() => setRemover(g)} className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: '#ef444420', color: cor.vermelho }}><Trash2 size={13} /></button>
                            </div>
                        </div>
                    )
                })}
            </Cartao>

            {remover && (
                <div className="fixed inset-0 z-[96] flex items-center justify-center p-5" style={{ background: 'rgba(0,0,0,0.55)' }} onClick={() => setRemover(null)}>
                    <div className="w-full max-w-xs rounded-3xl p-5 flex flex-col gap-3" style={{ background: cor.fundo, color: cor.texto }} onClick={(e) => e.stopPropagation()}>
                        <p className="text-[15px] font-black">Remover serviço</p>
                        <p className="text-[13px]" style={{ color: cor.sub }}>Tem certeza que deseja remover <strong style={{ color: cor.texto }}>{remover.service_name}</strong>?</p>
                        <div className="flex gap-2">
                            <Botao variante="suave" onClick={() => setRemover(null)}>Cancelar</Botao>
                            <Botao variante="perigo" onClick={apagar} disabled={removendo}>{removendo ? 'Removendo…' : 'Remover'}</Botao>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

function FormularioGasto({ inicial, onFechar, onSalvo }: { inicial: Gasto | null; onFechar: () => void; onSalvo: () => void | Promise<void> }) {
    const cor = useCorAdmin()
    const [nome, setNome] = useState(inicial?.service_name || '')
    const [categoria, setCategoria] = useState(inicial?.category || '')
    const [plano, setPlano] = useState(inicial?.plan_name || '')
    const [custo, setCusto] = useState(inicial ? String(inicial.monthly_cost) : '')
    const [ciclo, setCiclo] = useState<Gasto['billing_cycle']>(inicial?.billing_cycle || 'monthly')
    const [vence, setVence] = useState(inicial?.next_due_date || '')
    const [link, setLink] = useState(inicial?.billing_url || '')
    const [notas, setNotas] = useState(inicial?.notes || '')
    const [ativo, setAtivo] = useState(inicial ? inicial.is_active : true)
    const [salvando, setSalvando] = useState(false)

    const salvar = async () => {
        if (!nome.trim()) { toast.error('Nome do serviço é obrigatório'); return }
        setSalvando(true)
        try {
            await callAdminApi('/api/admin/expenses/save', { id: inicial?.id, serviceName: nome, category: categoria, planName: plano, monthlyCost: Number(custo.replace(',', '.')) || 0, billingCycle: ciclo, nextDueDate: vence || null, billingUrl: link, notes: notas, isActive: ativo })
            toast.success(inicial ? 'Serviço atualizado!' : 'Serviço adicionado!')
            await onSalvo()
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar') }
        setSalvando(false)
    }

    return (
        <div className="flex flex-col gap-3 rounded-2xl p-3" style={{ background: cor.fundo }}>
            <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{inicial ? 'Editar serviço' : 'Novo serviço'}</p>
            <Campo rotulo="Nome"><Entrada value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Supabase" /></Campo>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Categoria"><Entrada value={categoria} onChange={(e) => setCategoria(e.target.value)} /></Campo>
                <Campo rotulo="Plano"><Entrada value={plano} onChange={(e) => setPlano(e.target.value)} /></Campo>
                <Campo rotulo="Custo (R$)"><Entrada inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} /></Campo>
                <Campo rotulo="Cobrança">
                    <select value={ciclo} onChange={(e) => setCiclo(e.target.value as Gasto['billing_cycle'])} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                        {(Object.keys(CICLO) as Gasto['billing_cycle'][]).map((k) => <option key={k} value={k}>{CICLO[k]}</option>)}
                    </select>
                </Campo>
            </div>
            <Campo rotulo="Próximo vencimento"><Entrada type="date" value={vence} onChange={(e) => setVence(e.target.value)} /></Campo>
            <Campo rotulo="Link da cobrança (opcional)"><Entrada value={link} onChange={(e) => setLink(e.target.value)} /></Campo>
            <Campo rotulo="Notas"><textarea value={notas} onChange={(e) => setNotas(e.target.value)} rows={2} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none resize-none" style={{ background: cor.borda, color: cor.texto }} /></Campo>
            <label className="flex items-center gap-2 text-[12px] font-bold" style={{ color: cor.texto }}><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Ativo (conta pro total de gastos)</label>
            <div className="flex gap-2">
                <Botao variante="suave" onClick={onFechar}>Cancelar</Botao>
                <Botao onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</Botao>
            </div>
        </div>
    )
}

