'use client'
// Manual (Administrador, v4): o cofre do manual de regras. Porta: desbloquear com digital/rosto (passkey de um aparelho cadastrado),
// cadastro de aparelho novo (o primeiro entra direto; os outros esperam aprovação de um aparelho já cadastrado), leitura dos capítulos
// (um por vez, sem guardar nada no aparelho), busca, aparelhos e pedidos. A regra de verdade mora no servidor (/api/admin/manual/*).
import { useCallback, useEffect, useRef, useState } from 'react'
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from '@simplewebauthn/browser'
import { callAdminApi } from '@/lib/callAdminApi'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Entrada, Chip, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { Fingerprint, Laptop, Lock, Search, ShieldCheck, Smartphone, Trash2, X } from 'lucide-react'

type Fase = 'carregando' | 'nao_configurado' | 'vazio' | 'fechado' | 'aberto'
interface Aparelho { id: string; label: string; user_agent: string | null; created_at: string; last_used_at: string | null; revoked_at: string | null }
interface Pedido { id: string; label: string; userAgent: string | null; createdAt: string }
type Bloco = { t: 'p'; text: string } | { t: 'steps'; items: string[] } | { t: 'list'; items: string[] } | { t: 'note'; tone?: 'info' | 'warn' | 'todo'; text: string } | { t: 'table'; head: string[]; rows: string[][] }
interface Secao { id: string; title: string; status?: string; blocks: Bloco[]; where?: string[]; config?: string[]; evolve?: string[] }
interface Capitulo { slug: string; title: string; summary: string; position: number; sections: Secao[] }
interface Indice { slug: string; title: string; summary: string; position: number; sections: { id: string; title: string; status?: string }[] }
interface Achado { slug: string; chapter: string; sectionId: string; section: string; snippet: string }

const API = '/api/admin/manual/device'
const STATUS: Record<string, { label: string; cor: string }> = {
    ativo: { label: 'ativo', cor: '#16a34a' }, desligado: { label: 'desligado', cor: '#64748b' }, parcial: { label: 'parcial', cor: '#d97706' },
    pendente: { label: 'pendente de produção', cor: '#ea580c' }, planejado: { label: 'planejado', cor: '#7c3aed' },
}
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—')
const erro = (e: unknown) => (e instanceof Error ? e.message : String(e))
const uaLabel = (ua: string | null) => {
    if (!ua) return 'aparelho'
    const so = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'aparelho'
    const nav = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
    return nav ? `${so} · ${nav}` : so
}
const ehCelular = (ua: string | null) => !!ua && /iPhone|Android/.test(ua)

