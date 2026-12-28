'use client'
// DEMO do Flash (rota /homepage/flashdemo, não linkada): cópia do FlashV4 para testar melhorias. Flash na v4: o feed em TELA CHEIA, no estilo reels. Cada flash ocupa a área toda (a mídia é o fundo), com a rolagem que encaixa
// de um em um. Em cima: os filtros. À direita: curtir, comentar, compartilhar e enviar. Embaixo: quem postou, o texto e o que dá para fazer.
// Os dados e as regras são os mesmos da v3 (`modules/flash`); as folhas de comentários e de postar são reaproveitadas.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Car, Heart, MapPin, MessageCircle, Plus, Send, Share2, Store as StoreIcon, Trash2, Wrench, Zap } from 'lucide-react'
import { fetchHomePromotions, type PromotionShowcaseItem } from '@/modules/promotions'
import FrameV4 from '@/v4/screens/FrameV4'
import { toast } from '@/lib/toast'
import { handleShareLink } from '@/lib/share'
import { recordViews } from '@/lib/recordView'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import { loadMyLocation } from '@/lib/myLocation'
import { getCurrentPosition } from '@/lib/nativeGeolocation'
import { ComposeSheet } from '@/v4/telas/FlashScreen'
import { StickerCanvas } from '@/components/stickers/Stickers'
import ReportButton from '@/components/moderation/ReportButton'
import { fetchStories, setStoryHidden, deleteStory, type StoryItem } from '@/modules/stories'
import { fetchTimeline, summaryNames, timelineImageUrl, timelineText, type TimelineItem } from '@/modules/timeline'
import { HistoriaCardV4 } from './HistoriaCardV4'
import { PerguntasHistoriaV4 } from './PerguntasHistoriaV4'
import {
    addComment, authorImage, countShare, deleteFlash, distanceText, fetchComments, fetchUnseen, markFlashSeen, FLASH_FILTERS, flashGradient, mediaSrc, PAGE_SIZE,
    setFollowing, setLiked, shortCount, timeAgo, type FlashFilter, type FlashItem,
} from '@/modules/flash'

const ORANGE = '#f97316'

/** Vídeo em laço, mudo: toca só quando é o flash da frente */
function VideoV4({ src, active }: { src: string; active: boolean }) {
    const ref = useRef<HTMLVideoElement>(null)
    useEffect(() => {
        const v = ref.current
        if (!v) return
        if (active) v.play().catch(() => {})
        else v.pause()
    }, [active])
    return <video ref={ref} src={src} muted loop playsInline preload="metadata" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
}

function Avatar({ item, size }: { item: FlashItem; size: number }) {
    const url = authorImage(item)
    return (
        <span style={{ width: size, height: size, borderRadius: '50%', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, background: 'rgba(255,255,255,0.25)', color: '#fff', fontWeight: 900, fontSize: size * 0.4, boxShadow: '0 0 0 2px rgba(255,255,255,0.85)' }}>
            {url ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (item.authorName || '?').charAt(0).toUpperCase()}
        </span>
    )
}

const txtLink: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', padding: '4px 2px', color: 'rgba(255,255,255,0.92)', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', textShadow: '0 1px 3px rgba(0,0,0,0.5)' }

function Acao({ icon, texto, onClick, label }: { icon: React.ReactNode; texto?: string; onClick: () => void; label: string }) {
    return (
        <button type="button" onClick={onClick} aria-label={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, color: '#fff', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
            <span style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.45))' }}>{icon}</span>
            {texto !== undefined && <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.92, textShadow: '0 1px 3px rgba(0,0,0,0.5)' }}>{texto}</span>}
        </button>
    )
}

// ordem dos tipos no feed (flash aparece mais vezes, porque é o conteúdo principal)
type TipoEntrada = Entrada['tipo']
const CICLO: TipoEntrada[] = ['flash', 'movimento', 'flash', 'promo', 'flash', 'novo', 'flash', 'historia']

