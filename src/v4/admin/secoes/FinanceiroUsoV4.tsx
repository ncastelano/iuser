'use client'
// Uso dos serviços pagos (Financeiro, v4): Supabase (banco, cotas e requisições), Mapbox (rotas) e Firebase (notificações).
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, reais } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Vazio, Campo, Entrada } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import type { Gasto } from './FinanceiroV4'
import { ExternalLink, Pencil, AlertTriangle } from 'lucide-react'

const PROJETO_SUPABASE = 'mqtwehsmkuknkrtrqbnf'
const URL_USO_SUPABASE = `https://supabase.com/dashboard/project/${PROJETO_SUPABASE}/settings/billing/usage`
// Métricas que o servidor preenche sozinho a cada carregamento; só a cota (incluído) é editável à mão.
const SINCRONIZADAS = new Set(['Banco de dados', 'Armazenamento (Storage)', 'Usuários ativos por mês (MAU)', 'Largura de banda (Egress)', 'Mensagens Realtime'])

interface Metrica { id: string; metric_name: string; used_value: number; included_value: number; unit: string; overage_price_per_unit: number; notes: string | null; updated_at: string }
interface BancoStats { database_size_pretty: string; database_size_bytes: number; top_tables: { table_name: string; size_pretty: string; approx_rows: number }[]; expense: Gasto | null }
interface Pedidos { configured: boolean; windowHours?: number; auth?: number; realtime?: number; rest?: number; storage?: number }
interface Telemetria { days: { day: string; egress_bytes: number; realtime_messages: number }[]; totalEgressBytes: number; totalRealtimeMessages: number }
interface MapboxStats { expense: Gasto | null; days: { day: string; directions: number; optimization: number }[]; totalDirections: number; totalOptimization: number }
interface FirebaseStats { expense: Gasto | null; configured: boolean; days: { day: string; sends: number }[]; totalSends: number }

function bytes(n: number): string {
    if (n <= 0) return '0 B'
    const u = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(n) / Math.log(1024))
    return `${(n / Math.pow(1024, i)).toFixed(1)} ${u[i]}`
}
const corPct = (usado: number, incluido: number, c: { verde: string; vermelho: string }) => {
    if (incluido <= 0) return '#94a3b8'
    const p = (usado / incluido) * 100
    return p >= 90 ? c.vermelho : p >= 70 ? '#f59e0b' : c.verde
}

function Barra({ usado, incluido, unidade }: { usado: number; incluido: number; unidade: string }) {
    const cor = useCorAdmin()
    const pct = incluido > 0 ? Math.min(100, (usado / incluido) * 100) : 0
    return (
        <div className="flex flex-col gap-1">
            <div className="flex justify-between text-[11px]" style={{ color: cor.sub }}><span>{usado.toLocaleString('pt-BR')} {unidade}</span><span>cota {incluido.toLocaleString('pt-BR')} {unidade}</span></div>
            <div className="h-2 rounded-full overflow-hidden" style={{ background: cor.borda }}><div style={{ width: `${pct}%`, background: corPct(usado, incluido, cor), height: '100%' }} /></div>
        </div>
    )
}

function Custo({ gasto, onSalvo }: { gasto: Gasto | null; onSalvo: () => void }) {
    const cor = useCorAdmin()
    const [editando, setEditando] = useState(false)
    if (!gasto) return <p className="text-[12px]" style={{ color: cor.sub }}>Custo não cadastrado.</p>
    if (editando) return <FormularioCusto gasto={gasto} onFechar={() => setEditando(false)} onSalvo={() => { setEditando(false); onSalvo() }} />
    return (
        <div className="flex items-center justify-between gap-3">
            <p className="text-[12px]" style={{ color: cor.sub }}>{gasto.notes || 'Custo mensal do serviço'} — <strong style={{ color: cor.texto }}>{gasto.billing_cycle === 'usage' ? 'variável (por uso)' : reais(gasto.monthly_cost)}</strong></p>
            <button onClick={() => setEditando(true)} aria-label="Editar custo" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.cinza, color: cor.texto }}><Pencil size={14} /></button>
        </div>
    )
}

