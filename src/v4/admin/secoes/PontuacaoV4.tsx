'use client'
// Pontuação (Administrador, v4): o motor único — tarefas das pessoas, sinais de cada Outdoor, níveis da loja e o perfil total.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { AREA_INFO, POINTS_AREAS, bonusLabel, computeScore, ruleState, validateDiversity, validateRule, validateSignal, type PointsArea } from '@/modules/points'
import { OUTDOOR_INFO, type OutdoorKind } from '@/modules/outdoor'
import { parseColorsInput, validateLevelEdit, validateLevelSettings } from '@/modules/store-levels'
import { useCorAdmin, GRADIENTE, quandoAcon } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { Plus, Save, Trash2, RefreshCw } from 'lucide-react'

interface Evento { event: string; label: string; description: string | null; sort_order: number }
interface Regra { action: string; event: string; label: string; description: string | null; points: number; daily_limit: number | null; max_total: number | null; starts_at: string | null; ends_at: string | null; is_active: boolean; times: number; given: number }
interface Sinal { kind: string; signal: string; label: string; weight: number; is_active: boolean; rolls_up: boolean; max_units: number | null; sort_order: number }
interface Ajustes { use_total_score: boolean; diversity_step: number; diversity_max: number; diversity_max_share: number; diversity_min_points: number; refreshed_at: string | null }
interface Ranking { rank: number; profile_id: string; total: number; name: string | null; slug: string | null }
interface Visao { events: Evento[]; rules: Regra[]; signals: Sinal[]; settings: Ajustes | null; ranking: Ranking[] }
interface Nivel { level: number; name: string; min_points: number; colors: string[]; animated: boolean; description: string | null; is_active: boolean }
interface VisaoNiveis { levels: Nivel[]; settings: { enabled: boolean; drop_after_days: number } | null; per_level: Record<string, number> }
interface Comparacao { refreshed_at: string | null; use_total_score: boolean; today: { rank: number; profile_id: string; total: number; name: string | null; slug: string | null; was?: number | null }[]; next: { rank: number; profile_id: string; total: number; name: string | null; slug: string | null; was?: number | null }[] }

