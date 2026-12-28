'use client'
// Graduação (Administrador, v4): níveis (criar, editar, ordenar, ligar/desligar), pessoas (nível concedido, comissão personalizada,
// rede e histórico), auditoria e ajustes. Tudo passa por /api/admin/graduation; as regras de verdade ficam no banco.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { callAdminApi } from '@/lib/callAdminApi'
import { bpToPercent, formatCents, formatPercent, SOURCE_LABELS, type EffectiveCommission, type GraduationHistoryItem, type NetworkChild, type NetworkLevel } from '@/lib/graduation'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'

interface Visao {
    settings: { max_commission_bp: number; postpaid_reference_cents: number }
    plans: { code: string; name: string; price_cents: number }[] | null
    levels: NetworkLevel[]
}
interface Pessoa {
    user: { id: string; name: string | null; email: string | null; profileSlug: string | null; avatarUrl: string | null; createdAt: string; uplineId: string | null }
    current_level: NetworkLevel
    highest_level: NetworkLevel | null
    manual_level: NetworkLevel | null
    level_achieved_at: string | null
    direct_referrals: number
    total_network: number
    standard_prepaid_bp: number
    standard_postpaid_bp: number
    custom_enabled: boolean
    custom_prepaid_bp: number | null
    custom_postpaid_bp: number | null
    effective_prepaid: EffectiveCommission
    effective_postpaid: EffectiveCommission
    history: (GraduationHistoryItem & { by: string | null })[]
}
interface Registro { id: string; action: string; old: Record<string, any> | null; new: Record<string, any> | null; reason: string | null; at: string; actor: string | null; actorSlug: string | null; target: string | null; targetSlug: string | null }

const api = <T,>(action: string, payload: Record<string, unknown> = {}) => callAdminApi<T>('/api/admin/graduation', { action, payload })
const erro = (e: unknown, f: string) => (e instanceof Error && e.message ? e.message : f)

export default function GraduacaoV4() {
    const [visao, setVisao] = useState<Visao | null>(null)
    const [carregando, setCarregando] = useState(true)
    const carregar = useCallback(async () => {
        try { setVisao(await api<Visao>('overview')) } catch (e) { toast.error(erro(e, 'Erro ao carregar a graduação')) }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregar() }, [carregar])
    const cor = useCorAdmin()
    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />
    if (!visao) return <Cartao><Vazio texto="Não foi possível carregar a graduação. Confira se a migration foi aplicada." /></Cartao>
    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Níveis que definem a comissão de cada pessoa por indicar. Quem sobe de nível nunca perde; a comissão personalizada não muda o nível.">Graduação e comissões</Titulo>
                <p className="text-[11px]" style={{ color: cor.sub }}>Teto de comissão atual: {formatPercent(visao.settings.max_commission_bp)}</p>
            </Cartao>
            <Niveis visao={visao} recarregar={carregar} />
            <Pessoas visao={visao} />
            <Auditoria visao={visao} />
            <Ajustes visao={visao} recarregar={carregar} />
        </div>
    )
}