function FormularioCusto({ gasto, onFechar, onSalvo }: { gasto: Gasto; onFechar: () => void; onSalvo: () => void }) {
    const cor = useCorAdmin()
    const [custo, setCusto] = useState(String(gasto.monthly_cost))
    const [ciclo, setCiclo] = useState<Gasto['billing_cycle']>(gasto.billing_cycle)
    const [vence, setVence] = useState(gasto.next_due_date || '')
    const [notas, setNotas] = useState(gasto.notes || '')
    const salvar = async () => {
        try {
            await callAdminApi('/api/admin/expenses/save', { id: gasto.id, serviceName: gasto.service_name, category: gasto.category || '', planName: gasto.plan_name || '', monthlyCost: Number(custo.replace(',', '.')) || 0, billingCycle: ciclo, nextDueDate: vence || null, billingUrl: gasto.billing_url || '', notes: notas, isActive: gasto.is_active })
            toast.success('Custo atualizado!')
            onSalvo()
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar') }
    }
    return (
        <div className="flex flex-col gap-2">
            <Campo rotulo="Custo (R$)"><Entrada inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} /></Campo>
            <Campo rotulo="Cobrança">
                <select value={ciclo} onChange={(e) => setCiclo(e.target.value as Gasto['billing_cycle'])} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                    <option value="monthly">Mensal</option><option value="yearly">Anual</option><option value="usage">Por uso (variável)</option><option value="one_time">Pagamento único</option>
                </select>
            </Campo>
            <Campo rotulo="Próximo vencimento"><Entrada type="date" value={vence} onChange={(e) => setVence(e.target.value)} /></Campo>
            <Campo rotulo="Notas"><Entrada value={notas} onChange={(e) => setNotas(e.target.value)} /></Campo>
            <div className="flex gap-2"><Botao variante="suave" onClick={onFechar}>Cancelar</Botao><Botao onClick={salvar}>Salvar</Botao></div>
        </div>
    )
}

function Pontos({ dias, campo, rotulo }: { dias: Record<string, number | string>[]; campo: string; rotulo: string }) {
    const cor = useCorAdmin()
    const max = Math.max(1, ...dias.map((d) => Number(d[campo]) || 0))
    return (
        <div className="flex flex-col gap-1.5">
            <p className="text-[11px] font-bold" style={{ color: cor.sub }}>{rotulo} — últimos dias</p>
            <div className="flex items-end gap-1 h-16">
                {dias.map((d, i) => <div key={i} title={`${d.day}: ${Number(d[campo]) || 0}`} className="flex-1 rounded-t" style={{ height: `${Math.max(4, ((Number(d[campo]) || 0) / max) * 100)}%`, background: Number(d[campo]) > 0 ? '#f97316' : cor.borda }} />)}
            </div>
        </div>
    )
}

