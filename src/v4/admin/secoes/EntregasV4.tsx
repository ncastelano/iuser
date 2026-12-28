'use client'
// Entregas (Administrador, v4): regras globais do frete e da busca de entregador, e os prazos e limites da operação.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { FIELDS, GROUPS, validateDeliverySettings, formatSettingValue, labelOfSetting, type FieldDef, type GroupId } from '@/modules/delivery-settings'
import { parseField, RULE_GROUPS, rulesDiff, validateRules, type RuleField, type RulesGroup, type RulesValues } from '@/modules/delivery-rules'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { ChevronDown, ChevronUp } from 'lucide-react'

type Form = Record<string, string | boolean>
interface Auditoria { id: string; setting: string; old_value: unknown; new_value: unknown; changed_at: string; changed_by_label: string }
interface Carga { settings: Record<string, unknown>; tariff: { base_distance_km: number; base_fee: number; price_per_km: number; extra_fee_objeto: number } | null; audit: Auditoria[] }
type Todas = Record<RulesGroup, RulesValues>

const UNIDADE: Record<string, string> = { money: 'R$', percent: '%', km: 'km', minutes: 'min', seconds: 's', count: '' }
const paraForm = (s: Record<string, unknown>): Form => {
    const f: Form = {}
    for (const def of FIELDS) { const v = s[def.key]; f[def.key] = def.kind === 'bool' ? Boolean(v) : v === null || v === undefined ? '' : String(v) }
    return f
}
const mostrar = (f: RuleField, v: number | boolean | null | undefined) => (v == null ? '' : f.kind === 'money' ? Number(v).toFixed(2).replace('.', ',') : String(v).replace('.', ','))