// ---------- níveis
function Niveis({ visao, recarregar }: { visao: Visao; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const [editando, setEditando] = useState<NetworkLevel | 'novo' | null>(null)
    const [ocupado, setOcupado] = useState<string | null>(null)
    const rodar = async (chave: string, fn: () => Promise<unknown>, ok: string) => {
        setOcupado(chave)
        try { await fn(); toast.success(ok); await recarregar() } catch (e) { toast.error(erro(e, 'Não foi possível salvar')) }
        setOcupado(null)
    }
    const mover = (i: number, d: -1 | 1) => {
        const ids = visao.levels.map((l) => l.id)
        const t = i + d
        if (t < 0 || t >= ids.length) return
        ;[ids[i], ids[t]] = [ids[t], ids[i]]
        void rodar(`mover-${i}`, () => api('reorder', { ids }), 'Ordem atualizada')
    }
    return (
        <Cartao>
            <div className="flex items-center justify-between gap-2">
                <Titulo sub="O primeiro nível ativo é o inicial (0 XP). Cada nível pede mais XP do Recrutador que o anterior.">Níveis</Titulo>
                <Botao onClick={() => setEditando('novo')}><span className="flex items-center gap-1"><Plus size={13} /> Criar nível</span></Botao>
            </div>
            {visao.levels.map((l, i) => (
                <div key={l.id} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda, opacity: l.is_active ? 1 : 0.6 }}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black text-white flex-shrink-0" style={{ background: l.border_color || cor.cinza }}>{i + 1}</span>
                            <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{l.icon ? `${l.icon} ` : ''}{l.name}</p>
                            {!l.is_active && <span className="text-[10px] font-black px-2 py-0.5 rounded-full" style={{ background: '#ef444420', color: cor.vermelho }}>desativado</span>}
                        </div>
                        <div className="flex items-center gap-1">
                            <button disabled={i === 0 || ocupado !== null} onClick={() => mover(i, -1)} aria-label="Subir" className="w-8 h-8 rounded-full flex items-center justify-center disabled:opacity-30" style={{ background: cor.fundo, color: cor.texto }}><ArrowUp size={14} /></button>
                            <button disabled={i === visao.levels.length - 1 || ocupado !== null} onClick={() => mover(i, 1)} aria-label="Descer" className="w-8 h-8 rounded-full flex items-center justify-center disabled:opacity-30" style={{ background: cor.fundo, color: cor.texto }}><ArrowDown size={14} /></button>
                            <button onClick={() => setEditando(l)} className="text-[11px] font-black px-3 py-1.5 rounded-full" style={{ background: '#f9731620', color: '#f97316' }}>Editar</button>
                            <button disabled={ocupado !== null} onClick={() => rodar(`ativo-${l.id}`, () => api('save_level', { id: l.id, data: { isActive: !l.is_active } }), l.is_active ? 'Nível desativado' : 'Nível ativado')} className="text-[11px] font-black px-3 py-1.5 rounded-full disabled:opacity-50" style={{ background: l.is_active ? '#ef444418' : '#10b98118', color: l.is_active ? cor.vermelho : cor.verde }}>{l.is_active ? 'Desativar' : 'Ativar'}</button>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <Dado rotulo="Comissão pré-pago" valor={formatPercent(l.commission_prepaid_bp)} />
                        <Dado rotulo="Comissão pós-pago" valor={formatPercent(l.commission_postpaid_bp)} />
                        <Dado rotulo="Requisito" valor={l.min_track_xp === 0 ? '0 XP (entrada)' : `${l.min_track_xp.toLocaleString('pt-BR')} XP`} />
                        <Dado rotulo="Pessoas no nível" valor={String(l.users ?? 0)} />
                    </div>
                </div>
            ))}
            {editando && <FormNivel nivel={editando === 'novo' ? null : editando} aoFechar={() => setEditando(null)} aoSalvar={async () => { setEditando(null); await recarregar() }} />}
        </Cartao>
    )
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
    const cor = useCorAdmin()
    return (
        <div>
            <p className="text-[9.5px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{rotulo}</p>
            <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{valor}</p>
        </div>
    )
}

const ESTILO_BORDA = [['solid', 'Simples'], ['double', 'Dupla'], ['dashed', 'Tracejada'], ['glow', 'Brilho'], ['gradient', 'Degradê'], ['diamond', 'Diamante']] as const
const ESTILO_FUNDO = [['none', 'Sem fundo'], ['soft', 'Suave'], ['glass', 'Vidro'], ['gradient', 'Degradê']] as const
const ESTILO_SELO = [['pill', 'Pílula'], ['shield', 'Escudo'], ['ribbon', 'Faixa'], ['plain', 'Só texto']] as const