function Supabase() {
    const cor = useCorAdmin()
    const [banco, setBanco] = useState<BancoStats | null>(null)
    const [pedidos, setPedidos] = useState<Pedidos | null>(null)
    const [tele, setTele] = useState<Telemetria | null>(null)
    const [metricas, setMetricas] = useState<Metrica[] | null>(null)
    const [editando, setEditando] = useState<string | null>(null)
    const [usado, setUsado] = useState(''); const [incluido, setIncluido] = useState(''); const [preco, setPreco] = useState('')

    const carregar = useCallback(async () => {
        const [b, p, t] = await Promise.allSettled([
            callAdminApi<BancoStats>('/api/admin/expenses/supabase-stats'),
            callAdminApi<Pedidos>('/api/admin/expenses/supabase-requests'),
            callAdminApi<Telemetria>('/api/admin/expenses/usage-telemetry'),
        ])
        if (b.status === 'fulfilled') setBanco(b.value); else toast.error('Erro ao carregar o banco')
        if (p.status === 'fulfilled') setPedidos(p.value)
        if (t.status === 'fulfilled') setTele(t.value)
        try { setMetricas((await callAdminApi<{ metrics: Metrica[] }>('/api/admin/expenses/supabase-metrics/list')).metrics) }
        catch { setMetricas([]) }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const salvarMetrica = async (id: string) => {
        try {
            await callAdminApi('/api/admin/expenses/supabase-metrics/save', { id, usedValue: Number(usado.replace(',', '.')) || 0, includedValue: Number(incluido.replace(',', '.')) || 0, overagePricePerUnit: Number(preco.replace(',', '.')) || 0 })
            toast.success('Atualizado!')
            setEditando(null)
            setMetricas((await callAdminApi<{ metrics: Metrica[] }>('/api/admin/expenses/supabase-metrics/list')).metrics)
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar') }
    }

    const excesso = (metricas || []).reduce((s, m) => s + Math.max(0, m.used_value - m.included_value) * m.overage_price_per_unit, 0)
    const emRisco = (metricas || []).filter((m) => m.included_value > 0 && (m.used_value / m.included_value) * 100 >= 80)

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Supabase — banco, cotas e requisições">Supabase</Titulo>
                <Custo gasto={banco?.expense || null} onSalvo={carregar} />
                <a href={URL_USO_SUPABASE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[11.5px] font-black" style={{ color: '#f97316' }}>Abrir o uso no painel do Supabase <ExternalLink size={12} /></a>
            </Cartao>

            <Cartao>
                <Titulo sub="Lido direto do Postgres">Banco de dados</Titulo>
                {banco ? (
                    <>
                        <p className="text-[22px] font-black" style={{ color: cor.texto }}>{banco.database_size_pretty}</p>
                        <div className="flex flex-col gap-1.5">
                            {banco.top_tables.map((t) => (
                                <div key={t.table_name} className="flex justify-between text-[11.5px] rounded-xl px-3 py-2" style={{ background: cor.borda }}>
                                    <span className="font-bold truncate" style={{ color: cor.texto }}>{t.table_name}</span>
                                    <span style={{ color: cor.sub }}>{t.size_pretty} · ~{t.approx_rows.toLocaleString('pt-BR')} linhas</span>
                                </div>
                            ))}
                        </div>
                    </>
                ) : <Esqueleto className="h-20 w-full rounded-2xl" />}
            </Cartao>

            <Cartao>
                <Titulo sub="Cota do plano. Banco, storage e MAU são sincronizados sozinhos; a cota é editada à mão.">Cotas e uso</Titulo>
                {metricas === null ? <Esqueleto className="h-32 w-full rounded-2xl" /> : metricas.length === 0 ? <Vazio texto="Nenhuma métrica cadastrada." /> : metricas.map((m) => (
                    <div key={m.id} className="flex flex-col gap-2 rounded-2xl p-3" style={{ background: cor.borda }}>
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-[13px] font-black" style={{ color: cor.texto }}>{m.metric_name}</p>
                            {SINCRONIZADAS.has(m.metric_name) && <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full" style={{ background: cor.cinza, color: cor.sub }}>automático</span>}
                        </div>
                        <Barra usado={m.used_value} incluido={m.included_value} unidade={m.unit} />
                        {m.overage_price_per_unit > 0 && <p className="text-[10.5px]" style={{ color: cor.sub }}>Excedente: {reais(m.overage_price_per_unit)} por {m.unit}</p>}
                        {editando === m.id ? (
                            <div className="flex flex-col gap-2">
                                {!SINCRONIZADAS.has(m.metric_name) && <Campo rotulo="Usado"><Entrada inputMode="decimal" value={usado} onChange={(e) => setUsado(e.target.value)} /></Campo>}
                                <Campo rotulo="Cota do plano"><Entrada inputMode="decimal" value={incluido} onChange={(e) => setIncluido(e.target.value)} /></Campo>
                                <Campo rotulo="Preço do excedente (R$)"><Entrada inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} /></Campo>
                                <div className="flex gap-2"><Botao variante="suave" onClick={() => setEditando(null)}>Cancelar</Botao><Botao onClick={() => salvarMetrica(m.id)}>Salvar</Botao></div>
                            </div>
                        ) : (
                            <button onClick={() => { setEditando(m.id); setUsado(String(m.used_value)); setIncluido(String(m.included_value)); setPreco(String(m.overage_price_per_unit)) }} className="self-start text-[11.5px] font-black" style={{ color: '#f97316' }}>Editar cota</button>
                        )}
                    </div>
                ))}
                {excesso > 0 && <p className="text-[12px] font-bold" style={{ color: cor.vermelho }}>Excedente estimado: {reais(excesso)}</p>}
                {emRisco.length > 0 && <p className="flex items-center gap-1.5 text-[11.5px] font-bold" style={{ color: '#f59e0b' }}><AlertTriangle size={13} /> {emRisco.length} métrica(s) acima de 80% da cota</p>}
            </Cartao>

            <Cartao>
                <Titulo sub="Requisições por tipo nas últimas horas">Requisições</Titulo>
                {!pedidos ? <Esqueleto className="h-16 w-full rounded-2xl" /> : !pedidos.configured ? <Vazio texto="Não configurado." /> : (
                    <div className="grid grid-cols-2 gap-2 text-[12px]">
                        {(['auth', 'rest', 'realtime', 'storage'] as const).map((k) => <div key={k} className="rounded-xl p-2.5" style={{ background: cor.borda }}><p className="font-black uppercase text-[10px]" style={{ color: cor.sub }}>{k}</p><p className="text-[16px] font-black" style={{ color: cor.texto }}>{(pedidos[k] || 0).toLocaleString('pt-BR')}</p></div>)}
                    </div>
                )}
            </Cartao>

            <Cartao>
                <Titulo sub="Medido pelo próprio app (aproximado, não bate com a fatura)">Egress e Realtime</Titulo>
                {!tele ? <Esqueleto className="h-20 w-full rounded-2xl" /> : (
                    <>
                        <p className="text-[12px]" style={{ color: cor.texto }}>Egress: <strong>{bytes(tele.totalEgressBytes)}</strong> · Realtime: <strong>{tele.totalRealtimeMessages.toLocaleString('pt-BR')}</strong> mensagens</p>
                        <Pontos dias={tele.days} campo="egress_bytes" rotulo="Egress" />
                    </>
                )}
            </Cartao>
        </div>
    )
}

function Mapbox() {
    const cor = useCorAdmin()
    const [dados, setDados] = useState<MapboxStats | null>(null)
    const carregar = useCallback(async () => {
        try { setDados(await callAdminApi<MapboxStats>('/api/admin/expenses/mapbox-stats')) } catch (e: any) { toast.error(e?.message || 'Erro ao carregar o Mapbox') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])
    if (!dados) return <Esqueleto className="h-40 w-full rounded-3xl" />
    return (
        <Cartao>
            <Titulo sub="Só as chamadas de rota são rastreadas pelo app (busca de endereço e mapas não têm contagem)">Mapbox</Titulo>
            <Custo gasto={dados.expense} onSalvo={carregar} />
            <p className="text-[12px]" style={{ color: cor.texto }}>Rotas (Directions): <strong>{dados.totalDirections.toLocaleString('pt-BR')}</strong> · Otimizações: <strong>{dados.totalOptimization.toLocaleString('pt-BR')}</strong></p>
            <Pontos dias={dados.days} campo="directions" rotulo="Rotas" />
        </Cartao>
    )
}

function Firebase() {
    const cor = useCorAdmin()
    const [dados, setDados] = useState<FirebaseStats | null>(null)
    const carregar = useCallback(async () => {
        try { setDados(await callAdminApi<FirebaseStats>('/api/admin/expenses/firebase-stats')) } catch (e: any) { toast.error(e?.message || 'Erro ao carregar o Firebase') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])
    if (!dados) return <Esqueleto className="h-40 w-full rounded-3xl" />
    return (
        <Cartao>
            <Titulo sub="Notificações nativas (celular)">Firebase</Titulo>
            <Custo gasto={dados.expense} onSalvo={carregar} />
            {!dados.configured && <p className="text-[12px] font-bold" style={{ color: cor.vermelho }}>Sem a chave do Firebase: nenhuma notificação nativa é enviada.</p>}
            <p className="text-[12px]" style={{ color: cor.texto }}>Enviadas: <strong>{dados.totalSends.toLocaleString('pt-BR')}</strong></p>
            <Pontos dias={dados.days} campo="sends" rotulo="Envios" />
        </Cartao>
    )
}

export default function FinanceiroUsoV4() {
    return (
        <div className="flex flex-col gap-3">
            <Supabase />
            <Mapbox />
            <Firebase />
        </div>
    )
}
