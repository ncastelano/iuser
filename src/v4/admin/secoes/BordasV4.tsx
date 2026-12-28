'use client'
// Bordas (Administrador, v4): catálogo das molduras de avatar — como cada uma é conquistada, prazos, cores e concessão.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import PlanRingFrameV4 from '../../perfil/PlanRingFrameV4'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { Plus, Save } from 'lucide-react'

interface Borda {
    id?: string; slug: string; name: string; description: string | null; colors: string[]; is_active: boolean
    grant_mode: 'auto_prepaid' | 'claim' | 'admin_only'; available_from: string | null; available_until: string | null
    requires_prepaid: boolean; for_hierarchy: boolean; required_level_id: string | null; required_track: string | null; required_rank: string | null
    sort_order: number; owners?: number; using?: number
}
interface Nivel { id: string; name: string; level_order: number }
interface Patente { track: string; code: string; name: string; sort_order: number }

const MODO: Record<Borda['grant_mode'], string> = {
    auto_prepaid: 'Entra sozinha ao assinar o Pré-pago (no prazo) e já passa a usar',
    claim: 'A pessoa resgata e escolhe se usa',
    admin_only: 'Só o administrador concede',
}
const NOVA: Borda = { slug: '', name: '', description: '', colors: ['#f97316', '#dc2626'], is_active: true, grant_mode: 'claim', available_from: null, available_until: null, requires_prepaid: false, for_hierarchy: false, required_level_id: null, required_track: null, required_rank: null, sort_order: 0 }
const paraInput = (iso: string | null) => {
    if (!iso) return ''
    const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
const doInput = (v: string) => (v ? new Date(v).toISOString() : null)
const erro = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback)