function RegrasEntrega() {
    const cor = useCorAdmin()
    const [dados, setDados] = useState<Carga | null>(null)
    const [form, setForm] = useState<Form | null>(null)
    const [salvo, setSalvo] = useState<Form | null>(null)
    const [salvando, setSalvando] = useState(false)
    const [errosServidor, setErrosServidor] = useState<Record<string, string>>({})
    const [abertos, setAbertos] = useState<Record<string, boolean>>({ busca: true, aumento: true })
    const [historico, setHistorico] = useState(false)

    const carregar = useCallback(async () => {
        const r = await callAdminApi<Carga>('/api/admin/delivery-settings/load')
        setDados(r); const f = paraForm(r.settings); setForm(f); setSalvo(f); setErrosServidor({})
    }, [])
    useEffect(() => { carregar().catch((e) => toast.error(e?.message || 'Erro ao carregar')) }, [carregar])

    const validacao = useMemo(() => (form ? validateDeliverySettings(form) : null), [form])
    const erros: Record<string, string> = { ...(validacao && !validacao.ok ? (validacao.errors as Record<string, string>) : {}), ...errosServidor }
    const alterado = !!form && !!salvo && FIELDS.some((f) => form[f.key] !== salvo[f.key])
    if (!form || !dados) return <Esqueleto className="h-60 w-full rounded-3xl" />

    const set = (key: string, v: string | boolean) => { setForm({ ...form, [key]: v }); if (errosServidor[key]) setErrosServidor({ ...errosServidor, [key]: '' }) }
    const salvar = async () => {
        if (!validacao || !validacao.ok) { toast.error('Corrija os campos em vermelho.'); return }
        setSalvando(true)
        try { await callAdminApi('/api/admin/delivery-settings', validacao.values as unknown as Record<string, unknown>); await carregar(); toast.success('Regras de entrega salvas!') }
        catch (e: any) { if (e.fields) setErrosServidor(e.fields); toast.error(e?.message || 'Erro ao salvar') }
        setSalvando(false)
    }

    const campo = (f: FieldDef) => {
        const erro = erros[f.key]
        if (f.kind === 'bool') {
            const ligado = Boolean(form[f.key])
            const travado = f.key === 'new_delivery_flow_enabled'
            return (
                <div key={f.key} className="flex items-start justify-between gap-3 py-1">
                    <div className="min-w-0">
                        <p className="text-[12.5px] font-bold" style={{ color: cor.texto }}>{f.label}</p>
                        {(f.hint || erro) && <p className="text-[11px]" style={{ color: erro ? cor.vermelho : cor.sub }}>{erro || f.hint}</p>}
                    </div>
                    <button type="button" role="switch" aria-checked={ligado} aria-label={f.label} disabled={travado} onClick={() => set(f.key, !ligado)} className="relative w-11 h-6 rounded-full flex-shrink-0 disabled:opacity-50" style={{ background: ligado ? '#f97316' : '#9ca3af' }}>
                        <span className="absolute top-1 w-4 h-4 bg-white rounded-full" style={{ [ligado ? 'right' : 'left']: 4 }} />
                    </button>
                </div>
            )
        }
        if (f.kind === 'select') {
            return (
                <Campo key={f.key} rotulo={f.label}>
                    <select value={f.key === 'freight_rounding_step' ? String(Number(form[f.key])) : String(form[f.key])} onChange={(e) => set(f.key, e.target.value)} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto, border: erro ? `1px solid ${cor.vermelho}` : 'none' }}>
                        {f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    {(erro || f.hint) && <span className="text-[10.5px]" style={{ color: erro ? cor.vermelho : cor.sub }}>{erro || f.hint}</span>}
                </Campo>
            )
        }
        const unidade = UNIDADE[f.kind]
        return (
            <Campo key={f.key} rotulo={f.label}>
                <div className="relative">
                    <Entrada inputMode="decimal" value={String(form[f.key])} placeholder={f.nullable ? 'sem limite' : ''} onChange={(e) => set(f.key, e.target.value)} style={{ paddingRight: unidade ? 44 : 12, border: erro ? `1px solid ${cor.vermelho}` : 'none' }} />
                    {unidade && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold" style={{ color: cor.sub }}>{unidade}</span>}
                </div>
                {(erro || f.hint) && <span className="text-[10.5px]" style={{ color: erro ? cor.vermelho : cor.sub }}>{erro || f.hint}</span>}
            </Campo>
        )
    }
    const grupoComErro = (id: GroupId) => FIELDS.some((f) => f.group === id && erros[f.key])

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Regras únicas do iUser: nenhuma loja define isso. O frete inicial é a Tarifa iUser (aba Tarifas).">Entregas dos pedidos (entregador iUser)</Titulo>
            </Cartao>
            {GROUPS.map((g) => {
                const aberto = !!abertos[g.id] || grupoComErro(g.id)
                return (
                    <Cartao key={g.id}>
                        <button type="button" onClick={() => setAbertos({ ...abertos, [g.id]: !aberto })} className="w-full flex items-center justify-between gap-3 text-left">
                            <span>
                                <span className="block text-[14px] font-black" style={{ color: grupoComErro(g.id) ? cor.vermelho : cor.texto }}>{g.title}</span>
                                <span className="block text-[11.5px]" style={{ color: cor.sub }}>{g.description}</span>
                            </span>
                            {aberto ? <ChevronUp size={18} style={{ color: cor.sub }} /> : <ChevronDown size={18} style={{ color: cor.sub }} />}
                        </button>
                        {aberto && (
                            <div className="flex flex-col gap-3">
                                {g.id === 'precificacao' && dados.tariff && (
                                    <p className="text-[11.5px] rounded-2xl p-3" style={{ background: cor.borda, color: cor.sub }}>
                                        Tarifa atual da moto (aba Tarifas): R$ {Number(dados.tariff.base_fee + dados.tariff.extra_fee_objeto).toFixed(2).replace('.', ',')} até {dados.tariff.base_distance_km} km, depois R$ {Number(dados.tariff.price_per_km).toFixed(2).replace('.', ',')} por km.
                                    </p>
                                )}
                                {FIELDS.filter((f) => f.group === g.id).map(campo)}
                            </div>
                        )}
                    </Cartao>
                )
            })}
            <Cartao>
                <div className="flex items-center gap-2 flex-wrap">
                    <Botao onClick={salvar} disabled={salvando || !alterado}>{salvando ? 'Salvando…' : 'Salvar regras'}</Botao>
                    {alterado && <Botao variante="suave" onClick={() => { setForm(salvo); setErrosServidor({}) }}>Descartar mudanças</Botao>}
                </div>
                <button type="button" onClick={() => setHistorico(!historico)} className="self-start text-[11.5px] font-black" style={{ color: cor.sub }}>
                    {historico ? 'Esconder histórico de alterações' : `Ver histórico de alterações (${dados.audit.length})`}
                </button>
                {historico && (dados.audit.length === 0 ? <Vazio texto="Nenhuma alteração registrada ainda." /> : dados.audit.map((a) => (
                    <p key={a.id} className="text-[11px]" style={{ color: cor.sub }}>
                        <span className="font-bold" style={{ color: cor.texto }}>{labelOfSetting(a.setting)}</span>: {formatSettingValue(a.setting, a.old_value)} → {formatSettingValue(a.setting, a.new_value)} · {a.changed_by_label} · {new Date(a.changed_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                    </p>
                )))}
            </Cartao>
        </div>
    )
}

function PrazosLimites() {
    const cor = useCorAdmin()
    const [salvo, setSalvo] = useState<Todas | null>(null)
    const [texto, setTexto] = useState<Record<string, string | boolean>>({})
    const [aberto, setAberto] = useState<RulesGroup | null>(null)
    const [ocupado, setOcupado] = useState<RulesGroup | null>(null)

    const preencher = (regras: Todas) => {
        setSalvo(regras)
        const t: Record<string, string | boolean> = {}
        for (const g of RULE_GROUPS) for (const f of g.fields) t[`${g.id}.${f.key}`] = f.kind === 'bool' ? !!regras[g.id]?.[f.key] : mostrar(f, regras[g.id]?.[f.key] as number | null)
        setTexto(t)
    }
    const carregar = useCallback(async () => {
        const r = await callAdminApi<{ rules: Todas }>('/api/admin/delivery-rules', { action: 'load' })
        preencher(r.rules)
    }, [])
    useEffect(() => { carregar().catch((e) => toast.error(e?.message || 'Erro ao carregar')) }, [carregar])

    const valores = useMemo(() => {
        const out = {} as Todas
        for (const g of RULE_GROUPS) {
            out[g.id] = {}
            for (const f of g.fields) out[g.id][f.key] = parseField(f, texto[`${g.id}.${f.key}`] ?? (f.kind === 'bool' ? false : '')) as number | boolean | null
        }
        return out
    }, [texto])
    if (!salvo) return <Esqueleto className="h-40 w-full rounded-3xl" />

    const salvarGrupo = async (g: RulesGroup) => {
        const patch = rulesDiff(g, salvo[g], valores[g])
        if (!Object.keys(patch).length) return
        setOcupado(g)
        try {
            const r = await callAdminApi<{ rules: Todas; changed: number }>('/api/admin/delivery-rules', { action: 'update', group: g, patch })
            preencher(r.rules)
            toast.success(`${r.changed} ${r.changed === 1 ? 'valor salvo' : 'valores salvos'}`)
        } catch (e: any) { toast.error(e?.message || 'Não foi possível salvar') }
        setOcupado(null)
    }

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Quanto tempo a loja tem para aceitar, quando o pedido sem entregador é cancelado, quanto dinheiro o entregador pode segurar, e o Pós-pago.">Prazos e limites da operação</Titulo>
            </Cartao>
            {RULE_GROUPS.map((g) => {
                const estaAberto = aberto === g.id
                const erros = validateRules(g.id, valores[g.id])
                const alterado = Object.keys(rulesDiff(g.id, salvo[g.id], valores[g.id])).length > 0
                return (
                    <Cartao key={g.id}>
                        <button type="button" onClick={() => setAberto(estaAberto ? null : g.id)} className="w-full flex items-center justify-between gap-3 text-left">
                            <span>
                                <span className="block text-[14px] font-black" style={{ color: cor.texto }}>{g.title}</span>
                                <span className="block text-[11.5px]" style={{ color: cor.sub }}>{g.desc}</span>
                            </span>
                            {estaAberto ? <ChevronUp size={18} style={{ color: cor.sub }} /> : <ChevronDown size={18} style={{ color: cor.sub }} />}
                        </button>
                        {estaAberto && (
                            <>
                                <div className="flex flex-col gap-3">
                                    {g.fields.map((f) => {
                                        const k = `${g.id}.${f.key}`
                                        const erro = erros[f.key]
                                        if (f.kind === 'bool') return (
                                            <label key={k} className="flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5" style={{ background: cor.borda }}>
                                                <span className="text-[12.5px] font-bold" style={{ color: cor.texto }}>{f.label}</span>
                                                <input type="checkbox" checked={!!texto[k]} onChange={(e) => setTexto({ ...texto, [k]: e.target.checked })} className="w-5 h-5" />
                                            </label>
                                        )
                                        return (
                                            <Campo key={k} rotulo={`${f.label}${f.unit ? ` (${f.unit})` : ''}`}>
                                                <Entrada inputMode="decimal" value={String(texto[k] ?? '')} placeholder={f.nullable ? 'vazio = sem limite' : ''} onChange={(e) => setTexto({ ...texto, [k]: e.target.value })} style={{ border: erro ? `1px solid ${cor.vermelho}` : 'none' }} />
                                                {(erro || f.help) && <span className="text-[10.5px]" style={{ color: erro ? cor.vermelho : cor.sub }}>{erro || f.help}</span>}
                                            </Campo>
                                        )
                                    })}
                                </div>
                                <div className="flex items-center gap-2">
                                    <Botao onClick={() => salvarGrupo(g.id)} disabled={!alterado || Object.keys(erros).length > 0 || ocupado === g.id}>{ocupado === g.id ? 'Salvando…' : 'Salvar'}</Botao>
                                    {alterado && <Botao variante="suave" onClick={() => preencher(salvo)}>Descartar</Botao>}
                                </div>
                            </>
                        )}
                    </Cartao>
                )
            })}
        </div>
    )
}

export default function EntregasV4() {
    return (
        <div className="flex flex-col gap-3">
            <RegrasEntrega />
            <PrazosLimites />
        </div>
    )
}