export default function FlashDemoV4() {
    const router = useRouter()
    const { userId } = useProfile()
    // DEMO infinita: sem menu de filtros. O feed passa por estas fontes, uma depois da outra, e volta ao início.
    const SEQUENCIA: FlashFilter[] = ['all', 'new', 'top', 'services', 'stores', 'publications']
    const [fonte, setFonte] = useState(0)
    const tab = SEQUENCIA[fonte]
    const [items, setItems] = useState<FlashItem[]>([])
    // histórias do iUser: entram no feed do Para você, uma a cada 5 flashes; só dessas tem mais páginas
    const [historias, setHistorias] = useState<StoryItem[]>([])
    const histAntes = useRef<string | null>(null)
    const histFim = useRef(false)
    const historiasRef = useRef(0)
    historiasRef.current = historias.length
    const [loading, setLoading] = useState(true)
    const [active, setActive] = useState(0)
    const [comentando, setComentando] = useState<FlashItem | null>(null)
    const [postando, setPostando] = useState(false)
    const [pronto, setPronto] = useState(false)
    // o Movimento (quem entrou, publicações e produtos/serviços novos) vem do banco já sem repetição; entra no feed "Para você"
    const [movimento, setMovimento] = useState<TimelineItem[]>([])
    // cards de acontecimento (protótipo): promoções das lojas e quem chegou agora, misturados entre os flashes
    const [promos, setPromos] = useState<PromotionShowcaseItem[]>([])
    const [novos, setNovos] = useState<FlashItem[]>([])
    // DEMO: curtidas, comentários e se eu curti, por publicação (produto) — para o Movimento e as promoções mostrarem números reais
    const [contagens, setContagens] = useState<Record<string, { likes: number; comments: number; liked: boolean }>>({})
    // DEMO: curtidas e comentários das histórias (get_story_social: uma consulta para as histórias carregadas)
    const [storySocial, setStorySocial] = useState<Record<string, { likes: number; comments: number; liked: boolean }>>({})
    useEffect(() => {
        const ids = historias.map((h) => h.id)
        if (!ids.length) return
        let vivo = true
        void supabase.rpc('get_story_social', { p_stories: ids }).then(({ data }) => {
            if (!vivo) return
            const out: Record<string, { likes: number; comments: number; liked: boolean }> = {}
            ;((data || []) as { story_id: string; likes: number; comments: number; liked: boolean }[]).forEach((r) => {
                out[r.story_id] = { likes: Number(r.likes), comments: Number(r.comments), liked: !!r.liked }
            })
            setStorySocial((p) => ({ ...p, ...out }))
        })
        return () => { vivo = false }
    }, [historias])
    useEffect(() => {
        const ids = Array.from(new Set([
            ...movimento.filter((m) => m.kind !== 'joined').map((m) => (m.keys[0] || '').split(':').slice(1).join(':')),
            ...promos.map((p) => p.id),
        ].filter(Boolean)))
        if (!ids.length) return
        let vivo = true
        Promise.all([
            supabase.from('likes').select('publication_id, profile_id').in('publication_id', ids),
            supabase.from('comments').select('publication_id').in('publication_id', ids),
        ]).then(([l, c]) => {
            if (!vivo) return
            const out: Record<string, { likes: number; comments: number; liked: boolean }> = {}
            ids.forEach((id) => { out[id] = { likes: 0, comments: 0, liked: false } })
            ;((l.data || []) as { publication_id: string; profile_id: string }[]).forEach((r) => {
                const o = out[r.publication_id]
                if (o) { o.likes++; if (userId && r.profile_id === userId) o.liked = true }
            })
            ;((c.data || []) as { publication_id: string }[]).forEach((r) => { const o = out[r.publication_id]; if (o) o.comments++ })
            setContagens(out)
        })
        return () => { vivo = false }
    }, [movimento, promos, userId])
    useEffect(() => {
        let vivo = true
        void fetchHomePromotions(12).then((p) => { if (vivo) setPromos(p) }).catch(() => {})
        void fetchUnseen('new', null, null).then((n) => { if (vivo) setNovos(n.items) }).catch(() => {})
        return () => { vivo = false }
    }, [])
    useEffect(() => {
        let vivo = true
        void fetchTimeline(null).then((m) => { if (vivo) setMovimento(m) }).catch(() => {})
        return () => { vivo = false }
    }, [])
    // a ordem do feed (só no "Para você"): flashes, com uma promoção a cada 4, alguém que chegou a cada 6, uma história a cada 5
    // e um item do Movimento a cada 3 flashes. Nada repete nas últimas 10 entradas: a mesma publicação não aparece duas vezes
    // (nem como flash, nem como movimento) e a mesma pessoa, loja ou produto também não.
    const feed = useMemo<Entrada[]>(() => {
        // Os tipos giram em um ciclo (flash é mais um deles). Cada posição pega o próximo tipo do ciclo que tenha algo
        // disponível; o mesmo tipo não se repete seguido, e um autor ou item não repete nas últimas entradas.
        const filas: Record<TipoEntrada, Entrada[]> = {
            flash: items.map((item) => ({ tipo: 'flash', item })),
            movimento: movimento.map((item) => ({ tipo: 'movimento', item })),
            promo: promos.map((promo) => ({ tipo: 'promo', promo })),
            novo: novos.map((item) => ({ tipo: 'novo', item })),
            historia: historias.map((item) => ({ tipo: 'historia', item })),
        }
        const pos: Record<TipoEntrada, number> = { flash: 0, movimento: 0, promo: 0, novo: 0, historia: 0 }
        const out: Entrada[] = []
        // Não repete: o mesmo item (últimas 10 entradas) NEM a mesma pessoa/loja (últimas 5 entradas)
        const repetido = (e: Entrada) => {
            const ultimas = out.slice(-10).flatMap(chavesDe)
            if (chavesDe(e).some((c) => ultimas.includes(c))) return true
            const autor = autorDe(e)
            return !!autor && out.slice(-5).some((x) => autorDe(x) === autor)
        }
        // próximo candidato de um tipo que não repete; avança a fila (o que repete é pulado de vez)
        const proximo = (tipo: TipoEntrada): Entrada | null => {
            while (pos[tipo] < filas[tipo].length) {
                const cand = filas[tipo][pos[tipo]++]
                if (!repetido(cand)) return cand
            }
            return null
        }
        let cursor = 0
        const sozinho = (ignorarUltimo: boolean): boolean => {
            for (let k = 0; k < CICLO.length; k++) {
                const idx = (cursor + k) % CICLO.length
                const tipo = CICLO[idx]
                if (!ignorarUltimo && out[out.length - 1]?.tipo === tipo) continue
                const cand = proximo(tipo)
                if (cand) { out.push(cand); cursor = (idx + 1) % CICLO.length; return true }
            }
            return false
        }
        // fim do ciclo: o mesmo tipo pode vir seguido só quando não há mais nenhum outro tipo com conteúdo
        while (sozinho(false) || sozinho(true)) { /* segue até acabar tudo que não repete */ }
        return out
    }, [items, tab, promos, novos, historias, movimento])
    const scroller = useRef<HTMLDivElement>(null)
    const antes = useRef<string | null>(null)
    const fim = useRef(false)
    const vaziasSeguidas = useRef(0)
    const ocupado = useRef(false)
    const itensRef = useRef<FlashItem[]>([])
    const deRef = useRef<string | null>(null)

    // filtros que esta tela mostra; "Perto de mim" usa o local salvo da pessoa (ou o GPS, se ela der permissão)
    // local para "Perto de mim": undefined = ainda lendo, null = sem local
    const [place, setPlace] = useState<{ lat: number; lng: number } | null | undefined>(undefined)
    useEffect(() => {
        if (tab !== 'nearby' || place !== undefined) return
        let vivo = true
        void loadMyLocation(supabase, userId || null).then((salvo) => { if (vivo) setPlace(salvo ? { lat: salvo.lat, lng: salvo.lng } : null) }).catch(() => { if (vivo) setPlace(null) })
        return () => { vivo = false }
    }, [tab, userId, place])
    const pedirGps = () => getCurrentPosition((pos) => setPlace({ lat: pos.coords.latitude, lng: pos.coords.longitude }), () => toast.error('Não deu para pegar sua localização. Ajuste o local no seu perfil.'), { timeout: 10000, maximumAge: 60000 })

    // endereço: ?filtro= (ou ?aba=) escolhe o filtro; ?de=<id> abre direto naquele flash
    useEffect(() => {
        const sp = new URLSearchParams(window.location.search)
        deRef.current = sp.get('de')
        setPronto(true)
    }, [])

    const carregar = useCallback(async (zerar: boolean) => {
        if (ocupado.current || (!zerar && fim.current)) return
        // "Perto de mim" espera o local; sem local não há o que buscar
        if (tab === 'nearby' && !place) { if (place === null) { fim.current = true; setLoading(false) } return }
        ocupado.current = true
        try {
            // o lote já vem sem o que foi visto; se veio vazio mas o feed não acabou, busca o seguinte (até 4 vezes)
            let r = await fetchUnseen(tab, zerar ? null : antes.current, tab === 'nearby' ? place : null)
            for (let k = 0; k < 4 && r.items.length === 0 && !r.done; k++) {
                antes.current = r.next
                r = await fetchUnseen(tab, r.next, tab === 'nearby' ? place : null)
            }
            const linhas = r.items
            const base = zerar ? [] : itensRef.current
            const novos = linhas.filter((x) => !base.some((y) => y.id === x.id && y.kind === x.kind))
            const lista = [...base, ...novos]
            if (r.done) {
                // a fonte acabou: passa para a próxima sem parar. Só para se uma volta inteira não trouxer nada novo.
                vaziasSeguidas.current = novos.length === 0 ? vaziasSeguidas.current + 1 : 0
                if (vaziasSeguidas.current >= SEQUENCIA.length) fim.current = true
                else { fim.current = false; antes.current = null; setFonte((f) => (f + 1) % SEQUENCIA.length) }
            }
            if (r.next) antes.current = r.next
            itensRef.current = lista
            setItems(lista)
            if (tab === 'all' && !histFim.current) {
                // uma história a cada 5 flashes: busca a página seguinte quando a que temos não cobre o feed
                const precisa = Math.floor(lista.length / 5)
                if (historiasRef.current < precisa) {
                    const r = await fetchStories(histAntes.current)
                    histAntes.current = r.next
                    if (r.done) histFim.current = true
                    if (r.items.length) setHistorias((prev) => [...prev, ...r.items.filter((x) => !prev.some((y) => y.id === x.id))])
                }
            }
        } catch {
            fim.current = true
        } finally {
            ocupado.current = false
            setLoading(false)
        }
    }, [tab, place])

    // DEMO: a fonte mudou (ou começou): continua o MESMO feed, sem limpar o que já apareceu
    useEffect(() => {
        if (!pronto) return
        antes.current = null
        fim.current = false
        void carregar(false)
    }, [tab, pronto, carregar])

    // ?de=<id>: rola até o flash tocado (uma vez, quando a lista chega)
    useEffect(() => {
        const de = deRef.current
        if (!de || loading || !items.length) return
        const idx = items.findIndex((i) => i.id === de)
        deRef.current = null
        if (idx > 0 && scroller.current) scroller.current.scrollTo({ top: idx * scroller.current.clientHeight })
    }, [items, loading])

    // visualização do flash da frente
    useEffect(() => {
        const e = feed[active]
        if (e?.tipo === 'flash') {
            void recordViews(e.item.kind === 'publication' ? 'publication' : 'flash', [e.item.id])
            // visto de verdade: não volta a aparecer para esta pessoa (nunca repetir até acabar tudo)
            void markFlashSeen([e.item])
        }
    }, [active, feed])

    const aoRolar = () => {
        const el = scroller.current
        if (!el || !el.clientHeight) return
        const i = Math.round(el.scrollTop / el.clientHeight)
        if (i !== active) setActive(i)
        if (i >= feed.length - 3) void carregar(false)
    }

    const trocar = (f: FlashFilter) => {
        setFonte(Math.max(0, SEQUENCIA.indexOf(f)))
        const url = new URL(window.location.href)
        url.searchParams.delete('de')
        if (f === 'all') url.searchParams.delete('filtro')
        else url.searchParams.set('filtro', f)
        window.history.replaceState(null, '', url.toString())
    }

    const entrar = () => { toast.info('Entre na sua conta para isso.'); router.push('/login?redirect=/homepage/flash') }

    const atualizar = (item: FlashItem, fn: (i: FlashItem) => FlashItem) => {
        itensRef.current = itensRef.current.map((i) => (i.id === item.id && i.kind === item.kind ? fn(i) : i))
        setItems(itensRef.current)
    }

    const curtir = async (item: FlashItem) => {
        if (!userId) return entrar()
        const prox = !item.liked
        if ((item.kind as string) === 'story') {
            // história: tabela iuser_story_likes (a função devolve a contagem certa)
            const ant = storySocial[item.id] || { likes: 0, comments: 0, liked: false }
            setStorySocial((p) => ({ ...p, [item.id]: { ...ant, liked: prox, likes: Math.max(0, ant.likes + (prox ? 1 : -1)) } }))
            try {
                const { data, error } = await supabase.rpc('story_like', { p_story: item.id, p_liked: prox })
                if (error) throw error
                const r = data as { likes: number; comments: number; liked: boolean }
                setStorySocial((p) => ({ ...p, [item.id]: { likes: Number(r.likes), comments: Number(r.comments), liked: !!r.liked } }))
            } catch {
                setStorySocial((p) => ({ ...p, [item.id]: ant }))
                toast.error('Não foi possível curtir.')
            }
            return
        }
        if (!itensRef.current.some((x) => x.id === item.id && x.kind === item.kind)) {
            // publicação, produto ou serviço que veio do Movimento ou das promoções (não está na lista de flashes): tabela likes
            const ant = contagens[item.id] || { likes: item.likeCount, comments: item.commentCount, liked: item.liked }
            setContagens((p) => ({ ...p, [item.id]: { ...ant, liked: prox, likes: Math.max(0, ant.likes + (prox ? 1 : -1)) } }))
            try { await setLiked(item, userId, prox) } catch {
                setContagens((p) => ({ ...p, [item.id]: ant }))
                toast.error('Não foi possível curtir.')
            }
            return
        }
        atualizar(item, (i) => ({ ...i, liked: prox, likeCount: Math.max(0, i.likeCount + (prox ? 1 : -1)) }))
        try { await setLiked(item, userId, prox) } catch {
            atualizar(item, (i) => ({ ...i, liked: !prox, likeCount: Math.max(0, i.likeCount + (prox ? -1 : 1)) }))
            toast.error('Não foi possível curtir.')
        }
    }

    const seguir = async (item: FlashItem) => {
        if (!userId) return entrar()
        itensRef.current = itensRef.current.map((i) => (i.authorId === item.authorId ? { ...i, following: true } : i))
        setItems(itensRef.current)
        try { await setFollowing(item.authorId, userId, true); toast.success(`Você segue ${item.authorName}`) } catch {
            itensRef.current = itensRef.current.map((i) => (i.authorId === item.authorId ? { ...i, following: false } : i))
            setItems(itensRef.current)
            toast.error('Não foi possível seguir.')
        }
    }

    const compartilhar = async (item: FlashItem) => {
        const url = `${window.location.origin}/${item.authorSlug}${item.kind === 'publication' && item.link ? `/${item.link}` : ''}`
        const ok = await handleShareLink({ title: `${item.authorName} no iUser`, text: (item.title || item.content || 'Flash').slice(0, 100), url })
        if (ok) { countShare(item); atualizar(item, (i) => ({ ...i, shareCount: i.shareCount + 1 })) }
    }

    const enviar = async (item: FlashItem) => {
        const url = item.kind === 'flash' ? `${window.location.origin}/flash?de=${item.id}` : `${window.location.origin}/${item.authorSlug}${item.link ? `/${item.link}` : ''}`
        const ok = await handleShareLink({ title: `${item.authorName} no iUser`, text: (item.title || item.content || 'Flash').slice(0, 100), url, startPanel: 'chat' })
        if (ok) { countShare(item); atualizar(item, (i) => ({ ...i, shareCount: i.shareCount + 1 })) }
    }

    // histórias: o autor esconde de todos (sai do feed) ou apaga
    const esconderHistoria = async (item: StoryItem) => {
        if (!(await setStoryHidden(item.id, true))) { toast.error('Não deu para esconder a história.'); return }
        setHistorias((prev) => prev.filter((x) => x.id !== item.id))
        toast.success('História escondida de todos.')
    }
    const apagarHistoria = async (item: StoryItem) => {
        if (!(await deleteStory(item.id))) { toast.error('Não deu para apagar a história.'); return }
        setHistorias((prev) => prev.filter((x) => x.id !== item.id))
        toast.success('História apagada.')
    }

    const apagar = async (item: FlashItem) => {
        if (!confirm('Apagar este flash?')) return
        try {
            await deleteFlash(item.id, item.mediaUrl)
            itensRef.current = itensRef.current.filter((i) => !(i.id === item.id && i.kind === item.kind))
            setItems(itensRef.current)
            toast.success('Flash apagado')
        } catch { toast.error('Não foi possível apagar.') }
    }

    // comentar abre a folha por cima do feed (não sai da tela), para qualquer tipo de item
    const abrirComentarios = (item: FlashItem) => {
        setComentando(item)
    }
    /** conta um comentário novo no item que está aberto (flash na lista, história, ou publicação do Movimento/promoção) */
    const contarComentario = (item: FlashItem, d: number) => {
        if ((item.kind as string) === 'story') {
            setStorySocial((p) => { const a = p[item.id] || { likes: 0, comments: 0, liked: false }; return { ...p, [item.id]: { ...a, comments: Math.max(0, a.comments + d) } } })
        } else if (itensRef.current.some((x) => x.id === item.id && x.kind === item.kind)) {
            atualizar(item, (i) => ({ ...i, commentCount: Math.max(0, i.commentCount + d) }))
        } else {
            setContagens((p) => { const a = p[item.id] || { likes: item.likeCount, comments: item.commentCount, liked: item.liked }; return { ...p, [item.id]: { ...a, comments: Math.max(0, a.comments + d) } } })
        }
    }

    // a área do reels: ocupa o miolo da tela, acima da barra de baixo (o FrameV4 reserva esse espaço)
    const alturaArea = 'calc(100dvh - 118px - env(safe-area-inset-bottom) - var(--staging-banner-h, 0px))'

    return (
        <FrameV4>
            <div style={{ position: 'relative', margin: '-16px -16px 0', height: alturaArea, background: '#000', overflow: 'hidden', borderRadius: 4 }}>
                {/* DEMO: sem filtros. Só o título, para não cobrir o feed */}
                <div style={{ position: 'absolute', zIndex: 20, top: 10, left: 14, right: 64, pointerEvents: 'none' }}>
                    <span style={{ color: '#fff', fontSize: 16, fontWeight: 900, textShadow: '0 1px 8px rgba(0,0,0,0.5)' }}>Agora no iUser</span>
                </div>
                <button type="button" onClick={() => (userId ? setPostando(true) : entrar())} aria-label="Postar um flash"
                    style={{ position: 'absolute', zIndex: 20, top: 62, right: 10, width: 40, height: 40, borderRadius: '50%', border: 'none', cursor: 'pointer', background: ORANGE, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Plus size={20} />
                </button>

                <PerguntasHistoriaV4 logado={!!userId} />
                {loading && !items.length && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 14, fontWeight: 700 }}>Carregando…</div>
                )}
                {!loading && !items.length && !movimento.length && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#fff', textAlign: 'center', padding: 32 }}>
                        <Zap size={34} color={ORANGE} />
                        <p style={{ fontSize: 17, fontWeight: 900 }}>Nada por aqui ainda</p>
                        <p style={{ fontSize: 13, opacity: 0.8 }}>{FLASH_FILTERS.find((f) => f.id === tab)?.empty ?? ''}</p>
                        {tab === 'nearby' && place === null && (
                            <button type="button" onClick={pedirGps} style={{ height: 40, padding: '0 18px', borderRadius: 14, border: 'none', cursor: 'pointer', background: ORANGE, color: '#fff', fontSize: 14, fontWeight: 900 }}>Usar minha localização</button>
                        )}
                    </div>
                )}

                <div ref={scroller} onScroll={aoRolar}
                    style={{ height: '100%', overflowY: 'auto', scrollSnapType: 'y mandatory', scrollbarWidth: 'none', overscrollBehavior: 'contain' }}>
                    {feed.map((e, i) => {
                        const acoesDemo: Acoes = { onCurtir: curtir, onSeguir: seguir, onComentar: abrirComentarios, onCompartilhar: compartilhar, onEnviar: enviar }
                        if (e.tipo === 'movimento') return <MovimentoCard key={`mov-${e.item.keys[0]}-${i}`} item={e.item} onAbrir={() => router.push(e.item.href)}
                            contagem={contagens[(e.item.keys[0] || '').split(':').slice(1).join(':')]} acoes={acoesDemo} />
                        if (e.tipo === 'promo') return <PromoCard key={`promo-${e.promo.id}`} promo={e.promo} onAbrir={() => router.push(`/${e.promo.store_slug}/${e.promo.slug}`)}
                            contagem={contagens[e.promo.id]} acoes={{ onCurtir: curtir, onSeguir: seguir, onComentar: abrirComentarios, onCompartilhar: compartilhar, onEnviar: enviar }} />
                        if (e.tipo === 'historia') return (
                            <div key={`historia-${e.item.id}`} style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always' }}>
                                <HistoriaCardV4 item={e.item} onAbrir={(c) => router.push(c)} onEsconder={esconderHistoria} onApagar={apagarHistoria} />
                                <TrilhoAcoes alvo={alvoDeHistoria(e.item, storySocial[e.item.id])} pessoa={false}
                                    acoes={{ onCurtir: curtir, onSeguir: seguir, onComentar: abrirComentarios, onCompartilhar: compartilhar, onEnviar: enviar }} onPerfil={() => {}} />
                            </div>
                        )
                        if (e.tipo === 'novo') return <NovoCard key={`novo-${e.item.id}`} item={e.item} onSeguir={seguir} onPerfil={(s) => router.push(`/${s}`)} acoes={{ onCurtir: curtir, onSeguir: seguir, onComentar: abrirComentarios, onCompartilhar: compartilhar, onEnviar: enviar }} />
                        return (
                            <Cartao key={`${e.item.kind}-${e.item.id}`} item={e.item} me={userId || null} ativo={i === active}
                                onCurtir={curtir} onSeguir={seguir} onComentar={abrirComentarios} onCompartilhar={compartilhar}
                                onEnviar={enviar} onApagar={apagar} onPerfil={(s) => router.push(`/${s}`)} onRota={(p) => router.push(p)} />
                        )
                    })}
                </div>
            </div>

            {comentando && (
                <ComentariosDemo item={comentando} me={userId || null} onClose={() => setComentando(null)}
                    onCounted={(d) => contarComentario(comentando, d)} />
            )}
            {postando && userId && <ComposeSheet me={userId} onClose={() => setPostando(false)} onPosted={() => { setPostando(false); antes.current = null; fim.current = false; itensRef.current = []; setItems([]); void carregar(true) }} />}
        </FrameV4>
    )
}

