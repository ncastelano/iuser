// Tela/peça da v4 (FlashScreen). Antes morava em src/versions/v3/screens/FlashScreen.tsx; o arquivo antigo agora só reexporta.
// src/versions/v3/screens/FlashScreen.tsx
//
// FLASH (3.0): o feed de PESSOAS no estilo reels/tiktok, com cara de twitter/instagram/facebook juntos. Cada item ocupa a tela toda (rolagem que "encaixa"):
// flash com foto ou vídeo (a mídia é o fundo), flash só de texto (fundo em cor, letra grande, como um tweet/story) e as PUBLICAÇÕES das pessoas.
// À direita: curtir, comentar, compartilhar, Enviar (mandar numa conversa) e apagar, se for seu; embaixo: quem postou (com Seguir), o que dá para fazer
// com ele (Contratar, Ver loja, Chamar; a distância no Perto de mim) e o texto. FILTROS no alto (29/11/2026): cada parte do Social é um filtro
// (get_flash_filtered, ?filtro=perto|servicos|lojas...), botão de postar e aviso de "novos flashes" ao vivo.
// PILHA DE CARDS: o flash seguinte sobe de baixo para cima POR CIMA do atual, que recua, encolhe, escurece e deixa uma bordinha à mostra no topo (como a pilha de "Sugestões" do Mercado Pago).
// Os cards vivem em um palco fixo e são posicionados pela rolagem (StackedFeed); a rolagem que encaixa fica em espaçadores invisíveis. Regras e acesso ao banco: `modules/flash` (quem pode o quê é do banco).
'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { TextoComLinks } from '@/components/flash/TextoComLinks'
import { r2Availability } from '@/lib/r2Upload'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { toast } from '@/lib/toast'
import ReportButton from '@/components/moderation/ReportButton'
import { ArrowLeft, ArrowUp, Car, Heart, ImagePlus, MapPin, MessageCircle, Plus, Send, Share2, Store as StoreIcon, Trash2, UserPlus, Wrench, X, Zap } from 'lucide-react'
import { loadMyLocation } from '@/lib/myLocation'
import { getCurrentPosition } from '@/lib/nativeGeolocation'
import { isGeoPermissionGranted } from '@/components/AceitarCorridas/LocationAskDialog'
import LocationPicker from '@/components/LocationPicker'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { handleShareLink } from '@/lib/share'
import { recordViews } from '@/lib/recordView'
import { usePlayerStore } from '@/store/usePlayerStore'
import { usePageLoadBar } from '@/hooks/usePageLoadBar'
import type { Sticker } from '@/modules/stickers/domain'
import { StickerCanvas, StickerTray } from '@/components/stickers/Stickers'
import CameraFlashV4 from '@/v4/telas/CameraFlashV4'
import {
    addComment, authorAvatarUrl, authorImage, countShare, deleteComment, deleteFlash, distanceText, fetchComments, fetchFiltered, filterFromParam, filterSlug, fitFontSize, FLASH_FILTERS, flashGradient, mediaSrc, PAGE_SIZE, postFlash,
    setFollowing, setLiked, shortCount, timeAgo, FLASH_COMMENT_MAX_CHARS, FLASH_MAX_CHARS, validateFlash, placeLabelOf, type FlashPlace,
    type FlashComment, type FlashFilter, type FlashItem,
} from '@/modules/flash'

import LogoLojaV4 from '@/v4/LogoLojaV4'
const ORANGE = '#f97316'

function Avatar({ item, size = 40 }: { item: Pick<FlashItem, 'authorAvatar' | 'authorName' | 'authorKind'>; size?: number }) {
    const url = authorImage(item)
    return (
        <span className="rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 font-black text-white" style={{ width: size, height: size, background: 'rgba(255,255,255,0.25)', fontSize: size * 0.4, boxShadow: '0 0 0 2px rgba(255,255,255,0.85)' }}>
            {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : item.authorKind === 'store' ? <LogoLojaV4 nome={item.authorName} className="w-full h-full" /> : (item.authorName || '?').charAt(0).toUpperCase()}
        </span>
    )
}

