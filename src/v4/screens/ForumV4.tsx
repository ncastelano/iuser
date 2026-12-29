'use client'
// Fórum do iUser na v4 (/homepage/forum): NOVIDADES (o que entrou, melhorou e saiu em cada versão, com comentários), IDEIAS (sugestões
// de quem usa, com voto para cima/para baixo, a situação dada pelo iUser e comentários) e TUTORIAL (o guia do app). Visitante lê; para
// votar, sugerir e comentar precisa entrar. Regras e textos vêm de modules/forum (mesmos da v3).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronDown, ChevronUp, MessageCircle, Lightbulb, Megaphone, BookOpen, Plus, Minus, Sparkles, X, Send, Trash2, BadgeCheck } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import { lockBodyScroll } from '@/lib/bodyScrollLock'
import { Esqueleto } from '@/v4/Esqueleto'
import {
    ago, applyVote, CATEGORIES, comment, createIdea, deleteComment, GUIDE, loadComments, loadIdeas, loadReleases, nextVote, score, sortIdeas,
    STATUS_INFO, validateIdea, vote, type Category, type ForumComment, type Idea, type IdeaSort, type IdeaStatus, type Release,
} from '@/modules/forum'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
type Aba = 'novidades' | 'ideias' | 'tutorial'
type Cor = { texto: string; sub: string; cinza: string; borda: string }