type Entrada = { tipo: 'flash'; item: FlashItem } | { tipo: 'promo'; promo: PromotionShowcaseItem } | { tipo: 'novo'; item: FlashItem } | { tipo: 'historia'; item: StoryItem } | { tipo: 'movimento'; item: TimelineItem }

/** Quem é o "dono" da entrada, para não repetir a mesma pessoa ou loja em sequência. */
function autorDe(e: Entrada): string | null {
    if (e.tipo === 'flash' || e.tipo === 'novo') return e.item.authorSlug ? `pessoa:${e.item.authorSlug}` : null
    if (e.tipo === 'movimento') return e.item.store ? `loja:${e.item.store.slug}` : e.item.who.slug ? `pessoa:${e.item.who.slug}` : null
    return null
}

/** Chaves que identificam uma entrada do feed. Serve para não repetir a mesma coisa nas últimas 10 entradas. */
function chavesDe(e: Entrada): string[] {
    switch (e.tipo) {
        case 'flash': return e.item.kind === 'publication' ? [`flash:${e.item.id}`, `href:/${e.item.authorSlug}/${e.item.link}`] : [`flash:${e.item.id}`]
        case 'movimento': {
            const [tipo, ref] = (e.item.keys[0] || '').split(':')
            return [...e.item.keys, `href:${e.item.href}`, ...(tipo === 'joined' && ref ? [`pessoa:${ref}`] : [])]
        }
        case 'promo': return [`promo:${e.promo.id}`]
        case 'novo': return [`pessoa:${e.item.id}`]
        case 'historia': return [`hist:${e.item.id}`]
    }
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Promoção de uma loja: a foto em tela cheia, o desconto e o preço de hoje */
/** A promoção como um item do Flash (a curtida, o comentário e o compartilhar agem no produto dela). */
function alvoDePromo(promo: PromotionShowcaseItem, contagem?: { likes: number; comments: number; liked: boolean }): FlashItem {
    return {
        kind: 'publication', id: promo.id, createdAt: promo.created_at, authorId: '', authorName: promo.store_name, authorSlug: promo.store_slug,
        authorAvatar: promo.store_logo, title: promo.name, content: promo.name, mediaUrl: null, mediaType: null,
        likeCount: contagem?.likes ?? 0, commentCount: contagem?.comments ?? 0, shareCount: 0, liked: contagem?.liked ?? false, following: false,
        link: promo.slug, placeLabel: null, authorKind: 'store', storeSlug: promo.store_slug, storeName: promo.store_name,
        hasServices: false, hasVehicle: false, distanceKm: null, stickers: [],
    } as FlashItem
}

function PromoCard({ promo, onAbrir, contagem, acoes }: { promo: PromotionShowcaseItem; onAbrir: () => void; contagem?: { likes: number; comments: number; liked: boolean }; acoes: Acoes }) {
    const img = promo.image_url || promo.items?.[0]?.image_url || null
    const [c1, c2] = useMemo(() => flashGradient(promo.id), [promo.id])
    const alvo = useMemo(() => alvoDePromo(promo, contagem), [promo, contagem])
    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: `linear-gradient(160deg, ${c1}, ${c2})`, color: '#fff' }}>
            {img && <img src={img} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
            <TrilhoAcoes alvo={alvo} pessoa={false} acoes={acoes} onPerfil={onAbrir} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.88) 8%, rgba(0,0,0,0.05) 62%)' }} />
            <span style={{ position: 'absolute', top: 60, left: 16, height: 28, padding: '0 12px', borderRadius: 999, background: ORANGE, display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 900 }}>PROMOÇÃO · -{promo.discount_pct}%</span>
            <div style={{ position: 'absolute', left: 18, right: 18, bottom: 22 }}>
                <p style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.1, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>{promo.name}</p>
                <div style={{ marginTop: 8, display: 'flex', alignItems: 'baseline', gap: 10 }}>
                    <span style={{ fontSize: 15, textDecoration: 'line-through', opacity: 0.7 }}>{reais(promo.compare_at_price)}</span>
                    <span style={{ fontSize: 34, fontWeight: 900 }}>{reais(promo.price)}</span>
                </div>
                <button type="button" onClick={onAbrir} style={{ marginTop: 14, height: 46, width: '100%', borderRadius: 14, border: 'none', cursor: 'pointer', background: '#fff', color: '#111827', fontSize: 15, fontWeight: 900 }}>Ver promoção</button>
            </div>
        </section>
    )
}

