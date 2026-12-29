'use client'
// Flash na v4: o feed em TELA CHEIA, no estilo reels. Cada flash ocupa a área toda (a mídia é o fundo), com a rolagem que encaixa
// de um em um. Em cima: os filtros. À direita: curtir, comentar, compartilhar e enviar. Embaixo: quem postou, o texto e o que dá para fazer.
// Os dados e as regras são os mesmos da v3 (`modules/flash`); as folhas de comentários e de postar são reaproveitadas.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Car, Heart, MapPin, MessageCircle, Plus, Send, Share2, SlidersHorizontal, Store as StoreIcon, Trash2, Wrench, Zap } from 'lucide-react'
import { fetchHomePromotions, type PromotionShowcaseItem } from '@/modules/promotions'
import FrameV4 from '@/v4/screens/FrameV4'
import { toast } from '@/lib/toast'
import { handleShareLink } from '@/lib/share'
import { recordViews } from '@/lib/recordView'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import { loadMyLocation } from '@/lib/myLocation'
import { getCurrentPosition } from '@/lib/nativeGeolocation'
import { CommentsSheet, ComposeSheet } from '@/v4/telas/FlashScreen'
import { StickerCanvas } from '@/components/stickers/Stickers'
import ReportButton from '@/components/moderation/ReportButton'
import { fetchStories, setStoryHidden, deleteStory, type StoryItem } from '@/modules/stories'
import { fetchTimeline, summaryNames, timelineImageUrl, timelineText, type TimelineItem } from '@/modules/timeline'
import { HistoriaCardV4 } from './HistoriaCardV4'
import { PerguntasHistoriaV4 } from './PerguntasHistoriaV4'
import {
    authorImage, countShare, deleteFlash, distanceText, fetchUnseen, markFlashSeen, FLASH_FILTERS, filterFromParam, flashGradient, mediaSrc, PAGE_SIZE,
    setFollowing, setLiked, shortCount, timeAgo, type FlashFilter, type FlashItem,
} from '@/modules/flash'

import LogoLojaV4 from '@/v4/LogoLojaV4'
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
            {url ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : item.authorKind === 'store' ? <LogoLojaV4 nome={item.authorName} className="w-full h-full" /> : (item.authorName || '?').charAt(0).toUpperCase()}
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