function FormNivel({ nivel, aoFechar, aoSalvar }: { nivel: NetworkLevel | null; aoFechar: () => void; aoSalvar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const [f, setF] = useState({
        name: nivel?.name ?? '',
        prepaid: nivel ? String(bpToPercent(nivel.commission_prepaid_bp)) : '',
        postpaid: nivel ? String(bpToPercent(nivel.commission_postpaid_bp)) : '',
        xp: nivel ? String(nivel.min_track_xp ?? 0) : '',
        min: nivel ? String(nivel.min_direct_referrals) : '',
        isActive: nivel?.is_active ?? true,
        border_style: nivel?.border_style ?? 'solid',
        border_color: nivel?.border_color ?? '#94a3b8',
        border_colors: nivel?.border_colors?.length ? nivel.border_colors : ['#67e8f9', '#a5b4fc'],
        background_style: nivel?.background_style ?? 'none',
        badge_style: nivel?.badge_style ?? 'pill',
        icon: nivel?.icon ?? '',
        description: nivel?.description ?? '',
    })
    const [salvando, setSalvando] = useState(false)
    const usaDegrade = f.border_style === 'gradient' || f.border_style === 'diamond'
    const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
    const salvar = async () => {
        setSalvando(true)
        try {
            await api('save_level', {
                id: nivel?.id ?? null,
                data: {
                    name: f.name, prepaidPercent: f.prepaid, postpaidPercent: f.postpaid === '' ? f.prepaid : f.postpaid,
                    minDirectReferrals: f.min === '' ? 0 : f.min, minTrackXp: f.xp === '' ? 0 : f.xp, isActive: f.isActive,
                    border_style: f.border_style, border_color: f.border_color, border_colors: usaDegrade ? f.border_colors : [],
                    background_style: f.background_style, badge_style: f.badge_style, icon: f.icon, description: f.description,
                },
            })
            toast.success(nivel ? 'Nível atualizado' : 'Nível criado')
            await aoSalvar()
        } catch (e) { toast.error(erro(e, 'Não foi possível salvar')) }
        setSalvando(false)
    }
    const select = (v: string, on: (x: string) => void, ops: readonly (readonly [string, string])[]) => (
        <select value={v} onChange={(e) => on(e.target.value)} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.fundo, color: cor.texto, border: `1px solid ${cor.borda}` }}>
            {ops.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}
        </select>
    )
    return (
        <div className="rounded-2xl p-3 flex flex-col gap-3" style={{ background: cor.fundo, border: `1px solid ${cor.borda}` }}>
            <p className="text-[13px] font-black" style={{ color: cor.texto }}>{nivel ? `Editar ${nivel.name}` : 'Novo nível'}</p>
            <Campo rotulo="Nome"><Entrada value={f.name} maxLength={40} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Ouro" /></Campo>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Comissão pré-pago (%)"><Entrada inputMode="decimal" value={f.prepaid} onChange={(e) => set('prepaid', e.target.value)} /></Campo>
                <Campo rotulo="Comissão pós-pago (%)"><Entrada inputMode="decimal" value={f.postpaid} onChange={(e) => set('postpaid', e.target.value)} placeholder="igual ao pré" /></Campo>
            </div>
            <Campo rotulo="XP do Recrutador para chegar"><Entrada inputMode="numeric" value={f.xp} onChange={(e) => set('xp', e.target.value.replace(/\D/g, ''))} placeholder="0" /></Campo>
            <Campo rotulo="Indicados diretos (só para exibir)"><Entrada inputMode="numeric" value={f.min} onChange={(e) => set('min', e.target.value.replace(/\D/g, ''))} placeholder="0" /></Campo>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Borda">{select(f.border_style, (v) => set('border_style', v as typeof f.border_style), ESTILO_BORDA)}</Campo>
                <Campo rotulo="Cor da borda"><input type="color" value={f.border_color} onChange={(e) => set('border_color', e.target.value)} className="w-full h-10 rounded-2xl" /></Campo>
            </div>
            {usaDegrade && (
                <Campo rotulo="Cores do degradê (2 a 4)">
                    <div className="flex items-center gap-2 flex-wrap">
                        {f.border_colors.map((c, i) => <input key={i} type="color" value={c} onChange={(e) => set('border_colors', f.border_colors.map((x, j) => (j === i ? e.target.value : x)))} className="w-10 h-10 rounded-xl" />)}
                        {f.border_colors.length < 4 && <Botao variante="suave" onClick={() => set('border_colors', [...f.border_colors, '#f0abfc'])}>+ cor</Botao>}
                        {f.border_colors.length > 2 && <Botao variante="suave" onClick={() => set('border_colors', f.border_colors.slice(0, -1))}>− cor</Botao>}
                    </div>
                </Campo>
            )}
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Fundo">{select(f.background_style, (v) => set('background_style', v as typeof f.background_style), ESTILO_FUNDO)}</Campo>
                <Campo rotulo="Selo">{select(f.badge_style, (v) => set('badge_style', v as typeof f.badge_style), ESTILO_SELO)}</Campo>
            </div>
            <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Ícone (opcional)"><Entrada value={f.icon} maxLength={4} onChange={(e) => set('icon', e.target.value)} placeholder="🥇" /></Campo>
                <Campo rotulo="Status">{select(f.isActive ? '1' : '0', (v) => set('isActive', v === '1'), [['1', 'Ativo'], ['0', 'Desativado']])}</Campo>
            </div>
            <Campo rotulo="Descrição (opcional)"><Entrada value={f.description} maxLength={300} onChange={(e) => set('description', e.target.value)} /></Campo>
            <div className="flex gap-2">
                <Botao variante="suave" onClick={aoFechar}>Cancelar</Botao>
                <Botao onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar nível'}</Botao>
            </div>
        </div>
    )
}

