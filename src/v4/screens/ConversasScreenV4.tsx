'use client'
// Conversas da v4 (/homepage/conversas), remodelada a partir da sala compartilhada da v3 (ConversasScreen).
// Mesma lógica (banco, realtime, caixas da pessoa e das lojas, resposta, edição, apagar, reações, mídia);
// desenho novo: lista em cartões, balões laranja (meus) e cinza do tema (dos outros), campo em pílula.
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import ChatLinkPreviews from '@/components/chat/ChatLinkPreviews'
import { urlsIn } from '@/lib/chatLinks'
import { useRouter } from '@/v4/useRouterV4'
import Link from 'next/link'
import { ArrowLeft, Camera, Image as ImageIcon, MapPin, MessageCircle, Mic, Plus, Search, Send, Store as StoreIcon, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { canEdit as canEditMsg, canDeleteForAll, quotePreview, tickOf, reactionChips, type ReactionRow } from '@/modules/chat/messageActions'
import { MessageMenu, QuoteBlock, ReactionChips, TickIcon } from '@/components/chat/MessageActions'
import { PhotoBubble, VideoBubble, NormalAudio, LocationBubble, useVoiceRecorder, type MediaMessage } from '@/components/chat/DirectMediaParts'
import { uploadToR2, r2Availability } from '@/lib/r2Upload'
import { CHAT_LIMITS, CHAT_UPLOAD_KIND, PHOTO_ACCEPT, baseMime, fmtTime, type ChatMediaKind } from '@/lib/chatMedia'
import { getAvatarUrl } from '@/lib/avatar'
import { notifyChatMessage } from '@/lib/notifyRideStatus'
import { useBarStore } from '@/v4/telas/kind'
import FrameV4 from './FrameV4'
import { Esqueleto } from '../Esqueleto'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const LARANJA = '#f97316'

interface ConversationRow {
    id: string
    last_message: string | null
    last_message_at: string | null
    last_sender_id: string | null
    unread: number
    other_id: string
    other_name: string | null
    other_slug: string | null
    other_avatar: string | null
    other_is_store: boolean
    is_group?: boolean
    member_count?: number
}

interface Message { id: string; conversation_id: string; sender_id: string; content: string; created_at: string; kind?: string; viewed_at?: string | null; loc_lat?: number | null; loc_lng?: number | null; loc_updated_at?: string | null; loc_expires_at?: string | null; loc_stopped?: boolean; view_once?: boolean; media_seconds?: number | null; reply_to_id?: string | null; edited_at?: string | null; deleted_at?: string | null }
const MSG_COLS = 'id, conversation_id, sender_id, content, created_at, kind, viewed_at, loc_lat, loc_lng, loc_updated_at, loc_expires_at, loc_stopped, view_once, media_seconds, reply_to_id, edited_at, deleted_at, ref_flash_id'

interface MyStore { id: string; name: string; storeSlug: string; logoUrl: string | null }

const otherLabel = (r: { other_name: string | null; other_slug: string | null; other_is_store: boolean }) =>
    !r.other_is_store && r.other_slug ? `@${r.other_slug}` : r.other_name || 'Conversa'

function timeLabel(iso: string | null) {
    if (!iso) return ''
    const d = new Date(iso)
    const now = new Date()
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    const ontem = new Date(now); ontem.setDate(now.getDate() - 1)
    if (d.toDateString() === ontem.toDateString()) return 'ontem'
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

function avatarUrlOf(r: { other_avatar: string | null; other_is_store: boolean }) {
    if (!r.other_avatar) return null
    if (r.other_is_store) return r.other_avatar.startsWith('http') ? r.other_avatar : supabase.storage.from('store-logos').getPublicUrl(r.other_avatar).data.publicUrl
    return getAvatarUrl(supabase, r.other_avatar) || null
}

/** Foto redonda (ou quadrada para lojas) com a inicial quando não há imagem. */
/** Cartão do flash dentro da conversa: a foto (ou o texto), o autor, e um toque que abre o flash. */
function FlashCartao({ id, borda, cheio }: { id: string; borda?: string; cheio?: boolean }) {
    const router = useRouter()
    const [f, setF] = useState<{ content: string; media_url: string | null; media_type: string | null; author_name: string | null } | null>(null)
    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data } = await supabase.rpc('get_flash_share_cards', { p_flashes: [id] })
            const r = ((data || []) as { content: string; media_url: string | null; media_type: string | null; author_name: string | null }[])[0]
            if (vivo) setF(r || null)
        })()
        return () => { vivo = false }
    }, [id])
    const img = f?.media_url && f.media_type !== 'video' ? (/^https?:\/\//.test(f.media_url) ? f.media_url : f.media_url.startsWith('product-images:') ? supabase.storage.from('product-images').getPublicUrl(f.media_url.slice('product-images:'.length)).data.publicUrl : supabase.storage.from('flash-media').getPublicUrl(f.media_url).data.publicUrl) : null
    return (
        <button type="button" onClick={(e) => { e.stopPropagation(); router.push(`/flash?de=${id}`) }}
            className={`inline-flex items-center w-full text-left ${cheio ? '' : 'max-w-[260px]'}`}
            style={{ padding: '6px 12px 6px 6px', borderRadius: 14, background: cheio ? '#f97316' : 'rgba(0,0,0,0.42)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.25)', border: borda || 'none' }}>
            <span style={{ position: 'relative', width: 46, height: 46, borderRadius: 8, overflow: 'hidden', background: '#f97316', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 8, fontSize: 10, fontWeight: 900 }}>
                {img ? <img src={img} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : 'FLASH'}
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 900, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Flash de {f?.author_name || '…'}</span>
                <span style={{ marginTop: 2, fontSize: 11, fontWeight: 700, opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>{f ? (f.content || 'Ver o flash') : 'Carregando…'}</span>
            </span>
        </button>
    )
}

function Foto({ url, nome, loja, tamanho }: { url: string | null; nome: string | null; loja: boolean; tamanho: number }) {
    const inicial = (nome || '?').replace('@', '').charAt(0).toUpperCase()
    return (
        <span className="flex-shrink-0 overflow-hidden flex items-center justify-center text-white font-black"
            style={{ width: tamanho, height: tamanho, borderRadius: loja ? 14 : 999, background: url ? undefined : GRADIENT, fontSize: tamanho * 0.42 }}>
            {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : (loja ? <StoreIcon size={tamanho * 0.45} /> : inicial)}
        </span>
    )
}

// ====================== CONVERSA ======================
function Conversa({ conversa, userId, cor, onVoltar, onLida }: {
    conversa: ConversationRow
    userId: string
    cor: { texto: string; sub: string; borda: string; cinza: string; fundo: string }
    onVoltar: () => void
    onLida: () => void
}) {
    const [mensagens, setMensagens] = useState<Message[]>([])
    const [carregando, setCarregando] = useState(true)
    const [texto, setTexto] = useState('')
    // o que está sendo escrito só vira prévia de link depois de uma pausa (não busca a cada letra)
    const [textoPrevia, setTextoPrevia] = useState('')
    useEffect(() => { const t = setTimeout(() => setTextoPrevia(texto), 700); return () => clearTimeout(t) }, [texto])
    // veio de uma postagem (?sobre=tipo:id&assunto=título): o texto já fala dela e o cartão vai na primeira mensagem
    const sobreParam = useSearchParams().get('sobre')
    const assuntoParam = useSearchParams().get('assunto')
    const [refSobre, setRefSobre] = useState<Record<string, string> | null>(null)
    useEffect(() => {
        if (!sobreParam) return
        const [kind, id] = sobreParam.split(':')
        const coluna = kind === 'product' ? 'ref_product_id' : kind === 'store' ? 'ref_store_id' : kind === 'profile' ? 'ref_profile_id' : kind === 'flash' ? 'ref_flash_id' : null
        setRefSobre(coluna && id ? { [coluna]: id } : null)
        setTexto((t) => t || (kind === 'flash' ? `Oi! Vi o seu flash${assuntoParam ? ` "${assuntoParam}"` : ''}.` : `Oi! Vi a sua postagem${assuntoParam ? ` "${assuntoParam}"` : ''}.`))
    }, [sobreParam, assuntoParam])
    const [enviando, setEnviando] = useState(false)
    const [menuMsg, setMenuMsg] = useState<Message | null>(null)
    const [respondendo, setRespondendo] = useState<Message | null>(null)
    const [editando, setEditando] = useState<Message | null>(null)
    const [reacoes, setReacoes] = useState<Record<string, ReactionRow[]>>({})
    const [apagadasParaMim, setApagadasParaMim] = useState<Set<string>>(() => new Set())
    const [lidaPelaOutra] = useState<string | null>(null)
    const [digitando, setDigitando] = useState(false)
    const [anexosAbertos, setAnexosAbertos] = useState(false)
    const [enviandoMidia, setEnviandoMidia] = useState(false)
    const fileRef = useRef<HTMLInputElement>(null)
    const fileCamRef = useRef<HTMLInputElement>(null)
    const canal = useRef<any>(null)
    const ultimoDigita = useRef(0)
    const timerDigita = useRef<ReturnType<typeof setTimeout> | null>(null)
    const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const fimRef = useRef<HTMLDivElement>(null)
    const gravador = useVoiceRecorder()
    const convId = conversa.id
    const onLidaRef = useRef(onLida)
    useEffect(() => { onLidaRef.current = onLida }, [onLida])

    const marcarLida = useCallback(async () => {
        await supabase.rpc('mark_conversation_read', { p_conv: convId })
        onLidaRef.current()
    }, [convId])

    useEffect(() => {
        let vivo = true
        setCarregando(true)
        supabase.from('direct_messages').select(MSG_COLS).eq('conversation_id', convId).order('created_at', { ascending: true }).limit(300).then(({ data }) => {
            if (!vivo) return
            setMensagens((data as Message[]) || [])
            setCarregando(false)
            marcarLida()
        })
        supabase.from('direct_message_hidden').select('message_id').eq('profile_id', userId).then(({ data }) => {
            if (vivo) setApagadasParaMim(new Set(((data as { message_id: string }[]) || []).map((r) => r.message_id)))
        })
        supabase.from('message_reactions').select('message_id, profile_id, emoji').eq('conversation_id', convId).then(({ data }) => {
            if (!vivo) return
            const g: Record<string, ReactionRow[]> = {}
            for (const r of (data as ReactionRow[]) || []) (g[r.message_id] ??= []).push(r)
            setReacoes(g)
        })
        const ch = supabase
            .channel(`v4-dm-${convId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `conversation_id=eq.${convId}` }, (p) => {
                const m = p.new as Message
                setMensagens((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))
                if (m.sender_id !== userId) marcarLida()
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages', filter: `conversation_id=eq.${convId}` }, (p) => {
                const m = p.new as Message
                setMensagens((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...m } : x)))
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions', filter: `conversation_id=eq.${convId}` }, (p) => {
                if (p.eventType === 'DELETE') {
                    const o = p.old as ReactionRow
                    setReacoes((prev) => ({ ...prev, [o.message_id]: (prev[o.message_id] || []).filter((r) => r.profile_id !== o.profile_id) }))
                    return
                }
                const r = p.new as ReactionRow
                setReacoes((prev) => ({ ...prev, [r.message_id]: [...(prev[r.message_id] || []).filter((x) => x.profile_id !== r.profile_id), r] }))
            })
            .on('broadcast', { event: 'typing' }, ({ payload }) => {
                if (payload?.id === userId) return
                setDigitando(true)
                if (timerDigita.current) clearTimeout(timerDigita.current)
                timerDigita.current = setTimeout(() => setDigitando(false), 3500)
            })
            .subscribe()
        canal.current = ch
        return () => {
            vivo = false
            if (timerDigita.current) clearTimeout(timerDigita.current)
            canal.current = null
            supabase.removeChannel(ch)
        }
    }, [convId, userId, marcarLida])

    useEffect(() => { fimRef.current?.scrollIntoView({ block: 'end' }) }, [mensagens])

    const avisarDigitando = () => {
        const agora = Date.now()
        if (agora - ultimoDigita.current < 2500) return
        ultimoDigita.current = agora
        canal.current?.send({ type: 'broadcast', event: 'typing', payload: { id: userId } })
    }

    const appendPorId = async (id: string) => {
        const { data: row } = await supabase.from('direct_messages').select(MSG_COLS).eq('id', id).single()
        if (row) setMensagens((prev) => (prev.some((x) => x.id === (row as Message).id) ? prev : [...prev, row as Message]))
        onLidaRef.current()
    }

    const enviar = async () => {
        if (editando) {
            const conteudo = texto.trim()
            if (!conteudo || enviando) return
            setEnviando(true)
            const { error } = await supabase.rpc('chat_edit_message', { p_msg: editando.id, p_content: conteudo })
            setEnviando(false)
            if (error) { toast.error('Não foi possível editar', { description: (error as any)?.hint === 'edit_too_old' ? 'Passou o prazo de 15 minutos.' : undefined }); return }
            setMensagens((prev) => prev.map((x) => (x.id === editando.id ? { ...x, content: conteudo, edited_at: new Date().toISOString() } : x)))
            setEditando(null); setTexto('')
            return
        }
        const conteudo = texto.trim()
        if (!conteudo || enviando) return
        setEnviando(true)
        const { data, error } = await supabase
            .from('direct_messages')
            .insert({ conversation_id: convId, sender_id: userId, content: conteudo, reply_to_id: respondendo?.id ?? null, ...(refSobre || {}) })
            .select(MSG_COLS).single()
        setEnviando(false)
        if (error) return
        setRespondendo(null); setTexto(''); setRefSobre(null)
        setMensagens((prev) => (prev.some((x) => x.id === (data as Message).id) ? prev : [...prev, data as Message]))
        onLidaRef.current()
        notifyChatMessage(convId)
    }

    // foto, vídeo ou áudio: envio direto (o limite é conferido aqui e no banco)
    const enviarMidia = async (kind: ChatMediaKind, file: Blob, seconds: number | null) => {
        const lim = CHAT_LIMITS[kind]
        if (file.size > lim.bytes) { toast.error('Arquivo grande demais', { description: `Envie um ${lim.label}.` }); return }
        if (lim.seconds != null && (seconds == null || seconds > lim.seconds)) { toast.error('Muito longo', { description: `Envie um ${lim.label}.` }); return }
        setEnviandoMidia(true)
        try {
            const uploadKind = CHAT_UPLOAD_KIND[kind]
            const av = await r2Availability(uploadKind)
            if (!av.available) { toast.info('O envio desse tipo ainda não está ligado.'); return }
            const named = file instanceof File ? file : new File([file], `${kind}`, { type: baseMime(file.type) })
            const up = await uploadToR2(named, uploadKind)
            if (!up.ok) { toast.error('Não foi possível enviar', { description: up.message }); return }
            const { data, error } = await supabase.rpc('chat_send_media', { p_conv: convId, p_kind: kind, p_key: up.key, p_caption: '', p_once: false, p_seconds: seconds })
            if (error || !data) { toast.error('Não foi possível enviar'); return }
            await appendPorId(data as string)
        } finally { setEnviandoMidia(false) }
    }

    const pararAudio = async () => {
        const r = await gravador.stop()
        if (r) await enviarMidia('audio', r.blob, r.seconds)
    }
    const microfone = async () => {
        if (gravador.recording) return pararAudio()
        const ok = await gravador.start()
        if (!ok) toast.error('Permita o microfone', { description: 'Ative o microfone do navegador para gravar um áudio.' })
    }

    const reagir = async (msgId: string, emoji: string) => {
        const { data, error } = await supabase.rpc('chat_react', { p_msg: msgId, p_emoji: emoji })
        if (error) { toast.error('Não foi possível reagir'); return }
        setReacoes((prev) => {
            const resto = (prev[msgId] || []).filter((r) => r.profile_id !== userId)
            return { ...prev, [msgId]: data ? [...resto, { message_id: msgId, profile_id: userId, emoji: data as string }] : resto }
        })
    }
    const apagarPraMim = async (m: Message) => {
        const { error } = await supabase.rpc('chat_delete_message', { p_msg: m.id, p_for_all: false })
        if (error) { toast.error('Não foi possível apagar'); return }
        setApagadasParaMim((prev) => new Set(prev).add(m.id))
    }
    const apagarParaTodos = async (m: Message) => {
        const { error } = await supabase.rpc('chat_delete_message', { p_msg: m.id, p_for_all: true })
        if (error) { toast.error('Não foi possível apagar para todos', { description: (error as any)?.hint === 'delete_too_old' ? 'Passou o prazo de 48 horas.' : undefined }); return }
        setMensagens((prev) => prev.map((x) => (x.id === m.id ? { ...x, deleted_at: new Date().toISOString(), content: '' } : x)))
    }

    const iniciarToque = (m: Message) => {
        if (m.deleted_at) return
        if (pressTimer.current) clearTimeout(pressTimer.current)
        pressTimer.current = setTimeout(() => setMenuMsg(m), 450)
    }
    const cancelarToque = () => { if (pressTimer.current) clearTimeout(pressTimer.current) }

    const visiveis = mensagens.filter((m) => !apagadasParaMim.has(m.id))
    const avatar = avatarUrlOf(conversa)
    const perfilHref = conversa.other_slug ? `/${conversa.other_slug}` : null
    const ref = { ...cor, background: cor.fundo, textPrimary: cor.texto, textSecondary: cor.sub, border: cor.borda, surface: cor.cinza, accent: LARANJA }

    return (
        <div className="flex flex-col h-full min-h-0" style={{ color: ref.texto }}>
            {/* cabeçalho da conversa */}
            <div className="flex items-center gap-2.5 pb-3 flex-shrink-0">
                <button onClick={onVoltar} aria-label="Voltar para as conversas" className="md:hidden w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-90" style={{ background: ref.cinza }}>
                    <ArrowLeft size={18} />
                </button>
                {perfilHref ? (
                    <Link href={perfilHref} className="flex items-center gap-3 min-w-0 flex-1">
                        <Foto url={avatar} nome={conversa.other_name || conversa.other_slug} loja={conversa.other_is_store} tamanho={42} />
                        <span className="min-w-0">
                            <span className="block text-[15px] font-black truncate">{otherLabel(conversa)}</span>
                            <span className="block text-[11.5px] font-bold truncate" style={{ color: digitando ? LARANJA : ref.sub }}>{digitando ? 'digitando…' : (conversa.other_is_store ? 'ver loja' : 'ver perfil')}</span>
                        </span>
                    </Link>
                ) : (
                    <span className="text-[15px] font-black truncate flex-1">{otherLabel(conversa)}</span>
                )}
            </div>

            {/* mensagens */}
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 px-1 py-2">
                {carregando ? (
                    <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Esqueleto key={i} className={`h-10 w-[60%] ${i % 2 ? 'self-end' : ''}`} />)}</div>
                ) : visiveis.length === 0 ? (
                    <p className="text-center text-sm py-10" style={{ color: ref.sub }}>Nenhuma mensagem ainda. Diga um oi 👋</p>
                ) : visiveis.map((m, i) => {
                    const minha = m.sender_id === userId
                    const anterior = visiveis[i - 1]
                    const diaNovo = !anterior || new Date(anterior.created_at).toDateString() !== new Date(m.created_at).toDateString()
                    const citada = m.reply_to_id ? mensagens.find((x) => x.id === m.reply_to_id) : null
                    return (
                        <div key={m.id} id={`msg-${m.id}`} className="flex flex-col">
                            {diaNovo && <p className="text-center text-[11px] font-bold my-2" style={{ color: ref.sub }}>{new Date(m.created_at).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</p>}
                            <div
                                className={`max-w-[80%] px-3.5 py-2 rounded-3xl text-[14.5px] break-words whitespace-pre-wrap ${minha ? 'self-end rounded-br-lg' : 'self-start rounded-bl-lg'}`}
                                style={minha ? { background: GRADIENT, color: '#ffffff' } : { background: ref.cinza, color: ref.texto }}
                                onPointerDown={() => iniciarToque(m)} onPointerUp={cancelarToque} onPointerLeave={cancelarToque} onPointerCancel={cancelarToque}
                                onContextMenu={(e) => { if (!m.deleted_at) { e.preventDefault(); setMenuMsg(m) } }}
                            >
                                {m.deleted_at ? <span className="italic opacity-80">🚫 Mensagem apagada</span> : (<>
                                    {citada && <QuoteBlock name={citada.sender_id === userId ? 'Você' : otherLabel(conversa)} text={quotePreview(citada)} mine={minha} colors={ref} onClick={() => document.getElementById(`msg-${citada.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })} />}
                                    {m.kind === 'photo' && !m.view_once && <PhotoBubble id={m.id} colors={ref} />}
                                    {m.kind === 'video' && !m.view_once && <VideoBubble id={m.id} colors={ref} />}
                                    {m.kind === 'audio' && !m.view_once && <NormalAudio id={m.id} mine={minha} colors={ref} seconds={m.media_seconds} />}
                                    {m.kind === 'location' && <LocationBubble m={m as MediaMessage} mine={minha} colors={ref} onStop={async () => { await supabase.rpc('chat_stop_location', { p_msg: m.id }); setMensagens((prev) => prev.map((x) => (x.id === m.id ? { ...x, loc_stopped: true } : x))) }} />}
                                    {(m as { ref_flash_id?: string | null }).ref_flash_id && <FlashCartao id={(m as { ref_flash_id?: string | null }).ref_flash_id as string} />}
                                    {(!m.kind || m.kind === 'text') && m.content}
                                    {(!m.kind || m.kind === 'text') && !m.deleted_at && <ChatLinkPreviews content={m.content} colors={minha ? { ...ref, surface: '#ffffff', border: '#ffffff', textPrimary: '#111827', textSecondary: '#6b7280' } : ref} compact />}
                                </>)}
                                <span className="flex items-center justify-end gap-1 text-[10px] mt-0.5" style={{ opacity: 0.75 }}>
                                    {m.edited_at && !m.deleted_at && <span>editada ·</span>}
                                    <span>{new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                                    {minha && <TickIcon state={tickOf(m, userId, lidaPelaOutra)} />}
                                </span>
                            </div>
                            {!m.deleted_at && <ReactionChips chips={reactionChips(reacoes[m.id] || [], userId)} onToggle={(e) => reagir(m.id, e)} mine={minha} colors={ref} />}
                        </div>
                    )
                })}
                <div ref={fimRef} />
            </div>

            {/* respondendo / editando */}
            {(respondendo || editando) && (() => {
                const alvo = (editando || respondendo) as Message
                return (
                    <div className="flex items-center gap-2 pt-2 flex-shrink-0">
                        <div className="flex-1 min-w-0 rounded-2xl px-3 py-2 border-l-4" style={{ background: ref.cinza, borderColor: LARANJA }}>
                            <span className="block text-[11px] font-black" style={{ color: LARANJA }}>{editando ? 'Editando mensagem' : 'Respondendo'}</span>
                            <span className="block text-xs truncate opacity-85">{quotePreview(alvo)}</span>
                        </div>
                        <button onClick={() => { setRespondendo(null); if (editando) { setEditando(null); setTexto('') } }} aria-label="Cancelar" className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: ref.cinza }}><X size={16} /></button>
                    </div>
                )
            })()}

            {/* anexos */}
            {anexosAbertos && (
                <div className="grid grid-cols-4 gap-2 pt-2 flex-shrink-0">
                    {[
                        { k: 'gal', l: 'Foto', icon: ImageIcon, c: '#3b82f6', on: () => fileRef.current?.click() },
                        { k: 'cam', l: 'Câmera', icon: Camera, c: '#8b5cf6', on: () => fileCamRef.current?.click() },
                        { k: 'mic', l: 'Áudio', icon: Mic, c: LARANJA, on: () => { void microfone() } },
                        { k: 'loc', l: 'Local', icon: MapPin, c: '#10b981', on: () => toast.info('Localização ao vivo entra nesta tela em breve.') },
                    ].map((t) => {
                        const Icon = t.icon
                        return (
                            <button key={t.k} onClick={() => { setAnexosAbertos(false); t.on() }} className="flex flex-col items-center gap-1 rounded-2xl py-2.5 transition active:scale-95" style={{ background: `${t.c}1f` }}>
                                <span className="w-9 h-9 rounded-full flex items-center justify-center text-white" style={{ background: t.c }}><Icon size={17} /></span>
                                <span className="text-[11px] font-black">{t.l}</span>
                            </button>
                        )
                    })}
                </div>
            )}
            <input ref={fileRef} type="file" accept={PHOTO_ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviarMidia('photo', f, null) }} />
            <input ref={fileCamRef} type="file" accept={PHOTO_ACCEPT} capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviarMidia('photo', f, null) }} />

            {/* parte de baixo da conversa (moldura preta): o cartão do flash, se a conversa veio de um, e o campo de escrever */}
            <div className="flex flex-col flex-shrink-0 rounded-2xl overflow-hidden -mx-3 -mt-1" style={{ border: '2px solid #000' }}>
            {/* a conversa veio de um flash: o cartão dele fica em cima do campo, até a primeira mensagem sair */}
            {refSobre?.ref_flash_id && (
                <div className="relative w-full min-w-0">
                    <FlashCartao id={refSobre.ref_flash_id} cheio />
                    <button type="button" onClick={() => setRefSobre(null)} aria-label="Tirar o flash desta mensagem" className="absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center text-white" style={{ background: '#dc2626' }}><X size={11} strokeWidth={3} /></button>
                </div>
            )}
            {/* o link colado aparece aqui, com o mesmo cartão das mensagens, antes de enviar */}
            {textoPrevia.trim() && urlsIn(textoPrevia).length > 0 && (
                <div className="px-2 pt-2"><ChatLinkPreviews content={textoPrevia} colors={ref} compact max={2} laranja cheio onRemover={(u) => setTexto((t) => t.split(/(\s+)/).filter((tok) => !(tok.trim() && urlsIn(tok).includes(u))).join('').trim())} /></div>
            )}
            {/* campo de escrever: pílula */}
            <div className={`flex gap-2 flex-shrink-0 px-2 ${refSobre?.ref_flash_id ? "items-end pt-2 pb-2" : "items-center py-2"}`} style={{ background: ref.fundo }}>
                <button onClick={() => setAnexosAbertos((o) => !o)} disabled={enviandoMidia} aria-label="Anexos" aria-expanded={anexosAbertos}
                    className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-95"
                    style={{ background: anexosAbertos ? LARANJA : ref.cinza, color: anexosAbertos ? '#ffffff' : LARANJA }}>
                    {anexosAbertos ? <X size={18} /> : <Plus size={18} />}
                </button>
                {gravador.recording ? (
                    <div className="flex-1 flex items-center gap-2 rounded-full px-4 py-2.5" style={{ background: ref.cinza }}>
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                        <span className="text-sm font-black tabular-nums">{fmtTime(gravador.seconds)}</span>
                        <span className="text-xs opacity-70 flex-1">Gravando áudio</span>
                        <button onClick={() => gravador.cancel()} aria-label="Cancelar gravação" className="w-8 h-8 rounded-full flex items-center justify-center"><X size={16} /></button>
                    </div>
                ) : (
                    <textarea
                        value={texto}
                        onChange={(e) => { setTexto(e.target.value); if (e.target.value.trim()) avisarDigitando() }}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar() } }}
                        rows={1} maxLength={2000}
                        placeholder="Escreva uma mensagem…"
                        className="flex-1 resize-none rounded-full px-4 py-2.5 text-[14.5px] outline-none max-h-32"
                        style={{ background: ref.cinza, color: ref.texto, border: '1px solid #9ca3af' }}
                    />
                )}
                {!gravador.recording && !texto.trim() && !editando ? (
                    <button onClick={microfone} disabled={enviandoMidia} aria-label="Gravar áudio" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 text-white transition active:scale-95 disabled:opacity-40" style={{ background: GRADIENT }}>
                        <Mic size={18} />
                    </button>
                ) : (
                    <button onClick={gravador.recording ? pararAudio : enviar} disabled={(!gravador.recording && !texto.trim()) || enviando || enviandoMidia}
                        aria-label="Enviar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 text-white transition active:scale-95 disabled:opacity-40" style={{ background: GRADIENT }}>
                        <Send size={18} />
                    </button>
                )}
            </div>
            </div>

            <MessageMenu
                open={!!menuMsg}
                onClose={() => setMenuMsg(null)}
                canEdit={!!menuMsg && canEditMsg(menuMsg, userId, Date.now())}
                canDeleteAll={!!menuMsg && canDeleteForAll(menuMsg, userId, Date.now())}
                canCopy={!!menuMsg && !menuMsg.deleted_at && (!menuMsg.kind || menuMsg.kind === 'text')}
                myReaction={menuMsg ? (reacoes[menuMsg.id] || []).find((r) => r.profile_id === userId)?.emoji ?? null : null}
                onReact={(e) => { if (menuMsg) void reagir(menuMsg.id, e) }}
                onReply={() => { if (menuMsg) { setRespondendo(menuMsg); setEditando(null) } }}
                onCopy={() => { if (menuMsg) void navigator.clipboard?.writeText(menuMsg.content) }}
                onEdit={() => { if (menuMsg) { setEditando(menuMsg); setRespondendo(null); setTexto(menuMsg.content) } }}
                onDeleteMe={() => { if (menuMsg) void apagarPraMim(menuMsg) }}
                onDeleteAll={() => { if (menuMsg) void apagarParaTodos(menuMsg) }}
                colors={ref}
            />
        </div>
    )
}