export default function ManualV4() {
    const cor = useCorAdmin()
    const [fase, setFase] = useState<Fase>('carregando')
    const [ocupado, setOcupado] = useState(false)
    const [suportado, setSuportado] = useState(true)
    const [nome, setNome] = useState('')
    const [email, setEmail] = useState('')
    const [aparelhoAtual, setAparelhoAtual] = useState('')
    const [aparelhos, setAparelhos] = useState<Aparelho[]>([])
    const [pedidos, setPedidos] = useState<Pedido[]>([])
    const [esperando, setEsperando] = useState<string | null>(null)
    const [minutos, setMinutos] = useState(24 * 60)
    const [quem, setQuem] = useState('')
    const ultimaAtividade = useRef(Date.now())
    const tocar = useCallback(() => { ultimaAtividade.current = Date.now() }, [])

    const status = useCallback(async () => {
        try {
            const s = await callAdminApi<{ configured: boolean; hasDevices: boolean; unlocked: boolean; minutes?: number }>(API, { action: 'status' })
            if (s.minutes) setMinutos(s.minutes)
            setFase(!s.configured ? 'nao_configurado' : s.unlocked ? 'aberto' : s.hasDevices ? 'fechado' : 'vazio')
        } catch (e) { toast.error(erro(e)); setFase('nao_configurado') }
    }, [])
    useEffect(() => {
        setSuportado(browserSupportsWebAuthn())
        void status()
        void supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email || ''))
    }, [status])

    const carregarAparelhos = useCallback(async () => {
        try {
            const [l, p] = await Promise.all([callAdminApi<{ current: string; devices: Aparelho[] }>(API, { action: 'list' }), callAdminApi<{ pending: Pedido[] }>(API, { action: 'pending' })])
            setAparelhos(l.devices); setAparelhoAtual(l.current); setPedidos(p.pending)
        } catch { setFase('fechado') }
    }, [])
    useEffect(() => { if (fase === 'aberto') void carregarAparelhos() }, [fase, carregarAparelhos])
    // pedidos de aparelho novo: confere de tempos em tempos enquanto está aberto
    useEffect(() => {
        if (fase !== 'aberto') return
        const t = setInterval(() => { callAdminApi<{ pending: Pedido[] }>(API, { action: 'pending' }).then((p) => setPedidos(p.pending)).catch(() => {}) }, 8000)
        return () => clearInterval(t)
    }, [fase])
    // a sessão cai sozinha depois do tempo sem uso (o servidor também expira)
    useEffect(() => {
        if (fase !== 'aberto') return
        const t = setInterval(() => {
            if (Date.now() - ultimaAtividade.current > minutos * 60_000) {
                void callAdminApi(API, { action: 'lock' }).catch(() => {}); setFase('fechado'); toast.info('Manual bloqueado por inatividade.')
            }
        }, 30_000)
        return () => clearInterval(t)
    }, [fase, minutos])

    const falha = (e: unknown) => {
        const m = erro(e)
        toast.error(/NotAllowed|cancel|timed out|abort/i.test(m) ? 'Confirmação cancelada ou não reconhecida neste aparelho.' : m)
    }
    const desbloquear = async () => {
        setOcupado(true)
        try {
            const o = await callAdminApi<{ options: unknown; challengeId: string }>(API, { action: 'unlock-options' })
            const resposta = await startAuthentication({ optionsJSON: o.options as never })
            const r = await callAdminApi<{ device: string }>(API, { action: 'unlock-verify', challengeId: o.challengeId, response: resposta })
            setQuem(r.device); tocar(); setFase('aberto')
        } catch (e) { falha(e) }
        setOcupado(false)
    }
    /** Cadastra ESTE aparelho: direto se for o primeiro; senão espera a aprovação de um aparelho já cadastrado */
    const cadastrar = async () => {
        if (!nome.trim()) { toast.error('Dê um nome ao aparelho (ex.: Notebook, Celular).'); return }
        setOcupado(true)
        try {
            const st = await callAdminApi<{ requestId: string; needsApproval: boolean }>(API, { action: 'enroll-start', label: nome })
            if (st.needsApproval) {
                setEsperando(st.requestId)
                toast.info('Pedido enviado. Aprove em um aparelho já cadastrado.')
                for (let i = 0; i < 200; i++) {
                    await new Promise((r) => setTimeout(r, 3000))
                    const s = await callAdminApi<{ approved: boolean }>(API, { action: 'enroll-status', requestId: st.requestId })
                    if (s.approved) break
                    if (i === 199) throw new Error('O pedido expirou. Comece de novo.')
                }
            }
            const o = await callAdminApi<{ options: unknown; challengeId: string }>(API, { action: 'enroll-options', requestId: st.requestId })
            const resposta = await startRegistration({ optionsJSON: o.options as never })
            const r = await callAdminApi<{ device: string }>(API, { action: 'enroll-verify', challengeId: o.challengeId, response: resposta })
            setQuem(r.device); setNome(''); tocar(); setFase('aberto'); toast.success('Aparelho cadastrado.')
        } catch (e) { falha(e) }
        setOcupado(false); setEsperando(null)
    }
    const aprovar = async (id: string) => {
        setOcupado(true)
        try {
            const o = await callAdminApi<{ options: unknown; challengeId: string }>(API, { action: 'approve-options', requestId: id })
            const resposta = await startAuthentication({ optionsJSON: o.options as never })
            await callAdminApi(API, { action: 'approve-verify', challengeId: o.challengeId, response: resposta })
            toast.success('Aparelho aprovado. Ele já pode terminar o cadastro.'); void carregarAparelhos()
        } catch (e) { falha(e) }
        setOcupado(false)
    }
    const negar = async (id: string) => { await callAdminApi(API, { action: 'deny', requestId: id }).catch(() => {}); void carregarAparelhos() }
    const revogar = async (a: Aparelho) => {
        if (!window.confirm(`Revogar "${a.label}"? Esse aparelho perde o acesso ao manual.`)) return
        try {
            const r = await callAdminApi<{ self: boolean }>(API, { action: 'revoke', id: a.id })
            if (r.self) { setFase('fechado'); void status() } else void carregarAparelhos()
        } catch (e) { falha(e) }
    }
    const bloquear = async () => { await callAdminApi(API, { action: 'lock' }).catch(() => {}); setFase('fechado'); void status() }

    const titulo = (
        <div className="flex items-center gap-2">
            <ShieldCheck size={18} style={{ color: '#f97316' }} />
            <p className="text-[15px] font-black" style={{ color: cor.texto }}>Manual de regras</p>
        </div>
    )
    if (fase === 'carregando') return <Esqueleto className="h-60 w-full rounded-3xl" />

    if (fase === 'nao_configurado') return (
        <Cartao>
            {titulo}
            <p className="text-[12.5px]" style={{ color: cor.sub }}>O cofre do manual não está configurado neste endereço. Ele precisa do segredo do servidor (MANUAL_SECRET) e da lista de endereços permitidos (MANUAL_ORIGINS).</p>
        </Cartao>
    )

    if (fase === 'vazio' || fase === 'fechado') return (
        <Cartao>
            {titulo}
            <p className="text-[12px]" style={{ color: cor.sub }}>Só você lê este manual, e só em um aparelho seu cadastrado, confirmando com a digital, o rosto ou o PIN do aparelho. O texto não fica no código do app nem no aparelho: o servidor entrega um capítulo de cada vez.</p>
            {!suportado && <p className="text-[12px] font-black" style={{ color: cor.vermelho }}>Este navegador não tem suporte à digital/rosto (passkey). Use outro navegador ou aparelho.</p>}
            {fase === 'fechado' && (
                <Botao onClick={desbloquear} disabled={ocupado || !suportado}>
                    <span className="flex items-center gap-2 justify-center"><Fingerprint size={16} /> Desbloquear com digital ou rosto</span>
                </Botao>
            )}
            <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{fase === 'vazio' ? 'Cadastrar o primeiro aparelho' : 'Este aparelho é novo?'}</p>
                <p className="text-[11.5px]" style={{ color: cor.sub }}>{fase === 'vazio' ? `Nenhum aparelho cadastrado ainda: o primeiro entra direto, já logado com o e-mail ${email || 'da sua conta'}.` : 'Peça o cadastro aqui. Ele só termina depois que um aparelho que você já cadastrou aprovar com a digital.'}</p>
                <div className="flex gap-2">
                    <Entrada value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} placeholder="Nome do aparelho (ex.: Notebook)" />
                    <Botao onClick={cadastrar} disabled={ocupado || !suportado}>{fase === 'vazio' ? 'Cadastrar' : 'Pedir cadastro'}</Botao>
                </div>
                {esperando && <p className="text-[12px] font-black" style={{ color: '#d97706' }}>Aguardando a aprovação em outro aparelho seu cadastrado.</p>}
            </div>
        </Cartao>
    )

    // aberto
    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <div className="flex items-center justify-between gap-2">
                    {titulo}
                    <Botao variante="suave" onClick={bloquear}><span className="flex items-center gap-1"><Lock size={12} /> Bloquear</span></Botao>
                </div>
                <p className="text-[11px]" style={{ color: cor.sub }}>Aberto por {quem || aparelhoAtual || 'este aparelho'}. Fecha sozinho depois de {Math.round(minutos / 60)} h sem uso.</p>
            </Cartao>
            {pedidos.length > 0 && (
                <Cartao>
                    <p className="text-[13px] font-black" style={{ color: '#d97706' }}>Pedidos de aparelho novo</p>
                    {pedidos.map((p) => (
                        <div key={p.id} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda, border: '1px solid #d9770666' }}>
                            <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>Novo aparelho pedindo acesso: {p.label}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{uaLabel(p.userAgent)} · {fmt(p.createdAt)} — só aprove se foi você.</p>
                            <div className="flex gap-2">
                                <Botao onClick={() => aprovar(p.id)} disabled={ocupado}>Aprovar com digital</Botao>
                                <Botao variante="suave" onClick={() => negar(p.id)}>Negar</Botao>
                            </div>
                        </div>
                    ))}
                </Cartao>
            )}
            <Leitor quem={`${email} · ${quem || aparelhoAtual || 'aparelho'}`} aoAtividade={tocar} />
            <Cartao>
                <Titulo sub="Para cadastrar mais um aparelho, abra o painel nele, vá em Administrador → Manual e peça o cadastro; depois aprove aqui.">Aparelhos</Titulo>
                {aparelhos.filter((a) => !a.revoked_at).length === 0 && <Vazio texto="Nenhum aparelho." />}
                {aparelhos.filter((a) => !a.revoked_at).map((a) => (
                    <div key={a.id} className="rounded-2xl p-3 flex items-center gap-3" style={{ background: cor.borda }}>
                        {ehCelular(a.user_agent) ? <Smartphone size={16} style={{ color: cor.sub }} /> : <Laptop size={16} style={{ color: cor.sub }} />}
                        <div className="min-w-0 flex-1">
                            <p className="text-[12.5px] font-black truncate" style={{ color: cor.texto }}>{a.label}{a.id === aparelhoAtual && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: '#f9731620', color: '#f97316' }}>este</span>}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{uaLabel(a.user_agent)} · cadastrado {fmt(a.created_at)} · último uso {fmt(a.last_used_at)}</p>
                        </div>
                        <button onClick={() => revogar(a)} aria-label={`Revogar ${a.label}`} className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: cor.fundo, color: cor.vermelho }}><Trash2 size={14} /></button>
                    </div>
                ))}
            </Cartao>
        </div>
    )
}