/** Quem chegou agora no iUser: o nome em tamanho grande, com Seguir e Ver perfil */
/** Um item do Movimento no desenho do Flash: tela cheia, foto de fundo (ou a cor do item), a frase grande e o que aconteceu. */
/** O item do Flash que corresponde a uma entrada do Movimento: a curtida, o comentário e o compartilhar agem nele. */
function alvoDoMovimento(item: TimelineItem): FlashItem {
    const id = (item.keys[0] || '').split(':').slice(1).join(':')
    const pessoa = item.kind === 'joined'
    return {
        kind: pessoa ? 'flash' : 'publication',
        id,
        createdAt: item.at,
        authorId: pessoa ? id : '',
        authorName: item.who.name || item.store?.name || '',
        authorSlug: item.who.slug || item.store?.slug || '',
        authorAvatar: item.who.avatar,
        title: item.title,
        content: item.title || '',
        mediaUrl: null,
        mediaType: null,
        likeCount: 0,
        commentCount: 0,
        shareCount: 0,
        liked: false,
        following: false,
        link: item.href.split('/')[2] || null,
        placeLabel: null,
        authorKind: item.store ? 'store' : 'profile',
        storeSlug: item.store?.slug ?? null,
        storeName: item.store?.name ?? null,
        hasServices: false,
        hasVehicle: false,
        distanceKm: null,
        stickers: [],
    } as FlashItem
}

