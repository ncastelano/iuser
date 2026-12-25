'use client'
// Flash ligado ao ciclo do banco (rota /homepage/flashdemo). As posições, a ordem e as regras de não repetir vêm de
// get_flash_cycle_config (ver docs/estudos/2026-12-23-flash-ciclo-regras.md). Cada posição busca os próprios itens
// (get_flash_cycle_items; "mais perto" usa fetchNearest). Cada card tem curtir/comentar/enviar (ou seguir, no caso de pessoa).
import { registrarVisita, comOrigem } from '@/lib/itemVisit'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Heart, History, MapPin, MessageCircle, Plus, Send } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { toast } from '@/lib/toast'
import { handleShareLink } from '@/lib/share'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import ReportButton from '@/components/moderation/ReportButton'
import { addComment, fetchComments, setFollowing, setLiked, shortCount, timeAgo, type FlashItem } from '@/modules/flash'
import {
    escolherProximo, fetchCycleConfig, fetchOrigem, fetchSlotItems, posicoesParaBuscar,
    type CycleEntry, type CycleItem, type CycleSettings, type CycleSlot, type Escolha,
} from '@/modules/flashCycle'
import { anotarVisto, lerVistos, type VistoFlash } from '@/v4/flashHistorico'
import CameraFlashV4 from '@/v4/telas/CameraFlashV4'

const ORANGE = '#f97316'