// ---------- leitura (um capítulo por vez; nada é guardado no aparelho)
function Inline({ texto }: { texto: string }) {
    const cor = useCorAdmin()
    const partes = texto.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean)
    return <>{partes.map((p, i) => p.startsWith('`')
        ? <code key={i} className="px-1 py-0.5 rounded text-[0.92em] font-mono" style={{ background: cor.borda, color: cor.texto }}>{p.slice(1, -1)}</code>
        : p.startsWith('**') ? <strong key={i} style={{ color: cor.texto }}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>)}</>
}

function BlocoView({ b }: { b: Bloco }) {
    const cor = useCorAdmin()
    const txt = { color: cor.sub }
    if (b.t === 'p') return <p className="text-[12.5px] leading-relaxed" style={txt}><Inline texto={b.text} /></p>
    if (b.t === 'steps') return <ol className="list-decimal pl-5 space-y-1 text-[12.5px] leading-relaxed" style={txt}>{b.items.map((x, i) => <li key={i}><Inline texto={x} /></li>)}</ol>
    if (b.t === 'list') return <ul className="list-disc pl-5 space-y-1 text-[12.5px] leading-relaxed" style={txt}>{b.items.map((x, i) => <li key={i}><Inline texto={x} /></li>)}</ul>
    if (b.t === 'note') {
        const c = b.tone === 'warn' ? '#d97706' : b.tone === 'todo' ? '#7c3aed' : '#2563eb'
        return <p className="text-[12px] leading-relaxed rounded-xl px-3 py-2" style={{ background: `${c}14`, border: `1px solid ${c}35`, color: cor.texto }}><Inline texto={b.text} /></p>
    }
    return (
        <div className="overflow-x-auto rounded-xl" style={{ border: `1px solid ${cor.borda}` }}>
            <table className="w-full text-[11.5px]">
                <thead><tr>{b.head.map((h, i) => <th key={i} className="text-left px-3 py-2 font-black" style={{ background: cor.borda, color: cor.texto }}>{h}</th>)}</tr></thead>
                <tbody>{b.rows.map((r, i) => <tr key={i} style={{ borderTop: `1px solid ${cor.borda}` }}>{r.map((c, j) => <td key={j} className="px-3 py-2 align-top" style={txt}><Inline texto={c} /></td>)}</tr>)}</tbody>
            </table>
        </div>
    )
}