type Aba = PointsArea | 'total'
const local = (iso: string | null) => {
    if (!iso) return ''
    const d = new Date(iso); if (Number.isNaN(d.getTime())) return ''
    const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
const deLocal = (v: string) => (v ? new Date(v).toISOString() : null)
const pct = (v: number) => String(Math.round(v * 1000) / 10).replace('.', ',')
const pctNum = (s: string) => Number(String(s).replace(',', '.')) / 100
const erro = (e: any, f: string) => e?.message || f

export default function PontuacaoV4() {
    const cor = useCorAdmin()
    const [visao, setVisao] = useState<Visao | null>(null)
    const [aba, setAba] = useState<Aba>('pessoa')

    const carregar = useCallback(async () => {
        try { setVisao(await callAdminApi<Visao>('/api/admin/points', { action: 'overview' })) }
        catch (e: any) { toast.error(erro(e, 'Erro ao carregar a pontuação')) }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    if (!visao) return <Esqueleto className="h-60 w-full rounded-3xl" />

    const abas: { id: Aba; rotulo: string }[] = [
        ...POINTS_AREAS.map((a) => ({ id: a as Aba, rotulo: a === 'pessoa' ? 'Pessoas' : AREA_INFO[a].label })),
        { id: 'total', rotulo: 'Perfil total' },
    ]

    return (
        <div className="flex flex-col gap-3">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
                {abas.map((a) => <Chip key={a.id} ativo={aba === a.id} onClick={() => setAba(a.id)}>{a.rotulo}</Chip>)}
            </div>
            {aba === 'pessoa' && <Tarefas visao={visao} recarregar={carregar} />}
            {aba !== 'pessoa' && aba !== 'total' && <Sinais tipo={aba} sinais={visao.signals} recarregar={carregar} />}
            {aba === 'lojas' && <NiveisLoja recarregar={carregar} />}
            {aba === 'total' && visao.settings && <PerfilTotal ajustes={visao.settings} recarregar={carregar} />}
            <span className="hidden" style={{ background: GRADIENTE, color: cor.texto }} />
        </div>
    )
}

function Tarefas({ visao, recarregar }: { visao: Visao; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const [novaAberta, setNovaAberta] = useState(false)
    const eventoDe = (ev: string) => visao.events.find((e) => e.event === ev)
    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Cada tarefa vale pontos quando a pessoa a faz. O limite por dia e o total evitam ganhar em série. Mudar um valor vale daqui pra frente. Tarefas novas de compra e avaliação nascem desligadas.">Tarefas das pessoas</Titulo>
            </Cartao>
            {visao.rules.map((r) => <CartaoTarefa key={r.action} regra={r} evento={eventoDe(r.event)} recarregar={recarregar} />)}
            {novaAberta ? <NovaTarefa eventos={visao.events} aoCriar={async () => { setNovaAberta(false); await recarregar() }} aoCancelar={() => setNovaAberta(false)} />
                : <button onClick={() => setNovaAberta(true)} className="w-full flex items-center justify-center gap-2 rounded-3xl py-3 text-[13px] font-black" style={{ border: `2px dashed ${cor.borda}`, color: cor.texto }}><Plus size={15} /> Nova tarefa</button>}
            <Cartao>
                <Titulo>Quem mais tem pontos</Titulo>
                {visao.ranking.length === 0 ? <p className="text-[12px]" style={{ color: cor.sub }}>Ainda ninguém pontuou.</p> : visao.ranking.map((r) => (
                    <div key={r.profile_id} className="flex items-center justify-between gap-3 text-[12px]">
                        <span style={{ color: cor.texto }}><b>{r.rank}.</b> {r.name || 'Perfil'} {r.slug && <span style={{ color: cor.sub }}>@{r.slug}</span>}</span>
                        <span className="font-black" style={{ color: '#f97316' }}>{r.total.toLocaleString('pt-BR')} pts</span>
                    </div>
                ))}
            </Cartao>
        </div>
    )
}

function CartaoTarefa({ regra, evento, recarregar }: { regra: Regra; evento?: Evento; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const base = { label: regra.label, points: String(regra.points), daily: regra.daily_limit == null ? '' : String(regra.daily_limit), total: regra.max_total == null ? '' : String(regra.max_total), starts: local(regra.starts_at), ends: local(regra.ends_at), active: regra.is_active }
    const [d, setD] = useState(base)
    const [ocupado, setOcupado] = useState<'salvar' | 'apagar' | null>(null)
    const personalizada = regra.action.startsWith('t_')
    const alterado = JSON.stringify(d) !== JSON.stringify(base)
    const estado = ruleState({ is_active: d.active, starts_at: deLocal(d.starts), ends_at: deLocal(d.ends) })
    const salvar = async () => {
        const msg = validateRule({ label: d.label, points: d.points, dailyLimit: d.daily, maxTotal: d.total, startsAt: deLocal(d.starts), endsAt: deLocal(d.ends) }, { requireLabel: true })
        if (msg) { toast.error(msg); return }
        setOcupado('salvar')
        try {
            await callAdminApi('/api/admin/points', { action: 'save_rule', rule: regra.action, label: d.label, points: Number(d.points), daily_limit: d.daily, max_total: d.total, starts_at: deLocal(d.starts), ends_at: deLocal(d.ends), is_active: d.active })
            toast.success('Tarefa salva!'); await recarregar()
        } catch (e: any) { toast.error(erro(e, 'Erro ao salvar')) }
        setOcupado(null)
    }
    const apagar = async () => {
        if (!window.confirm('Apagar esta tarefa? (só é possível porque ela nunca rendeu pontos)')) return
        setOcupado('apagar')
        try { await callAdminApi('/api/admin/points', { action: 'delete_rule', rule: regra.action }); toast.success('Tarefa apagada'); await recarregar() }
        catch (e: any) { toast.error(erro(e, 'Erro ao apagar')) }
        setOcupado(null)
    }
    const cores: Record<string, { bg: string; fg: string }> = { ligada: { bg: '#16a34a22', fg: cor.verde }, desligada: { bg: '#6b728022', fg: '#6b7280' }, agendada: { bg: '#2563eb22', fg: '#2563eb' }, encerrada: { bg: '#dc262622', fg: cor.vermelho } }
    return (
        <Cartao>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-[13.5px] font-black" style={{ color: cor.texto }}>{regra.label}</p>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full" style={{ background: cores[estado].bg, color: cores[estado].fg }}>{estado}</span>
                        {personalizada && <span className="text-[10px] font-black px-2 py-0.5 rounded-full" style={{ background: '#f9731622', color: '#c2410c' }}>criada por você</span>}
                    </div>
                    <p className="text-[11px]" style={{ color: cor.sub }}>Evento: {evento?.label || regra.event}{regra.description ? ` — ${regra.description}` : ''} · {regra.times === 0 ? 'ainda não rendeu' : `rendeu ${regra.times}× (${regra.given.toLocaleString('pt-BR')} pts)`}</p>
                </div>
                <Chip ativo={d.active} onClick={() => setD({ ...d, active: !d.active })}>Valendo</Chip>
            </div>
            {personalizada && <Campo rotulo="Nome da tarefa"><Entrada value={d.label} maxLength={80} onChange={(e) => setD({ ...d, label: e.target.value })} /></Campo>}
            <div className="grid grid-cols-3 gap-2">
                <Campo rotulo="Pontos por vez"><Entrada type="number" value={d.points} onChange={(e) => setD({ ...d, points: e.target.value })} /></Campo>
                <Campo rotulo="Máximo por dia"><Entrada type="number" min={1} value={d.daily} onChange={(e) => setD({ ...d, daily: e.target.value })} /></Campo>
                <Campo rotulo="Máximo no total"><Entrada type="number" min={1} value={d.total} onChange={(e) => setD({ ...d, total: e.target.value })} /></Campo>
            </div>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Começa em (opcional)"><Entrada type="datetime-local" value={d.starts} onChange={(e) => setD({ ...d, starts: e.target.value })} /></Campo>
                <Campo rotulo="Termina em (opcional)"><Entrada type="datetime-local" value={d.ends} onChange={(e) => setD({ ...d, ends: e.target.value })} /></Campo>
            </div>
            <div className="flex items-center gap-2">
                <Botao onClick={salvar} disabled={ocupado !== null || !alterado}><span className="flex items-center gap-1"><Save size={13} /> {ocupado === 'salvar' ? 'Salvando…' : 'Salvar'}</span></Botao>
                {personalizada && regra.times === 0 && <Botao variante="perigo" onClick={apagar} disabled={ocupado !== null}><span className="flex items-center gap-1"><Trash2 size={13} /> Apagar</span></Botao>}
            </div>
        </Cartao>
    )
}

function NovaTarefa({ eventos, aoCriar, aoCancelar }: { eventos: Evento[]; aoCriar: () => Promise<void>; aoCancelar: () => void }) {
    const cor = useCorAdmin()
    const [evento, setEvento] = useState(eventos[0]?.event || '')
    const [nome, setNome] = useState('')
    const [pontos, setPontos] = useState('10')
    const [dia, setDia] = useState('')
    const [total, setTotal] = useState('')
    const [inicio, setInicio] = useState('')
    const [fim, setFim] = useState('')
    const [ocupado, setOcupado] = useState(false)
    const ev = eventos.find((e) => e.event === evento)
    const criar = async () => {
        const msg = validateRule({ label: nome, points: pontos, dailyLimit: dia, maxTotal: total, startsAt: deLocal(inicio), endsAt: deLocal(fim) }, { requireLabel: true })
        if (msg) { toast.error(msg); return }
        setOcupado(true)
        try {
            await callAdminApi('/api/admin/points', { action: 'new_rule', event: evento, label: nome, points: Number(pontos), daily_limit: dia, max_total: total, starts_at: deLocal(inicio), ends_at: deLocal(fim) })
            toast.success('Tarefa criada!'); await aoCriar()
        } catch (e: any) { toast.error(erro(e, 'Erro ao criar')) }
        setOcupado(false)
    }
    return (
        <Cartao>
            <Titulo sub="Se já existe uma tarefa para o mesmo evento, a nova soma com ela — serve para campanhas e penalidades (pontos negativos).">Nova tarefa</Titulo>
            <Campo rotulo="O que a pessoa faz" ><select value={evento} onChange={(e) => setEvento(e.target.value)} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>{eventos.map((e) => <option key={e.event} value={e.event}>{e.label}</option>)}</select></Campo>
            {ev?.description && <p className="text-[11px]" style={{ color: cor.sub }}>{ev.description}</p>}
            <Campo rotulo="Nome da tarefa (a pessoa vê)"><Entrada value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Compra na Black Friday" /></Campo>
            <div className="grid grid-cols-3 gap-2">
                <Campo rotulo="Pontos por vez"><Entrada type="number" value={pontos} onChange={(e) => setPontos(e.target.value)} /></Campo>
                <Campo rotulo="Máximo por dia"><Entrada type="number" min={1} value={dia} onChange={(e) => setDia(e.target.value)} /></Campo>
                <Campo rotulo="Máximo no total"><Entrada type="number" min={1} value={total} onChange={(e) => setTotal(e.target.value)} /></Campo>
            </div>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Começa em (opcional)"><Entrada type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} /></Campo>
                <Campo rotulo="Termina em (opcional)"><Entrada type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} /></Campo>
            </div>
            <div className="flex gap-2">
                <Botao onClick={criar} disabled={ocupado}>{ocupado ? 'Criando…' : 'Criar tarefa'}</Botao>
                <Botao variante="suave" onClick={aoCancelar}>Cancelar</Botao>
            </div>
        </Cartao>
    )
}

function Sinais({ tipo, sinais, recarregar }: { tipo: Exclude<PointsArea, 'pessoa'>; sinais: Sinal[]; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const info = OUTDOOR_INFO[tipo as OutdoorKind]
    const meus = sinais.filter((s) => s.kind === tipo).sort((a, b) => a.sort_order - b.sort_order)
    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub={`${info.subtitle}. ${AREA_INFO[tipo].hint}. A pontuação de cada item é a soma de peso × número de cada sinal, recalculada a cada 5 minutos e ao salvar.`}>{info.title}</Titulo>
            </Cartao>
            {meus.length === 0 ? <Cartao><p className="text-[12px]" style={{ color: cor.sub }}>Este tipo ainda não tem sinais.</p></Cartao> : meus.map((s) => <CartaoSinal key={`${s.kind}.${s.signal}`} sinal={s} recarregar={recarregar} />)}
        </div>
    )
}

function CartaoSinal({ sinal, recarregar }: { sinal: Sinal; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const base = { weight: String(sinal.weight), max: sinal.max_units == null ? '' : String(sinal.max_units), active: sinal.is_active, rolls: sinal.rolls_up }
    const [d, setD] = useState(base)
    const [ocupado, setOcupado] = useState(false)
    const alterado = JSON.stringify(d) !== JSON.stringify(base)
    const penalidade = Number(d.weight) < 0
    const salvar = async () => {
        const msg = validateSignal({ weight: d.weight, maxUnits: d.max })
        if (msg) { toast.error(msg); return }
        setOcupado(true)
        try {
            const r = await callAdminApi<{ refresh_error?: string | null }>('/api/admin/points', { action: 'save_signal', kind: sinal.kind, signal: sinal.signal, weight: Number(d.weight), max_units: d.max, is_active: d.active, rolls_up: d.rolls })
            if (r.refresh_error) toast.error('Salvo, mas a recontagem falhou: ' + r.refresh_error); else toast.success('Salvo e recalculado!')
            await recarregar()
        } catch (e: any) { toast.error(erro(e, 'Erro ao salvar')) }
        setOcupado(false)
    }
    return (
        <Cartao>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-[13.5px] font-black" style={{ color: cor.texto }}>{sinal.label}</p>
                    <p className="text-[11px]" style={{ color: cor.sub }}>{penalidade ? 'Penalidade: tira pontos de cada unidade.' : 'Pontos por cada unidade.'}</p>
                </div>
                <Chip ativo={d.active} onClick={() => setD({ ...d, active: !d.active })}>Valendo</Chip>
            </div>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Peso (pontos por unidade)"><Entrada type="number" step="any" value={d.weight} onChange={(e) => setD({ ...d, weight: e.target.value })} /></Campo>
                <Campo rotulo="Teto de unidades"><Entrada type="number" step="any" min={0} value={d.max} onChange={(e) => setD({ ...d, max: e.target.value })} /></Campo>
            </div>
            <Chip ativo={d.rolls} onClick={() => setD({ ...d, rolls: !d.rolls })}>Também soma no total do dono</Chip>
            <div><Botao onClick={salvar} disabled={ocupado || !alterado}>{ocupado ? 'Salvando…' : 'Salvar e recalcular'}</Botao></div>
        </Cartao>
    )
}

function NiveisLoja({ recarregar }: { recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const [dados, setDados] = useState<VisaoNiveis | null>(null)
    const [ligado, setLigado] = useState(true)
    const [dias, setDias] = useState('7')
    const [ocupado, setOcupado] = useState(false)

    const carregar = useCallback(async () => {
        try {
            const o = await callAdminApi<VisaoNiveis>('/api/admin/store-levels', { action: 'overview' })
            setDados(o); setLigado(o.settings?.enabled !== false); setDias(String(o.settings?.drop_after_days ?? 7))
        } catch (e: any) { toast.error(erro(e, 'Erro ao carregar os níveis')) }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    if (!dados) return <Esqueleto className="h-40 w-full rounded-3xl" />
    const alterado = ligado !== (dados.settings?.enabled !== false) || dias !== String(dados.settings?.drop_after_days ?? 7)
    const salvarRegra = async () => {
        const msg = validateLevelSettings({ dropAfterDays: Math.round(Number(dias)) })
        if (msg) { toast.error(msg); return }
        setOcupado(true)
        try { await callAdminApi('/api/admin/store-levels', { action: 'save_settings', enabled: ligado, drop_after_days: Math.round(Number(dias)) }); toast.success('Regra salva e lojas recalculadas!'); await carregar(); await recarregar() }
        catch (e: any) { toast.error(erro(e, 'Erro ao salvar')) }
        setOcupado(false)
    }
    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="O nível vem dos pontos do Outdoor de lojas. Sobe na hora; desce só um degrau por vez, depois de ficar abaixo da linha pelos dias abaixo.">Níveis da loja (moldura do logo)</Titulo>
                <div className="flex flex-wrap items-end gap-3">
                    <Chip ativo={ligado} onClick={() => setLigado(!ligado)}>Molduras ligadas</Chip>
                    <Campo rotulo="Dias abaixo da linha para descer"><Entrada inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, ''))} style={{ width: 110 }} /></Campo>
                    <Botao onClick={salvarRegra} disabled={!alterado || ocupado}>{ocupado ? 'Salvando…' : 'Salvar regra'}</Botao>
                </div>
            </Cartao>
            {dados.levels.map((l) => <CartaoNivel key={`${l.level}-${l.name}-${l.min_points}-${(l.colors || []).join('')}-${l.is_active}-${l.animated}`} nivel={l} quantas={dados.per_level[String(l.level)] || 0} recarregar={async () => { await carregar(); await recarregar() }} />)}
            <span className="hidden" style={{ color: cor.texto }} />
        </div>
    )
}

function CartaoNivel({ nivel, quantas, recarregar }: { nivel: Nivel; quantas: number; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const base = { name: nivel.name, min: String(nivel.min_points), colors: (nivel.colors || []).join(', '), animated: nivel.animated, active: nivel.is_active }
    const [d, setD] = useState(base)
    const [ocupado, setOcupado] = useState(false)
    const alterado = JSON.stringify(d) !== JSON.stringify(base)
    const cores = parseColorsInput(d.colors)
    const salvar = async () => {
        const msg = validateLevelEdit({ level: nivel.level, name: d.name, minPoints: Math.round(Number(d.min)), colors: cores, animated: d.animated, isActive: d.active })
        if (msg) { toast.error(msg); return }
        setOcupado(true)
        try {
            const r = await callAdminApi<{ refresh_error?: string | null }>('/api/admin/store-levels', { action: 'save_level', level: nivel.level, name: d.name, min_points: Math.round(Number(d.min)), colors: cores, animated: d.animated, is_active: d.active })
            if (r.refresh_error) toast.error('Salvo, mas a recontagem falhou: ' + r.refresh_error); else toast.success('Nível salvo e lojas recalculadas!')
            await recarregar()
        } catch (e: any) { toast.error(erro(e, 'Erro ao salvar')) }
        setOcupado(false)
    }
    return (
        <Cartao>
            <div className="flex items-center gap-3">
                <span className="p-1 rounded-2xl flex-shrink-0" style={{ background: cores.length >= 2 ? `conic-gradient(${[...cores, cores[0]].join(', ')})` : cores[0] || 'transparent' }}>
                    <span className="block w-11 h-11 rounded-xl" style={{ background: cor.cinza }} />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-black" style={{ color: cor.texto }}>Nível {nivel.level} · {d.name || '—'}</p>
                    <p className="text-[11px]" style={{ color: cor.sub }}>{quantas} {quantas === 1 ? 'loja' : 'lojas'} agora</p>
                </div>
                <Botao onClick={salvar} disabled={!alterado || ocupado}>{ocupado ? '…' : 'Salvar'}</Botao>
            </div>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Nome"><Entrada value={d.name} maxLength={24} onChange={(e) => setD({ ...d, name: e.target.value })} /></Campo>
                <Campo rotulo="Pontos mínimos (Outdoor)"><Entrada inputMode="numeric" value={d.min} disabled={nivel.level === 0} onChange={(e) => setD({ ...d, min: e.target.value.replace(/\D/g, '') })} /></Campo>
            </div>
            <Campo rotulo="Cores da moldura (separadas por vírgula; vazio = sem moldura)"><Entrada value={d.colors} onChange={(e) => setD({ ...d, colors: e.target.value })} /></Campo>
            <div className="flex flex-wrap gap-2">
                <Chip ativo={d.animated} onClick={() => setD({ ...d, animated: !d.animated })}>Moldura animada</Chip>
                {nivel.level !== 0 && <Chip ativo={d.active} onClick={() => setD({ ...d, active: !d.active })}>Nível ligado</Chip>}
            </div>
        </Cartao>
    )
}

function PerfilTotal({ ajustes, recarregar }: { ajustes: Ajustes; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const [comparacao, setComparacao] = useState<Comparacao | null>(null)
    const [carregando, setCarregando] = useState(true)
    const [ocupado, setOcupado] = useState<'salvar' | 'recalcular' | null>(null)
    const [usarTotal, setUsarTotal] = useState(ajustes.use_total_score)
    const [passo, setPasso] = useState(pct(ajustes.diversity_step))
    const [maximo, setMaximo] = useState(pct(ajustes.diversity_max))
    const [parcela, setParcela] = useState(pct(ajustes.diversity_max_share))
    const [minimo, setMinimo] = useState(String(ajustes.diversity_min_points))
    const [sim, setSim] = useState<Record<PointsArea, string>>(() => Object.fromEntries(POINTS_AREAS.map((a) => [a, a === 'pessoa' ? '100' : a === 'lojas' ? '80' : a === 'motoristas' ? '60' : '0'])) as Record<PointsArea, string>)

    const carregarComparacao = useCallback(async () => {
        try { setComparacao(await callAdminApi<Comparacao>('/api/admin/points', { action: 'compare' })) }
        catch (e: any) { toast.error(erro(e, 'Erro ao comparar')) }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregarComparacao() }, [carregarComparacao, ajustes.refreshed_at])

    const cfg = { step: pctNum(passo), max: pctNum(maximo), maxShare: pctNum(parcela), minPoints: Math.round(Number(minimo)) }
    const resultado = computeScore(Object.fromEntries(POINTS_AREAS.map((a) => [a, Number(sim[a]) || 0])) as Record<PointsArea, number>, cfg)
    const alterado = usarTotal !== ajustes.use_total_score || cfg.step !== ajustes.diversity_step || cfg.max !== ajustes.diversity_max || cfg.maxShare !== ajustes.diversity_max_share || cfg.minPoints !== ajustes.diversity_min_points

    const salvar = async () => {
        const msg = validateDiversity(cfg)
        if (msg) { toast.error(msg); return }
        if (usarTotal && !ajustes.use_total_score && !window.confirm('Ligar o total novo muda a ordem do Outdoor iUser e de “Melhores perfis” para todo mundo, agora. Continuar?')) return
        setOcupado('salvar')
        try {
            await callAdminApi('/api/admin/points', { action: 'save_settings', use_total_score: usarTotal, diversity_step: cfg.step, diversity_max: cfg.max, diversity_max_share: cfg.maxShare, diversity_min_points: cfg.minPoints })
            toast.success('Configurações salvas e recalculadas!'); await recarregar(); await carregarComparacao()
        } catch (e: any) { toast.error(erro(e, 'Erro ao salvar')) }
        setOcupado(null)
    }
    const recalcular = async () => {
        setOcupado('recalcular')
        try { await callAdminApi('/api/admin/points', { action: 'refresh' }); toast.success('Recalculado!'); await recarregar(); await carregarComparacao() }
        catch (e: any) { toast.error(erro(e, 'Erro ao recalcular')) }
        setOcupado(null)
    }

    const lista = (titulo: string, linhas: Comparacao['today'], mostrarAntes: boolean) => (
        <div className="flex flex-col gap-1.5 min-w-0">
            <p className="text-[12px] font-black" style={{ color: cor.texto }}>{titulo}</p>
            {linhas.length === 0 ? <p className="text-[11px]" style={{ color: cor.sub }}>Ninguém ainda.</p> : linhas.map((r) => (
                <div key={r.profile_id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate" style={{ color: cor.texto }}><b>{r.rank}.</b> {r.name || 'Perfil'}</span>
                    <span className="flex items-center gap-1.5 flex-shrink-0">
                        {mostrarAntes && r.was != null && r.was !== r.rank && <span style={{ color: r.was > r.rank ? cor.verde : cor.vermelho }}>{r.was > r.rank ? '▲' : '▼'} era {r.was}º</span>}
                        {mostrarAntes && r.was == null && <span style={{ color: '#2563eb' }}>novo no topo</span>}
                        <b style={{ color: '#f97316' }}>{r.total.toLocaleString('pt-BR')}</b>
                    </span>
                </div>
            ))}
        </div>
    )

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="O total novo soma os pontos da pessoa com o que as áreas dela rendem, mais um bônus de diversidade para quem usa mais de uma área. Roda ao lado do ranking de hoje: compare e só então ligue a chave.">Total do perfil</Titulo>
                <Chip ativo={usarTotal} onClick={() => setUsarTotal(!usarTotal)}>Usar o total novo no Outdoor iUser e em “Melhores perfis”</Chip>
                <p className="text-[11px]" style={{ color: usarTotal ? '#b45309' : cor.sub }}>{usarTotal ? 'Ligada: o ranking público já usa o total novo.' : 'Desligada: o ranking público segue como hoje.'}</p>
            </Cartao>
            <Cartao>
                <Titulo>Bônus de diversidade</Titulo>
                <div className="grid grid-cols-2 gap-2">
                    <Campo rotulo="Bônus por área extra (%)"><Entrada inputMode="decimal" value={passo} onChange={(e) => setPasso(e.target.value)} /></Campo>
                    <Campo rotulo="Bônus máximo (%)"><Entrada inputMode="decimal" value={maximo} onChange={(e) => setMaximo(e.target.value)} /></Campo>
                    <Campo rotulo="Maior área até (% do total)"><Entrada inputMode="decimal" value={parcela} onChange={(e) => setParcela(e.target.value)} /></Campo>
                    <Campo rotulo="Pontos para a área contar"><Entrada type="number" min={1} value={minimo} onChange={(e) => setMinimo(e.target.value)} /></Campo>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <Botao onClick={salvar} disabled={ocupado !== null || !alterado}><span className="flex items-center gap-1"><Save size={13} /> {ocupado === 'salvar' ? 'Salvando…' : 'Salvar e recalcular'}</span></Botao>
                    <Botao variante="suave" onClick={recalcular} disabled={ocupado !== null}><span className="flex items-center gap-1"><RefreshCw size={13} /> {ocupado === 'recalcular' ? 'Recalculando…' : 'Recalcular agora'}</span></Botao>
                </div>
                <p className="text-[10.5px]" style={{ color: cor.sub }}>{ajustes.refreshed_at ? `Última recontagem: ${new Date(ajustes.refreshed_at).toLocaleString('pt-BR')} (automática a cada 5 min)` : 'Ainda não foi recalculado'}</p>
            </Cartao>
            <Cartao>
                <Titulo sub="Digite os pontos de uma pessoa em cada área para ver o total com as regras acima. Não grava nada.">Simulador</Titulo>
                <div className="grid grid-cols-2 gap-2">
                    {POINTS_AREAS.map((a) => <Campo key={a} rotulo={AREA_INFO[a].label}><Entrada type="number" value={sim[a]} onChange={(e) => setSim({ ...sim, [a]: e.target.value })} /></Campo>)}
                </div>
                <p className="text-[12px]" style={{ color: cor.texto }}>Soma <b>{resultado.raw.toLocaleString('pt-BR')}</b> · {resultado.activeAreas} {resultado.activeAreas === 1 ? 'área ativa' : 'áreas ativas'} · bônus <b>{bonusLabel(resultado.bonusPct) || 'nenhum'}</b> → total <b style={{ color: '#f97316' }}>{resultado.total.toLocaleString('pt-BR')} pts</b></p>
            </Cartao>
            <Cartao>
                <Titulo>Ranking de hoje × com o total novo</Titulo>
                {carregando ? <Esqueleto className="h-24 w-full rounded-2xl" /> : comparacao && (
                    <div className="grid grid-cols-2 gap-3">
                        {lista('Hoje (só os pontos da pessoa)', comparacao.today, false)}
                        {lista('Com o total novo', comparacao.next, true)}
                    </div>
                )}
            </Cartao>
        </div>
    )
}
