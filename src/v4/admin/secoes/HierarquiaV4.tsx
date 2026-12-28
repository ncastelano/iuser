'use client'
// Hierarquia (Administrador, v4): rede de pessoas (quem convidou quem), status, permissões por status, planos e exceções.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { callAdminApi } from '@/lib/callAdminApi'
import { getAvatarUrl } from '@/lib/avatar'
import { SCOPE_LABEL, type PermissionScope } from '@/lib/benefits/types'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Entrada, Vazio, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'

const ESCOPOS = Object.keys(SCOPE_LABEL) as PermissionScope[]
interface Status { id: string; slug: string; name: string; level: number; description: string | null; is_active: boolean }
interface Permissao { id: string; slug: string; name: string }
interface PermissaoDoStatus { status_id: string; permission_id: string; scope: PermissionScope }
interface Plano { id: string; code: string; name: string; grantable: boolean; grant_permission: string | null }
interface Pessoa { id: string; name: string | null; profile_slug: string | null; avatar_url: string | null; created_at: string; upline_id: string | null; upline_name: string | null; upline_slug: string | null; status_slug: string; status_name: string; status_level: number; children_count: number; active_plans: string[] }
interface Resumo { total: number; roots: number; invited: number; by_status: { slug: string; name: string; level: number; count: number }[] }
interface Excecao { effect: 'grant' | 'revoke'; scope: PermissionScope | null; expires_at: string | null; reason: string | null; permissions: { slug: string; name: string } | { slug: string; name: string }[] | null }
const PAGINA = 50