/** O item do Flash que corresponde a uma história: curtir e comentar agem nela (tabelas iuser_story_*). */
function alvoDeHistoria(s: StoryItem, soc?: { likes: number; comments: number; liked: boolean }): FlashItem {
    return {
        kind: 'story', id: s.id, createdAt: s.createdAt, authorId: '', authorName: s.storeName || s.actorName,
        authorSlug: s.storeSlug || s.actorSlug || '', authorAvatar: s.storeLogo || s.actorAvatar, title: null, content: s.text,
        mediaUrl: null, mediaType: null, likeCount: soc?.likes ?? 0, commentCount: soc?.comments ?? 0, shareCount: 0,
        liked: soc?.liked ?? false, following: false, link: null, placeLabel: null, authorKind: s.storeSlug ? 'store' : 'profile',
        storeSlug: s.storeSlug, storeName: s.storeName, hasServices: false, hasVehicle: false, distanceKm: null, stickers: [],
    } as unknown as FlashItem
}

type ComentarioDemo = { id: string; nome: string; slug: string; foto: string | null; texto: string; quando: string }

/**
 * Folha de comentários da demo, para qualquer item: flash, publicação/produto (tabela comments) e história (funções da história).
 * Abre por cima do próprio feed: comentar não sai da tela.
 */