export default function ForumV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor: Cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId } = useProfile()
    const [aba, setAba] = useState<Aba>('novidades')
    const [versoes, setVersoes] = useState<Release[] | null>(null)
    const [ideias, setIdeias] = useState<Idea[] | null>(null)
    const [ordem, setOrdem] = useState<IdeaSort>('trending')
    const [situacao, setSituacao] = useState<IdeaStatus | 'all'>('all')
    const [abertaId, setAbertaId] = useState<string | null>(null)
    const [sugerindo, setSugerindo] = useState(false)
    const [topicoAberto, setTopicoAberto] = useState<string | null>(null)

    // a aba e a ideia aberta vêm da URL (lidas depois de montar)
    useEffect(() => {
        const q = new URLSearchParams(window.location.search)
        if (q.get('aba') === 'ideias') setAba('ideias')
        if (q.get('aba') === 'tutorial') setAba('tutorial')
        const i = q.get('ideia')
        if (i) { setAba('ideias'); setAbertaId(i) }
        if (q.get('nova') === '1') { setAba('ideias'); setSugerindo(true) }
    }, [])

    const trocarAba = (a: Aba) => { setAba(a); window.history.replaceState(window.history.state, '', a === 'novidades' ? '/homepage/forum' : `/homepage/forum?aba=${a}`) }

    const recarregar = useCallback(() => {
        loadReleases().then(setVersoes).catch(() => setVersoes([]))
        loadIdeas(userId || null).then(setIdeias).catch(() => setIdeias([]))
    }, [userId])
    useEffect(() => { recarregar() }, [recarregar])

    const lista = useMemo(() => sortIdeas((ideias || []).filter((i) => situacao === 'all' || i.status === situacao), ordem), [ideias, ordem, situacao])
    const pedirLogin = () => router.push(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`)
    const atual = ideias?.find((i) => i.id === abertaId) || null

    const votar = async (ideia: Idea, apertado: -1 | 1) => {
        if (!userId) { pedirLogin(); return }
        const proximo = nextVote(ideia.mine, apertado)
        setIdeias((l) => (l || []).map((x) => (x.id === ideia.id ? applyVote(x, proximo) : x)))
        try {
            const r = await vote(ideia.id, proximo)
            setIdeias((l) => (l || []).map((x) => (x.id === ideia.id ? { ...x, up: r.up, down: r.down, mine: proximo } : x)))
        } catch (e) {
            setIdeias((l) => (l || []).map((x) => (x.id === ideia.id ? ideia : x)))
            toast.error(e instanceof Error ? e.message : 'Não deu para votar')
        }
    }

    const chip = (ativo: boolean) => ({ background: ativo ? GRADIENT : cor.cinza, color: ativo ? '#ffffff' : cor.texto })

    return (
        <FrameV4>
            {/* destaque do fórum com o convite para sugerir */}
            <section className="mt-2 rounded-3xl p-4 text-white" style={{ background: GRADIENT }}>
                <p className="text-[18px] font-black leading-tight flex items-center gap-2"><Sparkles size={19} /> O iUser é feito com você</p>
                <p className="text-[13px] mt-1" style={{ opacity: 0.93 }}>Veja o que muda a cada versão, sugira o que você quer no app e vote nas ideias das outras pessoas.</p>
                <button type="button" onClick={() => { if (!userId) pedirLogin(); else setSugerindo(true) }} className="mt-3 h-10 px-4 rounded-full text-[13px] font-black flex items-center gap-1.5" style={{ background: '#ffffff', color: '#dc2626' }}>
                    <Lightbulb size={16} /> Sugerir uma ideia
                </button>
            </section>

            {/* abas do fórum */}
            <div className="flex gap-1.5 mt-3 overflow-x-auto">
                {([['novidades', 'Novidades', Megaphone], ['ideias', 'Ideias', Lightbulb], ['tutorial', 'Tutorial', BookOpen]] as const).map(([k, rotulo, Icone]) => (
                    <button key={k} type="button" onClick={() => trocarAba(k)} aria-pressed={aba === k}
                        className="h-9 px-3.5 rounded-full text-[13px] font-black flex items-center gap-1.5 flex-shrink-0 transition active:scale-95" style={chip(aba === k)}>
                        <Icone size={15} /> {rotulo}
                    </button>
                ))}
            </div>

            {aba === 'novidades' && (
                versoes === null ? <Carregando /> : versoes.length === 0 ? <Vazio cor={cor} texto="Nenhuma novidade publicada ainda." /> : (
                    <div className="flex flex-col gap-3 mt-3">
                        {versoes.map((r) => <Versao key={r.id} r={r} userId={userId || null} onPrecisaLogin={pedirLogin} cor={cor} />)}
                    </div>
                )
            )}

            {aba === 'ideias' && (
                <>
                    <div className="flex gap-1.5 overflow-x-auto mt-3">
                        {([['trending', 'Em alta'], ['top', 'Mais votadas'], ['new', 'Novas']] as const).map(([k, rotulo]) => (
                            <button key={k} type="button" onClick={() => setOrdem(k)} className="h-8 px-3 rounded-full text-[12px] font-black flex-shrink-0" style={chip(ordem === k)}>{rotulo}</button>
                        ))}
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto mt-2">
                        {(['all', 'planned', 'doing', 'done'] as const).map((s) => (
                            <button key={s} type="button" onClick={() => setSituacao(s)} className="h-8 px-3 rounded-full text-[12px] font-black flex-shrink-0" style={chip(situacao === s)}>
                                {s === 'all' ? 'Todas' : STATUS_INFO[s].label}
                            </button>
                        ))}
                    </div>
                    {ideias === null ? <Carregando /> : lista.length === 0 ? (
                        <Vazio cor={cor} texto={situacao === 'all' ? 'Ainda não há ideias. Seja a primeira pessoa a sugerir!' : 'Nenhuma ideia nessa situação.'} />
                    ) : (
                        <div className="flex flex-col gap-2.5 mt-3">
                            {lista.map((i, n) => <LinhaIdeia key={i.id} ideia={i} posicao={ordem === 'top' ? n + 1 : null} onVotar={votar} onAbrir={() => setAbertaId(i.id)} cor={cor} />)}
                        </div>
                    )}
                </>
            )}

            {aba === 'tutorial' && (
                <div className="flex flex-col gap-4 mt-3">
                    {GUIDE.map((grupo) => (
                        <div key={grupo.title}>
                            <p className="text-[11px] font-black uppercase tracking-wider px-1 mb-2" style={{ color: cor.sub }}>{grupo.title}</p>
                            <div className="flex flex-col gap-2">
                                {grupo.topics.map((t) => {
                                    const aberto = topicoAberto === t.id
                                    return (
                                        <div key={t.id} className="rounded-2xl" style={{ background: cor.cinza }}>
                                            <button type="button" onClick={() => setTopicoAberto(aberto ? null : t.id)} className="w-full flex items-center gap-3 p-3 text-left">
                                                <span className="min-w-0 flex-1">
                                                    <span className="block text-[14px] font-black leading-tight">{t.title}</span>
                                                    <span className="block text-[11.5px] font-semibold mt-0.5" style={{ color: cor.sub }}>{t.summary}</span>
                                                </span>
                                                {aberto ? <ChevronUp size={16} style={{ color: cor.sub }} /> : <ChevronDown size={16} style={{ color: cor.sub }} />}
                                            </button>
                                            {aberto && (
                                                <div className="px-3 pb-3 flex flex-col gap-2 text-[13px]">
                                                    {t.steps && t.steps.length > 0 && <ol className="list-decimal pl-5 flex flex-col gap-1">{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
                                                    {t.rules && t.rules.length > 0 && <ul className="list-disc pl-5 flex flex-col gap-1" style={{ color: cor.sub }}>{t.rules.map((r) => <li key={r}>{r}</li>)}</ul>}
                                                    {t.link && <button type="button" onClick={() => router.push(t.link!.path)} className="self-start h-9 px-3.5 rounded-full text-[12.5px] font-black text-white" style={{ background: GRADIENT }}>{t.link.label}</button>}
                                                </div>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {sugerindo && <FolhaSugerir cor={cor} onFechar={() => setSugerindo(false)} onPronta={(id) => { setSugerindo(false); trocarAba('ideias'); setOrdem('new'); recarregar(); setAbertaId(id) }} />}
            {atual && <FolhaIdeia ideia={atual} userId={userId || null} cor={cor} onFechar={() => setAbertaId(null)} onVotar={votar} onPrecisaLogin={pedirLogin}
                onComentou={() => setIdeias((l) => (l || []).map((x) => (x.id === atual.id ? { ...x, comments: x.comments + 1 } : x)))} />}
        </FrameV4>
    )
}

function Carregando() {
    return <div className="flex flex-col gap-2 mt-3">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-[84px] w-full rounded-2xl" />)}</div>
}
function Vazio({ texto, cor }: { texto: string; cor: Cor }) {
    return <p className="py-10 text-center text-[13px] font-semibold" style={{ color: cor.sub }}>{texto}</p>
}

function Votos({ ideia, onVotar, cor }: { ideia: Idea; onVotar: (i: Idea, v: -1 | 1) => void; cor: Cor }) {
    const s = score(ideia)
    return (
        <div className="flex flex-col items-center flex-shrink-0 w-11">
            <button type="button" onClick={(e) => { e.stopPropagation(); onVotar(ideia, 1) }} aria-label="Quero isso" className="w-10 h-8 rounded-xl flex items-center justify-center"
                style={ideia.mine === 1 ? { background: GRADIENT, color: '#fff' } : { background: cor.borda, color: cor.texto }}><ChevronUp size={18} /></button>
            <span className="text-[14px] font-black my-0.5" style={{ color: s > 0 ? LARANJA : s < 0 ? '#ef4444' : cor.texto }}>{s}</span>
            <button type="button" onClick={(e) => { e.stopPropagation(); onVotar(ideia, -1) }} aria-label="Não quero isso" className="w-10 h-7 rounded-xl flex items-center justify-center"
                style={ideia.mine === -1 ? { background: '#64748b', color: '#fff' } : { color: cor.sub }}><ChevronDown size={18} /></button>
        </div>
    )
}

function Situacao({ s }: { s: IdeaStatus }) {
    const i = STATUS_INFO[s]
    return <span className="px-2 h-5 rounded-full text-[10.5px] font-black inline-flex items-center" style={{ background: `${i.color}26`, color: i.color }}>{i.label}</span>
}

function LinhaIdeia({ ideia, posicao, onVotar, onAbrir, cor }: { ideia: Idea; posicao: number | null; onVotar: (i: Idea, v: -1 | 1) => void; onAbrir: () => void; cor: Cor }) {
    const categoria = CATEGORIES.find((c) => c.id === ideia.category)?.label
    return (
        <div onClick={onAbrir} role="button" className="rounded-2xl p-3 flex gap-2.5 active:scale-[0.99] transition cursor-pointer" style={{ background: cor.cinza }}>
            <Votos ideia={ideia} onVotar={onVotar} cor={cor} />
            <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    {posicao !== null && posicao <= 3 && <span className="text-[11px] font-black" style={{ color: LARANJA }}>#{posicao}</span>}
                    <Situacao s={ideia.status} />
                    {categoria && <span className="text-[11px] font-semibold" style={{ color: cor.sub }}>{categoria}</span>}
                </div>
                <p className="text-[14.5px] font-black leading-snug mt-1">{ideia.title}</p>
                {ideia.body && <p className="text-[12.5px] mt-0.5 line-clamp-2" style={{ color: cor.sub }}>{ideia.body}</p>}
                <p className="text-[11.5px] mt-1.5 flex items-center gap-2 font-semibold" style={{ color: cor.sub }}>
                    <span className="truncate">{ideia.author.slug ? `@${ideia.author.slug}` : ideia.author.name} · {ago(ideia.createdAt)}</span>
                    <span className="flex items-center gap-1 flex-shrink-0"><MessageCircle size={13} /> {ideia.comments}</span>
                </p>
            </div>
        </div>
    )
}

function Versao({ r, userId, onPrecisaLogin, cor }: { r: Release; userId: string | null; onPrecisaLogin: () => void; cor: Cor }) {
    const [aberta, setAberta] = useState(false)
    const [total, setTotal] = useState(r.comments)
    const lista = (titulo: string, itens: string[], c: string, Icone: typeof Plus) => itens.length > 0 && (
        <div className="mt-3">
            <p className="text-[11px] font-black uppercase tracking-wide" style={{ color: c }}>{titulo}</p>
            <ul className="mt-1 flex flex-col gap-1">
                {itens.map((t) => <li key={t} className="flex gap-2 text-[13.5px] leading-snug"><Icone size={15} className="flex-shrink-0 mt-0.5" style={{ color: c }} />{t}</li>)}
            </ul>
        </div>
    )
    return (
        <article className="rounded-3xl p-4" style={{ background: cor.cinza }}>
            <div className="flex items-center gap-2">
                <span className="px-2.5 h-6 rounded-full text-[11.5px] font-black text-white flex items-center" style={{ background: DEGRADE_LARANJA_VERMELHO }}>v{r.version}</span>
                <span className="text-[11.5px] font-semibold" style={{ color: cor.sub }}>{new Date(r.releasedAt).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
            </div>
            <h2 className="text-[16px] font-black leading-tight mt-2">{r.title}</h2>
            {r.summary && <p className="text-[13px] mt-1" style={{ color: cor.sub }}>{r.summary}</p>}
            {r.images.length > 0 && (
                <div className="mt-3 flex gap-2 overflow-x-auto snap-x snap-mandatory pb-1">
                    {r.images.map((im, i) => (
                        <figure key={`${im.url}-${i}`} className="snap-start flex-shrink-0 w-[82%] max-w-[360px] m-0">
                            <img src={im.url} alt={im.caption || `Imagem ${i + 1} da versão ${r.version}`} loading="lazy" className="w-full aspect-[4/3] object-cover rounded-2xl" />
                            {im.caption && <figcaption className="text-[12px] mt-1.5 leading-snug" style={{ color: cor.sub }}>{im.caption}</figcaption>}
                        </figure>
                    ))}
                </div>
            )}
            {lista('O que entrou', r.added, '#16a34a', Plus)}
            {lista('O que melhorou', r.improved, '#0ea5e9', Sparkles)}
            {lista('O que saiu', r.removed, '#ef4444', Minus)}
            <button type="button" onClick={() => setAberta((o) => !o)} className="mt-3 h-9 px-3.5 rounded-full text-[12.5px] font-black flex items-center gap-1.5" style={{ background: cor.borda, color: cor.texto }}>
                <MessageCircle size={15} /> {aberta ? 'Fechar comentários' : total ? `Comentários (${total})` : 'Comentar'}
            </button>
            {aberta && <div className="mt-3"><Comentarios alvo={{ release: r.id }} userId={userId} onPrecisaLogin={onPrecisaLogin} onNovo={() => setTotal((n) => n + 1)} cor={cor} /></div>}
        </article>
    )
}

function Comentarios({ alvo, userId, onPrecisaLogin, onNovo, cor }: { alvo: { idea?: string; release?: string }; userId: string | null; onPrecisaLogin: () => void; onNovo: () => void; cor: Cor }) {
    const [lista, setLista] = useState<ForumComment[] | null>(null)
    const [texto, setTexto] = useState('')
    const [ocupado, setOcupado] = useState(false)
    const carregar = useCallback(() => { loadComments(alvo, userId).then(setLista).catch(() => setLista([])) }, [alvo.idea, alvo.release, userId]) // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { carregar() }, [carregar])
    const enviar = async () => {
        if (!userId) { onPrecisaLogin(); return }
        if (!texto.trim()) return
        setOcupado(true)
        try { await comment(alvo, texto); setTexto(''); onNovo(); carregar() }
        catch (e) { toast.error(e instanceof Error ? e.message : 'Não deu para comentar') }
        finally { setOcupado(false) }
    }
    return (
        <div className="flex flex-col gap-2">
            {lista === null ? <Esqueleto className="h-[44px] w-full rounded-2xl" /> : lista.length === 0 ? <p className="text-[12.5px] font-semibold" style={{ color: cor.sub }}>Ninguém comentou ainda.</p> : lista.map((c) => (
                <div key={c.id} className="rounded-2xl px-3 py-2" style={{ background: c.isTeam ? `${LARANJA}1a` : cor.borda }}>
                    <p className="text-[11.5px] font-black flex items-center gap-1" style={{ color: c.isTeam ? LARANJA : cor.texto }}>
                        {c.isTeam && <BadgeCheck size={13} />}{c.author.slug && !c.isTeam ? `@${c.author.slug}` : c.author.name}
                        <span className="font-semibold ml-1" style={{ color: cor.sub }}>{ago(c.createdAt)}</span>
                        {c.isMine && (
                            <button type="button" aria-label="Apagar comentário" className="ml-auto" style={{ color: cor.sub }} onClick={async () => { await deleteComment(c.id).catch(() => {}); carregar() }}><Trash2 size={13} /></button>
                        )}
                    </p>
                    <p className="text-[13px] mt-0.5 whitespace-pre-wrap">{c.body}</p>
                </div>
            ))}
            <div className="flex gap-2 mt-1">
                <input value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 600))} onKeyDown={(e) => { if (e.key === 'Enter') void enviar() }}
                    placeholder={userId ? 'Escreva um comentário' : 'Entre para comentar'} className="flex-1 min-w-0 h-10 px-3.5 rounded-full text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }} />
                <button type="button" onClick={enviar} disabled={ocupado} aria-label="Enviar" className="w-10 h-10 rounded-full flex items-center justify-center text-white disabled:opacity-50" style={{ background: GRADIENT }}>
                    <Send size={16} />
                </button>
            </div>
        </div>
    )
}

function Folha({ titulo, onFechar, cor, children }: { titulo: string; onFechar: () => void; cor: Cor; children: React.ReactNode }) {
    useEffect(() => lockBodyScroll(), [])
    useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onFechar])
    return createPortal(
        <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={titulo}>
            <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onFechar} />
            <div className="relative w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4 pb-[calc(18px+env(safe-area-inset-bottom))]" style={{ background: cor.cinza === '#f4f5f7' ? '#ffffff' : '#0b0d10', color: cor.texto }}>
                <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-[15px] font-black">{titulo}</p>
                    <button type="button" onClick={onFechar} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.borda, color: cor.texto }}><X size={16} /></button>
                </div>
                {children}
            </div>
        </div>, document.body)
}

function FolhaIdeia({ ideia, userId, cor, onFechar, onVotar, onPrecisaLogin, onComentou }: { ideia: Idea; userId: string | null; cor: Cor; onFechar: () => void; onVotar: (i: Idea, v: -1 | 1) => void; onPrecisaLogin: () => void; onComentou: () => void }) {
    const info = STATUS_INFO[ideia.status]
    return (
        <Folha titulo="Ideia" onFechar={onFechar} cor={cor}>
            <div className="flex gap-2.5">
                <Votos ideia={ideia} onVotar={onVotar} cor={cor} />
                <div className="min-w-0 flex-1">
                    <Situacao s={ideia.status} />
                    <p className="text-[17px] font-black leading-snug mt-1">{ideia.title}</p>
                    <p className="text-[11.5px] mt-0.5 font-semibold" style={{ color: cor.sub }}>{ideia.author.slug ? `@${ideia.author.slug}` : ideia.author.name} · {ago(ideia.createdAt)}</p>
                </div>
            </div>
            {ideia.body && <p className="text-[13.5px] mt-3 whitespace-pre-wrap">{ideia.body}</p>}
            {ideia.statusNote && (
                <div className="mt-3 rounded-2xl p-3" style={{ background: `${info.color}1a` }}>
                    <p className="text-[11.5px] font-black flex items-center gap-1" style={{ color: info.color }}><BadgeCheck size={13} /> Resposta do iUser</p>
                    <p className="text-[13px] mt-0.5">{ideia.statusNote}</p>
                </div>
            )}
            <p className="text-[11px] font-black uppercase tracking-wider mt-4 mb-2" style={{ color: cor.sub }}>Comentários</p>
            <Comentarios alvo={{ idea: ideia.id }} userId={userId} onPrecisaLogin={onPrecisaLogin} onNovo={onComentou} cor={cor} />
        </Folha>
    )
}

function FolhaSugerir({ cor, onFechar, onPronta }: { cor: Cor; onFechar: () => void; onPronta: (id: string) => void }) {
    const [titulo, setTitulo] = useState('')
    const [corpo, setCorpo] = useState('')
    const [categoria, setCategoria] = useState<Category>('geral')
    const [ocupado, setOcupado] = useState(false)
    const erro = titulo || corpo ? validateIdea(titulo, corpo) : null
    const enviar = async () => {
        const e = validateIdea(titulo, corpo)
        if (e) { toast.error(e); return }
        setOcupado(true)
        try { const id = await createIdea(titulo.trim(), corpo.trim(), categoria); toast.success('Ideia publicada! Agora é juntar votos.'); onPronta(id) }
        catch (x) { toast.error(x instanceof Error ? x.message : 'Não deu para publicar') }
        finally { setOcupado(false) }
    }
    const campo = { background: cor.borda, color: cor.texto }
    return (
        <Folha titulo="Sugerir uma ideia" onFechar={onFechar} cor={cor}>
            <p className="text-[12.5px] font-semibold" style={{ color: cor.sub }}>Conte o que você quer no iUser. Antes, veja se alguém já sugeriu algo parecido e vote nela.</p>
            <label className="block mt-3 text-[12px] font-black">Sua ideia, numa frase</label>
            <input value={titulo} onChange={(e) => setTitulo(e.target.value.slice(0, 100))} placeholder="Ex.: Agendar a entrega para um horário" className="mt-1 w-full h-11 px-3.5 rounded-xl text-[14px] outline-none" style={campo} />
            <label className="block mt-3 text-[12px] font-black">Explique melhor (opcional)</label>
            <textarea value={corpo} onChange={(e) => setCorpo(e.target.value.slice(0, 1000))} rows={4} placeholder="Por que isso ajudaria você?" className="mt-1 w-full px-3.5 py-2.5 rounded-xl text-[13.5px] outline-none" style={campo} />
            <p className="mt-3 text-[12px] font-black">Sobre o quê?</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                    <button key={c.id} type="button" onClick={() => setCategoria(c.id)} className="h-8 px-3 rounded-full text-[12px] font-black"
                        style={categoria === c.id ? { background: GRADIENT, color: '#fff' } : { background: cor.borda, color: cor.texto }}>{c.label}</button>
                ))}
            </div>
            {erro && <p className="mt-2 text-[12px] font-semibold" style={{ color: '#ef4444' }}>{erro}</p>}
            <button type="button" onClick={enviar} disabled={ocupado || !!erro || !titulo.trim()} className="mt-4 w-full h-12 rounded-full text-[14px] font-black text-white disabled:opacity-50 flex items-center justify-center gap-2" style={{ background: GRADIENT }}>
                <Lightbulb size={17} /> {ocupado ? 'Publicando…' : 'Publicar ideia'}
            </button>
        </Folha>
    )
}