type Contagem = { likes: number; comments: number; liked: boolean }
type Modo = 'produto' | 'pessoa' | 'loja' | 'flash'
type Acoes = {
    onCurtir: (a: FlashItem) => void; onSeguir: (a: FlashItem) => void; onComentar: (a: FlashItem) => void
    onEnviar: (a: FlashItem, href?: string) => void; onAbrir: () => void
    onPerfil: (slug: string) => void; onConversar: () => void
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
                    <Acao label="Conversar" onClick={acoes.onConversar} texto="Conversar" icon={<Send size={19} color="#fff" />} />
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

/** Cada tipo de posição tem o seu desenho: promoção destaca a foto da loja, chegou agora mostra a pessoa, flash mostra a foto ou o texto. */
type Layout = 'promo' | 'produto' | 'chegou' | 'flash' | 'padrao'
function layoutDo(kind: string): Layout {
    if (kind === 'promotion') return 'promo'
    if (kind === 'joined') return 'chegou'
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
function CicloCard({ entry, contagem, acoes, logado }: { entry: CycleEntry; contagem?: Contagem; acoes: Acoes; logado: boolean }) {
    const { slot, item } = entry
    const modo = modoDo(slot)
    const layout = layoutDo(slot.kind)
    const alvo = useMemo(() => (item ? alvoDo(item, modo, contagem) : null), [item, modo, contagem])
    const [capa, setCapa] = useState<string | null>(null)
    if (!item || !alvo) {
        return (
            <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ fontSize: 15, opacity: 0.7 }}>{slot.title}: nada por aqui agora</p>
            </section>
        )
    }
    const preco = item.price !== null && item.price !== undefined && Number(item.price) > 0 ? `R$ ${Number(item.price).toFixed(2).replace('.', ',')}` : null
    const dist = item.distanceKm !== null ? (item.distanceKm < 1 ? `${Math.round(item.distanceKm * 1000)} m` : `${item.distanceKm.toFixed(1).replace('.', ',')} km`) : null
    const etiqueta = (
        <span style={{ position: 'absolute', top: 60, left: 16, maxWidth: '70%', height: 28, padding: '0 12px', borderRadius: 999, background: ORANGE, display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 900, textTransform: 'uppercase', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', zIndex: 2 }}>{slot.title}</span>
    )

    // o card de cada tipo recebe o link do próprio conteúdo no "Enviar"
    const acoesC: Acoes = { ...acoes, onEnviar: (a) => acoes.onEnviar(a, item.href) }
    const trilho = (denunciaOn: boolean) => <TrilhoAcoes alvo={alvo} modo={modo} acoes={acoesC} denuncia={denunciaOn} />
    const imagemDeFundo = item.imageUrl || capa
    const fundo = imagemDeFundo
        ? <img src={imagemDeFundo} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        : (item.store?.logoUrl ? <img src={item.store.logoUrl} alt="" style={{ position: 'absolute', inset: '-10%', width: '120%', height: '120%', objectFit: 'cover', filter: 'blur(22px) brightness(0.55)' }} /> : null)

    if (layout === 'promo' && item.store) {
        // a promoção: a foto do produto em destaque; a loja e a vitrine aparecem pequenas embaixo
        return (
            <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: '#0b0d10', color: '#fff' }}>
                {fundo}
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(255,255,255,0.96) 14%, rgba(255,255,255,0.05) 62%)' }} />
                {trilho(false)}
                {etiqueta}
                <div style={{ position: 'absolute', left: 18, right: 80, bottom: 118, zIndex: 1, color: '#111' }}>
                    <p style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.05, textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>{item.title}</p>
                    {preco && <p style={{ marginTop: 6, display: 'inline-block', fontSize: 24, fontWeight: 900, color: '#fff', background: ORANGE, borderRadius: 10, padding: '2px 10px' }}>{preco}</p>}
                    {item.text && <p style={{ marginTop: 6, fontSize: 13, opacity: 0.85, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.text}</p>}
                    <button type="button" onClick={() => acoes.onPerfil(item.store!.slug)} aria-label="Ver a loja"
                        style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, color: '#111', cursor: 'pointer' }}>
                        <span style={{ width: 26, height: 26, borderRadius: 8, overflow: 'hidden', background: '#fff', flexShrink: 0 }}>
                            {item.store.logoUrl && <img src={item.store.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.9 }}>{item.store.name}</span>
                    </button>
                    <VitrineLoja storeId={item.store.id} storeSlug={item.store.slug} exceto={item.id} pequena onCapa={setCapa} />
                    <div style={{ marginTop: 8, display: 'flex', gap: 10, fontSize: 12, fontWeight: 700, opacity: 0.9 }}>
                        {dist && <span><MapPin size={12} style={{ verticalAlign: '-2px' }} /> {dist}</span>}
                        {item.at && <span>{timeAgo(item.at)}</span>}
                    </div>
                    <button type="button" onClick={acoes.onAbrir} style={{ marginTop: 10, height: 42, padding: '0 22px', borderRadius: 14, border: 'none', cursor: 'pointer', background: ORANGE, color: '#fff', fontWeight: 900 }}>Ver oferta</button>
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
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(255,255,255,0.96) 14%, rgba(255,255,255,0.05) 60%)' }} />
                {trilho(logado)}
                {etiqueta}
                {!imagemDeFundo && item.store?.logoUrl && (
                    // sem foto do produto: a logo da loja vira o destaque no centro do card
                    <div style={{ position: 'absolute', left: 0, right: 0, top: '26%', display: 'flex', justifyContent: 'center' }}>
                        <img src={item.store.logoUrl} alt="" style={{ width: 170, height: 170, borderRadius: 36, objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 14px 40px rgba(0,0,0,0.5)' }} />
                    </div>
                )}
                <div style={{ position: 'absolute', left: 18, right: 80, bottom: 150, color: '#111' }}>
                    <p style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.12, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>{item.title}</p>
                    {preco && <p style={{ marginTop: 4, fontSize: 20, fontWeight: 900, color: ORANGE }}>{preco}</p>}
                    {item.text && <p style={{ marginTop: 6, fontSize: 13, opacity: 0.88, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.text}</p>}
                    <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700 }}>
                        {item.store && <button type="button" onClick={() => acoes.onPerfil(item.store!.slug)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: 0, color: '#111', cursor: 'pointer' }}>
                            {item.store.logoUrl && <img src={item.store.logoUrl} alt="" style={{ width: 20, height: 20, borderRadius: 6, objectFit: 'cover' }} />}
                            <span>{item.store.name}</span>
                        </button>}
                        {!item.store && item.who.slug && <button type="button" onClick={() => acoes.onPerfil(item.who.slug!)} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: 0, color: '#111', cursor: 'pointer' }}>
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

    if (layout === 'chegou') {
        return (
            <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: 'radial-gradient(circle at 50% 35%, #7c2d12 0%, #0b0d10 70%)', color: '#fff' }}>
                {trilho(false)}
                {etiqueta}
                <div style={{ position: 'absolute', left: 24, right: 80, top: '50%', transform: 'translateY(-55%)', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <button type="button" onClick={() => { if (item.who.slug) acoes.onPerfil(item.who.slug) }} aria-label="Abrir o perfil"
                        style={{ width: 132, height: 132, borderRadius: '50%', border: '4px solid #fff', padding: 0, overflow: 'hidden', background: ORANGE, cursor: 'pointer', boxShadow: '0 12px 36px rgba(0,0,0,0.5)' }}>
                        {item.who.avatarUrl ? <img src={item.who.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 48, fontWeight: 900 }}>{item.who.name.charAt(0)}</span>}
                    </button>
                    <p style={{ marginTop: 18, fontSize: 28, fontWeight: 900, lineHeight: 1.1 }}>{item.who.name}</p>
                    <p style={{ marginTop: 6, fontSize: 15, opacity: 0.9 }}>acabou de entrar no iUser</p>
                    <p style={{ marginTop: 4, fontSize: 12, opacity: 0.7 }}>{item.at ? timeAgo(item.at) : ''}</p>
                    <button type="button" onClick={acoes.onAbrir} style={{ marginTop: 22, height: 44, padding: '0 22px', borderRadius: 14, border: 'none', cursor: 'pointer', background: '#fff', color: '#111827', fontWeight: 900 }}>Ver perfil</button>
                </div>
            </section>
        )
    }

    // flash (com foto, a foto é o fundo) e os demais tipos: o desenho de sempre
    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: 'linear-gradient(160deg, #3f2a1e, #0b0d10)', color: '#fff' }}>
            {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(255,255,255,0.96) 8%, rgba(255,255,255,0.05) 62%)' }} />
            {trilho(logado)}
            {etiqueta}
            <div style={{ position: 'absolute', left: 18, right: 80, bottom: 150, color: '#111' }}>
                {layout === 'flash' && !item.imageUrl ? (
                    <p style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.18, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>{item.text || item.title}</p>
                ) : (
                    <p style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.12, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>{item.title}</p>
                )}
                <p style={{ marginTop: 6, fontSize: 13, opacity: 0.85 }}>{slot.reason}</p>
                {item.text && layout !== 'flash' && modo !== 'pessoa' && <p style={{ marginTop: 6, fontSize: 14, opacity: 0.92, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.text}</p>}
                <div style={{ marginTop: 10, display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, fontWeight: 700 }}>
                    {preco && <span>{preco}</span>}
                    {dist && <span><MapPin size={12} style={{ verticalAlign: '-2px' }} /> {dist}</span>}
                    {item.at && <span style={{ opacity: 0.8 }}>{timeAgo(item.at)}</span>}
                </div>
                <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button type="button" onClick={() => { const slug = item.store?.slug || item.who.slug; if (slug) acoes.onPerfil(slug) }} aria-label="Abrir o perfil"
                        style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, color: '#fff', cursor: 'pointer' }}>
                        {item.who.avatarUrl && <img src={item.who.avatarUrl} alt="" style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }} />}
                        <span style={{ fontSize: 13, fontWeight: 800 }}>{item.store ? item.store.name : item.who.name}</span>
                    </button>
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