function Leitor({ quem, aoAtividade }: { quem: string; aoAtividade: () => void }) {
    const cor = useCorAdmin()
    const [indice, setIndice] = useState<Indice[] | null>(null)
    const [slug, setSlug] = useState<string | null>(null)
    const [capitulo, setCapitulo] = useState<Capitulo | null>(null)
    const [carregando, setCarregando] = useState(false)
    const [erroLeitura, setErroLeitura] = useState('')
    const [busca, setBusca] = useState('')
    const [achados, setAchados] = useState<Achado[] | null>(null)
    const [foraDaJanela, setForaDaJanela] = useState(false)

    useEffect(() => {
        const on = () => setForaDaJanela(document.hidden || !document.hasFocus())
        window.addEventListener('blur', on); window.addEventListener('focus', on); document.addEventListener('visibilitychange', on)
        return () => { window.removeEventListener('blur', on); window.removeEventListener('focus', on); document.removeEventListener('visibilitychange', on) }
    }, [])
    useEffect(() => {
        callAdminApi<{ chapters: Indice[] }>('/api/admin/manual/content', { action: 'index' })
            .then((r) => { setIndice(r.chapters); if (r.chapters[0]) setSlug(r.chapters[0].slug) })
            .catch((e) => setErroLeitura(erro(e)))
    }, [])
    const abrir = useCallback(async (s: string) => {
        aoAtividade(); setSlug(s); setAchados(null); setCarregando(true); setErroLeitura('')
        try { setCapitulo((await callAdminApi<{ chapter: Capitulo }>('/api/admin/manual/content', { action: 'chapter', slug: s })).chapter) }
        catch (e) { setErroLeitura(erro(e)) }
        setCarregando(false)
    }, [aoAtividade])
    useEffect(() => { if (slug && !capitulo) void abrir(slug) }, [slug, capitulo, abrir])
    useEffect(() => {
        if (busca.trim().length < 2) { setAchados(null); return }
        const t = setTimeout(() => {
            aoAtividade()
            callAdminApi<{ hits: Achado[] }>('/api/admin/manual/content', { action: 'search', q: busca }).then((r) => setAchados(r.hits)).catch(() => setAchados([]))
        }, 300)
        return () => clearTimeout(t)
    }, [busca, aoAtividade])

    return (
        <Cartao>
            <div className="relative select-none" onContextMenu={(e) => e.preventDefault()} onCopy={(e) => e.preventDefault()} style={{ filter: foraDaJanela ? 'blur(14px)' : 'none', transition: 'filter 150ms' }}>
                <div className="pointer-events-none absolute inset-0 overflow-hidden z-10" style={{ opacity: 0.07 }} aria-hidden>
                    <div className="absolute -inset-1/2 flex flex-wrap content-start gap-x-14 gap-y-10 text-[12px] font-black whitespace-nowrap" style={{ transform: 'rotate(-24deg)', color: cor.texto }}>
                        {Array.from({ length: 30 }, (_, i) => <span key={i}>{quem}</span>)}
                    </div>
                </div>
                <div className="relative z-0 flex flex-col gap-3">
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {indice === null ? <Esqueleto className="h-8 w-40 rounded-full" /> : indice.map((c) => (
                            <Chip key={c.slug} ativo={c.slug === slug && !achados} onClick={() => { setBusca(''); void abrir(c.slug) }}>{c.title}</Chip>
                        ))}
                    </div>
                    <div className="relative">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: cor.sub }} />
                        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar em todo o manual" className="w-full h-10 rounded-full pl-9 pr-9 text-[13px] outline-none" style={{ background: cor.fundo, color: cor.texto, border: `1px solid ${cor.borda}` }} />
                        {busca && <button onClick={() => setBusca('')} aria-label="Limpar" className="absolute right-2.5 top-1/2 -translate-y-1/2"><X size={14} style={{ color: cor.sub }} /></button>}
                    </div>
                    {erroLeitura && <p className="text-[12px] font-black" style={{ color: cor.vermelho }}>{erroLeitura}</p>}
                    {achados ? (
                        <div className="flex flex-col gap-2">
                            <p className="text-[10.5px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>{achados.length ? `${achados.length} resultado(s)` : 'Nada encontrado'}</p>
                            {achados.map((h, i) => (
                                <button key={i} onClick={() => { setBusca(''); void (async () => { await abrir(h.slug); requestAnimationFrame(() => document.getElementById(`sec-${h.sectionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })) })() }} className="text-left rounded-2xl p-3" style={{ background: cor.borda }}>
                                    <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{h.chapter} › {h.section}</p>
                                    <p className="text-[11.5px]" style={{ color: cor.sub }}>{h.snippet}</p>
                                </button>
                            ))}
                        </div>
                    ) : carregando ? <Esqueleto className="h-40 w-full rounded-2xl" /> : capitulo && (
                        <div className="flex flex-col gap-3">
                            <div>
                                <p className="text-[16px] font-black" style={{ color: cor.texto }}>{capitulo.title}</p>
                                <p className="text-[12px]" style={{ color: cor.sub }}>{capitulo.summary}</p>
                            </div>
                            {capitulo.sections.map((s) => {
                                const st = s.status ? STATUS[s.status] : null
                                return (
                                    <div key={s.id} id={`sec-${s.id}`} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded" style={{ background: cor.fundo, color: cor.sub }}>{s.id}</span>
                                            <p className="text-[13px] font-black" style={{ color: cor.texto }}>{s.title}</p>
                                            {st && <span className="text-[10px] font-black px-2 py-0.5 rounded-full text-white" style={{ background: st.cor }}>{st.label}</span>}
                                        </div>
                                        {s.blocks.map((b, i) => <BlocoView key={i} b={b} />)}
                                        {s.where?.length ? <Lista rotulo="Onde mora" itens={s.where} /> : null}
                                        {s.config?.length ? <Lista rotulo="Onde se configura" itens={s.config} /> : null}
                                        {s.evolve?.length ? (
                                            <div>
                                                <p className="text-[10px] font-black uppercase tracking-wide mb-1" style={{ color: '#7c3aed' }}>Para evoluir</p>
                                                <ul className="list-disc pl-4 space-y-1 text-[11.5px]" style={{ color: cor.sub }}>{s.evolve.map((e, i) => <li key={i}><Inline texto={e} /></li>)}</ul>
                                            </div>
                                        ) : null}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>
            </div>
        </Cartao>
    )
}

function Lista({ rotulo, itens }: { rotulo: string; itens: string[] }) {
    const cor = useCorAdmin()
    return (
        <div>
            <p className="text-[10px] font-black uppercase tracking-wide mb-1" style={{ color: cor.sub }}>{rotulo}</p>
            <div className="flex flex-wrap gap-1">{itens.map((w, i) => <code key={i} className="text-[11px] px-1.5 py-0.5 rounded" style={{ background: cor.fundo, color: cor.texto }}>{w}</code>)}</div>
        </div>
    )
}