export default function FlashV4() {
    const router = useRouter()
    const { userId } = useProfile()
    const [tab, setTab] = useState<FlashFilter>('all')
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
    const [maisAberto, setMaisAberto] = useState(false)
    // o Movimento (quem entrou, publicações e produtos/serviços novos) vem do banco já sem repetição; entra no feed "Para você"
    const [movimento, setMovimento] = useState<TimelineItem[]>([])
    // cards de acontecimento (protótipo): promoções das lojas e quem chegou agora, misturados entre os flashes
    const [promos, setPromos] = useState<PromotionShowcaseItem[]>([])
    const [novos, setNovos] = useState<FlashItem[]>([])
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
        if (tab !== 'all') return items.map((item) => ({ tipo: 'flash' as const, item }))
        const out: Entrada[] = []
        let p = 0
        let n = 0
        let h = 0
        let m = 0
        const repetido = (chaves: string[]) => {
            const ultimas = out.slice(-10).flatMap(chavesDe)
            return chaves.some((c) => ultimas.includes(c))
        }
        items.forEach((item, i) => {
            const flash: Entrada = { tipo: 'flash', item }
            if (!repetido(chavesDe(flash))) out.push(flash)
            if ((i + 1) % 3 === 0) {
                // o próximo item do Movimento que ainda não apareceu nas últimas 10 entradas
                while (m < movimento.length) {
                    const cand: Entrada = { tipo: 'movimento', item: movimento[m++] }
                    if (!repetido(chavesDe(cand))) { out.push(cand); break }
                }
            }
            if ((i + 1) % 4 === 0 && p < promos.length) out.push({ tipo: 'promo', promo: promos[p++] })
            if ((i + 1) % 6 === 0 && n < novos.length) out.push({ tipo: 'novo', item: novos[n++] })
            if ((i + 1) % 5 === 0 && h < historias.length) out.push({ tipo: 'historia', item: historias[h++] })
        })
        return out
    }, [items, tab, promos, novos, historias, movimento])
    const scroller = useRef<HTMLDivElement>(null)
    const antes = useRef<string | null>(null)
    const fim = useRef(false)
    const ocupado = useRef(false)
    const itensRef = useRef<FlashItem[]>([])
    const deRef = useRef<string | null>(null)

    // filtros que esta tela mostra; "Perto de mim" usa o local salvo da pessoa (ou o GPS, se ela der permissão)
    const filtros = useMemo(() => FLASH_FILTERS.filter((f) => !f.needsLogin || !!userId), [userId])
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
        const f = filterFromParam(sp.get('filtro'), sp.get('aba'))
        if (f) setTab(f)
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
            if (r.done) fim.current = true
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

    // trocar de filtro recomeça o feed
    useEffect(() => {
        if (!pronto) return
        antes.current = null
        fim.current = false
        itensRef.current = []
        setItems([])
        histAntes.current = null
        histFim.current = false
        setHistorias([])
        setActive(0)
        setLoading(true)
        scroller.current?.scrollTo({ top: 0 })
        void carregar(true)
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
        setTab(f)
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

    const abrirComentarios = (item: FlashItem) => {
        if (item.kind === 'publication') { router.push(`/${item.authorSlug}/${item.link}`); return }
        setComentando(item)
    }

    // a área do reels: ocupa o miolo da tela, acima da barra de baixo (o FrameV4 reserva esse espaço)
    const alturaArea = 'calc(100dvh - 118px - env(safe-area-inset-bottom) - var(--staging-banner-h, 0px))'

    return (
        <FrameV4>
            <div style={{ position: 'relative', margin: '-16px -16px 0', height: alturaArea, background: '#000', overflow: 'hidden', borderRadius: 4 }}>
                {/* filtros por cima do vídeo */}
                {/* topo mínimo: o título e um botão de filtro (a lista de tipos abre numa folhinha) */}
                <div style={{ position: 'absolute', zIndex: 20, top: 10, left: 14, right: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between', pointerEvents: 'none' }}>
                    <span style={{ color: '#fff', fontSize: 16, fontWeight: 900, textShadow: '0 1px 8px rgba(0,0,0,0.5)' }}>Agora no iUser</span>
                    <button type="button" onClick={() => setMaisAberto((v) => !v)} aria-expanded={maisAberto} aria-label="Filtrar" style={{ pointerEvents: 'auto', height: 32, padding: '0 10px', borderRadius: 999, border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,0.45)', color: '#fff', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800 }}>
                        <SlidersHorizontal size={14} /> {filtros.find((f) => f.id === tab)?.label ?? 'Filtrar'}
                    </button>
                </div>
                {maisAberto && (
                    <div style={{ position: 'absolute', zIndex: 30, top: 48, left: 14, width: 220, padding: 6, borderRadius: 16, background: 'rgba(17,24,39,0.96)', boxShadow: '0 12px 30px rgba(0,0,0,0.45)', display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {filtros.map((f) => (
                            <button key={f.id} type="button" onClick={() => { trocar(f.id); setMaisAberto(false) }} aria-pressed={tab === f.id}
                                style={{ height: 38, padding: '0 12px', borderRadius: 12, border: 'none', textAlign: 'left', fontSize: 14, fontWeight: 800, cursor: 'pointer', background: tab === f.id ? '#fff' : 'transparent', color: tab === f.id ? '#111827' : '#fff' }}>
                                {f.label}
                            </button>
                        ))}
                    </div>
                )}
                <button type="button" onClick={() => (userId ? setPostando(true) : entrar())} aria-label="Postar um flash"
                    style={{ position: 'absolute', zIndex: 20, top: 62, right: 10, width: 40, height: 40, borderRadius: '50%', border: 'none', cursor: 'pointer', background: ORANGE, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Plus size={20} />
                </button>

                <PerguntasHistoriaV4 logado={!!userId} />
                {loading && !items.length && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 14, fontWeight: 700 }}>Carregando…</div>
                )}
                {!loading && !items.length && (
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
                        if (e.tipo === 'movimento') return <MovimentoCard key={`mov-${e.item.keys[0]}-${i}`} item={e.item} onAbrir={() => router.push(e.item.href)} />
                        if (e.tipo === 'promo') return <PromoCard key={`promo-${e.promo.id}`} promo={e.promo} onAbrir={() => router.push(`/${e.promo.store_slug}/${e.promo.slug}`)} />
                        if (e.tipo === 'historia') return <HistoriaCardV4 key={`historia-${e.item.id}`} item={e.item} onAbrir={(c) => router.push(c)} onEsconder={esconderHistoria} onApagar={apagarHistoria} />
                        if (e.tipo === 'novo') return <NovoCard key={`novo-${e.item.id}`} item={e.item} onSeguir={seguir} onPerfil={(s) => router.push(`/${s}`)} />
                        return (
                            <Cartao key={`${e.item.kind}-${e.item.id}`} item={e.item} me={userId || null} ativo={i === active}
                                onCurtir={curtir} onSeguir={seguir} onComentar={abrirComentarios} onCompartilhar={compartilhar}
                                onEnviar={enviar} onApagar={apagar} onPerfil={(s) => router.push(`/${s}`)} onRota={(p) => router.push(p)} />
                        )
                    })}
                </div>
            </div>

            {comentando && (
                <CommentsSheet item={comentando} me={userId || null} onClose={() => setComentando(null)}
                    onCounted={(d) => { atualizar(comentando, (i) => ({ ...i, commentCount: Math.max(0, i.commentCount + d) })) }} />
            )}
            {postando && userId && <ComposeSheet me={userId} onClose={() => setPostando(false)} onPosted={() => { setPostando(false); antes.current = null; fim.current = false; itensRef.current = []; setItems([]); void carregar(true) }} />}
        </FrameV4>
    )
}

type Entrada = { tipo: 'flash'; item: FlashItem } | { tipo: 'promo'; promo: PromotionShowcaseItem } | { tipo: 'novo'; item: FlashItem } | { tipo: 'historia'; item: StoryItem } | { tipo: 'movimento'; item: TimelineItem }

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
function PromoCard({ promo, onAbrir }: { promo: PromotionShowcaseItem; onAbrir: () => void }) {
    const img = promo.image_url || promo.items?.[0]?.image_url || null
    const [c1, c2] = useMemo(() => flashGradient(promo.id), [promo.id])
    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: `linear-gradient(160deg, ${c1}, ${c2})`, color: '#fff' }}>
            {img && <img src={img} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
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
function MovimentoCard({ item, onAbrir }: { item: TimelineItem; onAbrir: () => void }) {
    const img = timelineImageUrl(item)
    const [c1, c2] = useMemo(() => flashGradient(item.keys[0] || item.href), [item.keys, item.href])
    const rotulo = item.kind === 'joined' ? 'CHEGOU AGORA' : item.kind === 'store_items' ? 'NOVIDADES DA LOJA' : item.kind === 'person_post' || item.kind === 'store_post' ? 'PUBLICAÇÃO' : 'NOVIDADE'
    const nomes = item.kind === 'store_items' ? summaryNames(item) : ''
    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: `linear-gradient(160deg, ${c1}, ${c2})`, color: '#fff' }}>
            {img && <img src={img} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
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

function NovoCard({ item, onSeguir, onPerfil }: { item: FlashItem; onSeguir: (i: FlashItem) => void; onPerfil: (slug: string) => void }) {
    const [c1, c2] = useMemo(() => flashGradient(item.id), [item.id])
    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: `linear-gradient(160deg, ${c1}, ${c2})`, color: '#fff' }}>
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
                <Acao label="Compartilhar" onClick={() => onCompartilhar(item)} texto={item.shareCount > 0 ? shortCount(item.shareCount) : ''} icon={<Share2 size={21} color="#fff" />} />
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
