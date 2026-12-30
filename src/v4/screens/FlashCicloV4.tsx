'use client'
// Flash ligado ao ciclo do banco (rota /homepage/flashdemo). As posições, a ordem e as regras de não repetir vêm de
// get_flash_cycle_config (ver docs/estudos/2026-12-23-flash-ciclo-regras.md). Cada posição busca os próprios itens
// (get_flash_cycle_items; "mais perto" usa fetchNearest). Cada card tem curtir/comentar/enviar (ou seguir, no caso de pessoa).
import { createPortal } from 'react-dom'
import { registrarVisita, comOrigem, type VisitTarget } from '@/lib/itemVisit'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Heart, History, Lock, MapPin, MessageCircle, Pause, Play, Plus, Send, User, Eye, Unlock, Volume2, VolumeX } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { toast } from '@/lib/toast'
import { handleShareLink } from '@/lib/share'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import ReportButton from '@/components/moderation/ReportButton'
import { TextoComLinks } from '@/components/flash/TextoComLinks'
import type { ReportTarget } from '@/modules/moderation'
import { StickerCanvas } from '@/components/stickers/Stickers'
import { usePlayerStore } from '@/store/usePlayerStore'
import { fetchAudioPreview } from '@/modules/digital/load'
import { addComment, fetchComments, setFollowing, setLiked, shortCount, timeAgo, type FlashItem } from '@/modules/flash'
import {
    escolherProximo, fetchCycleConfig, fetchFlashById, fetchOrigem, fetchSlotItems, marcarCategoriaVista, categoriaVistos, posicoesParaBuscar,
    type CycleEntry, type CycleItem, type CycleSettings, type CycleSlot, type Escolha,
} from '@/modules/flashCycle'
import { anotarVisto, lerVistos, marcarVisto as marcarNoVisto, temMarca, type VistoFlash } from '@/v4/flashHistorico'
import { authorAvatarUrl } from '@/modules/flash'
import { startChatWith } from '@/lib/shareToIuser'
import { notifyChatMessage } from '@/lib/notifyRideStatus'
import CameraFlashV4, { type FlashParaEditar } from '@/v4/telas/CameraFlashV4'

import LogoLojaV4 from '@/v4/LogoLojaV4'
const ORANGE = '#f97316'