/** Vídeo que toca (mudo, em laço) só enquanto é o card da FRENTE da pilha (`active`); um toque pausa/continua */
function FlashVideo({ src, active }: { src: string; active: boolean }) {
    const ref = useRef<HTMLVideoElement>(null)
    const [paused, setPaused] = useState(false)
    useEffect(() => {
        const v = ref.current
        if (!v) return
        if (active) { v.play().catch(() => {}); setPaused(false) } else v.pause()
    }, [active])
    return (
        <>
            <video ref={ref} src={src} muted loop playsInline preload="metadata" className="absolute inset-0 w-full h-full object-cover"
                onClick={() => { const v = ref.current; if (!v) return; if (v.paused) { v.play().catch(() => {}); setPaused(false) } else { v.pause(); setPaused(true) } }} />
            {paused && <span className="absolute inset-0 flex items-center justify-center pointer-events-none"><span className="w-16 h-16 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.45)' }}><Zap size={28} color="#fff" /></span></span>}
        </>
    )
}

function FlashCard({ item, me, active, onLike, onFollow, onComments, onShare, onSend, onDelete }: {
    item: FlashItem; me: string | null; active: boolean
    onLike: (i: FlashItem) => void; onFollow: (i: FlashItem) => void; onComments: (i: FlashItem) => void; onShare: (i: FlashItem) => void; onSend: (i: FlashItem) => void; onDelete: (i: FlashItem) => void
}) {
    const router = useRouter()
    const [more, setMore] = useState(false)
    const src = mediaSrc(item)
    const [c1, c2] = useMemo(() => flashGradient(item.id), [item.id])
    const textOnly = !src
    const own = !!me && me === item.authorId
    const body = item.content || ''
    const long = body.length > 140
    const goAuthor = () => router.push(`/${item.authorSlug}`)
    const openPublication = () => item.link && router.push(`/${item.authorSlug}/${item.link}`)

    // visualização: conta quando o flash (ou a publicação) vira o cartão da frente
    useEffect(() => {
        if (active) void recordViews(item.kind === 'publication' ? 'publication' : 'flash', [item.id])
    }, [active, item.id, item.kind])

    return (
        <article data-flash-id={item.id} className={`relative w-full h-full overflow-hidden ${item.kind === 'publication' ? 'cursor-pointer' : ''}`} style={{ borderRadius: 'inherit', background: `linear-gradient(160deg, ${c1}, ${c2})` }}
            onClick={item.kind === 'publication' ? (e) => { if (active && !(e.target as HTMLElement).closest('button,a,input,video')) openPublication() } : undefined}>   {/* publicação: tocar no card abre a página dela (só o da frente; botões e vídeo seguem com a função deles) */}
            {src && item.mediaType === 'video' && <FlashVideo src={src} active={active} />}
            {src && item.mediaType !== 'video' && <img src={src} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}

            {/* Só texto: letra grande no meio, como um tweet/story */}
            {textOnly && (
                <div className="absolute inset-0 flex items-center justify-center pl-8 pr-20 pb-24 pt-16">
                    {item.kind === 'publication' && item.title && item.title !== body && <p className="absolute top-20 left-8 right-20 text-xs font-black uppercase tracking-widest text-white/80">Publicação</p>}
                    <p className="text-white font-black leading-tight text-center break-words" style={{ fontSize: fitFontSize(item.kind === 'publication' ? (item.title || body) : body), textShadow: '0 2px 14px rgba(0,0,0,0.25)' }}>
                        {item.kind === 'publication' ? (item.title || body) : body}
                    </p>
                </div>
            )}

            {/* Escurece o card quando ele recua na pilha (--dim vem do palco) */}
            <div className="absolute inset-0 bg-black pointer-events-none z-20" style={{ opacity: 'var(--dim, 0)' }} />

            {/* Degradê para as letras ficarem legíveis sobre foto/vídeo */}
            <div className="absolute inset-x-0 bottom-0 h-[55%] pointer-events-none" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.78), rgba(0,0,0,0))' }} />
            <div className="absolute inset-x-0 top-0 h-24 pointer-events-none" style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.35), rgba(0,0,0,0))' }} />

            {/* Trilho de ações (direita) */}
            <div className="absolute right-3 bottom-24 flex flex-col items-center gap-4 z-10">
                <button onClick={() => onLike(item)} aria-label={item.liked ? 'Descurtir' : 'Curtir'} className="flex flex-col items-center gap-0.5 text-white transition active:scale-90">
                    <span className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.35)' }}><Heart size={22} fill={item.liked ? '#ef4444' : 'none'} color={item.liked ? '#ef4444' : '#fff'} /></span>
                    <span className="text-[11px] font-black">{shortCount(item.likeCount)}</span>
                </button>
                <button onClick={() => onComments(item)} aria-label="Comentários" className="flex flex-col items-center gap-0.5 text-white transition active:scale-90">
                    <span className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.35)' }}><MessageCircle size={22} /></span>
                    <span className="text-[11px] font-black">{shortCount(item.commentCount)}</span>
                </button>
                <button onClick={() => onShare(item)} aria-label="Compartilhar" className="flex flex-col items-center gap-0.5 text-white transition active:scale-90">
                    <span className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.35)' }}><Share2 size={21} /></span>
                    <span className="text-[11px] font-black">{item.shareCount > 0 ? shortCount(item.shareCount) : ''}</span>
                </button>
                <button onClick={() => onSend(item)} aria-label="Mandar numa conversa" className="flex flex-col items-center gap-0.5 text-white transition active:scale-90">
                    <span className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.35)' }}><Send size={19} /></span>
                    <span className="text-[10px] font-black">Enviar</span>
                </button>
                {!own && (
                    <span className="flex flex-col items-center" title="Denunciar">
                        <span className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.35)' }}><ReportButton type={item.kind === 'publication' ? 'publication' : 'flash'} id={item.id} authorId={item.authorId} size={18} style={{ color: '#fff' }} /></span>
                    </span>
                )}
                {own && item.kind === 'flash' && (
                    <button onClick={() => onDelete(item)} aria-label="Apagar" className="flex flex-col items-center text-white transition active:scale-90">
                        <span className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.35)' }}><Trash2 size={19} /></span>
                    </button>
                )}
            </div>

            {/* Quem postou + texto (embaixo) */}
            <div className="absolute left-4 right-20 bottom-5 z-10 text-white">
                <div className="flex items-center gap-2.5">
                    <button onClick={goAuthor} aria-label={`Abrir o perfil de ${item.authorName}`}><Avatar item={item} /></button>
                    <button onClick={goAuthor} className="min-w-0 text-left">
                        <span className="block text-sm font-black leading-tight truncate">{item.authorName}</span>
                        <span className="block text-[11px] opacity-85 truncate">@{item.authorSlug} · {timeAgo(item.createdAt)}</span>
                        {item.placeLabel && <span className="flex items-center gap-1 text-[11px] font-bold opacity-90 truncate"><MapPin size={11} className="flex-shrink-0" />{item.placeLabel}</span>}
                    </button>
                    {!own && !item.following && item.authorKind === 'profile' && (
                        <button onClick={() => onFollow(item)} className="ml-1 h-7 px-3 rounded-full text-[11px] font-black flex items-center gap-1 transition active:scale-95" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}><UserPlus size={12} /> Seguir</button>
                    )}
                </div>
                {/* o que dá para fazer com quem postou: a distância (Perto de mim), Contratar, Ver loja e Chamar */}
                {(() => {
                    const dist = distanceText(item.distanceKm)
                    const chip = 'h-7 px-2.5 rounded-full text-[11px] font-black flex items-center gap-1 flex-shrink-0 transition active:scale-95'
                    const actions = [
                        item.hasServices && !own ? <button key="s" onClick={() => router.push(`/${item.authorSlug}`)} className={chip} style={{ background: '#0d9488', color: '#fff' }}><Wrench size={12} /> Contratar</button> : null,
                        item.storeSlug ? <button key="l" onClick={() => router.push(`/${item.storeSlug}`)} className={chip} style={{ background: 'rgba(255,255,255,0.92)', color: '#111827' }}><StoreIcon size={12} /> {item.authorKind === 'store' ? 'Ver loja' : (item.storeName ? `Loja: ${item.storeName}` : 'Ver loja')}</button> : null,
                        item.hasVehicle && !own ? <button key="c" onClick={() => router.push(`/chamar/${encodeURIComponent(item.authorSlug)}`)} className={chip} style={{ background: '#16a34a', color: '#fff' }}><Car size={12} /> Chamar</button> : null,
                    ].filter(Boolean)
                    if (!dist && actions.length === 0) return null
                    return (
                        <div className="mt-2 flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                            {dist && <span className={chip} style={{ background: 'rgba(0,0,0,0.45)', color: '#fff' }}><MapPin size={12} /> {dist}</span>}
                            <span className="contents max-w-[70%]">{actions}</span>
                        </div>
                    )
                })()}
                {!textOnly && (item.title || body) && (
                    <div className="mt-2.5">
                        {item.kind === 'publication' && item.title && <p className="text-[13px] font-black leading-snug">{item.title}</p>}
                        {body && body !== item.title && (
                            <p className={`text-[13px] leading-snug ${more ? '' : 'line-clamp-3'}`} style={{ textShadow: '0 1px 6px rgba(0,0,0,0.5)' }}>
                                <TextoComLinks texto={body} denunciar={{ tipo: 'flash', id: item.id }} />
                                {long && <button onClick={() => setMore((v) => !v)} className="ml-1 font-black opacity-90">{more ? 'menos' : 'mais'}</button>}
                            </p>
                        )}
                    </div>
                )}
                {item.kind === 'publication' && (
                    <button onClick={openPublication} className="mt-2.5 h-8 px-4 rounded-full text-[11px] font-black transition active:scale-95" style={{ background: 'rgba(255,255,255,0.22)', border: '1px solid rgba(255,255,255,0.45)' }}>Abrir publicação</button>
                )}
            </div>
        </article>
    )
}

