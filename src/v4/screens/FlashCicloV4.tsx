'use client'
// Flash ligado ao ciclo do banco (rota /homepage/flashdemo). As posições, a ordem e as regras de não repetir vêm de
// get_flash_cycle_config (ver docs/estudos/2026-12-23-flash-ciclo-regras.md). Cada posição busca os próprios itens
// (get_flash_cycle_items; "mais perto" usa fetchNearest). Cada card tem curtir/comentar/enviar (ou seguir, no caso de pessoa).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Heart, MapPin, MessageCircle, Send } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { toast } from '@/lib/toast'
import { handleShareLink } from '@/lib/share'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import ReportButton from '@/components/moderation/ReportButton'
import { addComment, fetchComments, setFollowing, setLiked, shortCount, timeAgo, type FlashItem } from '@/modules/flash'
import {
    escolherProximo, fetchCycleConfig, fetchOrigem, fetchSlotItems, posicoesParaBuscar,
    type CycleEntry, type CycleItem, type CycleSettings, type CycleSlot,
} from '@/modules/flashCycle'

const ORANGE = '#f97316'

type Contagem = { likes: number; comments: number; liked: boolean }
type Modo = 'produto' | 'pessoa' | 'loja' | 'flash'
type Acoes = {
    onCurtir: (a: FlashItem) => void; onSeguir: (a: FlashItem) => void; onComentar: (a: FlashItem) => void
    onEnviar: (a: FlashItem) => void; onAbrir: () => void
}

/** Modo do card: pessoa (seguir), loja (visitar) ou produto/publicação (curtir e comentar). */
function modoDo(slot: CycleSlot): Modo {
    if (slot.kind === 'joined' || slot.kind === 'near_person') return 'pessoa'
    if (slot.kind === 'near_store') return 'loja'
    if (slot.kind === 'flash') return 'flash'
    return 'produto'
}

/** O alvo do card no formato que curtir/comentar/seguir entendem (publicação = produto; pessoa = perfil). */
function alvoDo(item: CycleItem, modo: Modo, contagem?: Contagem): FlashItem {
    const base = {
        kind: modo === 'pessoa' || modo === 'flash' ? 'flash' : modo === 'loja' ? 'store' : 'publication',
        id: item.id || '',
        createdAt: item.at || new Date().toISOString(),
        authorId: modo === 'pessoa' ? (item.id || '') : '',
        authorName: item.who.name || item.store?.name || item.title,
        authorSlug: item.who.slug || item.store?.slug || '',
        authorAvatar: item.who.avatarUrl,
        title: item.title,
        content: item.text || item.title,
        mediaUrl: null, mediaType: null,
        likeCount: contagem?.likes ?? 0, commentCount: contagem?.comments ?? 0, shareCount: 0,
        liked: contagem?.liked ?? false, following: false,
        link: item.href.split('/')[2] || null,
        placeLabel: null,
        authorKind: item.store ? 'store' : 'profile',
        storeSlug: item.store?.slug ?? null, storeName: item.store?.name ?? null,
        hasServices: false, hasVehicle: false, distanceKm: item.distanceKm, stickers: [],
    }
    return base as unknown as FlashItem
}

function Acao({ icon, texto, onClick, label }: { icon: React.ReactNode; texto?: string; onClick: () => void; label: string }) {
    return (
        <button type="button" onClick={onClick} aria-label={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, color: '#fff', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
            <span style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.45))' }}>{icon}</span>
            {texto !== undefined && <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.92, textShadow: '0 1px 3px rgba(0,0,0,0.5)' }}>{texto}</span>}
        </button>
    )
}