// ---------- pessoas
function Pessoas({ visao }: { visao: Visao }) {
    const cor = useCorAdmin()
    const [slug, setSlug] = useState('')
    const [dados, setDados] = useState<Pessoa | null>(null)
    const [carregando, setCarregando] = useState(false)
    const [nivelConcedido, setNivelConcedido] = useState('')
    const [pre, setPre] = useState('')
    const [pos, setPos] = useState('')
    const [motivo, setMotivo] = useState('')
    const [ocupado, setOcupado] = useState(false)
    const [registros, setRegistros] = useState<Registro[]>([])
    const ativos = visao.levels.filter((l) => l.is_active)

    const carregarId = useCallback(async (id: string) => {
        setCarregando(true)
        try {
            const [u, l] = await Promise.all([api<Pessoa>('user', { userId: id }), api<{ logs: Registro[] }>('logs', { userId: id, limit: 15 })])
            setDados(u); setRegistros(l.logs)
            setPre(u.custom_enabled && u.custom_prepaid_bp !== null ? String(bpToPercent(u.custom_prepaid_bp)) : '')
            setPos(u.custom_enabled && u.custom_postpaid_bp !== null ? String(bpToPercent(u.custom_postpaid_bp)) : '')
        } catch (e) { toast.error(erro(e, 'Erro ao carregar a pessoa')) }
        setCarregando(false)
    }, [])

    const buscar = async () => {
        const limpo = slug.trim().replace(/^@/, '')
        if (!limpo) return
        const { data: p } = await supabase.from('profiles').select('id').eq('profileSlug', limpo).maybeSingle()
        if (!p?.id) { toast.error('Perfil não encontrado'); return }
        void carregarId(p.id)
    }

    const acao = async (action: string, extra: Record<string, unknown>, ok: string) => {
        if (!dados) return
        setOcupado(true)
        try { await api(action, { userId: dados.user.id, reason: motivo, ...extra }); toast.success(ok); await carregarId(dados.user.id) }
        catch (e) { toast.error(erro(e, 'Não foi possível concluir')) }
        setOcupado(false)
    }

    return (
        <Cartao>
            <Titulo sub="Procure uma pessoa pelo @ do perfil para ver o nível, a comissão e a rede.">Pessoas</Titulo>
            <div className="flex gap-2">
                <Entrada value={slug} onChange={(e) => { setSlug(e.target.value); if (!e.target.value.trim()) setDados(null) }} placeholder="@ do perfil" onKeyDown={(e) => { if (e.key === 'Enter') void buscar() }} />
                <Botao onClick={buscar} disabled={!slug.trim() || carregando}>Buscar</Botao>
            </div>
            {carregando && <Esqueleto className="h-32 w-full rounded-2xl" />}
            {dados && !carregando && (
                <>
                    <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                        <p className="text-[13px] font-black" style={{ color: cor.texto }}>{dados.user.name || 'Sem nome'} <span className="font-medium text-[11px]" style={{ color: cor.sub }}>@{dados.user.profileSlug}</span></p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            <Dado rotulo="Nível atual" valor={dados.current_level.name} />
                            <Dado rotulo="Maior conquistado" valor={dados.highest_level?.name || '—'} />
                            <Dado rotulo="Nível concedido" valor={dados.manual_level?.name || '—'} />
                            <Dado rotulo="Indicações diretas" valor={String(dados.direct_referrals)} />
                            <Dado rotulo="Total da rede" valor={String(dados.total_network)} />
                            <Dado rotulo="Conquistou em" valor={dados.level_achieved_at ? new Date(dados.level_achieved_at).toLocaleDateString('pt-BR') : '—'} />
                            <Dado rotulo="Padrão (pré / pós)" valor={`${formatPercent(dados.standard_prepaid_bp)} / ${formatPercent(dados.standard_postpaid_bp)}`} />
                            <Dado rotulo="Efetiva (pré / pós)" valor={`${formatPercent(dados.effective_prepaid.commission_rate_bp)} / ${formatPercent(dados.effective_postpaid.commission_rate_bp)}`} />
                        </div>
                        <p className="text-[10.5px]" style={{ color: cor.sub }}>Origem (pré): {SOURCE_LABELS[dados.effective_prepaid.commission_source]} · (pós): {SOURCE_LABELS[dados.effective_postpaid.commission_source]}</p>
                    </div>
                    <Campo rotulo="Nível concedido (só eleva)">
                        <select value={nivelConcedido} onChange={(e) => setNivelConcedido(e.target.value)} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.fundo, color: cor.texto, border: `1px solid ${cor.borda}` }}>
                            <option value="">Escolha o nível…</option>
                            {ativos.map((l) => <option key={l.id} value={l.id}>{l.name} ({formatPercent(l.commission_prepaid_bp)})</option>)}
                        </select>
                    </Campo>
                    <div className="flex gap-2 flex-wrap">
                        <Botao onClick={() => acao('grant_level', { levelId: nivelConcedido }, 'Nível concedido')} disabled={ocupado || !nivelConcedido}>Conceder nível</Botao>
                        {dados.manual_level && <Botao variante="perigo" onClick={() => acao('remove_level', {}, 'Concessão removida')} disabled={ocupado}>Remover concessão</Botao>}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <Campo rotulo="Pré-pago (%)"><Entrada inputMode="decimal" value={pre} onChange={(e) => setPre(e.target.value)} /></Campo>
                        <Campo rotulo="Pós-pago (%)"><Entrada inputMode="decimal" value={pos} onChange={(e) => setPos(e.target.value)} /></Campo>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                        <Botao onClick={() => acao('set_commission', { prepaidPercent: pre, postpaidPercent: pos }, 'Comissão personalizada definida')} disabled={ocupado}>Definir comissão personalizada</Botao>
                        {dados.custom_enabled && <Botao variante="perigo" onClick={() => acao('clear_commission', {}, 'Comissão personalizada removida')} disabled={ocupado}>Remover personalizada</Botao>}
                    </div>
                    <Campo rotulo="Motivo (opcional, fica no histórico)"><Entrada value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} /></Campo>
                    <div className="flex flex-col gap-1">
                        <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Como chegou ao nível</p>
                        {dados.history.length === 0 ? <p className="text-[12px]" style={{ color: cor.sub }}>Ainda no nível inicial.</p> : dados.history.map((h, i) => (
                            <div key={i} className="text-[12px] flex justify-between gap-3">
                                <span style={{ color: cor.texto }}>{h.type === 'manual_grant' ? 'Concedido' : h.type === 'admin_change' ? 'Ajustado' : 'Subiu'}: {h.previous || '—'} → {h.new || '—'}{h.reason ? ` · ${h.reason}` : ''}{h.by ? ` · por ${h.by}` : ''}</span>
                                <span className="flex-shrink-0" style={{ color: cor.sub }}>{new Date(h.at).toLocaleDateString('pt-BR')}</span>
                            </div>
                        ))}
                    </div>
                    <Arvore raiz={dados.user.id} nome={dados.user.name || `@${dados.user.profileSlug}`} />
                    {registros.length > 0 && <Linhas registros={registros} niveis={visao.levels} />}
                </>
            )}
        </Cartao>
    )
}