export default function HierarquiaV4() {
    const cor = useCorAdmin()
    const [statuses, setStatuses] = useState<Status[]>([])
    const [permissoes, setPermissoes] = useState<Permissao[]>([])
    const [permsStatus, setPermsStatus] = useState<PermissaoDoStatus[]>([])
    const [planos, setPlanos] = useState<Plano[]>([])
    const [carregando, setCarregando] = useState(true)
    const [ocupado, setOcupado] = useState(false)

    const carregar = useCallback(async () => {
        const [s, p, sp, pl] = await Promise.all([
            supabase.from('user_statuses').select('id, slug, name, level, description, is_active').order('level'),
            supabase.from('permissions').select('id, slug, name').order('name'),
            supabase.from('status_permissions').select('status_id, permission_id, scope'),
            supabase.from('plans').select('id, code, name, grantable, grant_permission').order('price'),
        ])
        setStatuses((s.data as Status[]) || [])
        setPermissoes((p.data as Permissao[]) || [])
        setPermsStatus((sp.data as PermissaoDoStatus[]) || [])
        setPlanos((pl.data as Plano[]) || [])
        setCarregando(false)
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const rodar = async (acao: string, payload: Record<string, unknown>, ok: string) => {
        setOcupado(true)
        try { await callAdminApi('/api/admin/hierarchy', { action: acao, payload }); toast.success(ok); await carregar(); return true }
        catch (e: any) { toast.error(e?.message || 'Erro ao salvar'); return false }
        finally { setOcupado(false) }
    }

    // ----- status de uma pessoa
    const [slugPessoa, setSlugPessoa] = useState('')
    const [statusPessoa, setStatusPessoa] = useState('lider')
    const definirStatus = async () => {
        if (!slugPessoa.trim()) return
        setOcupado(true)
        try {
            await callAdminApi('/api/admin/statuses/set-user-status', { profileSlug: slugPessoa.trim(), statusSlug: statusPessoa })
            toast.success(`@${slugPessoa.trim().replace(/^@/, '')} agora é ${statuses.find((x) => x.slug === statusPessoa)?.name || statusPessoa}`)
            setSlugPessoa('')
        } catch (e: any) { toast.error(e?.message || 'Erro ao atualizar status') }
        setOcupado(false)
    }

    // ----- criar/editar status
    const [editando, setEditando] = useState<Status | null>(null)
    const [form, setForm] = useState({ slug: '', name: '', level: '1', description: '' })
    const iniciarEdicao = (st: Status | null) => {
        setEditando(st)
        setForm(st ? { slug: st.slug, name: st.name, level: String(st.level), description: st.description || '' } : { slug: '', name: '', level: '1', description: '' })
    }
    const salvarStatus = async (ativo: boolean) => {
        const ok = await rodar('upsert_status', { slug: form.slug, name: form.name, level: Number(form.level), description: form.description, is_active: ativo }, 'Status salvo')
        if (ok) iniciarEdicao(null)
    }

    // ----- permissões por status
    const [slugStatusPerm, setSlugStatusPerm] = useState('lider')
    const statusPerm = statuses.find((s) => s.slug === slugStatusPerm)
    const escopoDe = (permissaoId: string) => permsStatus.find((sp) => sp.status_id === statusPerm?.id && sp.permission_id === permissaoId)?.scope

    // ----- exceções de uma pessoa (só dá pra tirar)
    const [slugExcecao, setSlugExcecao] = useState('')
    const [carregada, setCarregada] = useState<{ name: string | null; profileSlug: string } | null>(null)
    const [statusCarregado, setStatusCarregado] = useState<{ name: string; level: number } | null>(null)
    const [efetivas, setEfetivas] = useState<{ slug: string; name: string; scope: PermissionScope }[]>([])
    const [excecoes, setExcecoes] = useState<Excecao[]>([])
    const carregarPessoa = async () => {
        setOcupado(true)
        try {
            const r = await callAdminApi<{ profile: { name: string | null; profileSlug: string }; status: { name: string; level: number } | null; effective: { slug: string; name: string; scope: PermissionScope }[]; overrides: Excecao[] }>(
                '/api/admin/hierarchy', { action: 'list_user_overrides', payload: { profileSlug: slugExcecao.trim() } })
            setCarregada(r.profile); setStatusCarregado(r.status); setEfetivas(r.effective); setExcecoes(r.overrides)
        } catch (e: any) { toast.error(e?.message || 'Erro ao carregar permissões'); setCarregada(null) }
        setOcupado(false)
    }
    const excecaoDe = (slug: string) => excecoes.find((o) => (Array.isArray(o.permissions) ? o.permissions[0] : o.permissions)?.slug === slug)
    const retirar = async (slug: string) => { if (await rodar('set_user_permission', { profileSlug: slugExcecao, permission_slug: slug, effect: 'revoke' }, 'Permissão retirada')) void carregarPessoa() }
    const restaurar = async (slug: string) => { if (await rodar('remove_user_permission', { profileSlug: slugExcecao, permission_slug: slug }, 'Permissão restaurada')) void carregarPessoa() }

    // ----- rede de pessoas
    const [resumo, setResumo] = useState<Resumo | null>(null)
    const [visao, setVisao] = useState('all')
    const [busca, setBusca] = useState('')
    const [achadas, setAchadas] = useState<Pessoa[] | null>(null)
    const [planas, setPlanas] = useState<Pessoa[]>([])
    const [temMaisPlanas, setTemMaisPlanas] = useState(false)
    const [raizes, setRaizes] = useState<Pessoa[]>([])
    const [temMaisRaizes, setTemMaisRaizes] = useState(false)
    const [filhos, setFilhos] = useState<Record<string, Pessoa[]>>({})
    const [abertos, setAbertos] = useState<Set<string>>(new Set())
    const [rede, setRede] = useState(false)

    const buscarPessoas = useCallback(async (payload: Record<string, unknown>) => (await callAdminApi<{ people: Pessoa[] }>('/api/admin/hierarchy', { action: 'list_network', payload })).people, [])
    const carregarPlanas = useCallback(async (filtro: string, zerar: boolean, deslocamento = 0) => {
        setRede(true)
        try { const p = await buscarPessoas({ filter: filtro, limit: PAGINA, offset: deslocamento }); setPlanas((prev) => (zerar ? p : [...prev, ...p])); setTemMaisPlanas(p.length === PAGINA) }
        catch (e: any) { toast.error(e?.message || 'Erro ao carregar a rede') }
        setRede(false)
    }, [buscarPessoas])
    const carregarRaizes = useCallback(async (zerar: boolean, deslocamento = 0) => {
        setRede(true)
        try { const p = await buscarPessoas({ filter: 'roots', limit: PAGINA, offset: deslocamento }); setRaizes((prev) => (zerar ? p : [...prev, ...p])); setTemMaisRaizes(p.length === PAGINA) }
        catch (e: any) { toast.error(e?.message || 'Erro ao carregar a rede') }
        setRede(false)
    }, [buscarPessoas])
    useEffect(() => { callAdminApi<{ summary: Resumo }>('/api/admin/hierarchy', { action: 'network_summary', payload: {} }).then((r) => setResumo(r.summary)).catch(() => {}) }, [])
    useEffect(() => { if (visao === 'tree') void carregarRaizes(true); else void carregarPlanas(visao, true) }, [visao, carregarPlanas, carregarRaizes])
    useEffect(() => {
        if (busca.trim().length < 2) { setAchadas(null); return }
        const t = setTimeout(async () => {
            setRede(true)
            try { setAchadas(await buscarPessoas({ search: busca.trim(), filter: visao === 'tree' ? 'all' : visao, limit: 100 })) }
            catch (e: any) { toast.error(e?.message || 'Erro na busca') }
            setRede(false)
        }, 350)
        return () => clearTimeout(t)
    }, [busca, visao, buscarPessoas])
    const abrirFilhos = async (p: Pessoa) => {
        const n = new Set(abertos)
        if (n.has(p.id)) { n.delete(p.id); setAbertos(n); return }
        n.add(p.id); setAbertos(n)
        if (!filhos[p.id]) {
            try { const k = await buscarPessoas({ parentId: p.id, limit: 200 }); setFilhos((prev) => ({ ...prev, [p.id]: k })) }
            catch (e: any) { toast.error(e?.message || 'Erro ao carregar convidados') }
        }
    }
    const corStatus = (nivel: number) => (nivel >= 4 ? cor.vermelho : nivel >= 1 ? '#f97316' : cor.sub)

    const linhaPessoa = (p: Pessoa, nivel = 0, plana = false): React.ReactNode => {
        const avatar = getAvatarUrl(supabase, p.avatar_url)
        return (
            <div key={p.id}>
                <div className="flex items-center gap-2 py-1.5" style={{ paddingLeft: nivel * 18 }}>
                    {!plana && p.children_count > 0 ? <button onClick={() => abrirFilhos(p)} className="w-5 text-[12px] font-black flex-shrink-0" style={{ color: '#f97316' }}>{abertos.has(p.id) ? '▾' : '▸'}</button> : <span className="w-5 flex-shrink-0" />}
                    <span className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0" style={{ background: cor.borda }}>{avatar && <img src={avatar} alt="" className="w-full h-full object-cover" />}</span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-black truncate" style={{ color: cor.texto }}>{p.name || `@${p.profile_slug}`}{p.profile_slug && <span className="font-medium text-[10.5px]" style={{ color: cor.sub }}> @{p.profile_slug}</span>}</span>
                        <span className="block text-[10.5px]" style={{ color: cor.sub }}>
                            {p.upline_id ? `convidado por ${p.upline_name || `@${p.upline_slug}`}` : 'entrou sem convite'} · {new Date(p.created_at).toLocaleDateString('pt-BR')}{p.children_count > 0 ? ` · convidou ${p.children_count}` : ''}
                        </span>
                    </span>
                    <span className="text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: `${corStatus(p.status_level)}20`, color: corStatus(p.status_level) }}>{p.status_name}</span>
                    {p.profile_slug && <button onClick={() => { setSlugPessoa(p.profile_slug!); document.getElementById('hier-status')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }} className="text-[10px] font-black px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: cor.borda, color: cor.texto }}>Status</button>}
                </div>
                {!plana && abertos.has(p.id) && (filhos[p.id] || []).map((c) => linhaPessoa(c, nivel + 1))}
            </div>
        )
    }

    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />
    const grantPerms = permissoes.filter((p) => p.slug.startsWith('grant_') && p.slug !== 'grant_any_plan')

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Todas as contas do iUser e quem convidou quem. Toque num chip para filtrar; “Ver árvore de convites” abre os convidados de cada pessoa.">Rede de pessoas</Titulo>
                {resumo && (
                    <div className="flex flex-wrap gap-1.5">
                        {[
                            { id: 'all', rotulo: `${resumo.total} pessoas` },
                            { id: 'invited', rotulo: `${resumo.invited} vieram por convite` },
                            { id: 'roots', rotulo: `${resumo.roots} sem convite` },
                            ...resumo.by_status.filter((b) => b.level > 0).map((b) => ({ id: `status:${b.slug}`, rotulo: `${b.name}: ${b.count}` })),
                            { id: 'tree', rotulo: 'Ver árvore de convites' },
                        ].map((c) => <Chip key={c.id} ativo={visao === c.id} onClick={() => { setVisao(c.id); setBusca('') }}>{c.rotulo}</Chip>)}
                    </div>
                )}
                <Entrada value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou @slug" />
                <div className="max-h-[520px] overflow-y-auto">
                    {achadas ? (achadas.length === 0 ? <Vazio texto="Ninguém encontrado." /> : achadas.map((p) => linhaPessoa(p, 0, true)))
                        : visao === 'tree' ? (
                            <>
                                {raizes.map((p) => linhaPessoa(p))}
                                {temMaisRaizes && <button onClick={() => carregarRaizes(false, raizes.length)} disabled={rede} className="text-[12px] font-black py-2" style={{ color: '#f97316' }}>{rede ? 'Carregando…' : 'Carregar mais'}</button>}
                            </>
                        ) : (
                            <>
                                {planas.length === 0 && !rede && <Vazio texto="Ninguém nessa seleção." />}
                                {planas.map((p) => linhaPessoa(p, 0, true))}
                                {temMaisPlanas && <button onClick={() => carregarPlanas(visao, false, planas.length)} disabled={rede} className="text-[12px] font-black py-2" style={{ color: '#f97316' }}>{rede ? 'Carregando…' : 'Carregar mais'}</button>}
                            </>
                        )}
                </div>
            </Cartao>

            <Cartao>
                <div id="hier-status" />
                <Titulo sub="Define a posição na hierarquia; as permissões vêm do status e das exceções abaixo.">Status de uma pessoa</Titulo>
                <div className="flex flex-wrap gap-2">
                    <Entrada value={slugPessoa} onChange={(e) => setSlugPessoa(e.target.value)} placeholder="@slug do perfil" style={{ flex: 1, minWidth: 140 }} />
                    <select value={statusPessoa} onChange={(e) => setStatusPessoa(e.target.value)} className="px-3 py-2.5 rounded-2xl text-[12.5px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                        {statuses.filter((s) => s.is_active).map((s) => <option key={s.slug} value={s.slug}>{s.name} (nível {s.level})</option>)}
                    </select>
                    <Botao onClick={definirStatus} disabled={ocupado || !slugPessoa.trim()}>Definir status</Botao>
                </div>
            </Cartao>

            <Cartao>
                <Titulo sub="Níveis e nomes são dados: dá para criar novos sem mexer no código. Usuário (0) e Administrador são protegidos.">Status</Titulo>
                {statuses.map((st) => (
                    <div key={st.id} className="flex items-center gap-2 text-[12.5px]" style={{ color: cor.texto, opacity: st.is_active ? 1 : 0.5 }}>
                        <span className="font-black">{st.name}</span>
                        <span className="text-[10.5px]" style={{ color: cor.sub }}>{st.slug} · nível {st.level}{st.is_active ? '' : ' · inativo'}</span>
                        <button onClick={() => iniciarEdicao(st)} className="ml-auto text-[11px] font-black" style={{ color: '#f97316' }}>Editar</button>
                    </div>
                ))}
                <div className="grid grid-cols-2 gap-2 pt-2">
                    <Entrada value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nome" />
                    <Entrada value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="slug" disabled={!!editando} />
                    <Entrada type="number" min={0} max={100} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder="nível" />
                    <Entrada value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Descrição" />
                </div>
                <div className="flex flex-wrap gap-2">
                    <Botao onClick={() => salvarStatus(true)} disabled={ocupado || !form.slug || !form.name}>{editando ? 'Salvar' : 'Criar status'}</Botao>
                    {editando && <><Botao variante="suave" onClick={() => salvarStatus(!editando.is_active)} disabled={ocupado}>{editando.is_active ? 'Desativar' : 'Reativar'}</Botao><Botao variante="suave" onClick={() => iniciarEdicao(null)}>Cancelar</Botao></>}
                </div>
            </Cartao>

            <Cartao>
                <Titulo sub="Marque o que o status permite e escolha o escopo (sobre quem).">Permissões por status</Titulo>
                <select value={slugStatusPerm} onChange={(e) => setSlugStatusPerm(e.target.value)} className="px-3 py-2.5 rounded-2xl text-[12.5px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                    {statuses.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
                </select>
                {permissoes.map((p) => {
                    const escopo = escopoDe(p.id)
                    return (
                        <div key={p.id} className="flex flex-wrap items-center gap-2">
                            <label className="flex items-center gap-2 text-[12.5px] flex-1 min-w-[180px]" style={{ color: cor.texto }}>
                                <input type="checkbox" checked={!!escopo} disabled={ocupado || !statusPerm} onChange={(e) => e.target.checked ? rodar('set_status_permission', { status_slug: slugStatusPerm, permission_slug: p.slug, scope: 'direct_invite' }, 'Permissão adicionada') : rodar('remove_status_permission', { status_slug: slugStatusPerm, permission_slug: p.slug }, 'Permissão removida')} />
                                <span>{p.name} <span className="text-[10px]" style={{ color: cor.sub }}>{p.slug}</span></span>
                            </label>
                            {escopo && <select value={escopo} disabled={ocupado} onChange={(e) => rodar('set_status_permission', { status_slug: slugStatusPerm, permission_slug: p.slug, scope: e.target.value }, 'Escopo atualizado')} className="px-2 py-1 rounded-xl text-[11.5px] outline-none" style={{ background: cor.borda, color: cor.texto }}>{ESCOPOS.map((sc) => <option key={sc} value={sc}>{SCOPE_LABEL[sc]}</option>)}</select>}
                        </div>
                    )
                })}
            </Cartao>

            <Cartao>
                <Titulo sub="Marque os planos elegíveis e a permissão exigida de quem concede (grant_any_plan cobre todos os marcados).">Planos que podem ser concedidos</Titulo>
                {planos.map((pl) => (
                    <div key={pl.id} className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-2 text-[12.5px] flex-1 min-w-[160px]" style={{ color: cor.texto }}>
                            <input type="checkbox" checked={pl.grantable} disabled={ocupado} onChange={(e) => rodar('set_plan_grant_settings', { plan_id: pl.id, grantable: e.target.checked, grant_permission: pl.grant_permission }, 'Plano atualizado')} />
                            {pl.name}
                        </label>
                        <select value={pl.grant_permission || ''} disabled={ocupado} onChange={(e) => rodar('set_plan_grant_settings', { plan_id: pl.id, grantable: pl.grantable, grant_permission: e.target.value }, 'Plano atualizado')} className="px-2 py-1 rounded-xl text-[11.5px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                            <option value="">só grant_any_plan</option>
                            {grantPerms.map((p) => <option key={p.slug} value={p.slug}>{p.slug}</option>)}
                        </select>
                    </div>
                ))}
            </Cartao>

            <Cartao>
                <Titulo sub="Retire permissões de uma pessoa sem mudar o status dela. Para devolver, use “Restaurar”.">Exceções por pessoa</Titulo>
                <div className="flex gap-2">
                    <Entrada value={slugExcecao} onChange={(e) => { setSlugExcecao(e.target.value); setCarregada(null) }} placeholder="@slug do perfil" />
                    <Botao onClick={carregarPessoa} disabled={ocupado || !slugExcecao.trim()}>Carregar</Botao>
                </div>
                {carregada && (
                    <div className="flex flex-col gap-2">
                        <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{carregada.name || `@${carregada.profileSlug}`}{statusCarregado && <span className="font-medium" style={{ color: cor.sub }}> · {statusCarregado.name} (nível {statusCarregado.level})</span>}</p>
                        <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Permissões atuais</p>
                        {efetivas.length === 0 ? <p className="text-[12px]" style={{ color: cor.sub }}>Essa pessoa não tem nenhuma permissão de gestão.</p> : efetivas.map((e) => {
                            const ex = excecaoDe(e.slug)
                            return (
                                <div key={e.slug} className="flex items-center gap-2 text-[12.5px]" style={{ color: cor.texto }}>
                                    <span>{e.name}</span><span className="text-[10.5px]" style={{ color: cor.sub }}>{SCOPE_LABEL[e.scope]}</span>
                                    {ex?.effect === 'grant'
                                        ? <button onClick={() => restaurar(e.slug)} disabled={ocupado} className="ml-auto text-[11px] font-black" style={{ color: cor.vermelho }}>Remover</button>
                                        : <button onClick={() => retirar(e.slug)} disabled={ocupado} className="ml-auto text-[11px] font-black px-2.5 py-1 rounded-full" style={{ background: '#ef444420', color: cor.vermelho }}>Tirar</button>}
                                </div>
                            )
                        })}
                        {excecoes.some((o) => o.effect === 'revoke') && (
                            <>
                                <p className="text-[10px] font-black uppercase tracking-wider pt-2" style={{ color: cor.sub }}>Retiradas</p>
                                {excecoes.filter((o) => o.effect === 'revoke').map((o, i) => {
                                    const perm = Array.isArray(o.permissions) ? o.permissions[0] : o.permissions
                                    return (
                                        <div key={i} className="flex items-center gap-2 text-[12.5px]" style={{ color: cor.texto }}>
                                            <span className="line-through opacity-70">{perm?.name}</span>
                                            <button onClick={() => perm && restaurar(perm.slug)} disabled={ocupado} className="ml-auto text-[11px] font-black" style={{ color: '#f97316' }}>Restaurar</button>
                                        </div>
                                    )
                                })}
                            </>
                        )}
                    </div>
                )}
            </Cartao>
        </div>
    )
}