/** Comentários de um flash, numa folha que sobe de baixo */
export function CommentsSheet({ item, me, onClose, onCounted }: { item: FlashItem; me: string | null; onClose: () => void; onCounted: (delta: number) => void }) {
    const { colors } = useTheme()
    const router = useRouter()
    const [list, setList] = useState<FlashComment[] | null>(null)
    const [text, setText] = useState('')
    const [sending, setSending] = useState(false)
    const load = useCallback(() => { fetchComments(item.id).then(setList, () => setList([])) }, [item.id])
    useEffect(() => { load() }, [load])
    useEffect(() => {
        const ch = supabase.channel(`flash-comments-${item.id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'flash_comments', filter: `flash_id=eq.${item.id}` }, () => load()).subscribe()
        return () => { supabase.removeChannel(ch) }
    }, [item.id, load])

    const send = async () => {
        if (!me) { router.push('/login?redirect=/flash'); return }
        if (!text.trim() || sending) return
        setSending(true)
        try { await addComment(item.id, me, text); setText(''); onCounted(1); load() } catch (e: any) { toast.error(e.message || 'Não foi possível comentar.') } finally { setSending(false) }
    }
    const remove = async (c: FlashComment) => { try { await deleteComment(c.id); onCounted(-1); load() } catch { toast.error('Não foi possível apagar.') } }

    // Portal no body: a folha precisa ficar ACIMA da ilha e da barra de baixo (a página da casca é uma camada abaixo delas)
    return createPortal(
        <div className="fixed inset-0 z-[80] flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onClose}>
            <div className="w-full max-w-md flex flex-col rounded-t-3xl overflow-hidden" style={{ background: colors.background, height: '68dvh', border: `1px solid ${colors.border}` }} onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between px-4 h-14 flex-shrink-0" style={{ borderBottom: `1px solid ${colors.border}` }}>
                    <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Comentários {item.commentCount > 0 ? `(${shortCount(item.commentCount)})` : ''}</p>
                    <button onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: `${colors.border}50`, color: colors.textPrimary }}><X size={18} /></button>
                </div>
                <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
                    {list === null ? [0, 1, 2].map((i) => <span key={i} className="block h-12 rounded-2xl animate-pulse" style={{ background: `${colors.border}40` }} />)
                        : list.length === 0 ? <p className="text-sm text-center py-8" style={{ color: colors.textSecondary }}>Ninguém comentou ainda. Seja a primeira pessoa!</p>
                        : list.map((c) => (
                            <div key={c.id} className="flex gap-2.5">
                                <button onClick={() => router.push(`/${c.authorSlug}`)} className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center text-xs font-black flex-shrink-0" style={{ background: `${colors.border}60`, color: colors.textPrimary }}>
                                    {authorAvatarUrl(c.authorAvatar) ? <img src={authorAvatarUrl(c.authorAvatar)!} alt="" className="w-full h-full object-cover" /> : c.authorName.charAt(0).toUpperCase()}
                                </button>
                                <div className="min-w-0 flex-1">
                                    <p className="text-[12px]" style={{ color: colors.textSecondary }}><b style={{ color: colors.textPrimary }}>{c.authorName}</b> · {timeAgo(c.createdAt)}</p>
                                    <p className="text-[13px] leading-snug break-words" style={{ color: colors.textPrimary }}><TextoComLinks texto={c.content} denunciar={{ tipo: 'flash_comment', id: c.id }} /></p>
                                </div>
                                {(me === c.authorId || me === item.authorId) && <button onClick={() => remove(c)} aria-label="Apagar comentário" className="self-start p-1" style={{ color: colors.textSecondary }}><Trash2 size={14} /></button>}
                                <ReportButton type="flash_comment" id={c.id} authorId={c.authorId} size={13} className="self-start p-1" />
                            </div>
                        ))}
                </div>
                <div className="flex items-center gap-2 px-3 pt-3 flex-shrink-0" style={{ borderTop: `1px solid ${colors.border}`, paddingBottom: 'calc(12px + var(--staging-banner-h, 0px) + env(safe-area-inset-bottom))' }}>
                    <input value={text} onChange={(e) => setText(e.target.value.slice(0, FLASH_COMMENT_MAX_CHARS))} onKeyDown={(e) => { if (e.key === 'Enter') send() }} placeholder={me ? 'Escreva um comentário...' : 'Entre para comentar'} className="flex-1 h-11 rounded-full px-4 text-sm focus:outline-none" style={{ background: `${colors.border}40`, color: colors.textPrimary }} />
                    <button onClick={send} disabled={sending || !text.trim()} aria-label="Enviar" className="w-11 h-11 rounded-full flex items-center justify-center text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}><Send size={18} /></button>
                </div>
            </div>
        </div>,
        document.body,
    )
}

/** Postar um flash: texto e/ou foto ou vídeo e, se a pessoa quiser, o LOCAL (o flash aparece no Radar; o banco guarda só a posição aproximada e rua + bairro) */
export function ComposeSheet({ me, onClose, onPosted }: { me: string; onClose: () => void; onPosted: (id: string) => void }) {
    const { colors } = useTheme()
    const [text, setText] = useState('')
    const [file, setFile] = useState<File | null>(null)
    const [preview, setPreview] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [progress, setProgress] = useState<number | null>(null)
    const [etapa, setEtapa] = useState<string | null>(null)
    const [place, setPlace] = useState<FlashPlace | null>(null)
    const [pickingPlace, setPickingPlace] = useState(false)
    const [videoMax, setVideoMax] = useState<number | undefined>(undefined)   // limite do vídeo quando o envio pesado (R2) está ligado
    useEffect(() => { let on = true; r2Availability('media_r2').then((a) => { if (on && a.available) setVideoMax(a.maxBytes) }); return () => { on = false } }, [])
    const [stickers, setStickers] = useState<Sticker[]>([])
    const problem = validateFlash({ content: text, file, videoMaxBytes: videoMax })
    const pick = (f: File | null) => {
        if (preview) URL.revokeObjectURL(preview)
        setFile(f); setPreview(f ? URL.createObjectURL(f) : null)
    }
    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
    const post = async () => {
        if (problem || busy) { if (problem) toast.error(problem); return }
        setBusy(true)
        setEtapa(file ? 'Enviando a foto' : 'Preparando o flash')
        try {
            const id = await postFlash(me, text, file, { onProgress: (p) => { setProgress(p); setEtapa(`Enviando a foto · ${p}%`) }, onStage: setEtapa, place, stickers })
            setEtapa('No ar! Abrindo o seu flash')
            toast.success('Flash no ar!')
            onPosted(id)
        } catch (e: any) {
            setEtapa(null)
            toast.error(e.message || 'Não foi possível postar.')
        } finally { setBusy(false); setProgress(null) }
    }
    return createPortal(
        <div className="fixed left-0 right-0 bottom-0 z-[80] flex items-end justify-center" style={{ top: 'calc(var(--shell-top, 74px) + 60px)', background: 'rgba(0,0,0,0.5)' }} onClick={onClose}>
            <div className="w-full max-w-md rounded-t-3xl px-4 pt-4 flex flex-col gap-3" style={{ background: colors.background, border: `1px solid ${colors.border}`, paddingBottom: 'calc(12px + var(--staging-banner-h, 0px) + env(safe-area-inset-bottom))' }} onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between">
                    <p className="text-base font-black flex items-center gap-2" style={{ color: colors.textPrimary }}><Zap size={18} style={{ color: ORANGE }} /> Novo flash</p>
                    <button onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: `${colors.border}50`, color: colors.textPrimary }}><X size={18} /></button>
                </div>
                <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, FLASH_MAX_CHARS))} rows={4} placeholder="O que está acontecendo?" className="w-full rounded-2xl p-3 text-[15px] resize-none focus:outline-none" style={{ background: `${colors.border}40`, color: colors.textPrimary }} />
                <div className="relative rounded-2xl overflow-hidden" style={{ height: 180, background: preview ? '#000' : `${colors.border}40` }}>
                    {preview && (file?.type.startsWith('video') ? <video src={preview} muted playsInline className="absolute inset-0 w-full h-full object-contain" /> : <img src={preview} alt="" className="absolute inset-0 w-full h-full object-cover" />)}
                    {!preview && <span className="absolute inset-0 flex items-center justify-center text-[12px] font-black pointer-events-none" style={{ color: colors.textSecondary }}>Figurinhas aparecem aqui</span>}
                    <StickerCanvas stickers={stickers} onChange={setStickers} className="absolute inset-0" />
                    {preview && <button onClick={() => pick(null)} aria-label="Tirar" className="absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center text-white" style={{ background: 'rgba(0,0,0,0.6)', zIndex: 4 }}><X size={16} /></button>}
                </div>
                <StickerTray stickers={stickers} onAdd={(s) => setStickers((cur) => [...cur, s])} disabled={busy} />
                {place ? (
                    <div className="flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: `${ORANGE}14`, border: `1px solid ${ORANGE}55` }}>
                        <MapPin size={16} className="flex-shrink-0" style={{ color: ORANGE }} />
                        <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-black truncate" style={{ color: colors.textPrimary }}>{placeLabelOf(place.label) || 'Local marcado'}</span>
                            <span className="block text-[11px]" style={{ color: colors.textSecondary }}>Aparece no Radar · posição aproximada, sem o número</span>
                        </span>
                        <button onClick={() => setPlace(null)} aria-label="Tirar o local" className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `${colors.border}50`, color: colors.textPrimary }}><X size={15} /></button>
                    </div>
                ) : null}
                <div className="flex items-center gap-2">
                    {!place && (
                        <button onClick={() => setPickingPlace(true)} aria-label="Adicionar o local" className="h-11 px-3.5 rounded-full flex items-center gap-1.5 text-[13px] font-black transition active:scale-95" style={{ background: `${colors.border}50`, color: colors.textPrimary }}>
                            <MapPin size={17} /> Local
                        </button>
                    )}
                    <label className="h-11 px-4 rounded-full flex items-center gap-2 text-[13px] font-black cursor-pointer transition active:scale-95" style={{ background: `${colors.border}50`, color: colors.textPrimary }}>
                        <ImagePlus size={17} /> Foto ou vídeo
                        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => { pick(e.target.files?.[0] || null); e.target.value = '' }} />
                    </label>
                    <span className="text-[11px] ml-auto" style={{ color: colors.textSecondary }}>{text.length}/{FLASH_MAX_CHARS}</span>
                    <button onClick={post} disabled={busy || !!problem} className="h-11 px-6 rounded-full text-[14px] font-black text-white disabled:opacity-50 transition active:scale-95" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>{busy ? (etapa || 'Postando…') : 'Postar'}</button>
                </div>
            </div>
            {pickingPlace && (
                <div onClick={(e) => e.stopPropagation()}>
                    <LocationPicker initialLocation={null} allowDriverSync={false}
                        onSave={(loc) => { setPlace({ lat: loc.lat, lng: loc.lng, label: loc.address }); setPickingPlace(false) }}
                        onClose={() => setPickingPlace(false)} />
                </div>
            )}
        </div>,
        document.body,
    )
}

/** A pilha: palco fixo + espaçadores que dão a rolagem. Cada card é posicionado pela rolagem: o de baixo sobe e cobre o da frente, que recua. */
const PEEK_TOP = 14          // faixa em cima: a borda do card de trás, que sobe e ENCOSTA no topo do palco; o 1º card já ocupa a faixa (nada atrás dele) + folga para a sombra deles (era 44; 29/11/2026: o dono pediu o topo mais colado; recuos 14/6 viraram 10/4)
const PEEK_BOTTOM = 1         // embaixo: 1 px até a barra (era 6)
const STACK_DEPTH = 3        // quantos cards de trás ainda aparecem na pilha
// A SOMBRA tem de caber inteira na margem, senão o palco e a rolagem a recortam (ficava uma quina dura nos lados e no topo). Sombra: sobe 4 px, desfoca 12 e encolhe 4
// (spread negativo). Com a faixa de 20: sobe 2 px, desfoca 8 e encolhe 3, então passa uns 7 px do topo e 5 dos lados; o card de trás fica a 6 px do topo do palco
// (20 menos 14 de recuo; o 3º, bem escurecido, chega a 2). Se mexer em um número, confira os outros.
const STACK_SIDE = 0         // sem margem nos lados: o card cola nas bordas da tela (era 12; decisão do dono, 29/11/2026)
// a sombra só desce (não sobe): em cima o card encosta no topo e uma sombra para cima seria cortada seco
const STACK_SHADOW = '0 2px 6px -3px rgba(0,0,0,0.35)'

function StackedFeed({ items, me, scrollerRef, onNearEnd, onLike, onFollow, onComments, onShare, onSend, onDelete }: {
    items: FlashItem[]; me: string | null; scrollerRef: React.RefObject<HTMLDivElement>; onNearEnd: () => void
    onLike: (i: FlashItem) => void; onFollow: (i: FlashItem) => void; onComments: (i: FlashItem) => void; onShare: (i: FlashItem) => void; onSend: (i: FlashItem) => void; onDelete: (i: FlashItem) => void
}) {
    const n = items.length
    const [H, setH] = useState(0)
    const [view, setView] = useState({ base: 0, active: 0 })
    const cardEls = useRef(new Map<number, HTMLDivElement>())
    const Hr = useRef(0)
    const raf = useRef(0)
    const reduce = useRef(false)
    const nRef = useRef(n); nRef.current = n
    const nearEnd = useRef(onNearEnd); nearEnd.current = onNearEnd

    const apply = useCallback(() => {
        const scrollEl = scrollerRef.current, h = Hr.current
        if (!scrollEl || !h) return
        const pos = scrollEl.scrollTop / h
        cardEls.current.forEach((el, i) => {
            const d = pos - i      // < 0: ainda subindo | 0..1: sendo coberto pelo próximo | > 1: mais fundo na pilha
            let ty = 0, scale = 1, dim = 0, visible = true
            if (d <= -1) { ty = h; visible = false }
            else if (d < 0) ty = -d * h
            else {
                const dd = Math.min(d, STACK_DEPTH)
                // ao recuar, o card SOBE até encostar no topo do palco (a faixa de cima); os mais de trás ficam atrás dele, menores.
                // O 1º card (i = 0) já começa no topo (não há nada atrás dele para mostrar na faixa): ele não sobe.
                if (!reduce.current) { ty = i === 0 ? 0 : -PEEK_TOP * Math.min(dd, 1); scale = 1 - 0.05 * dd }
                dim = Math.min(0.55, 0.22 * dd)
                if (d > STACK_DEPTH + 0.05) visible = false
            }
            el.style.transform = `translate3d(0, ${ty}px, 0) scale(${scale})`
            el.style.setProperty('--dim', String(dim))
            el.style.visibility = visible ? 'visible' : 'hidden'
        })
    }, [scrollerRef])

    // altura do palco = altura da área do feed (acompanha girar o aparelho e a barra de baixo); mantém o card que estava na frente
    useLayoutEffect(() => {
        const el = scrollerRef.current
        if (!el) return
        reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const measure = () => {
            const h = el.clientHeight
            if (!h || h === Hr.current) return
            const idx = Hr.current ? Math.round(el.scrollTop / Hr.current) : 0
            Hr.current = h; setH(h); el.scrollTop = idx * h
        }
        measure()
        const ro = new ResizeObserver(measure)
        ro.observe(el)
        return () => ro.disconnect()
    }, [scrollerRef])

    const onScroll = useCallback(() => {
        if (raf.current) return
        raf.current = requestAnimationFrame(() => {
            raf.current = 0
            apply()
            const el = scrollerRef.current, h = Hr.current
            if (!el || !h) return
            const pos = el.scrollTop / h
            const base = Math.floor(pos + 1e-6), active = Math.round(pos)
            setView((v) => (v.base === base && v.active === active ? v : { base, active }))
            if (active >= nRef.current - 3) nearEnd.current()
        })
    }, [apply, scrollerRef])
    useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current) }, [])

    // sempre que o que está montado muda, posiciona os cards na hora (antes de pintar)
    useLayoutEffect(() => { apply() })

    // o mini-player da barra lembra do flash que está na frente (foto, ou o rosto de quem postou) e leva de volta a ele; ao sair do feed fica à espera
    const front = items[view.active]
    useEffect(() => {
        if (!front || front.kind !== 'flash') return
        usePlayerStore.getState().reportMedia(
            { kind: 'flash', id: front.id, title: front.content?.trim() || `Flash de @${front.authorSlug}`, sub: `Flash · @${front.authorSlug}`, cover: (front.mediaType === 'image' ? mediaSrc(front) : null) || authorAvatarUrl(front.authorAvatar) || null, href: `/flash?de=${front.id}` },
            { pos: 0, dur: 0, playing: true },
        )
    }, [front?.id]) // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => usePlayerStore.getState().pauseMedia(), [])

    const lo = Math.max(0, view.base - STACK_DEPTH), hi = Math.min(n - 1, view.base + 2)
    return (
        <div ref={scrollerRef} onScroll={onScroll} className="h-full overflow-y-auto snap-y snap-mandatory" style={{ scrollbarWidth: 'none', overscrollBehavior: 'contain' }}>
            {H > 0 && (
                <div className="relative" style={{ height: n * H }}>
                    {/* espaçadores: só dão o tamanho da rolagem e os pontos onde ela encaixa */}
                    {items.map((it, i) => <div key={`s-${it.kind}-${it.id}`} aria-hidden className="absolute left-0 right-0 snap-start snap-always pointer-events-none" style={{ top: i * H, height: H }} />)}
                    <div className="sticky top-0 overflow-hidden" style={{ height: H, zIndex: 1 }}>
                        {items.slice(lo, hi + 1).map((it, k) => {
                            const i = lo + k
                            return (
                                <div key={`${it.kind}-${it.id}`} ref={(el) => { if (el) cardEls.current.set(i, el); else cardEls.current.delete(i) }}
                                    onClick={(e) => {   // tocar na bordinha de um card de trás volta até ele
                                        const el = scrollerRef.current
                                        if (el && Hr.current && el.scrollTop / Hr.current - i > 0.5) { e.stopPropagation(); el.scrollTo({ top: i * Hr.current, behavior: 'smooth' }) }
                                    }}
                                    className="absolute" style={{ left: STACK_SIDE, right: STACK_SIDE, top: i === 0 ? 0 : PEEK_TOP, height: H - (i === 0 ? 0 : PEEK_TOP) - PEEK_BOTTOM, transformOrigin: 'top center', willChange: 'transform', borderRadius: 28, zIndex: i, boxShadow: STACK_SHADOW }}>
                                    <FlashCard item={it} me={me} active={i === view.active} onLike={onLike} onFollow={onFollow} onComments={onComments} onShare={onShare} onSend={onSend} onDelete={onDelete} />
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}
        </div>
    )
}

export default function FlashScreen() {
    const { colors } = useTheme()
    const router = useRouter()
    const { userId, loading: profileLoading } = useProfile()
    // FILTROS (29/11/2026): cada parte do Social é um filtro do Flash. O escolhido vai no endereço (?filtro=perto) e o aparelho lembra o último.
    const FILTER_KEY = 'iuser_flash_filter'
    const [tab, setTab] = useState<FlashFilter>('all')
    // o filtro que está sendo mostrado no feed: acompanha o cartão (o chip destacado) e muda sozinho ao passar de filtro
    const [shown, setShown] = useState<FlashFilter>('all')
    const [ready, setReady] = useState(false)   // lê a URL depois de montar (ler antes diverge do HTML do servidor) e só então carrega o feed
    useEffect(() => {
        const sp = new URLSearchParams(window.location.search)
        let f = filterFromParam(sp.get('filtro'), sp.get('aba'))
        if (!f && !sp.get('de')) { try { f = filterFromParam(localStorage.getItem(FILTER_KEY)) } catch { /* sem armazenamento */ } }
        if (f) setTab(f)
        setReady(true)
    }, [])
    const chooseFilter = (f: FlashFilter) => {
        const meta = FLASH_FILTERS.find((x) => x.id === f)
        if (meta?.needsLogin && !userId) return loginFirst()
        setTab(f)
        setComposing(false)   // trocar de aba fecha a folha de postar (ela não cobre mais as abas)
        try { localStorage.setItem(FILTER_KEY, filterSlug(f)) } catch { /* só agora */ }
        const url = new URL(window.location.href)
        url.searchParams.delete('aba'); url.searchParams.delete('de'); url.searchParams.delete('novo')
        if (f === 'all') url.searchParams.delete('filtro'); else url.searchParams.set('filtro', filterSlug(f))
        window.history.replaceState(null, '', url.toString())
    }
    // PERTO DE MIM: o GPS (só se o navegador já deixou) ou o local salvo; nada é gravado. Procura de novo quando a conta muda
    // (o login pode chegar depois da primeira tentativa, e o local salvo é da conta).
    const [place, setPlace] = useState<{ lat: number; lng: number } | null | undefined>(undefined)
    const placeFor = useRef<string | null>(null)
    useEffect(() => {
        const who = userId || 'visitante'
        if (tab !== 'nearby' || profileLoading || placeFor.current === who) return
        placeFor.current = who
        let alive = true
        void (async () => {
            const saved = await loadMyLocation(supabase, userId || null).catch(() => null)
            if (!alive) return
            if (saved) setPlace({ lat: saved.lat, lng: saved.lng })
            if (await isGeoPermissionGranted()) {
                getCurrentPosition((pos) => { if (alive) setPlace({ lat: pos.coords.latitude, lng: pos.coords.longitude }) }, () => { if (alive && !saved) setPlace((p) => p ?? null) }, { timeout: 8000, maximumAge: 300000 })
            } else if (alive && !saved) setPlace((p) => p ?? null)
        })()
        return () => { alive = false }
    }, [tab, userId, profileLoading])
    const askGps = () => getCurrentPosition((pos) => setPlace({ lat: pos.coords.latitude, lng: pos.coords.longitude }), () => toast.error('Não deu para pegar a sua localização. Libere nas configurações do navegador.'), { timeout: 10000 })
    const waitingPlace = tab === 'nearby' && place === undefined
    const [items, setItems] = useState<FlashItem[]>([])
    const [loading, setLoading] = useState(true)
    usePageLoadBar(loading)
    const [done, setDone] = useState(false)
    const [fresh, setFresh] = useState(0)
    const [commentsOf, setCommentsOf] = useState<FlashItem | null>(null)
    const [composing, setComposing] = useState(false)
    const scroller = useRef<HTMLDivElement>(null)
    const busy = useRef(false)
    const loginFirst = () => { toast.info('Entre na sua conta para isso.'); router.push('/login?redirect=/flash') }

    // FLUXO CONTÍNUO (29/11/2026, decisão do dono): quando as publicações de um filtro acabam, o feed segue para o próximo; depois do último
    // volta ao "Para você" pelas mais antigas. Só entra o que é NOVO (sem repetir). Quando uma volta inteira não traz nada, acaba.
    const cur = useRef({ chain: ['all'] as FlashFilter[], idx: 0, before: null as string | null, empty: 0, finished: false })
    const chainFor = (start: FlashFilter): FlashFilter[] => {
        const ok = FLASH_FILTERS.filter((f) => !(f.needsLogin && !userId) && !(f.needsPlace && !place)).map((f) => f.id)
        const i = Math.max(0, ok.indexOf(start))
        return [...ok.slice(i), ...ok.slice(0, i)]
    }
    // puxa páginas até chegar algo novo (ou acabar tudo) e devolve a lista com o que chegou
    const pull = async (base: FlashItem[]): Promise<FlashItem[]> => {
        const c = cur.current
        let list = base
        for (let guard = 0; guard < 10 && !c.finished; guard++) {
            const f = c.chain[c.idx]
            const rows = await fetchFiltered(f, c.before, place)
            const novos = rows.filter((r) => !list.some((x) => x.id === r.id && x.kind === r.kind))
            if (novos.length) { list = [...list, ...novos]; setShown(f); c.empty = 0 } else c.empty++
            if (rows.length < PAGE_SIZE || f === 'top') { c.idx++; c.before = null } else c.before = rows[rows.length - 1].createdAt
            if (c.idx >= c.chain.length) {
                if (c.empty >= c.chain.length) c.finished = true
                else {
                    // deu a volta: recomeça pelo "Para você", a partir da publicação mais antiga já vista
                    const oldest = list.length ? list.reduce((m, x) => (x.createdAt < m ? x.createdAt : m), list[0].createdAt) : null
                    c.chain = ['all']; c.idx = 0; c.before = oldest
                }
            }
            if (list.length > base.length) break
        }
        return list
    }

    const loadFirst = useCallback(async () => {
        setLoading(true); setDone(false); setFresh(0)
        if (tab === 'nearby' && !place) { setItems([]); setDone(true); setLoading(false); return }
        cur.current = { chain: chainFor(tab), idx: 0, before: null, empty: 0, finished: false }
        setShown(tab)
        try { const list = await pull([]); setItems(list); setDone(cur.current.finished) } catch { setItems([]); setDone(true) } finally { setLoading(false) }
        scroller.current?.scrollTo({ top: 0 })
    }, [tab, place, userId])
    useEffect(() => { if (ready && !waitingPlace) loadFirst() }, [ready, loadFirst, userId, waitingPlace])
    // Vindo da página Social: ?de=<id> abre no flash tocado; ?novo=1 já abre o postar
    const jumped = useRef(false)
    useEffect(() => {
        if (loading || jumped.current) return
        jumped.current = true
        const sp = new URLSearchParams(window.location.search)
        const de = sp.get('de')
        if (sp.get('novo') === '1' && userId) setComposing(true)
        if (de) requestAnimationFrame(() => { const el = scroller.current; const idx = items.findIndex((i) => i.id === de); if (el && idx >= 0) el.scrollTo({ top: idx * el.clientHeight }) })
    }, [loading, userId])

    const loadMore = useCallback(async () => {
        if (busy.current || done) return
        busy.current = true
        try { const list = await pull(items); setItems(list); setDone(cur.current.finished) } catch { setDone(true) } finally { busy.current = false }
    }, [done, items, place, userId])

    // Novos flashes ao vivo: um aviso para voltar ao topo e recarregar
    useEffect(() => {
        const ch = supabase.channel('flash-feed').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'flashes' }, (p) => {
            if ((p.new as any)?.author_id !== userId) setFresh((n) => n + 1)
        }).subscribe()
        return () => { supabase.removeChannel(ch) }
    }, [userId])

    const patch = (item: FlashItem, fn: (i: FlashItem) => FlashItem) => setItems((cur) => cur.map((i) => (i.id === item.id && i.kind === item.kind ? fn(i) : i)))

    const like = async (item: FlashItem) => {
        if (!userId) return loginFirst()
        const next = !item.liked
        patch(item, (i) => ({ ...i, liked: next, likeCount: Math.max(0, i.likeCount + (next ? 1 : -1)) }))
        try { await setLiked(item, userId, next) } catch { patch(item, (i) => ({ ...i, liked: !next, likeCount: Math.max(0, i.likeCount + (next ? -1 : 1)) })); toast.error('Não foi possível curtir.') }
    }
    const follow = async (item: FlashItem) => {
        if (!userId) return loginFirst()
        setItems((cur) => cur.map((i) => (i.authorId === item.authorId ? { ...i, following: true } : i)))
        try { await setFollowing(item.authorId, userId, true); toast.success(`Você segue ${item.authorName}`) } catch { setItems((cur) => cur.map((i) => (i.authorId === item.authorId ? { ...i, following: false } : i))); toast.error('Não foi possível seguir.') }
    }
    const share = async (item: FlashItem) => {
        const url = `${window.location.origin}/${item.authorSlug}${item.kind === 'publication' && item.link ? `/${item.link}` : ''}`
        const ok = await handleShareLink({ title: `${item.authorName} no iUser`, text: (item.title || item.content || 'Flash').slice(0, 100), url })
        if (ok) { countShare(item); patch(item, (i) => ({ ...i, shareCount: i.shareCount + 1 })) }
    }
    const itemUrl = (item: FlashItem) => `${window.location.origin}/${item.authorSlug}${item.kind === 'publication' && item.link ? `/${item.link}` : ''}`
    const send = async (item: FlashItem) => {
        const ok = await handleShareLink({ title: `${item.authorName} no iUser`, text: (item.title || item.content || 'Flash').slice(0, 100), url: item.kind === 'flash' ? `${window.location.origin}/flash?de=${item.id}` : itemUrl(item), startPanel: 'chat' })
        if (ok) { countShare(item); patch(item, (i) => ({ ...i, shareCount: i.shareCount + 1 })) }
    }
    const remove = async (item: FlashItem) => {
        if (!confirm('Apagar este flash?')) return
        try { await deleteFlash(item.id, item.mediaUrl); setItems((cur) => cur.filter((i) => !(i.id === item.id && i.kind === item.kind))); toast.success('Flash apagado') } catch { toast.error('Não foi possível apagar.') }
    }
    const openComments = (item: FlashItem) => {
        if (item.kind === 'publication') { router.push(`/${item.authorSlug}/${item.link}`); return }
        setCommentsOf(item)
    }

    const showEmpty = !loading && items.length === 0
    return (
        // Entre a ilha (em cima) e a barra de baixo: ocupa só o miolo
        <div className="fixed left-0 right-0 z-[1]" style={{ top: 'calc(var(--shell-top, 74px) - 10px)', bottom: 'calc(var(--shell-bottom, 0px) - 7px)' }}>
            <div className="relative h-full w-full">   {/* sem limite de largura: o Flash ocupa a tela toda (29/11/2026) */}
                {/* Abas e botão de postar, por cima do feed */}
                <div className="absolute z-20 left-14 right-14" style={{ top: PEEK_TOP + 8 }}>
                    <div className="flex items-center gap-1 p-1 rounded-full overflow-x-auto" style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)', scrollbarWidth: 'none' }}>
                        {FLASH_FILTERS.map((f) => (
                            <button key={f.id} onClick={() => chooseFilter(f.id)} aria-pressed={shown === f.id}
                                ref={(el) => { if (el && shown === f.id) el.scrollIntoView({ block: 'nearest', inline: 'center' }) }}
                                className="h-8 px-3 rounded-full text-[12px] font-black whitespace-nowrap flex-shrink-0 transition active:scale-95"
                                style={shown === f.id ? { background: '#fff', color: '#111827' } : { color: '#fff' }}>{f.label}</button>
                        ))}
                    </div>
                </div>
                <button onClick={() => router.push('/social')} aria-label="Voltar para o Social" className="absolute left-3 z-20 w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-95" style={{ top: PEEK_TOP + 10, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)' }}><ArrowLeft size={18} /></button>
                <button onClick={() => (userId ? setComposing(true) : loginFirst())} aria-label="Postar um flash" className="absolute right-3 z-20 w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-95" style={{ top: PEEK_TOP + 10, background: 'linear-gradient(135deg, #f97316, #dc2626)', boxShadow: '0 4px 14px rgba(249,115,22,0.5)' }}><Plus size={17} strokeWidth={3} /></button>

                {fresh > 0 && (
                    <button onClick={loadFirst} className="absolute left-1/2 -translate-x-1/2 z-20 h-8 px-4 rounded-full flex items-center gap-1.5 text-[12px] font-black text-white transition active:scale-95" style={{ top: PEEK_TOP + 52, background: '#111827', boxShadow: '0 4px 14px rgba(0,0,0,0.4)' }}>
                        <ArrowUp size={14} /> {fresh} {fresh === 1 ? 'novo flash' : 'novos flashes'}
                    </button>
                )}

                {(loading || showEmpty) ? (
                    <div ref={scroller} className="h-full overflow-y-auto flex flex-col gap-2 px-2 pb-1 pt-0" style={{ scrollbarWidth: 'none', overscrollBehavior: 'contain' }}>
                        {loading && [0, 1].map((i) => <div key={i} className="flex-shrink-0 w-full animate-pulse" style={{ height: '100%', borderRadius: 28, background: `${colors.border}50` }} />)}
                        {showEmpty && (
                            <div className="flex-shrink-0 w-full flex flex-col items-center justify-center text-center px-8 gap-3" style={{ height: '100%', borderRadius: 28, background: colors.surface, border: `1px solid ${colors.border}` }}>
                                <Zap size={34} style={{ color: ORANGE }} />
                                <p className="text-base font-black" style={{ color: colors.textPrimary }}>{tab === 'nearby' && !place ? 'Onde você está?' : 'Nada por aqui ainda'}</p>
                                <p className="text-sm" style={{ color: colors.textSecondary }}>{tab === 'nearby' && !place ? 'Para ver os flashes perto de você, use a sua localização. Ela não fica salva.' : FLASH_FILTERS.find((f) => f.id === tab)?.empty}</p>
                                {tab === 'nearby' && !place && <button onClick={askGps} className="h-10 px-5 rounded-full text-[13px] font-black text-white flex items-center gap-1.5" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}><MapPin size={15} /> Usar minha localização</button>}
                                {tab !== 'all' && <button onClick={() => chooseFilter('all')} className="h-10 px-5 rounded-full text-[13px] font-black" style={tab === 'nearby' && !place ? { background: `${colors.border}40`, color: colors.textPrimary } : { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}>Ver Para você</button>}
                            </div>
                        )}
                    </div>
                ) : (
                    <StackedFeed items={items} me={userId || null} scrollerRef={scroller} onNearEnd={loadMore} onLike={like} onFollow={follow} onComments={openComments} onShare={share} onSend={send} onDelete={remove} />
                )}
            </div>

            {commentsOf && <CommentsSheet item={commentsOf} me={userId || null} onClose={() => setCommentsOf(null)} onCounted={(d) => { patch(commentsOf, (i) => ({ ...i, commentCount: Math.max(0, i.commentCount + d) })); setCommentsOf((c) => (c ? { ...c, commentCount: Math.max(0, c.commentCount + d) } : c)) }} />}
            {composing && userId && <CameraFlashV4 me={userId} onClose={() => setComposing(false)} onPosted={(id) => { window.location.assign(`/flash?de=${id}`) }} />}
        </div>
    )
}