export default function BordasV4() {
    const cor = useCorAdmin()
    const [carregando, setCarregando] = useState(true)
    const [bordas, setBordas] = useState<Borda[]>([])
    const [niveis, setNiveis] = useState<Nivel[]>([])
    const [patentes, setPatentes] = useState<Patente[]>([])
    const [editando, setEditando] = useState<Borda | null>(null)
    const [salvando, setSalvando] = useState(false)
    const [perfil, setPerfil] = useState('')
    const [concedendo, setConcedendo] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        try {
            const r = await callAdminApi<{ borders: Borda[]; levels: Nivel[]; ranks: Patente[] }>('/api/admin/avatar-borders/list')
            setBordas(r.borders); setNiveis(r.levels || []); setPatentes(r.ranks || [])
        } catch (e) { toast.error(erro(e, 'Erro ao carregar as bordas')) }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const salvar = async () => {
        if (!editando) return
        setSalvando(true)
        try { await callAdminApi('/api/admin/avatar-borders/save', { ...editando }); toast.success('Borda salva!'); setEditando(null); await carregar() }
        catch (e) { toast.error(erro(e, 'Erro ao salvar')) }
        setSalvando(false)
    }
    const ligarDesligar = async (b: Borda) => {
        try { await callAdminApi('/api/admin/avatar-borders/save', { ...b, is_active: !b.is_active }); await carregar() }
        catch (e) { toast.error(erro(e, 'Erro')) }
    }
    const conceder = async (b: Borda, acao: 'grant' | 'revoke') => {
        if (!perfil.trim()) { toast.error('Informe o @ do perfil'); return }
        setConcedendo(b.id! + acao)
        try {
            const r = await callAdminApi<{ name: string }>('/api/admin/avatar-borders/grant', { borderId: b.id, profileSlug: perfil.replace(/^@/, ''), action: acao })
            toast.success(acao === 'grant' ? `Borda concedida a ${r.name}` : `Borda removida de ${r.name}`)
            await carregar()
        } catch (e) { toast.error(erro(e, 'Erro')) }
        setConcedendo(null)
    }

    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />

    const moldura = (cores: string[]) => (
        <span className="p-2 inline-flex flex-shrink-0">
            <PlanRingFrameV4 colors={cores.length >= 2 ? cores : undefined} width={3}>
                <span className="w-12 h-12 rounded-full inline-block" style={{ background: '#d1d5db' }} />
            </PlanRingFrameV4>
        </span>
    )

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <div className="flex items-center justify-between gap-3">
                    <Titulo sub="As bordas que existem e como cada uma é conquistada. As pessoas escolhem qual usar em Informações do perfil → Bordas.">Bordas de avatar</Titulo>
                    <Botao onClick={() => setEditando({ ...NOVA })}><span className="flex items-center gap-1"><Plus size={13} /> Nova</span></Botao>
                </div>
                <Campo rotulo="Conceder ou remover de um perfil (@)"><Entrada value={perfil} onChange={(e) => setPerfil(e.target.value)} placeholder="@perfil" /></Campo>
            </Cartao>

            {bordas.map((b) => (
                <Cartao key={b.id}>
                    <div className="flex items-center gap-3">
                        {moldura(b.colors)}
                        <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-black truncate" style={{ color: cor.texto }}>{b.name} <span className="text-[10px] font-bold" style={{ color: cor.sub }}>({b.slug})</span></p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{MODO[b.grant_mode]}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>
                                {b.owners} {b.owners === 1 ? 'pessoa tem' : 'pessoas têm'} · {b.using} {b.using === 1 ? 'usa' : 'usam'}
                                {b.available_until && ` · resgate até ${new Date(b.available_until).toLocaleDateString('pt-BR')}`}
                                {b.for_hierarchy && ' · toda a hierarquia'}{b.requires_prepaid && ' · exige Pré-pago'}
                                {b.required_level_id && ` · a partir do nível ${niveis.find((l) => l.id === b.required_level_id)?.name || '?'}`}
                                {b.required_rank && b.required_track && ` · patente ${b.required_rank} em ${b.required_track}`}
                            </p>
                        </div>
                        <Chip ativo={b.is_active} onClick={() => ligarDesligar(b)}>{b.is_active ? 'Ativa' : 'Inativa'}</Chip>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Botao variante="suave" onClick={() => setEditando({ ...b })}>Editar</Botao>
                        <Botao disabled={concedendo !== null} onClick={() => conceder(b, 'grant')}>{concedendo === b.id! + 'grant' ? 'Concedendo…' : 'Conceder ao perfil'}</Botao>
                        <Botao variante="suave" disabled={concedendo !== null} onClick={() => conceder(b, 'revoke')}>{concedendo === b.id! + 'revoke' ? 'Removendo…' : 'Remover do perfil'}</Botao>
                    </div>
                </Cartao>
            ))}

            {editando && (
                <Cartao>
                    <Titulo>{editando.id ? `Editar “${editando.name}”` : 'Nova borda'}</Titulo>
                    <div className="flex items-center gap-3">{moldura(editando.colors)}<p className="text-[11px]" style={{ color: cor.sub }}>Prévia com as cores abaixo</p></div>
                    <div className="grid grid-cols-2 gap-2">
                        <Campo rotulo="Nome"><Entrada value={editando.name} onChange={(e) => setEditando({ ...editando, name: e.target.value })} /></Campo>
                        <Campo rotulo={editando.id ? 'Slug (fixo)' : 'Slug (minúsculas, - e _)'}><Entrada value={editando.slug} disabled={!!editando.id} onChange={(e) => setEditando({ ...editando, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })} /></Campo>
                    </div>
                    <Campo rotulo="Descrição (aparece para a pessoa)"><Entrada value={editando.description || ''} onChange={(e) => setEditando({ ...editando, description: e.target.value })} /></Campo>
                    <Campo rotulo="Cores (de 2 a 12, na ordem em que giram)">
                        <div className="flex flex-wrap items-center gap-2">
                            {editando.colors.map((c, i) => (
                                <span key={i} className="flex items-center gap-1">
                                    <input type="color" value={c} onChange={(e) => setEditando({ ...editando, colors: editando.colors.map((x, k) => (k === i ? e.target.value : x)) })} className="w-9 h-9 rounded-lg p-0 border-0" />
                                    {editando.colors.length > 2 && <button onClick={() => setEditando({ ...editando, colors: editando.colors.filter((_, k) => k !== i) })} className="text-[11px] font-black" style={{ color: cor.vermelho }}>×</button>}
                                </span>
                            ))}
                            {editando.colors.length < 12 && <button onClick={() => setEditando({ ...editando, colors: [...editando.colors, '#ffffff'] })} className="px-3 py-1 rounded-full text-[11px] font-black" style={{ background: cor.borda, color: cor.texto }}>+ cor</button>}
                        </div>
                    </Campo>
                    <Campo rotulo="Como é conquistada">
                        <select value={editando.grant_mode} onChange={(e) => setEditando({ ...editando, grant_mode: e.target.value as Borda['grant_mode'] })} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                            {(Object.keys(MODO) as Borda['grant_mode'][]).map((m) => <option key={m} value={m}>{MODO[m]}</option>)}
                        </select>
                    </Campo>
                    <Campo rotulo="Nível mínimo da graduação para resgatar">
                        <select value={editando.required_level_id || ''} onChange={(e) => setEditando({ ...editando, required_level_id: e.target.value || null })} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                            <option value="">Sem exigência de nível</option>
                            {niveis.map((l) => <option key={l.id} value={l.id}>A partir do nível {l.name}</option>)}
                        </select>
                    </Campo>
                    <Campo rotulo="Patente de uma trilha para resgatar">
                        <select value={editando.required_track && editando.required_rank ? `${editando.required_track}:${editando.required_rank}` : ''} onChange={(e) => { const [t, r] = e.target.value ? e.target.value.split(':') : [null, null]; setEditando({ ...editando, required_track: t, required_rank: r }) }} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                            <option value="">Sem exigência de patente</option>
                            {patentes.map((p) => <option key={`${p.track}:${p.code}`} value={`${p.track}:${p.code}`}>{p.name} em {p.track}</option>)}
                        </select>
                    </Campo>
                    <div className="grid grid-cols-2 gap-2">
                        <Campo rotulo="Resgate abre em (opcional)"><Entrada type="datetime-local" value={paraInput(editando.available_from)} onChange={(e) => setEditando({ ...editando, available_from: doInput(e.target.value) })} /></Campo>
                        <Campo rotulo="Resgate vai até (opcional)"><Entrada type="datetime-local" value={paraInput(editando.available_until)} onChange={(e) => setEditando({ ...editando, available_until: doInput(e.target.value) })} /></Campo>
                    </div>
                    <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-2 text-[12px] font-bold" style={{ color: cor.texto }}><input type="checkbox" checked={editando.requires_prepaid} onChange={(e) => setEditando({ ...editando, requires_prepaid: e.target.checked })} /> Exige Pré-pago</label>
                        <label className="flex items-center gap-2 text-[12px] font-bold" style={{ color: cor.texto }}><input type="checkbox" checked={editando.for_hierarchy} onChange={(e) => setEditando({ ...editando, for_hierarchy: e.target.checked })} /> Toda a hierarquia</label>
                        <label className="flex items-center gap-2 text-[12px] font-bold" style={{ color: cor.texto }}><input type="checkbox" checked={editando.is_active} onChange={(e) => setEditando({ ...editando, is_active: e.target.checked })} /> Ativa</label>
                    </div>
                    <div className="flex gap-2">
                        <Botao onClick={salvar} disabled={salvando}><span className="flex items-center gap-1"><Save size={13} /> {salvando ? 'Salvando…' : 'Salvar'}</span></Botao>
                        <Botao variante="suave" onClick={() => setEditando(null)}>Cancelar</Botao>
                    </div>
                </Cartao>
            )}
        </div>
    )
}