// Árvore de convites: cada pessoa abre os convidados dela (carregados sob demanda, paginados).
function Arvore({ raiz, nome }: { raiz: string; nome: string }) {
    const cor = useCorAdmin()
    const [filhos, setFilhos] = useState<Record<string, NetworkChild[]>>({})
    const [abertos, setAbertos] = useState<Set<string>>(new Set())
    const [total, setTotal] = useState<Record<string, number>>({})
    const carregar = async (pai: string, offset: number) => {
        const r = await api<{ children: NetworkChild[] }>('tree', { userId: pai, offset, limit: 50 })
        const tot = Number((r.children[0] as { total_count?: number } | undefined)?.total_count ?? 0)
        setTotal((t) => ({ ...t, [pai]: tot }))
        setFilhos((f) => ({ ...f, [pai]: offset === 0 ? r.children : [...(f[pai] || []), ...r.children] }))
    }
    useEffect(() => { void carregar(raiz, 0).catch(() => {}) }, [raiz])
    const alternar = async (id: string) => {
        const n = new Set(abertos)
        if (n.has(id)) { n.delete(id); setAbertos(n); return }
        n.add(id); setAbertos(n)
        if (!filhos[id]) { try { await carregar(id, 0) } catch (e) { toast.error(erro(e, 'Erro ao carregar convidados')) } }
    }
    const linhas = (pai: string, nivel: number): React.ReactNode => (filhos[pai] || []).map((c) => (
        <div key={c.id}>
            <div className="flex items-center gap-2 py-1 text-[12px]" style={{ paddingLeft: nivel * 16 }}>
                {c.direct_count > 0
                    ? <button onClick={() => alternar(c.id)} className="w-5 font-black" style={{ color: '#f97316' }}>{abertos.has(c.id) ? '▾' : '▸'}</button>
                    : <span className="w-5" />}
                <span className="truncate" style={{ color: cor.texto }}>{c.name || `@${c.profile_slug}`}</span>
                <span className="text-[10px] truncate" style={{ color: cor.sub }}>{c.level_name ? `· ${c.level_name}` : ''}{c.direct_count ? ` · convidou ${c.direct_count}` : ''}</span>
            </div>
            {abertos.has(c.id) && linhas(c.id, nivel + 1)}
            {abertos.has(c.id) && (total[c.id] ?? 0) > (filhos[c.id]?.length ?? 0) && (
                <button onClick={() => carregar(c.id, filhos[c.id]?.length ?? 0)} className="text-[11px] font-black py-1" style={{ paddingLeft: (nivel + 1) * 16 + 20, color: '#f97316' }}>Carregar mais</button>
            )}
        </div>
    ))
    return (
        <div className="flex flex-col gap-1">
            <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Rede de {nome} ({total[raiz] ?? 0} convidados diretos)</p>
            <div className="max-h-[360px] overflow-y-auto">{linhas(raiz, 0)}</div>
        </div>
    )
}