/** A barra da direita: curtir e comentar (publicação), seguir (pessoa), visitar (loja) e enviar. */
function TrilhoAcoes({ alvo, modo, acoes, denuncia }: { alvo: FlashItem; modo: Modo; acoes: Acoes; denuncia: boolean }) {
    return (
        <div style={{ position: 'absolute', right: 10, bottom: 150, zIndex: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            {(modo === 'produto' || modo === 'flash') && (
                <>
                    <Acao label={alvo.liked ? 'Descurtir' : 'Curtir'} onClick={() => acoes.onCurtir(alvo)} texto={shortCount(alvo.likeCount)}
                        icon={<Heart size={22} color={alvo.liked ? ORANGE : '#fff'} fill={alvo.liked ? ORANGE : 'none'} />} />
                    <Acao label="Comentários" onClick={() => acoes.onComentar(alvo)} texto={shortCount(alvo.commentCount)} icon={<MessageCircle size={22} color="#fff" />} />
                </>
            )}
            {modo === 'pessoa' && (
                <>
                    <Acao label="Seguir" onClick={() => acoes.onSeguir(alvo)} texto="Seguir" icon={<Heart size={22} color="#fff" />} />
                    <Acao label="Ver perfil" onClick={acoes.onAbrir} texto="Perfil" icon={<MessageCircle size={22} color="#fff" />} />
                </>
            )}
            {modo === 'loja' && (
                <>
                    <Acao label={alvo.liked ? 'Descurtir loja' : 'Curtir loja'} onClick={() => acoes.onCurtir(alvo)} texto={shortCount(alvo.likeCount)}
                        icon={<Heart size={22} color={alvo.liked ? ORANGE : '#fff'} fill={alvo.liked ? ORANGE : 'none'} />} />
                    <Acao label="Comentar na loja" onClick={() => acoes.onComentar(alvo)} texto={shortCount(alvo.commentCount)} icon={<MessageCircle size={22} color="#fff" />} />
                    <Acao label="Seguir loja" onClick={() => acoes.onSeguir(alvo)} texto="Seguir" icon={<MapPin size={22} color="#fff" />} />
                </>
            )}
            <Acao label="Mandar numa conversa" onClick={() => acoes.onEnviar(alvo)} texto="Enviar" icon={<Send size={19} color="#fff" />} />
            {denuncia && (modo === 'produto' || modo === 'flash') && (
                <span style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ReportButton type="publication" id={alvo.id} authorId="" size={18} style={{ color: '#fff' }} />
                </span>
            )}
        </div>
    )
}

/** Um card do ciclo: o rótulo é o título da posição; o conteúdo vem do item. */
function CicloCard({ entry, contagem, acoes, logado }: { entry: CycleEntry; contagem?: Contagem; acoes: Acoes; logado: boolean }) {
    const { slot, item } = entry
    const modo = modoDo(slot)
    const alvo = useMemo(() => (item ? alvoDo(item, modo, contagem) : null), [item, modo, contagem])
    if (!item || !alvo) {
        return (
            <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ fontSize: 15, opacity: 0.7 }}>{slot.title}: nada por aqui agora</p>
            </section>
        )
    }
    const preco = item.price !== null && item.price !== undefined && Number(item.price) > 0 ? `R$ ${Number(item.price).toFixed(2).replace('.', ',')}` : null
    const dist = item.distanceKm !== null ? (item.distanceKm < 1 ? `${Math.round(item.distanceKm * 1000)} m` : `${item.distanceKm.toFixed(1).replace('.', ',')} km`) : null
    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: 'linear-gradient(160deg, #3f2a1e, #0b0d10)', color: '#fff' }}>
            {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.88) 8%, rgba(0,0,0,0.05) 62%)' }} />
            <TrilhoAcoes alvo={alvo} modo={modo} acoes={acoes} denuncia={logado} />
            <span style={{ position: 'absolute', top: 60, left: 16, maxWidth: '70%', height: 28, padding: '0 12px', borderRadius: 999, background: ORANGE, display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{slot.title}</span>
            <div style={{ position: 'absolute', left: 18, right: 80, bottom: 150 }}>
                <p style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.12, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>{item.title}</p>
                <p style={{ marginTop: 6, fontSize: 13, opacity: 0.85 }}>{slot.reason}</p>
                {item.text && modo !== 'pessoa' && <p style={{ marginTop: 6, fontSize: 14, opacity: 0.92, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.text}</p>}
                <div style={{ marginTop: 10, display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, fontWeight: 700 }}>
                    {preco && <span>{preco}</span>}
                    {dist && <span><MapPin size={12} style={{ verticalAlign: '-2px' }} /> {dist}</span>}
                    {item.at && <span style={{ opacity: 0.8 }}>{timeAgo(item.at)}</span>}
                </div>
                <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                    {item.who.avatarUrl && <img src={item.who.avatarUrl} alt="" style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }} />}
                    <span style={{ fontSize: 13, fontWeight: 800 }}>{item.store ? item.store.name : item.who.name}</span>
                </div>
                <button type="button" onClick={acoes.onAbrir} style={{ marginTop: 14, height: 44, padding: '0 22px', borderRadius: 14, border: 'none', cursor: 'pointer', background: '#fff', color: '#111827', fontWeight: 900 }}>Ver</button>
            </div>
        </section>
    )
}

