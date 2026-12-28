'use client'
// Planos (Administrador, v4): planos e promoções, reajuste de preço, preços do pós-pago por tipo de serviço e códigos.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { supabase } from '@/lib/supabase/client'
import { useCorAdmin, reais } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Vazio, Campo, Entrada, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { Plus, Copy } from 'lucide-react'

interface Plano {
    id: string; code: string; name: string; price: number; description: string | null; features: string[] | null
    billing_cycle: string; max_active_subscriptions: number | null
    grants_driver: boolean; grants_provider: boolean; grants_store: boolean; grants_recruiter: boolean
    is_active: boolean; promo_price: number | null; promo_starts_at: string | null; promo_ends_at: string | null
}
interface PrecoServico { service_type: string; label: string; base_price: number; postpaid_price: number }
interface Codigo { id: string; code: string; grant_type: 'days' | 'lifetime'; days: number | null; active: boolean; max_uses: number; use_count: number; created_at: string; plans: { code: string; name: string } | { code: string; name: string }[] | null }

const CICLOS = ['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY', 'SEMIANNUALLY', 'YEARLY']
const PLANOS_CONCEDIDOS = [{ code: 'pre_pago', label: 'Pré-pago' }, { code: 'pos_pago', label: 'Pós-pago' }]
const paraInput = (iso: string | null) => {
    if (!iso) return ''
    const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

function Caixa({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
    const cor = useCorAdmin()
    return <label className="flex items-center gap-1.5 text-[11.5px] font-bold" style={{ color: cor.texto }}><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}</label>
}

function FormularioPlano({ modo, inicial, onEnviar }: { modo: 'criar' | 'editar'; inicial?: Plano; onEnviar: (v: any) => Promise<void> }) {
    const cor = useCorAdmin()
    const [codigo, setCodigo] = useState(inicial?.code || '')
    const [nome, setNome] = useState(inicial?.name || '')
    const [preco, setPreco] = useState(inicial ? String(inicial.price) : '')
    const [descricao, setDescricao] = useState(inicial?.description || '')
    const [beneficios, setBeneficios] = useState((inicial?.features || []).join('\n'))
    const [ciclo, setCiclo] = useState(inicial?.billing_cycle || 'MONTHLY')
    const [vagas, setVagas] = useState(inicial?.max_active_subscriptions ? String(inicial.max_active_subscriptions) : '')
    const [motorista, setMotorista] = useState(!!inicial?.grants_driver)
    const [prestador, setPrestador] = useState(!!inicial?.grants_provider)
    const [loja, setLoja] = useState(!!inicial?.grants_store)
    const [recrutador, setRecrutador] = useState(!!inicial?.grants_recruiter)
    const [ativo, setAtivo] = useState(inicial ? inicial.is_active : true)
    const [salvando, setSalvando] = useState(false)

    const enviar = async () => {
        setSalvando(true)
        try {
            await onEnviar({
                ...(modo === 'criar' ? { code: codigo.trim().toLowerCase(), price: Number(preco.replace(',', '.')) } : {}),
                name: nome.trim(), description: descricao.trim(),
                features: beneficios.split('\n').map((f) => f.trim()).filter(Boolean),
                billingCycle: ciclo, maxActiveSubscriptions: vagas ? Number(vagas) : null,
                grantsDriver: motorista, grantsProvider: prestador, grantsStore: loja, grantsRecruiter: recrutador, isActive: ativo,
            })
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar plano') }
        setSalvando(false)
    }
    return (
        <div className="flex flex-col gap-3 rounded-2xl p-3" style={{ background: cor.fundo }}>
            {modo === 'criar' && <Campo rotulo="Código"><Entrada value={codigo} onChange={(e) => setCodigo(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} placeholder="ex: vip" /></Campo>}
            <Campo rotulo="Nome"><Entrada value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
            {modo === 'criar' && <Campo rotulo="Preço (R$)"><Entrada inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} /></Campo>}
            <Campo rotulo="Descrição"><textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={2} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none resize-none" style={{ background: cor.borda, color: cor.texto }} /></Campo>
            <Campo rotulo="Benefícios (um por linha)"><textarea value={beneficios} onChange={(e) => setBeneficios(e.target.value)} rows={3} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none resize-none" style={{ background: cor.borda, color: cor.texto }} /></Campo>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Cobrança"><select value={ciclo} onChange={(e) => setCiclo(e.target.value)} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>{CICLOS.map((c) => <option key={c} value={c}>{c}</option>)}</select></Campo>
                <Campo rotulo="Vagas (opcional)"><Entrada type="number" min={1} value={vagas} onChange={(e) => setVagas(e.target.value)} /></Campo>
            </div>
            <div className="flex flex-wrap gap-3">
                <Caixa label="Motorista" checked={motorista} onChange={setMotorista} />
                <Caixa label="Prestador" checked={prestador} onChange={setPrestador} />
                <Caixa label="Loja" checked={loja} onChange={setLoja} />
                <Caixa label="Recrutador" checked={recrutador} onChange={setRecrutador} />
                <Caixa label="Ativo" checked={ativo} onChange={setAtivo} />
            </div>
            <div><Botao onClick={enviar} disabled={salvando}>{salvando ? 'Salvando…' : modo === 'criar' ? 'Criar plano' : 'Salvar alterações'}</Botao></div>
        </div>
    )
}

function FormularioPromo({ plano, onEnviar }: { plano: Plano; onEnviar: (v: any) => Promise<void> }) {
    const cor = useCorAdmin()
    const [precoPromo, setPrecoPromo] = useState(plano.promo_price ? String(plano.promo_price) : '')
    const [inicio, setInicio] = useState(paraInput(plano.promo_starts_at))
    const [fim, setFim] = useState(paraInput(plano.promo_ends_at))
    const [salvando, setSalvando] = useState(false)
    const salvar = async () => {
        setSalvando(true)
        try { await onEnviar({ promoPrice: Number(precoPromo.replace(',', '.')), promoStartsAt: inicio ? new Date(inicio).toISOString() : null, promoEndsAt: fim ? new Date(fim).toISOString() : null }) }
        catch (e: any) { toast.error(e?.message || 'Erro ao definir promoção') }
        setSalvando(false)
    }
    const limpar = async () => {
        setSalvando(true)
        try { await onEnviar({ clear: true }) } catch (e: any) { toast.error(e?.message || 'Erro ao remover promoção') }
        setSalvando(false)
    }
    return (
        <div className="flex flex-col gap-3 rounded-2xl p-3" style={{ background: cor.fundo }}>
            <p className="text-[11.5px]" style={{ color: cor.sub }}>Preço normal: {reais(plano.price)}. Dentro da janela, quem comprar paga o valor promocional.</p>
            <Campo rotulo="Preço promocional (R$)"><Entrada inputMode="decimal" value={precoPromo} onChange={(e) => setPrecoPromo(e.target.value)} /></Campo>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Começa"><Entrada type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} /></Campo>
                <Campo rotulo="Termina"><Entrada type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} /></Campo>
            </div>
            <div className="flex gap-2">
                <Botao onClick={salvar} disabled={salvando}>Salvar promoção</Botao>
                {plano.promo_price && <Botao variante="suave" onClick={limpar} disabled={salvando}>Remover promoção</Botao>}
            </div>
        </div>
    )
}

function GerenciarPlanos() {
    const cor = useCorAdmin()
    const [planos, setPlanos] = useState<Plano[] | null>(null)
    const [criando, setCriando] = useState(false)
    const [editando, setEditando] = useState<string | null>(null)
    const [promo, setPromo] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        const { data } = await supabase.from('plans').select('*').order('created_at', { ascending: false })
        setPlanos((data as Plano[]) || [])
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    if (!planos) return <Esqueleto className="h-40 w-full rounded-3xl" />
    return (
        <Cartao>
            <div className="flex items-center justify-between gap-2">
                <Titulo sub="Crie planos com qualquer código, edite os existentes ou rode uma promoção numa janela de datas.">Gerenciar planos</Titulo>
                <Botao onClick={() => setCriando(!criando)}><span className="flex items-center gap-1"><Plus size={13} /> Criar plano</span></Botao>
            </div>
            {criando && <FormularioPlano modo="criar" onEnviar={async (v) => { await callAdminApi('/api/admin/plans/create', v); toast.success('Plano criado!'); setCriando(false); await carregar() }} />}
            {planos.map((p) => (
                <div key={p.id} className="flex flex-col gap-2 rounded-2xl p-3" style={{ background: cor.borda }}>
                    <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{p.name} <span className="text-[10px] font-normal" style={{ color: cor.sub }}>({p.code})</span></p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{reais(p.price)} · {p.billing_cycle}{!p.is_active && ' · inativo'}{p.promo_price ? ` · promo ${reais(p.promo_price)}` : ''}</p>
                        </div>
                        <div className="flex gap-1.5 flex-shrink-0">
                            <Chip ativo={editando === p.id} onClick={() => { setEditando(editando === p.id ? null : p.id); setPromo(null) }}>Editar</Chip>
                            <Chip ativo={promo === p.id} onClick={() => { setPromo(promo === p.id ? null : p.id); setEditando(null) }}>Promoção</Chip>
                        </div>
                    </div>
                    {editando === p.id && <FormularioPlano modo="editar" inicial={p} onEnviar={async (v) => { await callAdminApi('/api/admin/plans/update', { planId: p.id, ...v }); toast.success('Plano atualizado!'); setEditando(null); await carregar() }} />}
                    {promo === p.id && <FormularioPromo plano={p} onEnviar={async (v) => { await callAdminApi('/api/admin/plans/set-promo', { planId: p.id, ...v }); toast.success(v.clear ? 'Promoção removida' : 'Promoção definida!'); setPromo(null); await carregar() }} />}
                </div>
            ))}
        </Cartao>
    )
}

function ReajustarPreco() {
    const cor = useCorAdmin()
    const [planos, setPlanos] = useState<{ code: string; name: string; price: number }[]>([])
    const [codigo, setCodigo] = useState('')
    const [novo, setNovo] = useState('')
    const [salvando, setSalvando] = useState(false)
    useEffect(() => {
        supabase.from('plans').select('code, name, price').order('price', { ascending: true }).then(({ data }) => {
            const lista = (data as { code: string; name: string; price: number }[]) || []
            setPlanos(lista)
            if (lista[0]) { setCodigo(lista[0].code); setNovo(String(lista[0].price)) }
        })
    }, [])
    const atual = planos.find((p) => p.code === codigo)
    const salvar = async () => {
        const n = Number(novo.replace(',', '.'))
        if (!codigo || !n || n <= 0) { toast.error('Preço inválido'); return }
        setSalvando(true)
        try {
            const r = await callAdminApi<{ updated: number; failed: number; total: number }>('/api/admin/plans/update-price', { planCode: codigo, newPrice: n })
            toast.success(r.total > 0 ? `Preço atualizado! ${r.updated}/${r.total} assinaturas ajustadas${r.failed ? ` (${r.failed} falharam)` : ''}.` : 'Preço atualizado!')
            const { data } = await supabase.from('plans').select('code, name, price').order('price', { ascending: true })
            setPlanos((data as typeof planos) || [])
        } catch (e: any) { toast.error(e?.message || 'Erro ao reajustar preço') }
        setSalvando(false)
    }
    return (
        <Cartao>
            <Titulo sub="Vale para quem assinar daqui pra frente e é aplicado na hora para quem já assina — sem deploy.">Reajustar preço de um plano</Titulo>
            <Campo rotulo="Plano">
                <select value={codigo} onChange={(e) => { setCodigo(e.target.value); const p = planos.find((x) => x.code === e.target.value); if (p) setNovo(String(p.price)) }} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                    {planos.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                </select>
            </Campo>
            <p className="text-[11.5px]" style={{ color: cor.sub }}>Atual: {atual ? reais(atual.price) : '—'}</p>
            <Campo rotulo="Novo preço (R$)"><Entrada inputMode="decimal" value={novo} onChange={(e) => setNovo(e.target.value)} /></Campo>
            <div><Botao onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</Botao></div>
        </Cartao>
    )
}

function PrecosPosPago() {
    const cor = useCorAdmin()
    const [linhas, setLinhas] = useState<PrecoServico[] | null>(null)
    const [editando, setEditando] = useState<string | null>(null)
    const [base, setBase] = useState(''); const [cobrado, setCobrado] = useState('')
    const [salvando, setSalvando] = useState(false)
    const carregar = useCallback(async () => {
        const { data } = await supabase.from('service_pricing').select('*').order('service_type', { ascending: true })
        setLinhas((data as PrecoServico[]) || [])
    }, [])
    useEffect(() => { void carregar() }, [carregar])
    const teto = base ? Number(base.replace(',', '.')) * 3 : null
    const salvar = async (tipo: string) => {
        const b = Number(base.replace(',', '.')); const c = Number(cobrado.replace(',', '.'))
        if (!b || b <= 0 || !c || c <= 0) { toast.error('Preço inválido'); return }
        if (teto != null && c > teto) { toast.error(`O preço do pós-pago não pode passar de 3x a referência (máx. ${reais(teto)})`); return }
        setSalvando(true)
        try { await callAdminApi('/api/admin/service-pricing/update', { serviceType: tipo, basePrice: b, postpaidPrice: c }); toast.success('Preço atualizado!'); setEditando(null); await carregar() }
        catch (e: any) { toast.error(e?.message || 'Erro ao salvar preço') }
        setSalvando(false)
    }
    if (!linhas) return <Esqueleto className="h-40 w-full rounded-3xl" />
    return (
        <Cartao>
            <Titulo sub="O cobrado não pode passar de 3x a referência (o mesmo teto que o banco garante). Some para quem está no pós-pago.">Preços do pós-pago por tipo de serviço</Titulo>
            {linhas.map((l) => (
                <div key={l.service_type} className="flex flex-col gap-2 rounded-2xl p-3" style={{ background: cor.borda }}>
                    <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-[13px] font-black" style={{ color: cor.texto }}>{l.label}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>Cobrado {reais(l.postpaid_price)} · referência {reais(l.base_price)}</p>
                        </div>
                        <Chip ativo={editando === l.service_type} onClick={() => { setEditando(editando === l.service_type ? null : l.service_type); setBase(String(l.base_price)); setCobrado(String(l.postpaid_price)) }}>Editar</Chip>
                    </div>
                    {editando === l.service_type && (
                        <div className="grid grid-cols-2 gap-2">
                            <Campo rotulo="Referência"><Entrada inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} /></Campo>
                            <Campo rotulo={`Cobrado${teto != null ? ` (máx. ${reais(teto)})` : ''}`}><Entrada inputMode="decimal" value={cobrado} onChange={(e) => setCobrado(e.target.value)} /></Campo>
                            <div className="col-span-2"><Botao onClick={() => salvar(l.service_type)} disabled={salvando}>Salvar</Botao></div>
                        </div>
                    )}
                </div>
            ))}
        </Cartao>
    )
}

function Codigos() {
    const cor = useCorAdmin()
    const [codigos, setCodigos] = useState<Codigo[] | null>(null)
    const [plano, setPlano] = useState('pre_pago')
    const [tipo, setTipo] = useState<'days' | 'lifetime'>('days')
    const [dias, setDias] = useState('30')
    const [usos, setUsos] = useState('1')
    const [gerando, setGerando] = useState(false)
    const carregar = useCallback(async () => {
        try { setCodigos((await callAdminApi<{ codes: Codigo[] }>('/api/admin/plan-codes/list')).codes) }
        catch (e: any) { toast.error(e?.message || 'Erro ao carregar códigos') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])
    const gerar = async () => {
        setGerando(true)
        try {
            await callAdminApi('/api/admin/plan-codes/create', { planCode: plano, grantType: tipo, days: tipo === 'days' ? Number(dias) : undefined, maxUses: Number(usos) })
            toast.success('Código gerado!'); await carregar()
        } catch (e: any) { toast.error(e?.message || 'Erro ao gerar código') }
        setGerando(false)
    }
    return (
        <Cartao>
            <Titulo sub="Qualquer pessoa com o código resgata sozinha em /planos.">Gerar código promocional</Titulo>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Plano"><select value={plano} onChange={(e) => setPlano(e.target.value)} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>{PLANOS_CONCEDIDOS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}</select></Campo>
                <Campo rotulo="Tipo"><select value={tipo} onChange={(e) => setTipo(e.target.value as 'days' | 'lifetime')} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}><option value="days">Por dias</option><option value="lifetime">Vitalício</option></select></Campo>
                {tipo === 'days' && <Campo rotulo="Dias"><Entrada type="number" min={1} value={dias} onChange={(e) => setDias(e.target.value)} /></Campo>}
                <Campo rotulo="Usos (pessoas diferentes)"><Entrada type="number" min={1} value={usos} onChange={(e) => setUsos(e.target.value)} /></Campo>
            </div>
            <div><Botao onClick={gerar} disabled={gerando}>{gerando ? 'Gerando…' : 'Gerar'}</Botao></div>
            <Titulo>Códigos gerados ({codigos?.length ?? 0})</Titulo>
            {!codigos ? <Esqueleto className="h-20 w-full rounded-2xl" /> : codigos.length === 0 ? <Vazio texto="Nenhum código gerado ainda." /> : codigos.map((c) => {
                const pl = Array.isArray(c.plans) ? c.plans[0] : c.plans
                return (
                    <div key={c.id} className="flex items-center justify-between gap-3 rounded-2xl p-3" style={{ background: cor.borda }}>
                        <div className="min-w-0">
                            <p className="text-[13px] font-mono font-black truncate" style={{ color: cor.texto }}>{c.code}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{pl?.name || pl?.code} · {c.grant_type === 'lifetime' ? 'Vitalício' : `${c.days} dias`} · usado {c.use_count}/{c.max_uses}{!c.active ? ' · inativo' : ''}</p>
                        </div>
                        <button onClick={() => { void navigator.clipboard.writeText(c.code); toast.success('Código copiado!') }} aria-label="Copiar código" className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#f97316', color: '#fff' }}><Copy size={13} /></button>
                    </div>
                )
            })}
        </Cartao>
    )
}

export default function PlanosV4() {
    return (
        <div className="flex flex-col gap-3">
            <GerenciarPlanos />
            <ReajustarPreco />
            <PrecosPosPago />
            <Codigos />
        </div>
    )
}