function Linhas({ registros, niveis }: { registros: Registro[]; niveis: NetworkLevel[] }) {
    const cor = useCorAdmin()
    return (
        <div className="flex flex-col gap-1">
            <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Alterações recentes</p>
            {registros.map((g) => (
                <div key={g.id} className="text-[12px] flex justify-between gap-3">
                    <span style={{ color: cor.texto }}>{descrever(g, niveis)}{g.reason ? ` — ${g.reason}` : ''}</span>
                    <span className="flex-shrink-0" style={{ color: cor.sub }}>{new Date(g.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
            ))}
        </div>
    )
}

function nomeNivel(niveis: NetworkLevel[], id: unknown) { return niveis.find((l) => l.id === id)?.name || 'nível' }

function descrever(g: Registro, niveis: NetworkLevel[]): string {
    const quem = g.actor ? g.actor : g.actorSlug ? `@${g.actorSlug}` : 'Sistema'
    const alvo = g.target || (g.targetSlug ? `@${g.targetSlug}` : 'alguém')
    const pct = (bp: unknown) => (typeof bp === 'number' ? formatPercent(bp) : '—')
    switch (g.action) {
        case 'level_created': return `${quem} criou o nível ${g.new?.name}`
        case 'level_updated': {
            const m: string[] = []
            if (g.old && g.new) {
                if (g.old.commission_prepaid_bp !== g.new.commission_prepaid_bp) m.push(`pré ${pct(g.old.commission_prepaid_bp)} → ${pct(g.new.commission_prepaid_bp)}`)
                if (g.old.commission_postpaid_bp !== g.new.commission_postpaid_bp) m.push(`pós ${pct(g.old.commission_postpaid_bp)} → ${pct(g.new.commission_postpaid_bp)}`)
                if (g.old.is_active !== g.new.is_active) m.push(g.new.is_active ? 'ativou' : 'desativou')
                if (g.old.name !== g.new.name) m.push(`nome ${g.old.name} → ${g.new.name}`)
            }
            return `${quem} alterou ${g.new?.name}${m.length ? ': ' + m.join(', ') : ''}`
        }
        case 'levels_reordered': return `${quem} reordenou os níveis`
        case 'network_settings_changed': return `${quem} alterou os ajustes (teto ${pct(g.old?.max_commission_bp)} → ${pct(g.new?.max_commission_bp)})`
        case 'level_granted': return `${quem} concedeu ${nomeNivel(niveis, g.new)} para ${alvo}`
        case 'level_grant_removed': return `${quem} removeu o nível concedido de ${alvo}`
        case 'custom_commission_set': return `${quem} definiu comissão de ${alvo}: pré ${pct(g.new?.prepaid_bp)}, pós ${pct(g.new?.postpaid_bp)}`
        case 'custom_commission_cleared': return `${quem} removeu a comissão personalizada de ${alvo}`
        case 'level_auto_upgrade': return `${alvo} subiu automaticamente para ${nomeNivel(niveis, g.new)}`
        default: return `${quem}: ${g.action}`
    }
}

// ---------- auditoria
function Auditoria({ visao }: { visao: Visao }) {
    const [registros, setRegistros] = useState<Registro[] | null>(null)
    useEffect(() => {
        api<{ logs: Registro[] }>('logs', { limit: 100 }).then((r) => setRegistros(r.logs)).catch((e) => { toast.error(erro(e, 'Erro')); setRegistros([]) })
    }, [])
    return (
        <Cartao>
            <Titulo sub="Toda alteração de nível, comissão e ajuste, com quem fez.">Auditoria</Titulo>
            {registros === null ? <Esqueleto className="h-24 w-full rounded-2xl" />
                : registros.length === 0 ? <Vazio texto="Nada registrado ainda." />
                    : <Linhas registros={registros} niveis={visao.levels} />}
        </Cartao>
    )
}

// ---------- ajustes
function Ajustes({ visao, recarregar }: { visao: Visao; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    const [maxPct, setMaxPct] = useState(String(bpToPercent(visao.settings.max_commission_bp)))
    const [refReais, setRefReais] = useState(String(visao.settings.postpaid_reference_cents / 100))
    const [ocupado, setOcupado] = useState(false)
    const salvar = async () => {
        setOcupado(true)
        try { await api('settings', { maxPercent: maxPct, postpaidReferenceReais: refReais }); toast.success('Ajustes salvos'); await recarregar() }
        catch (e) { toast.error(erro(e, 'Não foi possível salvar')) }
        setOcupado(false)
    }
    const reavaliar = async () => {
        setOcupado(true)
        try { const r = await api<{ upgraded: number }>('recheck'); toast.success(r.upgraded ? `${r.upgraded} pessoa(s) subiram de nível` : 'Todo mundo já está no nível certo') }
        catch (e) { toast.error(erro(e, 'Não foi possível reavaliar')) }
        setOcupado(false)
    }
    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Nenhum nível nem comissão personalizada passa do teto. Padrão: 70%.">Limites e referências</Titulo>
                <div className="grid grid-cols-2 gap-2">
                    <Campo rotulo="Teto de comissão (%)"><Entrada inputMode="decimal" value={maxPct} onChange={(e) => setMaxPct(e.target.value)} /></Campo>
                    <Campo rotulo="Quitação do Pós-pago (R$, só referência)"><Entrada inputMode="decimal" value={refReais} onChange={(e) => setRefReais(e.target.value)} /></Campo>
                </div>
                <div><Botao onClick={salvar} disabled={ocupado}>{ocupado ? 'Salvando…' : 'Salvar ajustes'}</Botao></div>
            </Cartao>
            <Cartao>
                <Titulo sub="O preço do Pré-pago se edita na página Planos. A comissão incide sobre o valor realmente pago.">Planos (preço de base)</Titulo>
                {(visao.plans || []).map((p) => (
                    <div key={p.code} className="flex justify-between text-[13px]">
                        <span style={{ color: cor.texto }}>{p.name}</span>
                        <span className="font-black" style={{ color: cor.texto }}>{p.price_cents > 0 ? `${formatCents(p.price_cents)} / mês` : 'Grátis'}</span>
                    </div>
                ))}
            </Cartao>
            <Cartao>
                <Titulo sub="Já acontece sozinho a cada indicação nova e a cada edição de nível. Use só se algo parecer fora do lugar.">Reavaliar níveis</Titulo>
                <div><Botao variante="suave" onClick={reavaliar} disabled={ocupado}>Reavaliar agora</Botao></div>
            </Cartao>
        </div>
    )
}