/** Folha de comentários por cima do feed (publicação, flash ou loja): não sai da tela. */
function ComentariosCiclo({ alvo, me, onClose, onCounted }: { alvo: FlashItem; me: string | null; onClose: () => void; onCounted: (d: number) => void }) {
    const [lista, setLista] = useState<{ id: string; nome: string; foto: string | null; texto: string; quando: string }[] | null>(null)
    const [texto, setTexto] = useState('')
    const [enviando, setEnviando] = useState(false)
    const tipo = alvo.kind as string
    const carregar = useCallback(async () => {
        try {
            if (tipo === 'flash') {
                const r = await fetchComments(alvo.id)
                setLista(r.map((c) => ({ id: c.id, nome: c.authorName, foto: c.authorAvatar, texto: c.content, quando: c.createdAt })))
            } else if (tipo === 'store') {
                const { data } = await supabase.rpc('get_store_comments', { p_store: alvo.id, p_limit: 200 })
                setLista(((data || []) as any[]).map((c) => ({ id: c.id, nome: c.author_name || '', foto: c.author_avatar || null, texto: c.content, quando: c.created_at })))
            } else {
                const { data } = await supabase.from('comments').select('id, content, created_at, profiles:profile_id(name, profileSlug, avatar_url)')
                    .eq('publication_id', alvo.id).is('parent_comment_id', null).order('created_at', { ascending: true }).limit(200)
                setLista(((data || []) as any[]).map((c) => ({ id: c.id, nome: c.profiles?.name || '', foto: c.profiles?.avatar_url || null, texto: c.content, quando: c.created_at })))
            }
        } catch { setLista([]) }
    }, [alvo.id, tipo])
    useEffect(() => { void carregar() }, [carregar])
    const enviar = async () => {
        const t = texto.trim()
        if (!t || !me || enviando) return
        setEnviando(true)
        try {
            if (tipo === 'flash') await addComment(alvo.id, me, t)
            else if (tipo === 'store') {
                const { error } = await supabase.rpc('store_add_comment', { p_store: alvo.id, p_text: t })
                if (error) throw error
            } else {
                const { error } = await supabase.from('comments').insert({ publication_id: alvo.id, profile_id: me, content: t })
                if (error) throw error
            }
            setTexto('')
            onCounted(1)
            await carregar()
        } catch (e: any) {
            toast.error(e?.message || 'Não foi possível comentar.')
        } finally {
            setEnviando(false)
        }
    }
    return (
        <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxHeight: '72vh', background: '#fff', color: '#111827', borderRadius: '20px 20px 0 0', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <b style={{ fontSize: 15 }}>Comentários</b>
                    <button type="button" onClick={onClose} aria-label="Fechar" style={{ border: 'none', background: 'none', fontSize: 20, cursor: 'pointer', color: '#111827' }}>×</button>
                </div>
                <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {lista === null && <span style={{ fontSize: 13, opacity: 0.7 }}>Carregando…</span>}
                    {lista && lista.length === 0 && <span style={{ fontSize: 13, opacity: 0.7 }}>Ninguém comentou ainda. Seja a primeira pessoa.</span>}
                    {lista?.map((c) => (
                        <div key={c.id} style={{ display: 'flex', gap: 10 }}>
                            <div style={{ width: 30, height: 30, borderRadius: '50%', background: '#e5e7eb', overflow: 'hidden', flexShrink: 0 }}>
                                {c.foto && <img src={c.foto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                            </div>
                            <div style={{ minWidth: 0 }}>
                                <span style={{ fontSize: 13, fontWeight: 800 }}>{c.nome}</span>{' '}
                                <span style={{ fontSize: 11, opacity: 0.6 }}>{timeAgo(c.quando)}</span>
                                <p style={{ margin: '2px 0 0', fontSize: 14, lineHeight: 1.35, wordBreak: 'break-word' }}>{c.texto}</p>
                            </div>
                        </div>
                    ))}
                </div>
                {me ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva um comentário" maxLength={300}
                            style={{ flex: 1, height: 42, borderRadius: 12, border: '1px solid #e5e7eb', padding: '0 12px', fontSize: 14 }} />
                        <button type="button" onClick={enviar} disabled={!texto.trim() || enviando}
                            style={{ height: 42, padding: '0 16px', borderRadius: 12, border: 'none', background: ORANGE, color: '#fff', fontWeight: 800, cursor: 'pointer', opacity: !texto.trim() || enviando ? 0.5 : 1 }}>
                            Enviar
                        </button>
                    </div>
                ) : <span style={{ fontSize: 13, opacity: 0.7 }}>Entre para comentar.</span>}
            </div>
        </div>
    )
}

type Estado = {
    slots: CycleSlot[]
    settings: CycleSettings | null
    buffers: Record<string, CycleItem[]>
    feitas: Set<string>
    mostrados: Set<string>
    cursor: number
    ultimo: CycleSlot | null
    lojaAnterior: string | null
    recentes: CycleEntry[]
    origem: { lat: number; lng: number } | null
    ocupado: boolean
    fim: boolean
}

export default function FlashCicloV4() {
    const router = useRouter()
    const { userId } = useProfile()
    const [entries, setEntries] = useState<CycleEntry[]>([])
    const [pronto, setPronto] = useState(false)
    const [fimDoCiclo, setFimDoCiclo] = useState(false)
    const [contagens, setContagens] = useState<Record<string, Contagem>>({})
    const [comentando, setComentando] = useState<FlashItem | null>(null)
    const estado = useRef<Estado>({
        slots: [], settings: null, buffers: {}, feitas: new Set(), mostrados: new Set(), cursor: 0, ultimo: null,
        lojaAnterior: null, recentes: [], origem: null, ocupado: false, fim: false,
    })
    const scroller = useRef<HTMLDivElement>(null)

    // posições e regras do banco; depois a origem ("mais perto") e os primeiros cards
    useEffect(() => {
        let vivo = true
        void (async () => {
            const cfg = await fetchCycleConfig()
            const origem = await fetchOrigem(userId || null)
            if (!vivo) return
            estado.current.slots = cfg.slots
            estado.current.settings = cfg.settings
            estado.current.origem = origem
            setPronto(true)
        })()
        return () => { vivo = false }
    }, [userId])

    /** Acrescenta `qtd` posições ao feed, buscando os itens das posições que ficaram vazias. */
    const maisUm = useCallback(async (qtd: number) => {
        const e = estado.current
        if (!e.settings || e.ocupado || e.fim) return
        e.ocupado = true
        const novos: CycleEntry[] = []
        try {
            for (let i = 0; i < qtd; i++) {
                let escolha = escolherProximo({
                    slots: e.slots, buffers: e.buffers, feitas: e.feitas, cursor: e.cursor, ultimo: e.ultimo,
                    recentes: e.recentes, settings: e.settings, mostrados: e.mostrados,
                })
                for (let tent = 0; !escolha && tent < 3; tent++) {
                    const faltam = posicoesParaBuscar(e.slots, e.buffers, e.feitas)
                    if (!faltam.length) break
                    const mostrados = Array.from(e.mostrados).slice(-400)
                    await Promise.all(faltam.map(async (s) => {
                        const r = await fetchSlotItems(s, mostrados, e.lojaAnterior, e.origem, userId || null)
                        if (!r.length) e.feitas.add(s.key)
                        e.buffers[s.key] = r
                    }))
                    escolha = escolherProximo({
                        slots: e.slots, buffers: e.buffers, feitas: e.feitas, cursor: e.cursor, ultimo: e.ultimo,
                        recentes: e.recentes, settings: e.settings, mostrados: e.mostrados,
                    })
                }
                if (!escolha) { e.fim = true; setFimDoCiclo(true); break }
                let entrada: CycleEntry
                if (escolha.tipo === 'item') {
                    const [item] = e.buffers[escolha.slot.key].splice(escolha.indice, 1)
                    entrada = { slot: escolha.slot, item }
                    e.mostrados.add(item.key)
                    if (item.id) e.mostrados.add(item.id)
                    if (escolha.slot.kind === 'store_last_item') e.lojaAnterior = item.store?.id ?? null
                } else {
                    entrada = { slot: escolha.slot, item: null }
                }
                e.cursor = escolha.cursor
                e.ultimo = escolha.slot
                e.recentes = [...e.recentes, entrada].slice(-60)
                novos.push(entrada)
            }
        } finally {
            e.ocupado = false
        }
        if (novos.length) setEntries((prev) => [...prev, ...novos])
    }, [userId])

    useEffect(() => { if (pronto) void maisUm(10) }, [pronto, maisUm])

    // curtidas, comentários e se eu curti: publicações (likes/comments), flashes (flashes + flash_likes) e lojas (get_store_social)
    useEffect(() => {
        const pubs = Array.from(new Set(entries.filter((x) => x.item?.id && modoDo(x.slot) === 'produto').map((x) => x.item!.id as string)))
        const flashes = Array.from(new Set(entries.filter((x) => x.item?.id && modoDo(x.slot) === 'flash').map((x) => x.item!.id as string)))
        const lojas = Array.from(new Set(entries.filter((x) => x.item?.id && modoDo(x.slot) === 'loja').map((x) => x.item!.id as string)))
        let vivo = true
        const novo: Record<string, Contagem> = {}
        const tarefas: Promise<void>[] = []
        if (pubs.length) tarefas.push((async () => {
            const [l, c] = await Promise.all([
                supabase.from('likes').select('publication_id, profile_id').in('publication_id', pubs),
                supabase.from('comments').select('publication_id').in('publication_id', pubs),
            ])
            pubs.forEach((id) => { novo[id] = { likes: 0, comments: 0, liked: false } })
            ;((l.data || []) as { publication_id: string; profile_id: string }[]).forEach((r) => {
                const o = novo[r.publication_id]
                if (o) { o.likes++; if (userId && r.profile_id === userId) o.liked = true }
            })
            ;((c.data || []) as { publication_id: string }[]).forEach((r) => { const o = novo[r.publication_id]; if (o) o.comments++ })
        })())
        if (flashes.length) tarefas.push((async () => {
            const [f, mine] = await Promise.all([
                supabase.from('flashes').select('id, like_count, comment_count').in('id', flashes),
                userId ? supabase.from('flash_likes').select('flash_id').eq('profile_id', userId).in('flash_id', flashes) : Promise.resolve({ data: [] as { flash_id: string }[] }),
            ])
            const curtidos = new Set(((mine.data || []) as { flash_id: string }[]).map((r) => r.flash_id))
            ;((f.data || []) as { id: string; like_count: number; comment_count: number }[]).forEach((r) => {
                novo[r.id] = { likes: r.like_count || 0, comments: r.comment_count || 0, liked: curtidos.has(r.id) }
            })
        })())
        if (lojas.length) tarefas.push((async () => {
            const { data } = await supabase.rpc('get_store_social', { p_stores: lojas })
            ;((data || []) as { store_id: string; likes: number; comments: number; liked: boolean }[]).forEach((r) => {
                novo[r.store_id] = { likes: Number(r.likes), comments: Number(r.comments), liked: !!r.liked }
            })
        })())
        if (!tarefas.length) return
        void Promise.all(tarefas).then(() => { if (vivo) setContagens((p) => ({ ...p, ...novo })) })
        return () => { vivo = false }
    }, [entries, userId])

    const entrar = () => { toast.info('Entre na sua conta para isso.'); router.push('/login?redirect=/homepage/flashdemo') }

    const curtir = async (a: FlashItem) => {
        if (!userId) return entrar()
        const prox = !a.liked
        const ant = contagens[a.id] || { likes: a.likeCount, comments: a.commentCount, liked: a.liked }
        setContagens((p) => ({ ...p, [a.id]: { ...ant, liked: prox, likes: Math.max(0, ant.likes + (prox ? 1 : -1)) } }))
        try {
            if ((a.kind as string) === 'store') {
                // loja: regra própria (store_set_like); não curte a própria loja
                const { data, error } = await supabase.rpc('store_set_like', { p_store: a.id, p_liked: prox })
                if (error) throw error
                const r = data as { likes: number; liked: boolean }
                setContagens((p) => ({ ...p, [a.id]: { ...ant, likes: Number(r.likes), liked: !!r.liked, comments: (p[a.id] || ant).comments } }))
            } else {
                await setLiked(a, userId, prox)
            }
        } catch (e: any) {
            setContagens((p) => ({ ...p, [a.id]: ant }))
            toast.error(e?.code === '42501' ? 'Você não pode curtir a sua própria loja.' : 'Não foi possível curtir.')
        }
    }
    const seguir = async (a: FlashItem) => {
        if (!userId) return entrar()
        if ((a.kind as string) === 'store') {
            // seguir loja é outra coisa que seguir pessoa: store_set_follow (tabela store_follows)
            try {
                const { error } = await supabase.rpc('store_set_follow', { p_store: a.id, p_follow: true })
                if (error) throw error
                toast.success(`Você segue ${a.authorName}`)
            } catch (e: any) {
                toast.error(e?.code === '42501' ? 'Você não pode seguir a sua própria loja.' : 'Não foi possível seguir a loja.')
            }
            return
        }
        try { await setFollowing(a.authorId, userId, true); toast.success(`Você segue ${a.authorName}`) } catch { toast.error('Não foi possível seguir.') }
    }
    const enviar = async (a: FlashItem) => {
        const url = `${window.location.origin}/${a.authorSlug}${a.link ? `/${a.link}` : ''}`
        await handleShareLink({ title: `${a.authorName} no iUser`, text: a.title || a.content || 'iUser', url, startPanel: 'chat' })
    }
    const comentar = (a: FlashItem) => setComentando(a)
    const contarComentario = (a: FlashItem, d: number) => setContagens((p) => {
        const ant = p[a.id] || { likes: a.likeCount, comments: a.commentCount, liked: a.liked }
        return { ...p, [a.id]: { ...ant, comments: Math.max(0, ant.comments + d) } }
    })

    const aoRolar = () => {
        const el = scroller.current
        if (!el) return
        if (el.scrollTop + el.clientHeight > el.scrollHeight - el.clientHeight * 3) void maisUm(6)
    }

    const alturaArea = 'calc(100dvh - 118px - env(safe-area-inset-bottom) - var(--staging-banner-h, 0px))'

    return (
        <FrameV4>
            <div style={{ position: 'relative', margin: '-16px -16px 0', height: alturaArea, background: '#000', overflow: 'hidden', borderRadius: 4 }}>
                <div style={{ position: 'absolute', zIndex: 20, top: 10, left: 14, right: 64, pointerEvents: 'none' }}>
                    <span style={{ color: '#fff', fontSize: 16, fontWeight: 900, textShadow: '0 1px 8px rgba(0,0,0,0.5)' }}>Agora no iUser</span>
                </div>
                {!pronto && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 14, fontWeight: 700 }}>Carregando…</div>
                )}
                {pronto && !entries.length && fimDoCiclo && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#fff', textAlign: 'center', padding: 32 }}>
                        <p style={{ fontSize: 17, fontWeight: 900 }}>Nada por aqui ainda</p>
                        <p style={{ fontSize: 13, opacity: 0.8 }}>Nenhuma posição do ciclo tem novidades agora.</p>
                    </div>
                )}
                <div ref={scroller} onScroll={aoRolar}
                    style={{ height: '100%', overflowY: 'auto', scrollSnapType: 'y mandatory', scrollbarWidth: 'none', overscrollBehavior: 'contain' }}>
                    {entries.map((e, i) => {
                        const acoes: Acoes = {
                            onCurtir: curtir, onSeguir: seguir, onComentar: comentar, onEnviar: enviar,
                            onAbrir: () => { if (e.item) router.push(e.item.href) },
                        }
                        return (
                            <CicloCard key={`${i}-${e.slot.key}-${e.item?.key || 'vazia'}`} entry={e}
                                contagem={e.item?.id ? contagens[e.item.id] : undefined} acoes={acoes} logado={!!userId} />
                        )
                    })}
                </div>
            </div>

            {comentando && (
                <ComentariosCiclo alvo={comentando} me={userId || null} onClose={() => setComentando(null)}
                    onCounted={(d) => contarComentario(comentando, d)} />
            )}
        </FrameV4>
    )
}