// ====================== PÁGINA ======================
function ConversasInner({ defaultRoom = null }: { defaultRoom?: string | null }) {
    const router = useRouter()
    const search = useSearchParams()
    const tema = useTheme((s) => s.current)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', borda: '#e4e4e7', cinza: '#f4f5f7', fundo: '#ffffff' }
        : { texto: '#ffffff', sub: '#9ca3af', borda: '#1f242c', cinza: '#161a20', fundo: '#0b0d10' }
    const { userId, avatarUrl, profileSlug, loading: carregandoPerfil } = useProfile()

    const [lojas, setLojas] = useState<MyStore[]>([])
    const [linhas, setLinhas] = useState<ConversationRow[] | null>(null)
    const [naoLidasPorCaixa, setNaoLidasPorCaixa] = useState<Record<string, number>>({})

    const caixa = search.get('sala') || defaultRoom || 'perfil'
    const idAberta = search.get('c')
    const lojaAberta = caixa !== 'perfil' ? lojas.find((s) => s.storeSlug === caixa) || null : null

    const trocar = useCallback((prox: { sala?: string; c?: string | null }) => {
        const p = new URLSearchParams(search.toString())
        if (prox.sala !== undefined) { if (prox.sala === 'perfil' && !defaultRoom) p.delete('sala'); else p.set('sala', prox.sala) }
        if (prox.c !== undefined) { if (prox.c) p.set('c', prox.c); else p.delete('c') }
        router.replace(`/homepage/conversas${p.toString() ? `?${p}` : ''}`)
    }, [router, search, defaultRoom])

    useEffect(() => {
        if (!userId) return
        supabase.from('stores').select('id, name, storeSlug, logo_url').eq('owner_id', userId).eq('is_active', true).then(({ data }) => {
            setLojas((data || []).map((s: any) => ({
                id: s.id, name: s.name, storeSlug: s.storeSlug,
                logoUrl: s.logo_url ? supabase.storage.from('store-logos').getPublicUrl(s.logo_url).data.publicUrl : null,
            })))
        })
    }, [userId])

    const carregar = useCallback(async () => {
        if (!userId) return
        const daLoja = caixa !== 'perfil'
        if (daLoja && !lojaAberta) return
        const { data } = await supabase.rpc('get_my_conversations', daLoja ? { p_scope: 'store', p_store: lojaAberta!.id } : { p_scope: 'profile' })
        setLinhas((data as ConversationRow[]) || [])
    }, [userId, caixa, lojaAberta])

    const contarNaoLidas = useCallback(async () => {
        if (!userId) return
        const prox: Record<string, number> = {}
        const { data: minhas } = await supabase.rpc('get_my_conversations', { p_scope: 'profile' })
        prox.perfil = ((minhas as ConversationRow[]) || []).filter((r) => r.unread > 0).length
        await Promise.all(lojas.map(async (s) => {
            const { data } = await supabase.rpc('get_my_conversations', { p_scope: 'store', p_store: s.id })
            prox[s.storeSlug] = ((data as ConversationRow[]) || []).filter((r) => r.unread > 0).length
        }))
        setNaoLidasPorCaixa(prox)
    }, [userId, lojas])

    useEffect(() => { setLinhas(null); carregar() }, [carregar])
    useEffect(() => { contarNaoLidas() }, [contarNaoLidas])

    useEffect(() => {
        if (!userId) return
        const ch = supabase
            .channel(`v4-conversas-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => { carregar(); contarNaoLidas() })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_members' }, () => { carregar(); contarNaoLidas() })
            .subscribe()
        return () => { supabase.removeChannel(ch) }
    }, [userId, carregar, contarNaoLidas])

    const aberta = linhas?.find((r) => r.id === idAberta) || null

    // caixas: a da pessoa e uma por loja (fichas pequenas, no desenho v4)
    const caixas = [
        { id: 'perfil', nome: profileSlug ? `@${profileSlug}` : 'Minhas conversas', foto: avatarUrl || null, loja: false, badge: naoLidasPorCaixa.perfil || 0, ativa: caixa === 'perfil' },
        ...lojas.map((s) => ({ id: s.storeSlug, nome: s.name, foto: s.logoUrl, loja: true, badge: naoLidasPorCaixa[s.storeSlug] || 0, ativa: caixa === s.storeSlug })),
    ]

    return (
        <div className="flex flex-col" style={{ color: cor.texto }}>
            {!carregandoPerfil && !userId ? (
                <div className="rounded-3xl p-8 text-center flex flex-col items-center gap-3" style={{ background: cor.cinza }}>
                    <MessageCircle size={36} style={{ color: LARANJA }} />
                    <p className="text-base font-black">Entre na sua conta para conversar</p>
                    <Link href="/login?redirect=/homepage/conversas" className="px-6 py-3 rounded-full text-sm font-black text-white" style={{ background: GRADIENT }}>Entrar</Link>
                </div>
            ) : (
                <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[320px_minmax(0,1fr)] gap-4" style={{ height: 'calc(100dvh - 150px)', minHeight: 420 }}>
                    {/* lista de conversas */}
                    <div className={`${aberta ? 'hidden md:flex' : 'flex'} flex-col min-h-0 min-w-0`}>
                        <div className="flex items-center justify-between gap-2 pb-2 flex-shrink-0">
                            <p className="text-[20px] font-black truncate">{lojaAberta ? lojaAberta.name : 'Conversas'}</p>
                            <span className="flex items-center gap-2">
                                <button aria-label="Procurar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.cinza }}><Search size={16} /></button>
                                {!lojaAberta && <button onClick={() => toast.info('Nova conversa entra nesta tela em breve.')} className="flex items-center gap-1 px-3 h-9 rounded-full text-xs font-black text-white" style={{ background: GRADIENT }}><Plus size={14} strokeWidth={3} /> Nova</button>}
                            </span>
                        </div>

                        {/* caixas da pessoa e das lojas */}
                        {caixas.length > 1 && (
                            <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-2 flex-shrink-0">
                                {caixas.map((c) => (
                                    <button key={c.id} onClick={() => trocar({ sala: c.id, c: null })} aria-pressed={c.ativa}
                                        className="flex items-center gap-2 h-10 pl-1.5 pr-3 rounded-full text-[12.5px] font-black whitespace-nowrap flex-shrink-0 transition active:scale-95"
                                        style={c.ativa ? { background: LARANJA, color: '#ffffff' } : { background: cor.cinza, color: cor.texto }}>
                                        <Foto url={c.foto} nome={c.nome} loja={c.loja} tamanho={28} />
                                        <span className="max-w-[140px] truncate">{c.nome}</span>
                                        {c.badge > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black text-white flex items-center justify-center" style={{ background: '#16a34a' }}>{c.badge > 99 ? '99+' : c.badge}</span>}
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 pr-0.5">
                            {linhas === null ? (
                                [0, 1, 2, 3].map((i) => <Esqueleto key={i} className="h-[68px] w-full rounded-2xl flex-shrink-0" />)
                            ) : linhas.length === 0 ? (
                                <div className="p-8 text-center flex flex-col items-center gap-2 rounded-3xl" style={{ background: cor.cinza }}>
                                    <span className="w-14 h-14 rounded-full flex items-center justify-center text-white" style={{ background: GRADIENT }}><MessageCircle size={26} /></span>
                                    <p className="text-sm font-black">Nenhuma conversa ainda</p>
                                    <p className="text-xs" style={{ color: cor.sub }}>{lojaAberta ? 'Quando um cliente chamar a loja, a conversa aparece aqui.' : 'Toque em "Conversar" no perfil ou loja de alguém para começar.'}</p>
                                </div>
                            ) : linhas.map((r) => {
                                const naoLida = r.unread > 0
                                const sel = r.id === idAberta
                                return (
                                    <button key={r.id} onClick={() => trocar({ c: r.id })}
                                        className="w-full flex items-center gap-3 text-left rounded-2xl p-3 transition active:scale-[0.99]"
                                        style={{ background: sel ? `${LARANJA}1f` : cor.cinza, boxShadow: naoLida ? `inset 3px 0 0 ${LARANJA}` : undefined }}>
                                        <Foto url={avatarUrlOf(r)} nome={r.other_name || r.other_slug} loja={r.other_is_store} tamanho={46} />
                                        <span className="min-w-0 flex-1">
                                            <span className="flex items-baseline justify-between gap-2">
                                                <span className="text-[15px] truncate" style={{ fontWeight: naoLida ? 900 : 700 }}>{otherLabel(r)}</span>
                                                <span className="text-[11px] flex-shrink-0" style={{ color: naoLida ? '#16a34a' : cor.sub, fontWeight: naoLida ? 800 : 500 }}>{timeLabel(r.last_message_at)}</span>
                                            </span>
                                            <span className="flex items-center justify-between gap-2 mt-0.5">
                                                <span className="text-[13px] truncate" style={{ color: naoLida ? cor.texto : cor.sub, fontWeight: naoLida ? 700 : 400 }}>
                                                    {r.last_message ? `${r.last_sender_id === userId ? 'Você: ' : ''}${r.last_message}` : 'Conversa iniciada'}
                                                </span>
                                                {naoLida && <span className="min-w-5 h-5 px-1.5 rounded-full text-[11px] font-black flex items-center justify-center flex-shrink-0 text-white" style={{ background: '#16a34a' }}>{r.unread}</span>}
                                            </span>
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* conversa aberta */}
                    <div className={`${aberta ? 'flex' : 'hidden md:flex'} flex-col min-h-0 min-w-0 rounded-3xl p-3`} style={{ background: cor.cinza }}>
                        {aberta && userId ? (
                            <Conversa key={aberta.id} conversa={aberta} userId={userId} cor={cor} onVoltar={() => { const sobre = search.get('sobre'); if (sobre?.startsWith('flash:')) { router.push('/flash'); return } trocar({ c: null }) }} onLida={() => { carregar(); contarNaoLidas() }} />
                        ) : (
                            <div className="m-auto p-8 text-center flex flex-col items-center gap-2">
                                <MessageCircle size={40} style={{ color: cor.sub, opacity: 0.5 }} />
                                <p className="text-sm font-bold" style={{ color: cor.sub }}>Escolha uma conversa para ler e responder</p>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}

export default function ConversasScreenV4() {
    const store = useBarStore()
    return (
        <FrameV4>
            <Suspense fallback={null}>
                <ConversasInner defaultRoom={store} />
            </Suspense>
        </FrameV4>
    )
}