function ComentariosDemo({ item, me, onClose, onCounted }: { item: FlashItem; me: string | null; onClose: () => void; onCounted: (delta: number) => void }) {
    const [lista, setLista] = useState<ComentarioDemo[] | null>(null)
    const [texto, setTexto] = useState('')
    const [enviando, setEnviando] = useState(false)
    const tipo: 'flash' | 'publication' | 'story' = (item.kind as string) === 'story' ? 'story' : item.kind === 'publication' ? 'publication' : 'flash'
    const carregar = useCallback(async () => {
        try {
            if (tipo === 'flash') {
                const r = await fetchComments(item.id)
                setLista(r.map((c) => ({ id: c.id, nome: c.authorName, slug: c.authorSlug, foto: c.authorAvatar, texto: c.content, quando: c.createdAt })))
            } else if (tipo === 'publication') {
                const { data } = await supabase.from('comments').select('id, content, created_at, profiles:profile_id(name, profileSlug, avatar_url)')
                    .eq('publication_id', item.id).is('parent_comment_id', null).order('created_at', { ascending: true }).limit(200)
                setLista(((data || []) as any[]).map((c) => ({ id: c.id, nome: c.profiles?.name || '', slug: c.profiles?.profileSlug || '', foto: c.profiles?.avatar_url || null, texto: c.content, quando: c.created_at })))
            } else {
                const { data } = await supabase.rpc('get_story_comments', { p_story: item.id })
                setLista(((data || []) as any[]).map((c) => ({ id: c.id, nome: c.author_name || '', slug: c.author_slug || '', foto: c.author_avatar || null, texto: c.content, quando: c.created_at })))
            }
        } catch { setLista([]) }
    }, [item.id, tipo])
    useEffect(() => { void carregar() }, [carregar])
    const enviar = async () => {
        const t = texto.trim()
        if (!t || !me || enviando) return
        setEnviando(true)
        try {
            if (tipo === 'flash') await addComment(item.id, me, t)
            else if (tipo === 'publication') {
                const { error } = await supabase.from('comments').insert({ publication_id: item.id, profile_id: me, content: t })
                if (error) throw error
            } else {
                const { error } = await supabase.rpc('story_comment', { p_story: item.id, p_text: t })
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

type Acoes = { onCurtir: (i: FlashItem) => void; onSeguir: (i: FlashItem) => void; onComentar: (i: FlashItem) => void; onCompartilhar: (i: FlashItem) => void; onEnviar: (i: FlashItem) => void }

/** A barra da direita, igual à do Flash: curtir (em quem chega, seguir), comentar, compartilhar e enviar. Os números vêm do alvo. */
function TrilhoAcoes({ alvo, pessoa, acoes, onPerfil }: { alvo: FlashItem; pessoa: boolean; acoes: Acoes; onPerfil: () => void }) {
    return (
        <div style={{ position: 'absolute', right: 10, bottom: 150, zIndex: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            <Acao label={pessoa ? 'Seguir' : alvo.liked ? 'Descurtir' : 'Curtir'} onClick={() => (pessoa ? acoes.onSeguir(alvo) : acoes.onCurtir(alvo))}
                texto={pessoa ? 'Seguir' : shortCount(alvo.likeCount)}
                icon={<Heart size={22} color={!pessoa && alvo.liked ? ORANGE : '#fff'} fill={!pessoa && alvo.liked ? ORANGE : 'none'} />} />
            <Acao label="Comentários" onClick={() => (pessoa ? onPerfil() : acoes.onComentar(alvo))} texto={pessoa ? 'Perfil' : shortCount(alvo.commentCount)} icon={<MessageCircle size={22} color="#fff" />} />
            <Acao label="Mandar numa conversa" onClick={() => acoes.onEnviar(alvo)} texto="Enviar" icon={<Send size={19} color="#fff" />} />
        </div>
    )
}

function MovimentoCard({ item, onAbrir, contagem, acoes }: {
    item: TimelineItem; onAbrir: () => void; contagem?: { likes: number; comments: number; liked: boolean }; acoes: Acoes
}) {
    const img = timelineImageUrl(item)
    const [c1, c2] = useMemo(() => flashGradient(item.keys[0] || item.href), [item.keys, item.href])
    const rotulo = item.kind === 'joined' ? 'CHEGOU AGORA' : item.kind === 'store_items' ? 'NOVIDADES DA LOJA' : item.kind === 'person_post' || item.kind === 'store_post' ? 'PUBLICAÇÃO' : 'NOVIDADE'
    const nomes = item.kind === 'store_items' ? summaryNames(item) : ''
    const alvo = useMemo<FlashItem>(() => {
        const base = alvoDoMovimento(item)
        return contagem ? { ...base, likeCount: contagem.likes, commentCount: contagem.comments, liked: contagem.liked } : base
    }, [item, contagem])
    const pessoa = item.kind === 'joined'
    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: `linear-gradient(160deg, ${c1}, ${c2})`, color: '#fff' }}>
            {img && <img src={img} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
            <TrilhoAcoes alvo={alvo} pessoa={pessoa} acoes={acoes} onPerfil={onAbrir} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.88) 8%, rgba(0,0,0,0.05) 62%)' }} />
            <span style={{ position: 'absolute', top: 60, left: 16, height: 28, padding: '0 12px', borderRadius: 999, background: ORANGE, display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 900 }}>{rotulo}</span>
            <div style={{ position: 'absolute', left: 18, right: 18, bottom: 150 }}>
                <p style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.12, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>{timelineText(item)}</p>
                {item.title && item.kind !== 'joined' && item.kind !== 'store_items' && <p style={{ marginTop: 6, fontSize: 16, opacity: 0.9 }}>{item.title}</p>}
                {nomes && <p style={{ marginTop: 6, fontSize: 14, opacity: 0.85 }}>{nomes}</p>}
                <button type="button" onClick={onAbrir} style={{ marginTop: 16, height: 44, padding: '0 22px', borderRadius: 14, border: 'none', cursor: 'pointer', background: '#fff', color: '#111827', fontWeight: 900 }}>Ver</button>
            </div>
        </section>
    )
}

function NovoCard({ item, onSeguir, onPerfil, acoes }: { item: FlashItem; onSeguir: (i: FlashItem) => void; onPerfil: (slug: string) => void; acoes: Acoes }) {
    const [c1, c2] = useMemo(() => flashGradient(item.id), [item.id])
    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: `linear-gradient(160deg, ${c1}, ${c2})`, color: '#fff' }}>
            <TrilhoAcoes alvo={item} pessoa={false} acoes={acoes} onPerfil={() => onPerfil(item.authorSlug)} />
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: '60px 28px 130px', textAlign: 'center' }}>
                <p style={{ fontSize: 12, fontWeight: 900, letterSpacing: 2, opacity: 0.85 }}>CHEGOU AGORA</p>
                <Avatar item={item} size={120} />
                <p style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.05 }}>{item.authorName}</p>
                <p style={{ fontSize: 14, opacity: 0.85 }}>@{item.authorSlug}</p>
                {item.content && <p style={{ fontSize: 16, lineHeight: 1.35, maxWidth: 320 }}>{item.content}</p>}
                <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                    <button type="button" onClick={() => onSeguir(item)} style={{ height: 44, padding: '0 22px', borderRadius: 14, border: 'none', cursor: 'pointer', background: '#fff', color: '#111827', fontWeight: 900 }}>Seguir</button>
                    <button type="button" onClick={() => onPerfil(item.authorSlug)} style={{ height: 44, padding: '0 22px', borderRadius: 14, cursor: 'pointer', border: '1px solid rgba(255,255,255,0.6)', background: 'transparent', color: '#fff', fontWeight: 900 }}>Ver perfil</button>
                </div>
            </div>
        </section>
    )
}