const botaoTopo: React.CSSProperties = {
    width: 38, height: 38, borderRadius: '50%', border: 'none', cursor: 'pointer',
    background: 'rgba(0,0,0,0.42)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
    backdropFilter: 'blur(6px)',
}

/** Conversar com a pessoa: escolhe antes entre o recado público (o que falam de mim) e a conversa privada. */
function ConversarPessoa({ item, me, onClose }: { item: CycleItem; me: string | null; onClose: () => void }) {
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
        <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}>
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

function VistosFolha({ uid, onClose, onAbrir }: { uid: string | null; onClose: () => void; onAbrir: (href: string) => void }) {
    const [lista] = useState<VistoFlash[]>(() => lerVistos(uid))
    return (
        <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxHeight: '72vh', background: '#fff', color: '#111827', borderRadius: '20px 20px 0 0', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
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
                            <span style={{ display: 'block', fontSize: 12, opacity: 0.65 }}>{v.who} · {timeAgo(new Date(v.at).toISOString())}</span>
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
    cursor: number
    ultimo: CycleSlot | null
    lojaAnterior: string | null
    recentes: CycleEntry[]
    origem: { lat: number; lng: number } | null
    ocupado: boolean
    fim: boolean
}

/** Escolhe a próxima posição; busca os itens das posições vazias quando preciso. */
async function procurar(e: Estado, userId: string | null): Promise<Escolha> {
    const decide = (ignorarJanelas = false) => escolherProximo({
        slots: e.slots, buffers: e.buffers, feitas: e.feitas, cursor: e.cursor, ultimo: e.ultimo,
        recentes: e.recentes, settings: e.settings!, mostrados: e.mostrados, ignorarJanelas,
    })
    let escolha = decide()
    for (let tent = 0; !escolha && tent < 3; tent++) {
        const faltam = posicoesParaBuscar(e.slots, e.buffers, e.feitas)
        if (!faltam.length) break
        // TODO o que já foi mostrado nesta volta vai ao banco (antes só os últimos 400: o banco devolvia coisa antiga de novo)
        const mostrados = Array.from(e.mostrados).slice(-5000)
        await Promise.all(faltam.map(async (s) => {
            const r = await fetchSlotItems(s, mostrados, e.lojaAnterior, e.origem, userId)
            if (!r.length) e.feitas.add(s.key)
            e.buffers[s.key] = r
        }))
        escolha = decide()
    }
    // nada que passe nas janelas: ainda há coisa NÃO vista? então mostra a próxima (a mesma pessoa pode voltar, o item não)
    // só quando não sobra nada não visto é que o ciclo recomeça (zerarVolta, em maisUm)
    if (!escolha) escolha = decide(true)
    return escolha
}

/** Nova volta do ciclo: os itens podem voltar a aparecer, mas o que acabou de passar continua fora (recentes). */
function zerarVolta(e: Estado) {
    e.feitas = new Set()
    e.buffers = {}
    e.mostrados = new Set()
}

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
    const { userId } = useProfile()
    const [entries, setEntries] = useState<CycleEntry[]>([])
    const [pronto, setPronto] = useState(false)
    const [fimDoCiclo, setFimDoCiclo] = useState(false)
    const [contagens, setContagens] = useState<Record<string, Contagem>>({})
    const [comentando, setComentando] = useState<FlashItem | null>(null)
    const [conversando, setConversando] = useState<CycleItem | null>(null)
    const [vendo, setVendo] = useState(false)
    // postar um flash: abre a câmera aqui mesmo (?novo=1 também abre direto)
    const [criando, setCriando] = useState(false)
    useEffect(() => { if (new URLSearchParams(window.location.search).get('novo') === '1') setCriando(true) }, [])
    const entradas = useRef<CycleEntry[]>([])
    entradas.current = entries
    const ultimoVisto = useRef<string | null>(null)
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
                let escolha = await procurar(e, userId || null)
                if (!escolha) {
                    // a volta acabou: começa outra volta do ciclo, sem parar (infinito enquanto houver conteúdo)
                    zerarVolta(e)
                    escolha = await procurar(e, userId || null)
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
        const item = entradas.current[idx]?.item
        if (!item || item.key === ultimoVisto.current) return
        ultimoVisto.current = item.key
        anotarVisto(userId || null, { key: item.key, title: item.title, href: item.href, who: item.store?.name || item.who.name || '' })
        // o que apareceu na tela conta como visita (origem: flash)
        const alvo = tipoDoCartao(item)
        if (alvo) void registrarVisita(alvo.tipo, alvo.id, 'view', 'flash')
    }

    const aoRolar = () => {
        const el = scroller.current
        if (!el) return
        marcarVisto()
        if (el.scrollTop + el.clientHeight > el.scrollHeight - el.clientHeight * 3) void maisUm(6)
    }

    // o primeiro card já conta como visto quando o feed chega
    useEffect(() => { if (entries.length) marcarVisto() }, [entries.length]) // eslint-disable-line react-hooks/exhaustive-deps

    const abrirPerfil = (slug: string) => router.push(`/${slug}?src=flash`)

    const alturaArea = 'calc(100dvh - 118px - env(safe-area-inset-bottom) - var(--staging-banner-h, 0px))'

    return (
        <FrameV4>
            <div style={{ position: 'relative', margin: '-16px -16px 0', height: alturaArea, background: '#000', overflow: 'hidden', borderRadius: 4 }}>
                <div style={{ position: 'absolute', zIndex: 20, top: 10, left: 14, right: 110, pointerEvents: 'none' }}>
                    <span style={{ color: '#fff', fontSize: 16, fontWeight: 900, textShadow: '0 1px 8px rgba(0,0,0,0.5)' }}>Agora no iUser</span>
                </div>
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
                <div ref={scroller} onScroll={aoRolar}
                    style={{ height: '100%', overflowY: 'auto', scrollSnapType: 'y mandatory', scrollbarWidth: 'none', overscrollBehavior: 'contain' }}>
                    {entries.map((e, i) => {
                        const acoes: Acoes = {
                            onCurtir: curtir, onSeguir: seguir, onComentar: comentar, onEnviar: enviar,
                            onAbrir: () => { if (e.item) router.push(comOrigem(e.item.href, 'flash')) },
                            onPerfil: abrirPerfil,
                            onConversar: () => { if (!userId) return entrar(); if (e.item) setConversando(e.item) },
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
            {conversando && (
                <ConversarPessoa item={conversando} me={userId || null} onClose={() => setConversando(null)} />
            )}
            {vendo && <VistosFolha uid={userId || null} onClose={() => setVendo(false)} onAbrir={(href) => { setVendo(false); router.push(href) }} />}
            {/* o "+" abre a câmera: foto, vídeo, galeria, figurinhas e local, tudo na mesma tela */}
            {criando && userId && (
                <CameraFlashV4 me={userId} onClose={() => setCriando(false)} onPosted={(id) => { window.location.assign('/flash') }} />
            )}
        </FrameV4>
    )
}