type Contagem = { likes: number; comments: number; liked: boolean }
type Modo = 'produto' | 'pessoa' | 'loja' | 'flash'
type Acoes = {
    onCurtir: (a: FlashItem) => void; onSeguir: (a: FlashItem) => void; onComentar: (a: FlashItem) => void
    onEnviar: (a: FlashItem, href?: string) => void; onAbrir: () => void
    onPerfil: (slug: string) => void; onConversar: () => void
    uid: string | null; onMarcar: (key: string, marca: string) => void; onBoasVindas: (item: CycleItem) => void
    onContatarLoja: (item: CycleItem) => void
    onChatFlash: (alvo: FlashItem) => void
    meuSlug: string | null; onInfoFlash: (id: string, editar: boolean) => void
    onProximo: () => void
    onEditarFlash: (item: CycleItem) => void
    /** a postagem passou de 60% do tempo na tela: conta como vista nesta categoria */
    onVisto: (entry: CycleEntry) => void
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

/** O que se denuncia em cada tipo de card: a pessoa, a loja, o flash ou a publicação/produto. */
function tipoDenuncia(modo: Modo): ReportTarget {
    if (modo === 'pessoa') return 'profile'
    if (modo === 'loja') return 'store'
    if (modo === 'flash') return 'flash'
    return 'publication'
}

/** A barra da direita: curtir e comentar (publicação), seguir (pessoa), visitar (loja) e enviar. */
/** Anel de tempo: círculo branco com número preto; a borda vai enchendo e o número mostra o tempo que falta (segundos). */
const ANEL_RAIO = 17
const ANEL_VOLTA = 2 * Math.PI * ANEL_RAIO
type Relogio = { ringRef: React.RefObject<SVGCircleElement | null>; textoRef: React.RefObject<HTMLSpanElement | null> }
function RelogioFlash({ relogio }: { relogio: Relogio }) {
    return (
        <div aria-label="Tempo do flash" style={{ width: 40, height: 40, borderRadius: '50%', background: '#fff', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 4px rgba(0,0,0,0.35)' }}>
            <svg width="40" height="40" viewBox="0 0 40 40" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
                <circle cx="20" cy="20" r={ANEL_RAIO} fill="none" stroke="rgba(0,0,0,0.12)" strokeWidth="3" />
                <circle ref={relogio.ringRef as React.Ref<SVGCircleElement>} cx="20" cy="20" r={ANEL_RAIO} fill="none" stroke="#f97316" strokeWidth="3" strokeLinecap="round" strokeDasharray={ANEL_VOLTA} strokeDashoffset={ANEL_VOLTA} />
            </svg>
            <span ref={relogio.textoRef as React.Ref<HTMLSpanElement>} style={{ fontSize: 13, fontWeight: 900, color: '#000', position: 'relative' }}>·</span>
        </div>
    )
}

function TrilhoAcoes({ alvo, modo, acoes, denuncia, chegou = false, relogio }: { alvo: FlashItem; modo: Modo; acoes: Acoes; denuncia: boolean; chegou?: boolean; relogio?: Relogio }) {
    return (
        <div style={{ position: 'absolute', right: 10, bottom: 150, zIndex: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
            {relogio && <RelogioFlash relogio={relogio} />}
            {(modo === 'produto' || modo === 'flash') && (
                <>
                    <Acao label={alvo.liked ? 'Descurtir' : 'Curtir'} onClick={() => acoes.onCurtir(alvo)} texto={shortCount(alvo.likeCount)}
                        icon={<Heart size={22} color={alvo.liked ? ORANGE : '#fff'} fill={alvo.liked ? ORANGE : 'none'} />} />
                    <Acao label={modo === 'flash' ? 'Chat do flash' : 'Comentários'} onClick={() => (modo === 'flash' ? acoes.onChatFlash(alvo) : acoes.onComentar(alvo))} texto={shortCount(alvo.commentCount)} icon={<MessageCircle size={22} color="#fff" />} />
                </>
            )}
            {modo === 'pessoa' && (
                <>
                    <Acao label="Seguir" onClick={() => acoes.onSeguir(alvo)} texto="Seguir" icon={<Heart size={22} color="#fff" />} />
                    {!chegou && <Acao label="Ver perfil" onClick={acoes.onAbrir} texto="Perfil" icon={<User size={22} color="#fff" />} />}
                    {/* o balão de conversa, para não ficar igual ao avião do Enviar */}
                    <Acao label="Conversar" onClick={acoes.onConversar} texto="Conversar" icon={<MessageCircle size={22} color="#fff" />} />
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
            {denuncia && alvo.id && (
                <span style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ReportButton type={tipoDenuncia(modo)} id={alvo.id} authorId={alvo.authorId || null} size={18} style={{ color: '#fff' }} />
                </span>
            )}
        </div>
    )
}

/** Cada tipo de posição tem o seu desenho: promoção destaca a foto da loja, chegou agora mostra a pessoa, flash mostra a foto ou o texto. */
type Layout = 'promo' | 'produto' | 'chegou' | 'flash' | 'padrao'
function layoutDo(kind: string): Layout {
    if (kind === 'promotion') return 'promo'
    if (kind === 'flash') return 'flash'
    // produtos e publicações: a foto do produto é o destaque (o mesmo desenho da promoção, sem a vitrine)
    if (['store_last_item', 'product_other_store', 'new_store_first_product', 'desapegando', 'digital', 'person_post', 'store_post', 'followed_store_news', 'followed_person_news', 'near_product', 'near_service'].includes(kind)) return 'produto'
    return 'padrao'
}

function urlProduto(path: string | null): string | null {
    if (!path) return null
    if (/^https?:\/\//.test(path)) return path
    return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl || null
}

/** Outros produtos da loja, em fileira: a promoção mostra a loja com a vitrine dela (não só o produto em oferta). */
function VitrineLoja({ storeId, storeSlug, exceto, pequena = false, onCapa }: { storeId: string; storeSlug: string; exceto: string | null; pequena?: boolean; onCapa?: (url: string | null) => void }) {
    const [itens, setItens] = useState<{ id: string; name: string; price: number | null; img: string | null; slug: string }[]>([])
    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data } = await supabase.from('products').select('id, name, price, image_url, slug')
                .eq('store_id', storeId).eq('is_active', true).limit(12)
            if (!vivo) return
            const lista = ((data || []) as { id: string; name: string; price: number | null; image_url: string | null; slug: string }[])
                .filter((p) => p.id !== exceto)
                .slice(0, 8)
                .map((p) => ({ id: p.id, name: p.name, price: p.price, img: urlProduto(p.image_url), slug: p.slug }))
            setItens(lista)
            // sem foto própria (combo), a capa da promoção é a foto de um produto da loja
            onCapa?.(lista.find((p) => p.img)?.img ?? null)
        })()
        return () => { vivo = false }
    }, [storeId, exceto]) // eslint-disable-line react-hooks/exhaustive-deps
    if (!itens.length) return null
    return (
        <div className="flash-vitrine" style={{ display: 'flex', gap: 10, overflowX: 'auto', scrollSnapType: 'x mandatory', marginTop: 14, paddingBottom: 4, scrollbarWidth: 'none' }}>
            {itens.map((p) => (
                <a key={p.id} href={`/${storeSlug}/${p.slug}`} style={{ flex: pequena ? '0 0 84px' : '0 0 116px', scrollSnapAlign: 'start', background: 'rgba(255,255,255,0.12)', borderRadius: 12, overflow: 'hidden', color: '#fff', textDecoration: 'none', backdropFilter: 'blur(4px)' }}>
                    <div style={{ width: '100%', height: pequena ? 56 : 88, background: '#222' }}>
                        {p.img && <img src={p.img} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    </div>
                    <div style={{ padding: '6px 8px 8px' }}>
                        <div style={{ fontSize: pequena ? 10.5 : 12, fontWeight: 800, lineHeight: 1.2, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{p.name}</div>
                        {p.price !== null && Number(p.price) > 0 && <div style={{ fontSize: 12, fontWeight: 900, color: ORANGE, marginTop: 2 }}>R$ {Number(p.price).toFixed(2).replace('.', ',')}</div>}
                    </div>
                </a>
            ))}
        </div>
    )
}

/** Um card do ciclo: o rótulo é o título da posição; o conteúdo e o desenho dependem do tipo da posição. */
/** Quanto tempo a postagem fica sem música nem vídeo: 5 s para foto e texto, 7 s para a promoção com foto. */
const TEMPO_PADRAO_MS = 5000
const TEMPO_PROMO_COM_FOTO_MS = 7000

// visitas já registradas nesta sessão (o banco também não conta a mesma pessoa de novo em 30 min)
const vistasNaSessao = new Set<string>()
function tipoDeVisita(slot: CycleSlot): VisitTarget {
    const m = modoDo(slot)
    return m === 'flash' ? 'flash' : m === 'loja' ? 'store' : m === 'pessoa' ? 'profile' : 'product'
}

function CicloCard({ entry, contagem, acoes, logado, ativo = false, vistas, comentandoAqui = false, visto = false }: { entry: CycleEntry; contagem?: Contagem; acoes: Acoes; logado: boolean; ativo?: boolean; vistas?: number; comentandoAqui?: boolean; visto?: boolean }) {
    // comentários abertos nesta postagem: ela dá voltas sem trocar; ao fechar, com 60% visto, segue ao acabar
    // postagem aberta direto (?de=, ex.: o flash que acabou de postar): não passa para outra sozinha ao acabar o tempo
    const fixa = entry.slot.key === 'de'
    const anelRef = useRef<SVGCircleElement | null>(null)
    const textoRelogioRef = useRef<HTMLSpanElement | null>(null)
    const relogioRefs: Relogio = { ringRef: anelRef, textoRef: textoRelogioRef }
    const travadoRef = useRef(comentandoAqui || fixa)
    travadoRef.current = comentandoAqui || fixa
    const progressoRef = useRef(0)
    // já contou como visto nesta postagem (uma vez por postagem, ao passar de 60% do tempo)
    const vistoRef = useRef(false)
    const voltarAoInicioRef = useRef(false)
    const abertoAntes = useRef(false)
    // os comentários foram abertos nesta postagem (a regra do chat só vale depois disso)
    const comentouRef = useRef(false)
    // ao fechar os comentários: se a postagem já passou de 60%, ela volta ao início e segue a partir dali
    useEffect(() => {
        if (comentandoAqui) { abertoAntes.current = true; comentouRef.current = true; return }
        if (abertoAntes.current) {
            abertoAntes.current = false
            if (progressoRef.current >= 0.6) voltarAoInicioRef.current = true
        }
    }, [comentandoAqui])
    // o chat privado desta postagem (o cadeado): se estiver aberto, a postagem não segue sozinha
    const [chatOn, setChatOn] = useState(false)
    const chatRef = useRef(false)
    chatRef.current = chatOn

    const { slot, item } = entry
    const modo = modoDo(slot)
    const layout = layoutDo(slot.kind)
    const alvo = useMemo(() => (item ? alvoDo(item, modo, contagem) : null), [item, modo, contagem])
    const [capa, setCapa] = useState<string | null>(null)
    // pausa: o meio da tela pausa a música (ou o vídeo) e a contagem da postagem; outro toque despausa
    const [pausado, setPausado] = useState(false)
    const pausadoRef = useRef(false)
    pausadoRef.current = pausado
    const videoRef = useRef<HTMLVideoElement | null>(null)
    const acabou = useRef(false)
    const musica = item?.stickers?.find((f) => f.tipo === 'musica' && f.ref) ?? null
    useEffect(() => {
        if (!ativo || !item) return
        let vivo = true
        void (async () => {
            const { data: perfil } = await supabase.from('profiles').select('chat_enabled').eq('profileSlug', item.who.slug || '').maybeSingle()
            const aceita = !!(perfil as { chat_enabled?: boolean } | null)?.chat_enabled
            if (entry.slot.kind === 'flash' && item.id) {
                const { data } = await supabase.from('flashes').select('private_chat').eq('id', item.id).maybeSingle()
                if (vivo) setChatOn(aceita && !!(data as { private_chat?: boolean } | null)?.private_chat)
            } else if (vivo) setChatOn(aceita)
        })()
        return () => { vivo = false }
    }, [ativo, item?.id, item?.who.slug]) // eslint-disable-line react-hooks/exhaustive-deps
    const videoUrl = item?.videoUrl ?? null
    useEffect(() => { acabou.current = false; vistoRef.current = false; setPausado(false) }, [item?.key])
    // o progresso da postagem: a música ou o vídeo mandam; senão, 10 s
    useEffect(() => {
        if (!ativo || !item) { anelRef.current?.setAttribute('stroke-dashoffset', String(ANEL_VOLTA)); return }
        let raf = 0
        let ultimo = performance.now()
        let decorrido = 0
        const limite = layout === 'promo' && item.imageUrl ? TEMPO_PROMO_COM_FOTO_MS : TEMPO_PADRAO_MS
        // quantas vezes a faixa já acabou até aqui: só conta o fim que acontecer com este cartão na tela
        const fimAntes = usePlayerStore.getState().ended?.n ?? 0
        const tick = (t: number) => {
            const dt = t - ultimo
            ultimo = t
            if (!pausadoRef.current) decorrido += dt
            const st = usePlayerStore.getState()
            const faixa = musica?.ref ? st.faixas[musica.ref] : undefined
            const v = videoRef.current
            let p = Math.min(1, decorrido / limite)
            if (faixa && st.item?.id === faixa && st.dur > 0) p = Math.min(1, st.pos / st.dur)
            // a música acabou (o player volta o tempo a zero no fim): a postagem termina junto
            if (faixa && st.ended && st.ended.id === faixa && st.ended.n > fimAntes) p = 1
            else if (v && v.duration > 0) p = Math.min(1, v.currentTime / v.duration)
            progressoRef.current = p
            if (p >= 0.6 && !vistoRef.current && entry.item) { vistoRef.current = true; acoes.onVisto(entry) }
            // o anel enche e o número mostra os segundos que faltam (o tempo da própria postagem: vídeo, música ou o padrão)
            const totalMs = v && v.duration > 0 ? v.duration * 1000 : faixa && st.dur > 0 ? st.dur * 1000 : limite
            anelRef.current?.setAttribute('stroke-dashoffset', String(ANEL_VOLTA * (1 - p)))
            if (textoRelogioRef.current) textoRelogioRef.current.textContent = String(Math.max(0, Math.ceil((1 - p) * totalMs / 1000)))
            if (voltarAoInicioRef.current && !travadoRef.current) { voltarAoInicioRef.current = false; decorrido = 0; if (v) v.currentTime = 0; if (faixa && st.item?.id === faixa) st.seek(0); p = 0 }
            if (p >= 1 && !acabou.current) {
                acabou.current = true
                const repetir = () => {
                    decorrido = 0
                    acabou.current = false
                    if (v) { v.currentTime = 0; void v.play().catch(() => undefined) }
                    if (faixa && st.item?.id === faixa) st.seek(0)
                }
                if (travadoRef.current) repetir()
                else acoes.onProximo()
            }
            raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ativo, item?.key, musica?.ref, layout])
    // a música e o vídeo acompanham a pausa
    useEffect(() => {
        const st = usePlayerStore.getState()
        const faixa = musica?.ref ? st.faixas[musica.ref] : undefined
        if (faixa && st.item?.id === faixa) { if (pausado && st.playing) st.toggle(); if (!pausado && !st.playing) st.toggle() }
        const v = videoRef.current
        if (v) { if (pausado || !ativo) v.pause(); else void v.play().catch(() => undefined) }
    }, [pausado, ativo, musica?.ref])
    // figurinha de música no flash: a prévia toca sozinha enquanto o cartão está na tela (com som, se o navegador deixar) e para ao sair
    const secaoRef = useRef<HTMLElement | null>(null)
    useEffect(() => {
        if (!musica || !secaoRef.current) return
        let tocando = false
        let vivo = true
        const obs = new IntersectionObserver(([e]) => {
            if (e.isIntersecting && e.intersectionRatio >= 0.6) {
                if (tocando) return
                tocando = true
                void fetchAudioPreview(musica.ref as string).then((p) => {
                    if (!p || !vivo || !tocando) return
                    usePlayerStore.getState().registrarFaixa(musica.ref as string, p.itemId)
                    const st = usePlayerStore.getState()
                    if (st.item?.id === p.itemId) { if (!st.playing) st.toggle(); return }
                    usePlayerStore.getState().startMusic({ queue: [{ itemId: p.itemId, title: musica.rotulo }], index: 0, artist: item?.who.name ?? null, cover: musica.img ?? null, href: item?.href ?? '/flash' })
                })
            } else if (tocando) {
                tocando = false
                const st = usePlayerStore.getState()
                if (st.playing) st.toggle()
            }
        }, { threshold: [0, 0.6] })
        obs.observe(secaoRef.current)
        return () => { vivo = false; obs.disconnect(); if (tocando) { const st = usePlayerStore.getState(); if (st.playing) st.toggle() } }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [musica?.ref, item?.key])
    // a postagem da frente conta como visualizada (uma vez por sessão)
    useEffect(() => {
        const id = item?.id
        if (!ativo || !id) return
        const chave = `${tipoDeVisita(slot)}:${id}`
        if (vistasNaSessao.has(chave)) return
        vistasNaSessao.add(chave)
        void registrarVisita(tipoDeVisita(slot), id, 'view', 'flash')
    }, [ativo, item?.id]) // eslint-disable-line react-hooks/exhaustive-deps
    if (!item || !alvo) {
        return (
            <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {slot.key === FIM_KEY
                    ? <p style={{ fontSize: 15, opacity: 0.8, textAlign: 'center', padding: '0 28px' }}>Você já viu tudo do iUser nesta categoria. Quando algo novo entrar, aparece aqui.</p>
                    : <p style={{ fontSize: 15, opacity: 0.7 }}>{slot.title}: nada por aqui agora</p>}
            </section>
        )
    }
    const preco = item.price !== null && item.price !== undefined && Number(item.price) > 0 ? `R$ ${Number(item.price).toFixed(2).replace('.', ',')}` : null
    const dist = item.distanceKm !== null ? (item.distanceKm < 1 ? `${Math.round(item.distanceKm * 1000)} m` : `${item.distanceKm.toFixed(1).replace('.', ',')} km`) : null
    // a etiqueta da categoria: o nome inteiro (quebra de linha, sem reticências); o check fica do lado, fora da pílula
    const etiqueta = (
        <span style={{ position: 'absolute', top: 14, left: 14, zIndex: 2, display: 'inline-flex', alignItems: 'center', gap: 8, maxWidth: 'calc(100% - 28px)' }}>
            <span style={{ padding: '6px 12px', borderRadius: 999, background: ORANGE, color: '#fff', display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', lineHeight: 1.2, whiteSpace: 'normal', textAlign: 'left' }}>{slot.title}</span>
            {visto && <span title="Você já viu esta postagem nesta categoria" aria-label="visto" style={{ width: 20, height: 20, borderRadius: '50%', background: '#22c55e', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 0 0 2px rgba(0,0,0,0.25)' }}><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg></span>}
        </span>
    )

    // o card de cada tipo recebe o link do próprio conteúdo no "Enviar"
    const acoesC: Acoes = { ...acoes, onEnviar: (a) => acoes.onEnviar(a, item.href) }
    const trilho = (denunciaOn: boolean) => <TrilhoAcoes alvo={alvo} modo={modo} acoes={acoesC} denuncia={denunciaOn} chegou={slot.kind === 'joined'} relogio={relogioRefs} />
    const imagemDeFundo = item.imageUrl || capa
    const fundo = imagemDeFundo
        ? <img src={imagemDeFundo} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        : (item.store ? <LogoLojaV4 src={item.store.logoUrl} nome={item.store.name} className="absolute inset-0 w-full h-full" /> : null)

    if (layout === 'promo' && item.store) {
        // a promoção: a foto do produto em destaque; a loja e a vitrine aparecem pequenas embaixo
        return (
            <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: '#0b0d10', color: '#fff' }}>
                {fundo}
                {trilho(logado)}
                {etiqueta}
                <div style={{ position: 'absolute', left: 18, right: 80, bottom: 36, zIndex: 1 }}>
                    <p style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.05, textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>{item.title}</p>
                    {preco && <p style={{ marginTop: 6, display: 'inline-block', fontSize: 24, fontWeight: 900, color: '#fff', background: ORANGE, borderRadius: 10, padding: '2px 10px' }}>{preco}</p>}
                    {item.text && <p style={{ marginTop: 6, fontSize: 13, opacity: 0.85, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}><TextoComLinks texto={item.text} denunciar={item.id ? { tipo: item.href.startsWith('/flash') ? 'flash' : 'publication', id: item.id } : undefined} /></p>}
                    <button type="button" onClick={() => acoes.onPerfil(item.store!.slug)} aria-label="Ver a loja"
                        style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, color: '#111', cursor: 'pointer' }}>
                        <span style={{ width: 26, height: 26, borderRadius: 8, overflow: 'hidden', background: '#fff', flexShrink: 0 }}>
                            <LogoLojaV4 src={item.store.logoUrl} nome={item.store.name} className="w-full h-full" />
                        </span>
                        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                            <span style={{ fontSize: 18, fontWeight: 900, lineHeight: 1.15, textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>{item.store.name}</span>
                            {item.at && <span style={{ marginTop: 2, fontSize: 13, fontWeight: 800, opacity: 0.9, textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>{timeAgo(item.at)}</span>}
                        </span>
                    </button>
                    <VitrineLoja storeId={item.store.id} storeSlug={item.store.slug} exceto={item.id} pequena onCapa={setCapa} />
                    <div style={{ marginTop: 8, display: 'flex', gap: 10, fontSize: 12, fontWeight: 700, opacity: 0.9 }}>
                        {dist && <span><MapPin size={12} style={{ verticalAlign: '-2px' }} /> {dist}</span>}
                    </div>
                    <div style={{ marginTop: 10, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => acoes.onContatarLoja(item)} style={{ height: 42, padding: '0 18px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.6)', cursor: 'pointer', background: 'transparent', color: '#fff', fontWeight: 800 }}>Entrar em contato</button>
                        <button type="button" onClick={acoes.onAbrir} style={{ height: 42, padding: '0 22px', borderRadius: 14, border: 'none', cursor: 'pointer', background: ORANGE, color: '#fff', fontWeight: 900 }}>Ver oferta</button>
                    </div>
                </div>
            </section>
        )
    }

    if (layout === 'produto') {
        // produto ou publicação: a foto é o destaque; a loja aparece pequena
        return (
            <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: 'linear-gradient(160deg, #3f2a1e, #0b0d10)', color: '#fff' }}>
                {/* a foto do produto ocupa o card inteiro (no fundo); sem foto, a logo da loja fica no centro */}
                {fundo}
                {trilho(logado)}
                {etiqueta}
                {!imagemDeFundo && item.store && (
                    // sem foto da publicação: a foto da loja (logo, ou a fachada com o nome) vira o destaque no centro do card
                    <div style={{ position: 'absolute', left: 0, right: 0, top: '26%', display: 'flex', justifyContent: 'center' }}>
                        <div style={{ width: 170, height: 170, borderRadius: 36, overflow: 'hidden', border: '4px solid #fff', boxShadow: '0 14px 40px rgba(0,0,0,0.5)' }}>
                            <LogoLojaV4 src={item.store.logoUrl} nome={item.store.name} className="w-full h-full" />
                        </div>
                    </div>
                )}
                <div style={{ position: 'absolute', left: 18, right: 80, bottom: 150 }}>
                    <p style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.12, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>{item.title}</p>
                    {preco && <p style={{ marginTop: 4, fontSize: 20, fontWeight: 900, color: ORANGE }}>{preco}</p>}
                    {item.text && <p style={{ marginTop: 6, fontSize: 13, opacity: 0.88, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}><TextoComLinks texto={item.text} denunciar={item.id ? { tipo: item.href.startsWith('/flash') ? 'flash' : 'publication', id: item.id } : undefined} /></p>}
                    <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700 }}>
                        {item.store && <button type="button" onClick={() => acoes.onPerfil(item.store!.slug)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: 0, color: '#111', cursor: 'pointer' }}>
                            <span style={{ width: 20, height: 20, borderRadius: 6, overflow: 'hidden', display: 'inline-block' }}><LogoLojaV4 src={item.store.logoUrl} nome={item.store.name} className="w-full h-full" /></span>
                            <span>{item.store.name}</span>
                        </button>}
                        {!item.store && item.who.slug && <button type="button" onClick={() => acoes.onPerfil(item.who.slug!)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: 0, color: '#fff', cursor: 'pointer' }}>
                            {item.who.avatarUrl && <img src={item.who.avatarUrl} alt="" style={{ width: 20, height: 20, borderRadius: '50%', objectFit: 'cover' }} />}
                            <span>{item.who.name}</span>
                        </button>}
                        {dist && <span><MapPin size={12} style={{ verticalAlign: '-2px' }} /> {dist}</span>}
                    </div>
                    <button type="button" onClick={acoes.onAbrir} style={{ marginTop: 12, height: 42, padding: '0 22px', borderRadius: 14, border: 'none', cursor: 'pointer', background: '#fff', color: '#111827', fontWeight: 900 }}>Saber mais</button>
                </div>
            </section>
        )
    }

    // flash (com foto, a foto é o fundo) e os demais tipos: o desenho de sempre
    return (
        <section ref={secaoRef} style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: 'linear-gradient(160deg, #3f2a1e, #0b0d10)', color: '#fff' }}>
            {videoUrl ? <video ref={videoRef} src={videoUrl} muted playsInline preload="metadata" onLoadedMetadata={() => { /* a duração vem do próprio vídeo */ }} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                : item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
            {/* o meio da tela pausa e despausa; os botões, as figurinhas e os links continuam funcionando */}
            <button type="button" aria-label={pausado ? 'Tocar' : 'Pausar'} onClick={() => setPausado((p) => !p)}
                style={{ position: 'absolute', inset: 0, zIndex: 1, background: 'transparent', border: 'none', cursor: 'pointer' }} />
            {pausado && (
                <span aria-hidden style={{ position: 'absolute', left: '50%', top: '40%', transform: 'translate(-50%,-50%)', zIndex: 2, width: 64, height: 64, borderRadius: '50%', background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                    <Play size={26} fill="#fff" color="#fff" />
                </span>
            )}
            {item.stickers && item.stickers.length > 0 && <StickerCanvas stickers={item.stickers} className="absolute inset-0" style={{ zIndex: 5 }} />}
            {trilho(logado)}
            {slot.kind === 'flash' && item.id && acoes.meuSlug && item.who.slug === acoes.meuSlug ? (
                <WidgetDono flashId={item.id} onAbrir={() => acoes.onInfoFlash(item.id as string, false)} onEditar={() => acoes.onEditarFlash(item)} />
            ) : etiqueta}
            {musica && <BotaoMudoFlash />}
            <div style={{ position: 'absolute', left: 18, right: 80, bottom: 28, zIndex: 2 }}>
                <div style={{ marginBottom: 14 }}>
            {layout === 'flash' && !item.imageUrl ? (
                <p style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.18, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}><TextoComLinks texto={item.text || item.title} denunciar={item.id ? { tipo: item.href.startsWith('/flash') ? 'flash' : 'publication', id: item.id } : undefined} /></p>
            ) : (
                <p style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.12, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>{item.title}</p>
            )}
                </div>
                {item.text && layout !== 'flash' && modo !== 'pessoa' && <p style={{ marginTop: 6, fontSize: 14, opacity: 0.92, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}><TextoComLinks texto={item.text} denunciar={item.id ? { tipo: item.href.startsWith('/flash') ? 'flash' : 'publication', id: item.id } : undefined} /></p>}
                <div style={{ marginTop: 10, display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, fontWeight: 700 }}>
                    {preco && <span>{preco}</span>}
                    {dist && <span><MapPin size={12} style={{ verticalAlign: '-2px' }} /> {dist}</span>}
                </div>
                {slot.kind === 'joined' ? <BoasVindasBloco item={item} acoes={acoes} /> : (
                <div style={{ marginTop: 12, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                    <button type="button" onClick={() => { const slug = item.store?.slug || item.who.slug; if (slug) acoes.onPerfil(slug) }} aria-label="Abrir o perfil"
                        style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', padding: 0, color: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                        <span style={{ width: 56, height: 56, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, border: '2px solid #fff', background: ORANGE, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 900 }}>
                            {(item.store?.logoUrl || item.who.avatarUrl)
                                ? <img src={(item.store?.logoUrl || item.who.avatarUrl) as string} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                : (item.store ? item.store.name : item.who.name).trim().charAt(0).toUpperCase()}
                        </span>
                        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                            <span style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.15, textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>{item.store ? item.store.name : item.who.name}</span>
                            {item.at && <span style={{ marginTop: 2, fontSize: 13, fontWeight: 800, textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>{timeAgo(item.at)}</span>}
                        </span>
                    </button>
                    </div>
                </div>)}
            </div>
        </section>
    )
}

/** Botão de mudo da música do flash: fica logo acima das visualizações e mostra se está mudo ou com som. */
function BotaoMudoFlash() {
    const mudo = usePlayerStore((s) => s.muted)
    const setMuted = usePlayerStore((s) => s.setMuted)
    return (
        <button type="button" onClick={() => setMuted(!mudo)} aria-label={mudo ? 'Ativar o som' : 'Silenciar'}
            style={{ position: 'absolute', right: 10, bottom: 68, zIndex: 4, width: 34, height: 34, borderRadius: '50%', border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,0.45)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(6px)' }}>
            {mudo ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
    )
}

/** Só para o dono do flash: quantas pessoas viram e algumas fotos de quem viu. Tocar leva às informações; "Editar" abre a edição. */
function WidgetDono({ flashId, onAbrir, onEditar }: { flashId: string; onAbrir: () => void; onEditar: () => void }) {
    const [dados, setDados] = useState<{ views: number; viewers: { id: string; name: string; slug: string | null; avatar: string | null }[] } | null>(null)
    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data, error } = await supabase.rpc('flash_owner_stats', { p_flash: flashId })
            if (!vivo || error || !data) return
            const d = data as { views?: number; viewers?: { id: string; name: string; slug: string | null; avatar: string | null }[] }
            setDados({ views: Number(d.views) || 0, viewers: Array.isArray(d.viewers) ? d.viewers : [] })
        })()
        return () => { vivo = false }
    }, [flashId])
    return (
        <>
            <button type="button" onClick={onEditar}
                style={{ position: 'absolute', top: 8, left: 10, zIndex: 21, height: 38, padding: '0 16px', borderRadius: 999, border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,0.42)', color: '#fff', fontWeight: 800, fontSize: 13, backdropFilter: 'blur(6px)' }}>Editar flash</button>
            <button type="button" onClick={onAbrir} aria-label="Informações do flash"
                style={{ position: 'absolute', bottom: 28, right: 10, zIndex: 4, height: 30, display: 'flex', alignItems: 'center', gap: 7, padding: '0 10px 0 4px', borderRadius: 999, border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,0.45)', color: '#fff', fontWeight: 800, fontSize: 12, whiteSpace: 'nowrap' }}>
                {!!dados?.viewers.length && (
                    <span style={{ display: 'flex' }}>
                        {dados.viewers.slice(0, 3).map((v, i) => (
                            <span key={v.id} style={{ width: 20, height: 20, borderRadius: '50%', overflow: 'hidden', border: '1.5px solid #fff', marginLeft: i ? -6 : 0, background: ORANGE, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 900 }}>
                                {authorAvatarUrl(v.avatar) ? <img src={authorAvatarUrl(v.avatar) as string} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (v.name || '?').trim().charAt(0).toUpperCase()}
                            </span>
                        ))}
                    </span>
                )}
                <Eye size={16} />
                <span>{dados ? dados.views : '…'}</span>
            </button>
        </>
    )
}

/** Chegou agora: a foto e o nome já estão no alto; aqui é a boas-vindas (um toque manda a mensagem e abre a conversa). */
function BoasVindasBloco({ item, acoes }: { item: CycleItem; acoes: Acoes }) {
    const feitas = temMarca(acoes.uid, item.key, 'boas-vindas')
    const slug = item.who.slug
    return (
        <div style={{ marginTop: 14 }}>
            <p style={{ fontSize: 13, lineHeight: 1.4, fontWeight: 600, opacity: 0.6, textShadow: '0 1px 6px rgba(0,0,0,0.5)' }}>
                {feitas ? 'Você já deu as boas-vindas.' : 'Dê as boas-vindas e puxe conversa.'}
            </p>
            <div style={{ marginTop: 10, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => acoes.onBoasVindas(item)}
                    style={{ height: 44, padding: '0 20px', borderRadius: 14, border: 'none', cursor: 'pointer', background: ORANGE, color: '#fff', fontWeight: 900 }}>
                    {feitas ? 'Abrir a conversa' : 'Dar boas-vindas'}
                </button>
                {slug && <button type="button" onClick={() => { acoes.onMarcar(item.key, 'perfil'); acoes.onPerfil(slug) }}
                    style={{ height: 44, padding: '0 16px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.55)', cursor: 'pointer', background: 'transparent', color: '#fff', fontWeight: 800 }}>Ver perfil</button>}
            </div>
        </div>
    )
}

/** Folha de comentários por cima do feed (publicação, flash ou loja): não sai da tela. */
function ComentariosCiclo({ alvo, me, onClose, onCounted, onAltura, altura }: { alvo: FlashItem; me: string | null; onClose: () => void; onCounted: (d: number) => void; onAltura: (h: number) => void; altura: number }) {
    const [lista, setLista] = useState<{ id: string; nome: string; foto: string | null; slug?: string | null; texto: string; quando: string }[] | null>(null)
    const router = useRouter()
    const [texto, setTexto] = useState('')
    const [enviando, setEnviando] = useState(false)
    const tipo = alvo.kind as string
    const carregar = useCallback(async () => {
        try {
            if (tipo === 'flash') {
                const r = await fetchComments(alvo.id)
                setLista(r.map((c) => ({ id: c.id, nome: c.authorName, foto: c.authorAvatar, slug: c.authorSlug || null, texto: c.content, quando: c.createdAt })))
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
    // chat privado desta postagem: o flash guarda a escolha do dono; as outras postagens seguem o perfil do autor
    const [chatAberto, setChatAberto] = useState<boolean | null>(null)
    const [dono, setDono] = useState<string | null>(null)
    const raiz = useRef<HTMLDivElement>(null)
    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data: perfil } = await supabase.from('profiles').select('id, chat_enabled').eq('profileSlug', alvo.authorSlug || '').maybeSingle()
            const p = perfil as { id?: string; chat_enabled?: boolean } | null
            if (vivo) setDono(p?.id ?? null)
            if (tipo === 'flash') {
                const { data } = await supabase.from('flashes').select('private_chat').eq('id', alvo.id).maybeSingle()
                if (vivo) setChatAberto(!!(data as { private_chat?: boolean } | null)?.private_chat && !!p?.chat_enabled)
            } else if (vivo) setChatAberto(!!p?.chat_enabled)
        })()
        return () => { vivo = false }
    }, [alvo.id, alvo.authorSlug, tipo])
    // o painel avisa a própria altura: ele cresce com os comentários até 6 à vista
    useEffect(() => {
        const el = raiz.current
        if (!el) return
        const medir = () => onAltura(el.offsetHeight)
        medir()
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null
        ro?.observe(el)
        return () => ro?.disconnect()
    }, [onAltura, lista, chatAberto])

    // o chat privado não abre dentro do card: leva para a conversa
    const irParaChat = async () => {
        if (!me) { toast.info('Entre na sua conta para conversar.'); return }
        if (!dono) { toast.error('Não encontrei quem postou.'); return }
        const { data: conversa, error } = await supabase.rpc('start_conversation', { p_owner_profile: dono, p_store: null })
        if (error || !conversa) { toast.error(error?.message || 'Não foi possível abrir a conversa.'); return }
        const tipoSobre = (alvo.kind as string) === 'flash' ? 'flash' : (alvo.kind as string) === 'store' ? 'store' : (alvo.kind as string) === 'profile' ? 'profile' : 'product'
        router.push(`/homepage/conversas?c=${conversa}&sobre=${tipoSobre}:${alvo.id}&assunto=${encodeURIComponent(alvo.title || '')}`)
    }

    const LINHA = 62
    return (
        <div ref={raiz} onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 30, maxHeight: altura, boxSizing: 'border-box', background: '#fff', color: '#111827', borderRadius: '20px 20px 0 0', boxShadow: '0 -8px 24px rgba(0,0,0,0.25)', padding: '12px 14px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b style={{ fontSize: 15 }}>Comentários{lista ? ` (${lista.length})` : ''}</b>
                <button type="button" onClick={onClose} aria-label="Fechar" style={{ border: 'none', background: 'none', fontSize: 22, cursor: 'pointer', color: '#111827', lineHeight: 1 }}>×</button>
            </div>

            <div style={{ overflowY: 'auto', maxHeight: LINHA * 6, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {lista === null && <span style={{ fontSize: 13, opacity: 0.7 }}>Carregando…</span>}
                {lista && lista.length === 0 && <span style={{ fontSize: 13, opacity: 0.7 }}>Ninguém comentou ainda.</span>}
                {lista?.map((c) => (
                    <div key={c.id} style={{ display: 'flex', gap: 10 }}>
                        {/* foto e nome levam ao perfil de quem comentou */}
                        <button type="button" onClick={() => c.slug && router.push(`/homepage/perfil/${c.slug}`)} aria-label={`Ver o perfil de ${c.nome}`}
                            style={{ width: 30, height: 30, borderRadius: '50%', background: '#e5e7eb', overflow: 'hidden', flexShrink: 0, border: 'none', padding: 0, cursor: c.slug ? 'pointer' : 'default' }}>
                            {c.foto && <img src={c.foto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                        </button>
                        <div style={{ minWidth: 0 }}>
                            <button type="button" onClick={() => c.slug && router.push(`/homepage/perfil/${c.slug}`)}
                                style={{ fontSize: 13, fontWeight: 800, border: 'none', background: 'none', padding: 0, cursor: c.slug ? 'pointer' : 'default', color: '#111827' }}>{c.nome}</button>{' '}
                            <span style={{ fontSize: 11, opacity: 0.6 }}>{timeAgo(c.quando)}</span>
                            <p style={{ margin: '2px 0 0', fontSize: 14, lineHeight: 1.35, wordBreak: 'break-word' }}><TextoComLinks texto={c.texto} denunciar={{ tipo: tipo === 'flash' ? 'flash_comment' : 'comment', id: c.id }} /></p>
                        </div>
                    </div>
                ))}
            </div>

            {me ? (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {chatAberto && (
                        // ícone de chat grande, com o cadeado verde (aberto) no canto de baixo; sem chat, nem ícone nem cadeado
                        <button type="button" onClick={() => void irParaChat()} aria-label="Chat privado aberto: conversar"
                            title="Chat privado aberto: toque para conversar"
                            style={{ position: 'relative', width: 46, height: 46, borderRadius: 14, border: 'none', background: '#f3f4f6', color: '#111827', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
                            <MessageCircle size={24} />
                            <span style={{ position: 'absolute', right: -4, bottom: -4, width: 20, height: 20, borderRadius: '50%', background: '#16a34a', border: '2px solid #fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <Unlock size={10} color="#fff" />
                            </span>
                        </button>
                    )}
                    <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva um comentário" maxLength={300}
                        style={{ flex: 1, height: 42, borderRadius: 12, border: '1px solid #e5e7eb', padding: '0 12px', fontSize: 14, minWidth: 0 }} />
                    <button type="button" onClick={enviar} disabled={!texto.trim() || enviando}
                        style={{ height: 42, padding: '0 16px', borderRadius: 12, border: 'none', background: ORANGE, color: '#fff', fontWeight: 800, cursor: 'pointer', opacity: !texto.trim() || enviando ? 0.5 : 1 }}>Enviar</button>
                </div>
            ) : <span style={{ fontSize: 13, opacity: 0.7 }}>Entre para comentar.</span>}
        </div>
    )
}

const botaoTopo: React.CSSProperties = {
    width: 38, height: 38, borderRadius: '50%', border: 'none', cursor: 'pointer',
    background: 'rgba(0,0,0,0.42)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
    backdropFilter: 'blur(6px)',
}

/** Chat do flash: duas saídas. Comentários (todo mundo vê, no flash) ou conversa privada, se o autor deixou o chat aberto. */

/** Conversar com a pessoa: escolhe antes entre o recado público (o que falam de mim) e a conversa privada. */
function ConversarPessoa({ item, me, onClose, altura }: { item: CycleItem; me: string | null; onClose: () => void; altura: number }) {
    const router = useRouter()
    const [modo, setModo] = useState<'escolha' | 'mural' | 'privada'>('escolha')
    const [aceitaChat, setAceitaChat] = useState<boolean | null>(null)
    const [texto, setTexto] = useState('')
    const [enviando, setEnviando] = useState(false)
    const nome = item.who.name || item.title

    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data } = await supabase.from('profiles').select('chat_enabled').eq('id', item.id || '').maybeSingle()
            if (vivo) setAceitaChat(!!(data as { chat_enabled?: boolean } | null)?.chat_enabled)
        })()
        return () => { vivo = false }
    }, [item.id])

    const publicarRecado = async () => {
        const t = texto.trim()
        if (!t || !me || !item.id || enviando) return
        setEnviando(true)
        try {
            // o mesmo recado que o bloco "O que falam de mim!" do perfil mostra (comments, comment_type 'profile')
            const { error } = await supabase.from('comments').insert({ content: t, profile_id: me, comment_type: 'profile', profile_target_id: item.id })
            if (error) throw error
            toast.success('Recado publicado no perfil')
            onClose()
        } catch (e: any) {
            toast.error(e?.message || 'Não foi possível publicar o recado.')
        } finally {
            setEnviando(false)
        }
    }

    const abrirConversa = async () => {
        if (!item.id) return
        const { data, error } = await supabase.rpc('start_conversation', { p_owner_profile: item.id, p_store: null })
        if (error || !data) { toast.error(error?.message || 'Não foi possível abrir a conversa'); return }
        router.push(`/conversas?c=${data}`)
    }

    const botao = (principal: boolean): React.CSSProperties => ({
        height: 48, borderRadius: 14, border: principal ? 'none' : '1px solid #e5e7eb', cursor: 'pointer',
        background: principal ? ORANGE : '#fff', color: principal ? '#fff' : '#111827', fontWeight: 800, fontSize: 15, width: '100%',
    })

    return (
        <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 30, height: altura, boxSizing: 'border-box', background: '#fff', color: '#111827', borderRadius: '20px 20px 0 0', boxShadow: '0 -8px 24px rgba(0,0,0,0.25)', overflow: 'hidden' }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', background: '#fff', color: '#111827', borderRadius: '20px 20px 0 0', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <b style={{ fontSize: 16 }}>Conversar com {nome}</b>
                    <button type="button" onClick={onClose} aria-label="Fechar" style={{ border: 'none', background: 'none', fontSize: 22, cursor: 'pointer', color: '#111827' }}>×</button>
                </div>

                {modo === 'escolha' && (
                    <>
                        <button type="button" onClick={() => setModo('mural')} style={botao(false)}>O que falam de mim</button>
                        <button type="button" onClick={() => setModo('privada')} style={botao(false)}>Conversa privada</button>
                        <p style={{ fontSize: 12, opacity: 0.7, margin: 0 }}>
                            O recado aparece no perfil de {nome} e todo mundo que acessar o perfil vai ver. A conversa privada só fica aberta com quem deixou o chat ligado.
                        </p>
                    </>
                )}

                {modo === 'mural' && (
                    <>
                        <p style={{ fontSize: 13, margin: 0, lineHeight: 1.4 }}>
                            Tudo que você escrever aqui vai aparecer no perfil de <b>{nome}</b>, e todo mundo que acessar esse perfil vai ver.
                        </p>
                        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} rows={3} placeholder="O que você quer dizer?"
                            style={{ borderRadius: 12, border: '1px solid #e5e7eb', padding: 12, fontSize: 14, resize: 'none' }} />
                        <button type="button" onClick={publicarRecado} disabled={!texto.trim() || enviando} style={{ ...botao(true), opacity: !texto.trim() || enviando ? 0.5 : 1 }}>
                            Publicar no perfil
                        </button>
                        <button type="button" onClick={() => setModo('escolha')} style={{ ...botao(false), height: 40, fontSize: 13 }}>Voltar</button>
                    </>
                )}

                {modo === 'privada' && (
                    <>
                        {aceitaChat === null && <span style={{ fontSize: 13, opacity: 0.7 }}>Verificando…</span>}
                        {aceitaChat === false && (
                            <p style={{ fontSize: 13, margin: 0, lineHeight: 1.4 }}>
                                {nome} não está com o chat aberto, então não pode receber mensagens privadas. Use <b>O que falam de mim</b>.
                            </p>
                        )}
                        {aceitaChat === true && (
                            <button type="button" onClick={abrirConversa} style={botao(true)}>Abrir a conversa</button>
                        )}
                        <button type="button" onClick={() => setModo('escolha')} style={{ ...botao(false), height: 40, fontSize: 13 }}>Voltar</button>
                    </>
                )}
            </div>
        </div>
    )
}

/** A lista das últimas coisas que a pessoa viu no Flash (neste aparelho), do mais recente ao mais antigo. */
/** Interruptor "Avisar quando sair um flash novo": desligado = a pessoa não recebe o aviso no celular. */
function AvisoFlashNovo({ uid }: { uid: string }) {
    const [ligado, setLigado] = useState<boolean | null>(null)
    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data } = await supabase.from('flash_push_optout').select('profile_id').eq('profile_id', uid).maybeSingle()
            if (vivo) setLigado(!data)
        })()
        return () => { vivo = false }
    }, [uid])
    const alternar = async () => {
        if (ligado === null) return
        const proximo = !ligado
        setLigado(proximo)
        const { error } = proximo
            ? await supabase.from('flash_push_optout').delete().eq('profile_id', uid)
            : await supabase.from('flash_push_optout').insert({ profile_id: uid })
        if (error) { setLigado(!proximo); toast.error('Não foi possível mudar o aviso.') }
    }
    return (
        <button type="button" onClick={alternar} disabled={ligado === null}
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid #e5e7eb', borderRadius: 12, padding: '10px 12px', background: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 700, color: '#111827' }}>
            <span>Avisar quando sair um flash novo</span>
            <span style={{ fontSize: 12, fontWeight: 900, color: ligado ? '#16a34a' : '#6b7280' }}>{ligado === null ? '…' : ligado ? 'Ligado' : 'Desligado'}</span>
        </button>
    )
}

function VistosFolha({ uid, onClose, onAbrir, altura }: { uid: string | null; onClose: () => void; onAbrir: (href: string) => void; altura: number }) {
    const [lista] = useState<VistoFlash[]>(() => lerVistos(uid))
    return (
        <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 30, height: altura, boxSizing: 'border-box', background: '#fff', color: '#111827', borderRadius: '20px 20px 0 0', boxShadow: '0 -8px 24px rgba(0,0,0,0.25)', overflow: 'hidden' }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', height: '100%', boxSizing: 'border-box', background: '#fff', color: '#111827', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <b style={{ fontSize: 15 }}>Vistos recentemente</b>
                    <button type="button" onClick={onClose} aria-label="Fechar" style={{ border: 'none', background: 'none', fontSize: 20, cursor: 'pointer', color: '#111827' }}>×</button>
                </div>
                {uid && <AvisoFlashNovo uid={uid} />}
                <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {lista.length === 0 && <span style={{ fontSize: 13, opacity: 0.7 }}>Ainda não há nada visto neste aparelho.</span>}
                    {lista.map((v) => (
                        <button key={v.key} type="button" onClick={() => onAbrir(v.href)}
                            style={{ textAlign: 'left', border: '1px solid #e5e7eb', borderRadius: 12, padding: '10px 12px', background: '#fff', cursor: 'pointer' }}>
                            <span style={{ display: 'block', fontSize: 14, fontWeight: 800 }}>{v.title}</span>
                            <span style={{ display: 'block', fontSize: 12, opacity: 0.65 }}>{v.tipo === 'joined' ? 'Chegou agora' : v.who} · {timeAgo(new Date(v.at).toISOString())}</span>
                            {!!v.marca?.length && (
                                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                                    {v.marca.includes('perfil') && <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 8px', borderRadius: 999, background: '#f3f4f6', color: '#374151' }}>Viu o perfil</span>}
                                    {v.marca.includes('boas-vindas') && <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 8px', borderRadius: 999, background: '#dcfce7', color: '#15803d' }}>Boas-vindas enviadas</span>}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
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
    /** o que já apareceu nesta rodada das posições (uma volta pelas 19 categorias) */
    rodada: Set<string>
    /** quantas posições já passaram nesta rodada */
    posRodada: number
    cursor: number
    ultimo: CycleSlot | null
    lojaAnterior: string | null
    recentes: CycleEntry[]
    origem: { lat: number; lng: number } | null
    ocupado: boolean
    /** primeira passada: nada se repete e o que a pessoa já viu (60%) não volta. Depois que TODAS as categorias
     *  acabaram o que era novo, o feed recomeça (ignoraTudo = true) e aí os itens podem voltar, já com o check verde. */
    ignoraTudo: boolean
}

/** Marca o item como mostrado nesta passada (e no destino dele), para ele não voltar antes de todas as categorias acabarem. */
function marcarMostrado(e: Estado, item: CycleItem) {
    e.mostrados.add(item.key)
    if (item.id) e.mostrados.add(item.id)
}

/** O que ainda pode ser mostrado: sem o que já apareceu nesta passada e sem o mesmo item repetido na própria busca. */
function livres(e: Estado, itens: CycleItem[]): CycleItem[] {
    const vistos = new Set<string>()
    return itens.filter((i) => {
        if (e.mostrados.has(i.key) || (i.id && e.mostrados.has(i.id))) return false
        if (vistos.has(i.key) || (i.id && vistos.has(i.id))) return false
        vistos.add(i.key); if (i.id) vistos.add(i.id)
        return true
    })
}

/** Busca os itens de uma categoria, excluindo o que já foi mostrado nesta passada. */
async function buscarCategoria(e: Estado, s: CycleSlot, userId: string | null): Promise<CycleItem[]> {
    return livres(e, await fetchSlotItems(s, Array.from(e.mostrados).slice(-5000), e.lojaAnterior, e.origem, userId, e.ignoraTudo))
}

/** Escolhe a próxima posição; busca os itens das posições vazias quando preciso. */
async function procurar(e: Estado, userId: string | null): Promise<Escolha> {
    // o que já ficou na fila mas foi mostrado (ou repetido) sai da fila: senão a categoria parece vazia sem estar
    for (const s of e.slots) if (e.buffers[s.key]?.length) e.buffers[s.key] = livres(e, e.buffers[s.key])
    const decide = (ignorarJanelas = false) => escolherProximo({
        slots: e.slots, buffers: e.buffers, feitas: e.feitas, cursor: e.cursor, ultimo: e.ultimo,
        recentes: e.recentes, settings: e.settings!, mostrados: e.mostrados, ignorarJanelas, rodada: e.rodada,
    })
    let escolha = decide()
    for (let tent = 0; !escolha && tent < 3; tent++) {
        const faltam = posicoesParaBuscar(e.slots, e.buffers, e.feitas)
        if (!faltam.length) break
        await Promise.all(faltam.map(async (s) => {
            const r = await buscarCategoria(e, s, userId)
            if (!r.length) e.feitas.add(s.key)
            e.buffers[s.key] = r
        }))
        escolha = decide()
    }
    // nada que passe nas janelas: ainda há coisa NÃO vista? então mostra a próxima (a mesma pessoa pode voltar, o item não)
    if (!escolha) escolha = decide(true)
    // só sobrou a mesma categoria da última postagem: a regra "não repetir a categoria seguida" não pode esconder o que resta
    if (!escolha && e.settings?.no_same_kind_in_row) {
        escolha = escolherProximo({
            slots: e.slots, buffers: e.buffers, feitas: e.feitas, cursor: e.cursor, ultimo: e.ultimo,
            recentes: e.recentes, settings: { ...e.settings, no_same_kind_in_row: false }, mostrados: e.mostrados, ignorarJanelas: true, rodada: e.rodada,
        })
    }
    return escolha
}

/** Fim do ciclo: não existe mais. Cada categoria recomeça sozinha quando esgota (o feed nunca mostra "você viu tudo"). */
const FIM_KEY = 'viu-tudo'

/** O que um cartão do feed é (para o mapa de visitas): flash, produto, loja ou perfil. */
function tipoDoCartao(item: { id: string | null; href: string; store: unknown }): { tipo: 'flash' | 'product' | 'store' | 'profile'; id: string } | null {
    if (!item.id) return null
    if (item.href.startsWith('/flash')) return { tipo: 'flash', id: item.id }
    const partes = item.href.replace(/^\/homepage/, '').split('?')[0].split('/').filter(Boolean)
    if (partes.length >= 2) return { tipo: 'product', id: item.id }
    return { tipo: item.store ? 'store' : 'profile', id: item.id }
}

export default function FlashCicloV4() {
    const router = useRouter()
    const { userId, profileSlug: meuSlug } = useProfile()
    const [entries, setEntries] = useState<CycleEntry[]>([])
    // o que a pessoa já viu (passou de 60%) em cada categoria: vem do banco e cresce ao vivo; vale só dentro da categoria
    const [vistosCat, setVistosCat] = useState<Set<string>>(new Set())
    const categoriasLidas = useRef<Set<string>>(new Set())
    useEffect(() => {
        for (const en of entries) {
            const kind = en.slot.kind
            if (!en.item || categoriasLidas.current.has(kind)) continue
            categoriasLidas.current.add(kind)
            void categoriaVistos(kind).then((keys) => setVistosCat((p) => { const n = new Set(p); for (const k of keys) n.add(`${kind}|${k}`); return n }))
        }
    }, [entries])
    const [pronto, setPronto] = useState(false)
    const [fimDoCiclo, setFimDoCiclo] = useState(false)
    const [contagens, setContagens] = useState<Record<string, Contagem>>({})
    const [visitas, setVisitas] = useState<Record<string, number>>({})
    useEffect(() => {
        let vivo = true
        const grupos: Partial<Record<VisitTarget, string[]>> = {}
        for (const e of entries) {
            if (!e.item?.id || !e.slot) continue
            const t = tipoDeVisita(e.slot)
            grupos[t] = [...(grupos[t] || []), e.item.id]
        }
        const tipos = Object.entries(grupos) as [VisitTarget, string[]][]
        if (!tipos.length) return
        void Promise.all(tipos.map(async ([t, ids]) => {
            const { data } = await supabase.rpc('get_item_view_counts', { p_type: t, p_ids: [...new Set(ids)] })
            return (data || []) as { target_id: string; views: number }[]
        })).then((res) => {
            if (!vivo) return
            const n: Record<string, number> = {}
            res.flat().forEach((r) => { n[r.target_id] = Number(r.views) || 0 })
            setVisitas((p) => ({ ...p, ...n }))
        }).catch(() => undefined)
        return () => { vivo = false }
    }, [entries])
    const [comentando, setComentando] = useState<FlashItem | null>(null)
    // o feed não troca de postagem enquanto o painel de comentários está aberto
    const comentandoRef = useRef(false)
    comentandoRef.current = !!comentando
    const [conversando, setConversando] = useState<CycleItem | null>(null)
    const [editarFlash, setEditarFlash] = useState<FlashParaEditar | null>(null)
    const [vendo, setVendo] = useState(false)
    // postar um flash: abre a câmera aqui mesmo (?novo=1 também abre direto)
    const [criando, setCriando] = useState(false)
    useEffect(() => { if (new URLSearchParams(window.location.search).get('novo') === '1') setCriando(true) }, [])
    const entradas = useRef<CycleEntry[]>([])
    entradas.current = entries
    const ultimoVisto = useRef<string | null>(null)
    const estado = useRef<Estado>({
        slots: [], settings: null, buffers: {}, feitas: new Set(), mostrados: new Set(), rodada: new Set(), posRodada: 0, cursor: 0, ultimo: null,
        lojaAnterior: null, recentes: [], origem: null, ocupado: false, ignoraTudo: false,
    })
    const scroller = useRef<HTMLDivElement>(null)
    // qual postagem está na tela, e a barra do topo que mostra o progresso dela
    const [ativoIdx, setAtivoIdx] = useState(0)
    // a barra do topo vai para o corpo da página: nenhuma camada do feed pode cobri-la
    const [montado, setMontado] = useState(false)
    useEffect(() => { setMontado(true) }, [])
    // deslize: para cima/baixo = outra categoria; para o lado = outra postagem da MESMA categoria
    const eixoRef = useRef<'v' | 'h'>('v')
    const hIdxRef = useRef<Record<number, number>>({})
    const extrasRef = useRef<Record<number, CycleItem[]>>({})
    const [, repintarLado] = useState(0)
    const irParaPosicao = (idx: number) => {
        const el = scroller.current
        if (!el) return
        el.scrollTo({ top: idx * el.clientHeight, behavior: 'smooth' })
    }
    // a próxima postagem da mesma categoria: tira do estoque da categoria (busca mais se acabou)
    const proximaDaMesma = async (i: number): Promise<CycleItem | null> => {
        const e = estado.current
        const entrada = entradas.current[i]
        if (!entrada?.slot) return null
        const chave = entrada.slot.key
        if (!e.buffers[chave]?.length) {
            const novos = await buscarCategoria(e, entrada.slot, userId || null)
            e.buffers[chave] = [...(e.buffers[chave] || []), ...novos.filter((n) => !e.mostrados.has(n.key) && !(n.id && e.mostrados.has(n.id)))]
        }
        const [item] = e.buffers[chave].splice(0, 1)
        if (!item) return null
        marcarMostrado(e, item)
        return item
    }
    // para o lado: anda pelas postagens da mesma categoria (as já vistas nesta sessão e a próxima)
    const andarDeLado = async (i: number, delta: 1 | -1) => {
        const atual = hIdxRef.current[i] ?? 0
        const extras = extrasRef.current[i] ?? []
        if (delta === -1) {
            if (atual === 0) return false
            hIdxRef.current[i] = atual - 1
            repintarLado((n) => n + 1)
            return true
        }
        if (atual < extras.length) {
            hIdxRef.current[i] = atual + 1
            repintarLado((n) => n + 1)
            return true
        }
        const item = await proximaDaMesma(i)
        if (!item) return false
        extrasRef.current[i] = [...extras, item]
        hIdxRef.current[i] = atual + 1
        repintarLado((n) => n + 1)
        return true
    }
    // deixa a próxima postagem da mesma categoria já buscada: o deslize para o lado então é instantâneo
    const preparando = useRef<Record<number, boolean>>({})
    const preparar = async (i: number) => {
        if (preparando.current[i]) return
        const extras = extrasRef.current[i] ?? []
        if (extras.length > (hIdxRef.current[i] ?? 0)) return
        preparando.current[i] = true
        try {
            const item = await proximaDaMesma(i)
            if (item) extrasRef.current[i] = [...(extrasRef.current[i] ?? []), item]
        } finally {
            preparando.current[i] = false
        }
    }
    useEffect(() => { void preparar(ativoIdx) }, [ativoIdx, entries.length]) // eslint-disable-line react-hooks/exhaustive-deps
    // baixa com antecedência a imagem das duas próximas postagens (aparecem sem piscar)
    useEffect(() => {
        for (const k of [ativoIdx + 1, ativoIdx + 2]) {
            const url = entries[k]?.item?.imageUrl
            if (url) { const img = new Image(); img.decoding = 'async'; img.src = url }
        }
    }, [ativoIdx, entries])
    // ao acabar o tempo: se o último movimento foi para o lado, segue na mesma categoria; senão, a próxima categoria
    const avancarAuto = async (i: number) => {
        if (eixoRef.current === 'h' && (await andarDeLado(i, 1))) return
        irParaPosicao(i + 1)
    }
    // o card segue o dedo na horizontal; ao soltar, sai (vai para a outra postagem) ou volta
    const arrastando = useRef<'h' | 'v' | null>(null)
    const cardDaVez = (): HTMLElement | undefined => scroller.current?.children[ativoIdx] as HTMLElement | undefined
    const aoMover = (e: React.PointerEvent) => {
        const ini = gesto.current
        if (!ini) return
        const dx = e.clientX - ini.x
        const dy = e.clientY - ini.y
        if (!arrastando.current) {
            if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) arrastando.current = 'h'
            else if (Math.abs(dy) > 10) arrastando.current = 'v'
            else return
        }
        if (arrastando.current !== 'h') return
        soltouDeLado.current = true
        const el = cardDaVez()
        if (el) {
            el.style.transition = 'none'
            el.style.transform = `translateX(${dx}px)`
            el.style.opacity = String(Math.max(0.5, 1 - Math.abs(dx) / 500))
        }
    }
    // o card sai para o lado e entra a outra postagem da mesma categoria (ou a próxima categoria, se acabou)
    const sairDoCard = async (sentido: 1 | -1) => {
        const i = ativoIdx
        const el = cardDaVez()
        eixoRef.current = 'h'
        if (!el) { await andarDeLado(i, sentido); return }
        el.style.transition = 'transform 220ms ease, opacity 220ms ease'
        el.style.transform = `translateX(${sentido === 1 ? -el.clientWidth : el.clientWidth}px)`
        el.style.opacity = '0'
        await new Promise((r) => setTimeout(r, 220))
        const trocou = await andarDeLado(i, sentido)
        if (!trocou && sentido === 1) irParaPosicao(i + 1)
        void preparar(i)
        const depois = cardDaVez()
        if (depois) { depois.style.transition = 'none'; depois.style.transform = 'translateX(0)'; depois.style.opacity = '1' }
    }
    // trackpad (dois dedos para o lado) e shift + roda: viram o mesmo gesto, sem precisar segurar
    const wheelAcum = useRef(0)
    const wheelOcupado = useRef(false)
    const wheelFim = useRef<number | undefined>(undefined)
    useEffect(() => {
        const el = scroller.current
        if (!el) return
        const aoRodar = (e: WheelEvent) => {
            if (e.deltaX === 0 || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
            e.preventDefault()
            if (wheelOcupado.current) return
            if (comentandoRef.current) setComentando(null)
            wheelAcum.current += e.deltaX
            window.clearTimeout(wheelFim.current)
            wheelFim.current = window.setTimeout(() => { wheelAcum.current = 0 }, 180)
            if (Math.abs(wheelAcum.current) < 60) return
            const sentido: 1 | -1 = wheelAcum.current > 0 ? 1 : -1
            wheelAcum.current = 0
            wheelOcupado.current = true
            void sairDoCard(sentido).finally(() => { window.setTimeout(() => { wheelOcupado.current = false }, 650) })
        }
        el.addEventListener('wheel', aoRodar, { passive: false })
        return () => el.removeEventListener('wheel', aoRodar)
    }, [ativoIdx]) // eslint-disable-line react-hooks/exhaustive-deps
    const aoSoltar = async (e: React.PointerEvent) => {
        const ini = gesto.current
        gesto.current = null
        if (comentandoRef.current) setComentando(null)
        const modo = arrastando.current
        arrastando.current = null
        if (!ini || modo !== 'h') return
        const dx = e.clientX - ini.x
        const i = ativoIdx
        const el = cardDaVez()
        const vai = Math.abs(dx) >= 50
        const sentido: 1 | -1 = dx < 0 ? 1 : -1
        if (!el) { if (vai) void andarDeLado(i, sentido); return }
        el.style.transition = 'transform 220ms ease, opacity 220ms ease'
        if (!vai) { el.style.transform = 'translateX(0)'; el.style.opacity = '1'; return }
        eixoRef.current = 'h'
        el.style.transform = `translateX(${sentido === 1 ? -el.clientWidth : el.clientWidth}px)`
        el.style.opacity = '0'
        await new Promise((r) => setTimeout(r, 220))
        const trocou = await andarDeLado(i, sentido)
        void preparar(i) // já deixa a seguinte da mesma categoria pronta
        // sem outra postagem nesta categoria: passa para a próxima categoria
        if (!trocou && sentido === 1) irParaPosicao(i + 1)
        const depois = cardDaVez()
        if (depois) { depois.style.transition = 'none'; depois.style.transform = 'translateX(0)'; depois.style.opacity = '1' }
    }
    const gesto = useRef<{ x: number; y: number } | null>(null)
    const soltouDeLado = useRef(false)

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
        if (!e.settings || e.ocupado) return
        e.ocupado = true
        const novos: CycleEntry[] = []
        try {
            for (let i = 0; i < qtd; i++) {
                let escolha = await procurar(e, userId || null)
                if (!escolha && !e.ignoraTudo) {
                    // todas as categorias acabaram o que a pessoa ainda não viu: o feed recomeça do começo (agora com check verde)
                    e.ignoraTudo = true
                    e.mostrados = new Set()
                    e.rodada = new Set()
                    e.posRodada = 0
                    e.feitas = new Set()
                    e.buffers = {}
                    escolha = await procurar(e, userId || null)
                }
                if (!escolha) break // nenhuma categoria tem item agora: espera o próximo pedido de mais posições
                let entrada: CycleEntry
                if (escolha.tipo === 'item') {
                    const [item] = e.buffers[escolha.slot.key].splice(escolha.indice, 1)
                    entrada = { slot: escolha.slot, item }
                    marcarMostrado(e, item)
                    // rodada: uma volta pelas posições; ao completar, a rodada recomeça
                    e.rodada.add(item.key)
                    if (item.id) e.rodada.add(item.id)
                    if (escolha.slot.kind === 'store_last_item') e.lojaAnterior = item.store?.id ?? null
                } else {
                    entrada = { slot: escolha.slot, item: null }
                }
                e.posRodada++
                if (e.posRodada >= e.slots.length) { e.rodada = new Set(); e.posRodada = 0 }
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

    // /flash?de=<id> (vindo de um perfil, loja ou da Social): abre aquele flash ou publicação primeiro, mesmo fora das primeiras posições
    const deFeito = useRef(false)
    useEffect(() => {
        if (!pronto || deFeito.current) return
        deFeito.current = true
        const de = new URLSearchParams(window.location.search).get('de')
        if (!de) return
        void (async () => {
            const achado = await fetchFlashById(de)
            if (!achado) return
            const e = estado.current
            e.mostrados.add(achado.item.key)
            e.mostrados.add(de)
            // o feed guardado desta aba não pode puxar a tela para outra postagem: a pedida fica na primeira posição
            posicaoPendente.current = null
            setEntries((prev) => [{ slot: achado.slot, item: achado.item }, ...prev.filter((x) => x.item?.id !== de)])
            setAtivoIdx(0)
            requestAnimationFrame(() => { scroller.current?.scrollTo({ top: 0, behavior: 'auto' }) })
        })()
    }, [pronto])
    useEffect(() => { if (pronto) void maisUm(10) }, [pronto, maisUm])
    // voltar do chat ou do perfil para o Flash: volta na MESMA postagem (o feed guardado por 10 min nesta aba)
    const FEED_GUARDADO = 'iuser_flash_feed'
    const posicaoPendente = useRef<number | null>(null)
    useEffect(() => {
        try {
            const bruto = sessionStorage.getItem(FEED_GUARDADO)
            if (!bruto) return
            const salvo = JSON.parse(bruto) as { t: number; idx: number; fase?: boolean; entries: CycleEntry[] }
            if (!salvo.entries?.length || Date.now() - salvo.t > 10 * 60 * 1000) return
            const e = estado.current
            for (const en of salvo.entries) {
                if (en.item) { e.mostrados.add(en.item.key); if (en.item.id) e.mostrados.add(en.item.id) }
            }
            e.recentes = salvo.entries.slice(-60)
            // o feed salvo na 1ª passada continua na 1ª passada: o check só vale depois que o iUser inteiro acabou o novo
            e.ignoraTudo = !!salvo.fase
            setEntries(salvo.entries)
            setAtivoIdx(salvo.idx)
            posicaoPendente.current = salvo.idx
        } catch { /* sem o guardado: começa do início */ }
    }, []) // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (posicaoPendente.current === null) return
        const el = scroller.current
        if (!el || !entries.length) return
        const idx = posicaoPendente.current
        posicaoPendente.current = null
        requestAnimationFrame(() => { el.scrollTo({ top: idx * el.clientHeight, behavior: 'auto' }) })
    }, [entries])
    // guarda a postagem da vez para o voltar
    useEffect(() => {
        if (!entries.length) return
        try { sessionStorage.setItem(FEED_GUARDADO, JSON.stringify({ t: Date.now(), idx: ativoIdx, fase: estado.current.ignoraTudo, entries: entries.slice(0, 40) })) } catch { /* cheio: segue sem guardar */ }
    }, [entries, ativoIdx])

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
    const enviar = async (a: FlashItem, href?: string) => {
        // o link é o do próprio conteúdo (flash, produto, loja, pessoa), não o do autor
        const url = `${window.location.origin}${href || `/${a.authorSlug}${a.link ? `/${a.link}` : ''}`}`
        await handleShareLink({ title: `${a.authorName} no iUser`, text: a.title || a.content || 'iUser', url, startPanel: 'chat' })
    }
    const comentar = (a: FlashItem) => setComentando(a)
    const contarComentario = (a: FlashItem, d: number) => setContagens((p) => {
        const ant = p[a.id] || { likes: a.likeCount, comments: a.commentCount, liked: a.liked }
        return { ...p, [a.id]: { ...ant, comments: Math.max(0, ant.comments + d) } }
    })

    const marcarVisto = () => {
        const el = scroller.current
        if (!el || !el.clientHeight) return
        const idx = Math.round(el.scrollTop / el.clientHeight)
        const entrada = entradas.current[idx]
        const item = entrada?.item
        if (!item || item.key === ultimoVisto.current) return
        ultimoVisto.current = item.key
        // o cartão apareceu na tela: a categoria dele não mostra mais esse item (guardado no banco)
        anotarVisto(userId || null, { key: item.key, title: item.title, href: item.href, who: item.store?.name || item.who.name || '', tipo: entrada?.slot.kind })
        // o que apareceu na tela conta como visita (origem: flash)
        const alvo = tipoDoCartao(item)
        if (alvo) void registrarVisita(alvo.tipo, alvo.id, 'view', 'flash')
    }

    const aoRolar = () => {
        const el = scroller.current
        if (!el) return
        // rolar para outra postagem fecha o painel de comentários
        if (comentandoRef.current && Math.round(el.scrollTop / el.clientHeight) !== ativoIdx) setComentando(null)
        const idx = Math.round(el.scrollTop / el.clientHeight)
        if (idx !== ativoIdx) { setAtivoIdx(idx); eixoRef.current = 'v' }
        marcarVisto()
        if (el.scrollTop + el.clientHeight > el.scrollHeight - el.clientHeight * 3) void maisUm(6)
    }

    // a música de uma figurinha (tocada na mão ou pelo cartão) só segue enquanto o cartão dela é o que está na tela
    useEffect(() => {
        const st = usePlayerStore.getState()
        if (!st.item || !Object.values(st.faixas).includes(st.item.id)) return
        const ref = entries[ativoIdx]?.item?.stickers?.find((f) => f.tipo === 'musica' && f.ref)?.ref
        const faixaDoAtivo = ref ? st.faixas[ref] : undefined
        if (st.item.id !== faixaDoAtivo) st.close()
    }, [ativoIdx, entries])
    // a música de uma figurinha é do flash: ao sair do feed (outra página), ela para e some do player
    useEffect(() => () => {
        const st = usePlayerStore.getState()
        if (st.item && Object.values(st.faixas).includes(st.item.id)) st.close()
    }, [])
    // o primeiro card já conta como visto quando o feed chega
    useEffect(() => { if (entries.length) marcarVisto() }, [entries.length]) // eslint-disable-line react-hooks/exhaustive-deps

    const abrirPerfil = (slug: string) => router.push(`/${slug}?src=flash`)

    // entrar em contato com a loja da promoção: abre (ou retoma) a conversa com a loja
    const contatarLoja = async (it: CycleItem) => {
        if (!userId) return entrar()
        if (!it.store) return
        try {
            const { data, error } = await supabase.rpc('start_conversation', { p_owner_profile: null, p_store: it.store.id })
            if (error || !data) throw error || new Error('Não foi possível abrir a conversa com a loja.')
            router.push(`/conversas?c=${data}`)
        } catch (e) {
            toast.error((e as { message?: string })?.message || 'Não foi possível abrir a conversa com a loja.')
        }
    }

    // boas-vindas: manda a mensagem na conversa da pessoa e abre a conversa (se já foi enviada, só abre)
    const darBoasVindas = async (it: CycleItem) => {
        if (!userId) return entrar()
        if (!it.id) return
        try {
            const conversa = await startChatWith(it.id)
            if (!temMarca(userId, it.key, 'boas-vindas')) {
                const primeiro = (it.who.name || it.title).trim().split(' ')[0]
                const { error } = await supabase.from('direct_messages').insert({ conversation_id: conversa, sender_id: userId, content: `Boas-vindas ao iUser, ${primeiro}! Qualquer coisa é só chamar.` })
                if (error) throw error
                notifyChatMessage(conversa)
                marcarNoVisto(userId, it.key, 'boas-vindas')
            }
            router.push(`/conversas?c=${conversa}`)
        } catch (e) {
            toast.error((e as { message?: string })?.message || 'Não foi possível dar as boas-vindas.')
        }
    }

    const alturaArea = 'calc(100dvh - 118px - env(safe-area-inset-bottom) - var(--staging-banner-h, 0px))'
    // o card vai do seu topo até a barra de baixo (medida): sem espaço vazio e sem cobrir a navbar
    const areaRef = useRef<HTMLDivElement>(null)
    const [alturaPx, setAlturaPx] = useState<number | null>(null)
    useLayoutEffect(() => {
        const medir = () => {
            const el = areaRef.current
            if (!el) return
            // com o teclado aberto para escrever o comentário, o navegador encolhe a tela: não refaz a altura do feed
            // (refazer a altura reencaixa a rolagem e a página fica dando voltas enquanto a pessoa digita)
            const foco = document.activeElement as HTMLElement | null
            if (foco && (foco.tagName === 'INPUT' || foco.tagName === 'TEXTAREA' || foco.isContentEditable)) return
            const barra = document.querySelector('[data-v4-barra]') as HTMLElement | null
            const fim = barra ? barra.getBoundingClientRect().top : window.innerHeight - 118
            setAlturaPx(Math.max(360, Math.floor(fim - el.getBoundingClientRect().top)))
        }
        medir()
        const t = setTimeout(medir, 300)
        const barra = document.querySelector('[data-v4-barra]')
        const ro = typeof ResizeObserver !== 'undefined' && barra ? new ResizeObserver(medir) : null
        if (ro && barra) ro.observe(barra)
        window.addEventListener('resize', medir)
        return () => { clearTimeout(t); ro?.disconnect(); window.removeEventListener('resize', medir) }
    }, [pronto])

    // qualquer painel aberto (comentários, conversa, quem viu, escolha do chat) ocupa a parte de baixo do feed: o conteúdo sobe
    const painelAberto = !!(comentando || conversando || vendo)
    const [alturaPainel, setAlturaPainel] = useState(320)
    const tetoPainel = Math.round(Math.min(460, (typeof window !== 'undefined' ? window.innerHeight : 800) * 0.55))
    const painelH = painelAberto ? Math.min(alturaPainel, tetoPainel) : 0
    // o feed mantém o formato e diminui até caber acima do painel
    const escalaFeed = painelH && alturaPx ? (alturaPx - painelH) / alturaPx : 1
    return (
        <FrameV4>
            <div ref={areaRef} style={{ position: 'relative', margin: '-16px -16px 0', height: alturaPx ? `${alturaPx}px` : alturaArea, background: '#000', overflow: 'hidden', borderRadius: 4 }}>
                {/* o progresso da postagem da frente (como o da página que carrega): enche até a postagem passar */}
                <div style={{ position: 'absolute', zIndex: 21, top: 8, right: 10, display: 'flex', gap: 8 }}>
                    <button type="button" aria-label="Adicionar um flash" onClick={() => (userId ? setCriando(true) : router.push('/login'))} style={botaoTopo}><Plus size={20} /></button>
                    <button type="button" aria-label="Vistos recentemente" onClick={() => setVendo(true)} style={botaoTopo}><History size={18} /></button>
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
                {/* com um painel aberto, o feed inteiro diminui (como o vídeo do YouTube ao abrir os comentários): mesmo formato, menor */}
                <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', transformOrigin: 'top center', transform: `scale(${escalaFeed})`, transition: 'transform 260ms ease' }}>
                <div ref={scroller} onScroll={aoRolar} onPointerDown={(e) => { gesto.current = { x: e.clientX, y: e.clientY }; soltouDeLado.current = false }} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={() => { gesto.current = null }} onClickCapture={(e) => { if (soltouDeLado.current) { soltouDeLado.current = false; e.stopPropagation(); e.preventDefault() } }}
                    style={{ height: '100%', overflowY: 'auto', overflowX: 'hidden', touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none', scrollSnapType: 'y mandatory', scrollbarWidth: 'none', overscrollBehavior: 'contain' }}>
                    {entries.map((e, i) => {
                        const hi = hIdxRef.current[i] ?? 0
                        const itemDaVez = hi === 0 ? e.item : (extrasRef.current[i] ?? [])[hi - 1] ?? e.item
                        const visivel: CycleEntry = { ...e, item: itemDaVez }
                        const acoes: Acoes = {
                            onCurtir: curtir, onSeguir: seguir, onComentar: comentar, onEnviar: enviar,
                            onAbrir: () => { if (e.item) router.push(comOrigem(e.item.href, 'flash')) },
                            onPerfil: abrirPerfil,
                            onConversar: () => { if (!userId) return entrar(); if (e.item) setConversando(e.item) },
                            uid: userId || null,
                            onMarcar: (k, m) => marcarNoVisto(userId || null, k, m),
                            onBoasVindas: (it) => { void darBoasVindas(it) },
                            onContatarLoja: (it) => { void contatarLoja(it) },
                            onChatFlash: (a) => setComentando(a),
                            onProximo: () => { void avancarAuto(i) },
                            meuSlug: meuSlug || null,
                            onInfoFlash: (id) => router.push(`/homepage/flash/${id}`),
                            onEditarFlash: (it) => setEditarFlash({ id: it.id as string, texto: it.text || it.title, midia: it.imageUrl, stickers: it.stickers ?? [] }),
                            onVisto: (en) => { const it = en.item; if (!it) return; void marcarCategoriaVista(en.slot.kind, [it.key]); setVistosCat((p) => new Set(p).add(`${en.slot.kind}|${it.key}`)) },
                        }
                        // só a vizinhança da postagem da vez fica montada (vídeo, música e imagens não pesam fora dela)
                        if (Math.abs(i - ativoIdx) > 2) return <div key={`fora-${i}`} aria-hidden style={{ height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always' }} />
                        return (
                            <CicloCard key={`${i}-${e.slot.key}-${visivel.item?.key || 'vazia'}`} entry={visivel}
                                contagem={visivel.item?.id ? contagens[visivel.item.id] : undefined} acoes={acoes} logado={!!userId} ativo={i === ativoIdx}
                                vistas={visivel.item?.id ? visitas[visivel.item.id] : undefined}
                                comentandoAqui={!!comentando && comentando.id === visivel.item?.id} visto={estado.current.ignoraTudo && vistosCat.has(`${visivel.slot.kind}|${visivel.item?.key}`)} />
                        )
                    })}
                </div>
                </div>
                {comentando && (
                    <ComentariosCiclo alvo={comentando} me={userId || null} altura={tetoPainel} onAltura={setAlturaPainel} onClose={() => setComentando(null)}
                        onCounted={(d) => contarComentario(comentando, d)} />
                )}
                {conversando && (
                    <ConversarPessoa item={conversando} me={userId || null} altura={painelH} onClose={() => setConversando(null)} />
                )}
                {vendo && <VistosFolha uid={userId || null} altura={painelH} onClose={() => setVendo(false)} onAbrir={(href) => { setVendo(false); router.push(href) }} />}
            </div>

            {editarFlash && (
                <CameraFlashV4 me={userId as string} editar={editarFlash} onClose={() => setEditarFlash(null)} onPosted={() => { setEditarFlash(null); window.location.reload() }} />
            )}
            {/* o "+" abre a câmera: foto, vídeo, galeria, figurinhas e local, tudo na mesma tela */}
            {criando && userId && (
                <CameraFlashV4 me={userId} onClose={() => setCriando(false)} onPosted={(id) => { window.location.assign(`/flash?de=${id}`) }} />
            )}
        </FrameV4>
    )
}