function Cartao({ item, me, ativo, onCurtir, onSeguir, onComentar, onCompartilhar, onEnviar, onApagar, onPerfil, onRota }: {
    item: FlashItem; me: string | null; ativo: boolean
    onCurtir: (i: FlashItem) => void; onSeguir: (i: FlashItem) => void; onComentar: (i: FlashItem) => void
    onCompartilhar: (i: FlashItem) => void; onEnviar: (i: FlashItem) => void; onApagar: (i: FlashItem) => void
    onPerfil: (slug: string) => void; onRota: (path: string) => void
}) {
    const src = mediaSrc(item)
    const [c1, c2] = useMemo(() => flashGradient(item.id), [item.id])
    const soTexto = !src
    const minha = !!me && me === item.authorId
    const texto = item.kind === 'publication' ? (item.title || item.content || '') : (item.content || '')
    const dist = distanceText(item.distanceKm)
    const chip = { height: 28, padding: '0 10px', borderRadius: 999, border: 'none', fontSize: 11, fontWeight: 900, display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, cursor: 'pointer' } as const

    return (
        <section data-flash-id={item.id} style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: soTexto ? `linear-gradient(160deg, ${c1}, ${c2})` : '#000' }}>
            {src && item.mediaType === 'video' && <VideoV4 src={src} active={ativo} />}
            {src && item.mediaType !== 'video' && <img src={src} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
            {item.stickers.length > 0 && <StickerCanvas stickers={item.stickers} className="absolute inset-0" style={{ zIndex: 5 }} />}

            {soTexto && (
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '70px 84px 150px 28px' }}>
                    <p style={{ color: '#fff', fontWeight: 900, lineHeight: 1.2, textAlign: 'center', wordBreak: 'break-word', fontSize: texto.length > 120 ? 22 : texto.length > 50 ? 28 : 36, textShadow: '0 2px 14px rgba(0,0,0,0.25)' }}>{texto}</p>
                </div>
            )}

            {/* degradê para a leitura ficar nítida sobre a mídia */}
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%', pointerEvents: 'none', background: 'linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0))' }} />

            {/* trilho da direita */}
            <div style={{ position: 'absolute', right: 10, bottom: 130, zIndex: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
                <Acao label={item.liked ? 'Descurtir' : 'Curtir'} onClick={() => onCurtir(item)} texto={shortCount(item.likeCount)}
                    icon={<Heart size={22} fill={item.liked ? '#ef4444' : 'none'} color={item.liked ? '#ef4444' : '#fff'} />} />
                <Acao label="Comentários" onClick={() => onComentar(item)} texto={shortCount(item.commentCount)} icon={<MessageCircle size={22} color="#fff" />} />
                <Acao label="Mandar numa conversa" onClick={() => onEnviar(item)} texto="Enviar" icon={<Send size={19} color="#fff" />} />
                {/* denúncia (flash ou publicação): o botão some sozinho quando a pessoa é a autora */}
                {!minha && (
                    <span style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <ReportButton type={item.kind === 'publication' ? 'publication' : 'flash'} id={item.id} authorId={item.authorId} size={18} style={{ color: '#fff' }} />
                    </span>
                )}
                {minha && item.kind === 'flash' && <Acao label="Apagar" onClick={() => onApagar(item)} icon={<Trash2 size={19} color="#fff" />} />}
            </div>

            {/* quem postou, o texto e o que dá para fazer com ele */}
            <div style={{ position: 'absolute', left: 14, right: 74, bottom: 18, zIndex: 10, color: '#fff' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button type="button" onClick={() => onPerfil(item.authorSlug)} aria-label={`Abrir o perfil de ${item.authorName}`} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                        <Avatar item={item} size={40} />
                    </button>
                    <button type="button" onClick={() => onPerfil(item.authorSlug)} style={{ minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: 0, color: '#fff', cursor: 'pointer' }}>
                        <span style={{ display: 'block', fontSize: 14, fontWeight: 900, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.authorName}</span>
                        <span style={{ display: 'block', fontSize: 11, opacity: 0.85 }}>@{item.authorSlug} · {timeAgo(item.createdAt)}</span>
                    </button>
                    {!minha && !item.following && item.authorKind === 'profile' && (
                        <button type="button" onClick={() => onSeguir(item)} style={{ height: 28, padding: '0 12px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.7)', background: 'transparent', color: '#fff', fontSize: 12, fontWeight: 700, marginLeft: 6, cursor: 'pointer' }}>Seguir</button>
                    )}
                    {!minha && item.following && item.authorKind === 'profile' && (
                        <span style={{ height: 28, padding: '0 12px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 600, marginLeft: 6, color: 'rgba(255,255,255,0.8)', border: '1px solid rgba(255,255,255,0.35)' }}>Seguindo</span>
                    )}
                </div>

                <div style={{ marginTop: 8, display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
                    {dist && <span style={{ ...txtLink, cursor: 'default' }}><MapPin size={12} /> {dist}</span>}
                    {item.hasServices && !minha && <button type="button" onClick={() => onPerfil(item.authorSlug)} style={txtLink}><Wrench size={12} /> Contratar</button>}
                    {item.storeSlug && <button type="button" onClick={() => onPerfil(item.storeSlug!)} style={txtLink}><StoreIcon size={12} /> {item.authorKind === 'store' ? 'Ver loja' : 'Loja'}</button>}
                    {item.hasVehicle && !minha && <button type="button" onClick={() => onRota(`/chamar/${encodeURIComponent(item.authorSlug)}`)} style={txtLink}><Car size={12} /> Chamar</button>}
                </div>

                {texto && !soTexto && (
                    <p style={{ marginTop: 8, fontSize: 13, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textShadow: '0 1px 6px rgba(0,0,0,0.5)' }}>{texto}</p>
                )}
                {item.kind === 'publication' && item.link && (
                    <button type="button" onClick={() => onRota(`/${item.authorSlug}/${item.link}`)} style={{ marginTop: 6, padding: 0, background: 'none', border: 'none', color: '#fff', fontSize: 12, fontWeight: 700, textDecoration: 'underline', opacity: 0.9, cursor: 'pointer' }}>Abrir publicação</button>
                )}
            </div>
        </section>
    )
}
