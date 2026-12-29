'use client'
// Conversas da v4 (/homepage/conversas), remodelada a partir da sala compartilhada da v3 (ConversasScreen).
// Mesma lógica (banco, realtime, caixas da pessoa e das lojas, resposta, edição, apagar, reações, mídia);
// desenho novo: lista em cartões, balões laranja (meus) e cinza do tema (dos outros), campo em pílula.
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import ChatLinkPreviews from '@/components/chat/ChatLinkPreviews'
import NewConversationSheet from '@/modules/chat/ui/NewConversationSheet'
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
import { PROFILE_PUBLIC_SELECT } from '@/lib/publicColumns'
import { notifyChatMessage } from '@/lib/notifyRideStatus'
import { useBarStore } from '@/v4/telas/kind'
import FrameV4 from './FrameV4'
import { Esqueleto } from '../Esqueleto'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const LARANJA = '#f97316'
// tempo (ms) do movimento de abrir e fechar a busca: o mesmo para os dois sentidos
const DURACAO_BUSCA = 520
// as linhas pretas das abas dos donos mudam de cor (amarelo, laranja, vermelho) em laço
const LINHA_VIVA_CSS = `
@keyframes linhaViva { 0%, 100% { border-color: #f97316; } 50% { border-color: #dc2626; } }
.linha-viva { border-color: #f97316; border-style: solid; border-width: 4px; animation: linhaViva 4.5s linear infinite; }
.fileira-viva { color: #f97316; animation: filletCor 4.5s linear infinite; }
@keyframes filletCor { 0%, 100% { color: #f97316; } 50% { color: #dc2626; } }
@keyframes abLinha { 0%, 100% { stroke: #f97316; } 50% { stroke: #dc2626; } }
.ab-linha { stroke: #f97316; animation: abLinha 4.5s linear infinite; }
.busca-texto::placeholder { color: #ffffff; opacity: 1; }
.abas-rolagem { scrollbar-width: none; }
.abas-rolagem::-webkit-scrollbar { display: none; }
@media (prefers-reduced-motion: reduce) { .linha-viva, .fileira-viva, .ab-linha { animation: none; } }`
// cada dono das conversas tem a sua cor: a pessoa é laranja; as lojas seguem a ordem desta lista
const CORES_DOS_DONOS = ['#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#f43f5e']
const corDoDono = (indice: number) => CORES_DOS_DONOS[indice % CORES_DOS_DONOS.length]
// texto preto nas cores claras (amarelo e verde), branco nas demais
const textoSobreDono = (cor: string) => (cor === '#facc15' || cor === '#22c55e' ? '#000000' : '#ffffff')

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

function Foto({ url, nome, loja, tamanho, quadrado }: { url: string | null; nome: string | null; loja: boolean; tamanho: number; quadrado?: boolean }) {
    const inicial = (nome || '?').replace('@', '').charAt(0).toUpperCase()
    return (
        <span className="flex-shrink-0 overflow-hidden flex items-center justify-center text-white font-black"
            style={{ width: tamanho, height: tamanho, borderRadius: quadrado ? 0 : loja ? 14 : 999, background: url ? undefined : GRADIENT, fontSize: tamanho * 0.42 }}>
            {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : (loja ? <StoreIcon size={tamanho * 0.45} /> : inicial)}
        </span>
    )
}

// ====================== CONVERSA ======================
function Conversa({ conversa, userId, cor, onVoltar, onLida, destacar }: {
    conversa: ConversationRow
    userId: string
    cor: { texto: string; sub: string; borda: string; cinza: string; fundo: string }
    onVoltar: () => void
    onLida: () => void
    /** id de mensagem vindo da busca: a conversa rola até ela e a destaca por um instante */
    destacar?: string | null
}) {
    const [mensagens, setMensagens] = useState<Message[]>([])
    const [carregando, setCarregando] = useState(true)
    const [texto, setTexto] = useState('')
    // mensagem encontrada pela busca: rola até ela e pisca de laranja
    useEffect(() => {
        if (!destacar || mensagens.length === 0) return
        const el = document.getElementById(`msg-${destacar}`)
        if (!el) return
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.animate([{ background: 'rgba(249,115,22,0.35)' }, { background: 'rgba(249,115,22,0)' }], { duration: 2200 })
    }, [destacar, mensagens])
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

    // desce até o fim, a não ser que a conversa tenha sido aberta numa mensagem da busca (aí a rolagem fica nela)
    useEffect(() => { if (!destacar) fimRef.current?.scrollIntoView({ block: 'end' }) }, [mensagens, destacar])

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
            <div className="flex items-center gap-2.5 pb-3 flex-shrink-0" style={{ borderBottom: '1px solid #9ca3af' }}>
                <button onClick={onVoltar} aria-label="Voltar para as conversas" className="md:hidden w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-90" style={{ background: ref.cinza, border: '1px solid #9ca3af' }}>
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
            <div className="flex flex-col flex-shrink-0 overflow-hidden -mx-3 -mb-3 -mt-1" style={{ borderTop: '2px solid #000' }}>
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
                    style={{ background: anexosAbertos ? LARANJA : ref.cinza, color: anexosAbertos ? '#ffffff' : LARANJA, border: '1px solid #9ca3af' }}>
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

    const trocar = useCallback((prox: { sala?: string; c?: string | null; m?: string | null }) => {
        const p = new URLSearchParams(search.toString())
        if (prox.sala !== undefined) { if (prox.sala === 'perfil' && !defaultRoom) p.delete('sala'); else p.set('sala', prox.sala) }
        if (prox.c !== undefined) { if (prox.c) p.set('c', prox.c); else p.delete('c') }
        if (prox.m !== undefined) { if (prox.m) p.set('m', prox.m); else p.delete('m') }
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
    // Procurar: filtra a lista pelo nome da pessoa/loja e pela última mensagem
    const [buscaAberta, setBuscaAberta] = useState(false)
    const [busca, setBusca] = useState('')
    const [novaAberta, setNovaAberta] = useState(false)
    // a loja (dona) puxa conversa com quem já comprou nela: a lista de compradores abre no topo da lista
    const [compradoresAbertos, setCompradoresAbertos] = useState(false)
    const [compradores, setCompradores] = useState<any[] | null>(null)
    const abrirCompradores = async () => {
        if (!lojaAberta) return
        setCompradoresAbertos(true)
        setCompradores(null)
        const { data: pedidos } = await supabase.from('orders').select('buyer_id').eq('store_id', lojaAberta.id).not('buyer_id', 'is', null).limit(500)
        const ids = [...new Set((pedidos ?? []).map((p: any) => p.buyer_id as string))]
        if (ids.length === 0) { setCompradores([]); return }
        const { data: perfis } = await supabase.from('profiles').select(PROFILE_PUBLIC_SELECT).in('id', ids)
        setCompradores((perfis ?? []) as any[])
    }
    const comecarComComprador = async (buyerId: string) => {
        if (!lojaAberta) return
        const { data, error } = await supabase.rpc('start_store_conversation_with_buyer', { p_store: lojaAberta.id, p_buyer: buyerId })
        if (error) { toast.error(error.message); return }
        setCompradoresAbertos(false)
        await carregar()
        trocar({ c: (data as any).id })
    }
    const termo = busca.trim().toLowerCase()
    // busca de verdade (contatos, salas, participantes e o texto das mensagens), com uma pausa de 300 ms
    const [achados, setAchados] = useState<{ kind: 'contact' | 'message'; conversation_id: string; message_id: string | null; title: string | null; other_slug: string | null; other_avatar: string | null; other_is_store: boolean | null; is_group: boolean | null; snippet: string | null; sender_name: string | null; sent_at: string }[] | null>(null)
    useEffect(() => {
        if (!buscaAberta || termo.length < 2 || !userId) { setAchados(null); return }
        let vivo = true
        const t = setTimeout(async () => {
            const { data, error } = await supabase.rpc('search_my_conversations', { p_term: busca.trim(), p_limit: 40 })
            if (vivo) setAchados(error ? [] : ((data as any[]) || []))
        }, 300)
        return () => { vivo = false; clearTimeout(t) }
    }, [buscaAberta, busca, termo, userId])

    // resumo de cada dono da lista: flashs não vistos, o último flash e quem está online (respeita a visibilidade de cada um)
    const [resumoDonos, setResumoDonos] = useState<Record<string, { unseen: number; last_title: string | null; presence_profile_id: string | null }>>({})
    const [onlineDe, setOnlineDe] = useState<Record<string, boolean>>({})
    useEffect(() => {
        if (!linhas || !userId) return
        let vivo = true
        const perfis = [...new Set(linhas.filter((r) => !r.is_group && !r.other_is_store && r.other_id).map((r) => r.other_id as string))]
        const lojas = [...new Set(linhas.filter((r) => !r.is_group && r.other_is_store && r.other_id).map((r) => r.other_id as string))]
        void (async () => {
            const { data } = await supabase.rpc('get_conversation_owner_summary', { p_profile_ids: perfis, p_store_ids: lojas })
            if (!vivo) return
            const mapa: Record<string, { unseen: number; last_title: string | null; presence_profile_id: string | null }> = {}
            for (const l of ((data as any[]) || [])) mapa[`${l.owner_kind}:${l.owner_id}`] = { unseen: Number(l.unseen) || 0, last_title: l.last_title ?? null, presence_profile_id: l.presence_profile_id ?? null }
            setResumoDonos(mapa)
            const ids = [...new Set([...perfis, ...Object.values(mapa).map((m) => m.presence_profile_id).filter(Boolean) as string[]])]
            if (ids.length === 0) return
            const { data: pres } = await supabase.rpc('get_last_seen_for', { p_ids: ids })
            if (!vivo) return
            const online: Record<string, boolean> = {}
            for (const p of ((pres as any[]) || [])) online[p.profile_id] = !!p.online
            setOnlineDe(online)
        })()
        return () => { vivo = false }
    }, [linhas, userId])
    const linhasFiltradas = linhas && termo
        ? linhas.filter((r) => `${otherLabel(r)} ${r.last_message ?? ''}`.toLowerCase().includes(termo))
        : linhas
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
        { id: 'perfil', nome: profileSlug ? `@${profileSlug}` : 'Minhas conversas', foto: avatarUrl || null, loja: false, badge: naoLidasPorCaixa.perfil || 0, ativa: caixa === 'perfil', cor: corDoDono(0) },
        ...lojas.map((s, i) => ({ id: s.storeSlug, nome: s.name, foto: s.logoUrl, loja: true, badge: naoLidasPorCaixa[s.storeSlug] || 0, ativa: caixa === s.storeSlug, cor: corDoDono(i + 1) })),
    ]
    // a cor da aba ativa é a cor de fundo da lista de conversas
    const corDaLista = caixas.find((c) => c.ativa)?.cor ?? LARANJA

    return (
        <div className="flex flex-col" style={{ color: cor.texto }}>
            {novaAberta && userId && (
                <NewConversationSheet
                    me={userId}
                    onClose={() => setNovaAberta(false)}
                    onOpenConversation={async (id) => {
                        setNovaAberta(false)
                        await carregar()
                        trocar({ c: id })
                    }}
                />
            )}
            {!carregandoPerfil && !userId ? (
                <div className="rounded-3xl p-8 text-center flex flex-col items-center gap-3" style={{ background: cor.cinza }}>
                    <MessageCircle size={36} style={{ color: LARANJA }} />
                    <p className="text-base font-black">Entre na sua conta para conversar</p>
                    <Link href="/login?redirect=/homepage/conversas" className="px-6 py-3 rounded-full text-sm font-black text-white" style={{ background: GRADIENT }}>Entrar</Link>
                </div>
            ) : (
                <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[320px_minmax(0,1fr)] gap-4" style={{ height: 'calc(100dvh - var(--v4-barra-h, 0px) - var(--staging-banner-h, 0px) - 2px)', minHeight: 420 }}>
                    {/* lista de conversas */}
                    <div className={`${aberta ? 'hidden md:flex' : 'flex'} flex-col min-h-0 min-w-0 pb-2 -mx-4 md:mx-0`} style={{ background: "#ffffff" }}>
                        {/* os estilos da tela ficam aqui: têm de existir mesmo sem loja (as abas só aparecem com loja) */}
                        <style>{LINHA_VIVA_CSS}</style>
                        {/* Conversas, a busca e o + Nova ficam brancos; só o fundo de baixo segue a cor do dono */}
                        <div className="flex items-center gap-2 px-2 pt-2 pb-2 flex-shrink-0" style={{ background: caixas.length > 1 ? 'linear-gradient(90deg, #facc15, #f97316, #dc2626)' : '#ffffff' }}>
                            {/* o título fica sempre montado e encolhe para a direita enquanto a busca abre: abrir e fechar fazem o mesmo movimento, só que ao contrário */}
                            <p className="text-[20px] font-black truncate min-w-0 overflow-hidden whitespace-nowrap"
                                style={{ color: '#000000', flexGrow: buscaAberta ? 0 : 1, flexShrink: 1, flexBasis: 0, opacity: buscaAberta ? 0 : 1, transition: `flex-grow ${DURACAO_BUSCA}ms cubic-bezier(.2,.8,.2,1), opacity ${DURACAO_BUSCA / 2}ms ease` }}>{lojaAberta ? `Atendimento de ${lojaAberta.name}` : profileSlug ? `${(linhas ?? []).length > 1 ? 'Conversas' : 'Conversa'} de @${profileSlug}` : 'Conversas'}</p>
                            {/* o próprio botão de procurar fica ao lado esquerdo do + Nova e expande para a esquerda: a lupa vai para a esquerda, o input (invisível até abrir) ocupa o resto, e no lugar da lupa fica o X */}
                            <div role={buscaAberta ? undefined : 'button'} aria-label={buscaAberta ? undefined : 'Procurar'} onClick={buscaAberta ? undefined : () => setBuscaAberta(true)}
                                className="flex items-center h-9 border rounded-full overflow-hidden"
                                style={{ background: caixas.length > 1 ? '#000000' : 'linear-gradient(90deg, #f97316, #dc2626)', border: 'none', color: '#ffffff', flexGrow: buscaAberta ? 1 : 0, flexShrink: 0, flexBasis: buscaAberta ? 0 : 36, minWidth: 36, transition: `flex-grow ${DURACAO_BUSCA}ms cubic-bezier(.2,.8,.2,1), flex-basis ${DURACAO_BUSCA}ms cubic-bezier(.2,.8,.2,1)`, cursor: buscaAberta ? 'text' : 'pointer' }}>
                                <span className="w-9 h-9 flex items-center justify-center flex-shrink-0"><Search size={16} /></span>
                                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar nas conversas" aria-hidden={!buscaAberta} tabIndex={buscaAberta ? 0 : -1}
                                    className="busca-texto h-full min-w-0 flex-1 bg-transparent outline-none text-sm"
                                    style={{ color: '#ffffff', opacity: buscaAberta ? 1 : 0, transition: `opacity ${buscaAberta ? DURACAO_BUSCA * 0.6 : 200}ms ease ${buscaAberta ? DURACAO_BUSCA * 0.4 : 0}ms` }} />
                                {buscaAberta && (
                                    <button type="button" aria-label="Fechar busca" onClick={() => { setBuscaAberta(false); setBusca('') }} className="w-9 h-9 flex items-center justify-center flex-shrink-0"><X size={16} /></button>
                                )}
                            </div>
                            <button onClick={() => (lojaAberta ? abrirCompradores() : setNovaAberta(true))} className="flex items-center gap-1 px-3 h-9 rounded-full text-xs font-black flex-shrink-0" style={{ background: caixas.length > 1 ? '#000000' : 'linear-gradient(90deg, #f97316, #dc2626)', color: '#ffffff' }}><Plus size={14} strokeWidth={3} /> Nova</button>
                        </div>

                        {caixas.length > 1 && <AbasDosDonos caixas={caixas} trocar={trocar} />}

                        {compradoresAbertos && lojaAberta && (
                            <div className="flex flex-col gap-2 p-3 flex-shrink-0" style={{ background: '#ffffff' }}>
                                <div className="flex items-center justify-between">
                                    <p className="text-sm font-black" style={{ color: '#000000' }}>Chamar um cliente</p>
                                    <button aria-label="Fechar" onClick={() => setCompradoresAbertos(false)} className="w-9 h-9 flex items-center justify-center rounded-full"><X size={16} /></button>
                                </div>
                                {compradores === null && <Esqueleto className="h-[52px] w-full rounded-2xl" />}
                                {compradores !== null && compradores.length === 0 && <p className="text-sm" style={{ color: '#6b7280' }}>Quando alguém comprar na loja, ele aparece aqui.</p>}
                                {(compradores ?? []).map((pf: any) => (
                                    <button key={pf.id} onClick={() => comecarComComprador(pf.id)} className="flex items-center gap-3 p-2 rounded-2xl text-left" style={{ background: '#f3f4f6' }}>
                                        <Foto url={pf.avatar_url ?? null} nome={pf.name ?? pf.profileSlug} loja={false} tamanho={36} />
                                        <span className="min-w-0"><span className="block text-sm font-black truncate" style={{ color: '#000000' }}>{pf.name || `@${pf.profileSlug}`}</span>{pf.profileSlug && <span className="block text-xs truncate" style={{ color: '#6b7280' }}>@{pf.profileSlug}</span>}</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 py-2" style={{ background: "#ffffff", borderRadius: '0 0 0 0' }}>
                            {buscaAberta && termo.length >= 2 ? (
                                achados === null ? (
                                    [0, 1, 2].map((i) => <Esqueleto key={i} className="h-[60px] w-full rounded-2xl flex-shrink-0" />)
                                ) : achados.length === 0 ? (
                                    <p className="text-center text-sm p-6" style={{ color: cor.sub }}>Nada encontrado para &ldquo;{busca.trim()}&rdquo;.</p>
                                ) : (<>
                                    {achados.some((a) => a.kind === 'contact') && <p className="text-[11px] font-black uppercase tracking-wide mt-1" style={{ color: cor.sub }}>Conversas e pessoas</p>}
                                    {achados.filter((a) => a.kind === 'contact').map((a) => (
                                        <button key={`c-${a.conversation_id}`} onClick={() => trocar({ c: a.conversation_id, m: null })}
                                            className="w-full flex items-center gap-3 text-left rounded-2xl p-3 transition active:scale-[0.99]" style={{ background: cor.cinza }}>
                                            <Foto url={a.other_avatar} nome={a.title || ''} loja={!!a.other_is_store} tamanho={42} />
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[15px] font-black truncate">{a.title || 'Conversa'}</span>
                                                <span className="block text-[12px] truncate" style={{ color: cor.sub }}>{a.is_group ? 'Sala' : a.other_slug ? `@${a.other_slug}` : ''}</span>
                                            </span>
                                        </button>
                                    ))}
                                    {achados.some((a) => a.kind === 'message') && <p className="text-[11px] font-black uppercase tracking-wide mt-2" style={{ color: cor.sub }}>Mensagens</p>}
                                    {achados.filter((a) => a.kind === 'message').map((a) => (
                                        <button key={`m-${a.message_id}`} onClick={() => trocar({ c: a.conversation_id, m: a.message_id })}
                                            className="w-full text-left rounded-2xl p-3 transition active:scale-[0.99]" style={{ background: cor.cinza }}>
                                            <span className="flex items-baseline justify-between gap-2">
                                                <span className="text-[14px] font-black truncate">{a.title || 'Conversa'}</span>
                                                <span className="text-[11px] flex-shrink-0" style={{ color: cor.sub }}>{new Date(a.sent_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</span>
                                            </span>
                                            <span className="block text-[13px] mt-0.5 line-clamp-2" style={{ color: cor.sub }}>
                                                {a.sender_name ? `${a.sender_name}: ` : ''}{a.snippet}
                                            </span>
                                        </button>
                                    ))}
                                </>)
                            ) : linhas === null ? (
                                [0, 1, 2, 3].map((i) => <Esqueleto key={i} className="h-[68px] w-full rounded-2xl flex-shrink-0" />)
                            ) : termo && linhasFiltradas && linhasFiltradas.length === 0 ? (
                                <p className="text-center text-sm p-6" style={{ color: cor.sub }}>Nenhuma conversa encontrada para &ldquo;{busca}&rdquo;.</p>
                            ) : linhas && linhas.length === 0 ? (
                                <div className="p-8 text-center flex flex-col items-center gap-2 rounded-3xl" style={{ background: cor.cinza }}>
                                    <span className="w-14 h-14 rounded-full flex items-center justify-center text-white" style={{ background: GRADIENT }}><MessageCircle size={26} /></span>
                                    <p className="text-sm font-black">Nenhuma conversa ainda</p>
                                    <p className="text-xs" style={{ color: cor.sub }}>{lojaAberta ? 'Quando um cliente chamar a loja, a conversa aparece aqui.' : 'Toque em "Conversar" no perfil ou loja de alguém para começar.'}</p>
                                </div>
                            ) : (linhasFiltradas ?? []).map((r) => {
                                const naoLida = r.unread > 0
                                const sel = r.id === idAberta
                                // o dono da conversa: a pessoa ou a loja (o resumo traz os flashs não vistos e o último flash)
                                const dono = r.is_group ? null : resumoDonos[`${r.other_is_store ? 'store' : 'profile'}:${r.other_id}`]
                                const presenca = r.other_is_store ? dono?.presence_profile_id ?? null : r.other_id
                                const online = !!(presenca && onlineDe[presenca])
                                const foto = avatarUrlOf(r)
                                return (
                                    <button key={r.id} onClick={() => trocar({ c: r.id })}
                                        className="w-full flex items-stretch text-left rounded-none transition active:scale-[0.99] overflow-hidden"
                                        style={{ background: sel ? `${LARANJA}33` : cor.cinza, boxShadow: naoLida ? `inset 4px 0 0 ${LARANJA}` : undefined }}>
                                        {/* foto quadrada: borda verde = online, vermelha = offline; número = flashs que eu ainda não vi */}
                                        <span className="relative flex-shrink-0 overflow-visible" style={{ width: 76, minHeight: 76 }}>
                                            <span className="absolute inset-0 overflow-hidden flex items-center justify-center text-white font-black text-[18px]"
                                                style={{ background: r.other_is_store ? '#f97316' : '#64748b', border: `3px solid ${online ? '#16a34a' : '#dc2626'}` }}>
                                                {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : (r.other_name || r.other_slug || '?').slice(0, 1).toUpperCase()}
                                            </span>
                                            {dono && dono.unseen > 0 && (
                                                <span className="absolute bottom-0 right-0 min-w-[22px] h-[22px] px-1 flex items-center justify-center text-[11px] font-black text-white" style={{ background: '#000000' }}>
                                                    {dono.unseen > 99 ? '99+' : dono.unseen}
                                                </span>
                                            )}
                                        </span>
                                        <span className="min-w-0 flex-1 px-3 py-2 flex flex-col justify-center">
                                            <span className="flex items-baseline justify-between gap-2">
                                                <span className="text-[15px] truncate" style={{ fontWeight: naoLida ? 900 : 700 }}>{otherLabel(r)}</span>
                                                <span className="text-[11px] flex-shrink-0" style={{ color: naoLida ? '#16a34a' : cor.sub, fontWeight: naoLida ? 800 : 500 }}>{timeLabel(r.last_message_at)}</span>
                                            </span>
                                            {dono?.last_title && (
                                                <span className="text-[13px] truncate underline" style={{ color: '#2563eb', fontWeight: 600 }}>{dono.last_title}</span>
                                            )}
                                            <span className="flex items-center justify-between gap-2">
                                                <span className="text-[13px] truncate" style={{ color: naoLida ? cor.texto : cor.sub, fontWeight: naoLida ? 700 : 400 }}>
                                                    {r.last_message ? `${r.last_sender_id === userId ? 'Você: ' : ''}${r.last_message}` : 'Conversa iniciada'}
                                                </span>
                                                {naoLida && <span className="min-w-5 h-5 px-1.5 flex items-center justify-center text-[11px] font-black flex-shrink-0 text-white" style={{ background: '#16a34a' }}>{r.unread}</span>}
                                            </span>
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* conversa aberta */}
                    <div className={`${aberta ? 'flex' : 'hidden md:flex'} flex-col min-h-0 min-w-0 rounded-3xl p-3 mt-[2px] -mx-[14px] overflow-hidden`} style={{ background: cor.cinza, border: '2px solid #000000' }}>
                        {aberta && userId ? (
                            <Conversa key={aberta.id} conversa={aberta} userId={userId} cor={cor} destacar={search.get('m')} onVoltar={() => { const sobre = search.get('sobre'); if (sobre?.startsWith('flash:')) { router.push('/flash'); return } trocar({ c: null }) }} onLida={() => { carregar(); contarNaoLidas() }} />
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

// as abas dos donos: o contorno da aba selecionada e a linha de baixo são UM desenho SVG (curvas de concordância perfeitas, sem pontas quadradas)
function AbasDosDonos({ caixas, trocar }: { caixas: any[]; trocar: (x: { sala?: string; c?: string | null; m?: string | null }) => void }) {
    const wrap = useRef<HTMLDivElement>(null)
    const botoes = useRef<(HTMLButtonElement | null)[]>([])
    const [geo, setGeo] = useState<{ w: number; h: number; tabs: { x: number; w: number }[] }>({ w: 0, h: 44, tabs: [] })
    useLayoutEffect(() => {
        const el = wrap.current
        if (!el) return
        const medir = () => setGeo({ w: el.clientWidth, h: el.clientHeight, tabs: botoes.current.map((b) => ({ x: b?.offsetLeft ?? 0, w: b?.offsetWidth ?? 0 })) })
        medir()
        const ro = new ResizeObserver(medir)
        ro.observe(el)
        return () => ro.disconnect()
    }, [caixas])
    const i = caixas.findIndex((c) => c.ativa)
    useEffect(() => {
        // a aba escolhida sempre aparece inteira na faixa que rola para o lado
        if (i >= 0) botoes.current[i]?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
    }, [i])
    const T = 4 // espessura da linha
    const RAIO = 16 // canto de cima
    const F = 12 // curva de baixo
    const topo = T / 2
    const base = geo.h - T / 2
    let linha = `M 0 ${base} L ${geo.w} ${base}`
    let fundo = ''
    if (i >= 0 && geo.tabs[i] && geo.w) {
        const xL = geo.tabs[i].x
        const xR = xL + geo.tabs[i].w
        const cima = `A ${RAIO} ${RAIO} 0 0 1`
        const entrada = xL > 0
            ? `M 0 ${base} L ${xL - F} ${base} A ${F} ${F} 0 0 0 ${xL} ${base - F} L ${xL} ${topo + RAIO} ${cima} ${xL + RAIO} ${topo}`
            : `M ${xL} ${topo + RAIO} ${cima} ${xL + RAIO} ${topo}`
        linha = `${entrada} L ${xR - RAIO} ${topo} ${cima} ${xR} ${topo + RAIO} L ${xR} ${base - F} A ${F} ${F} 0 0 0 ${xR + F} ${base} L ${geo.w} ${base}`
        fundo = `M ${xL} ${geo.h} L ${xL} ${topo + RAIO} ${cima} ${xL + RAIO} ${topo} L ${xR - RAIO} ${topo} ${cima} ${xR} ${topo + RAIO} L ${xR} ${geo.h} Z`
    }
    return (
        <div className="abas-rolagem flex-shrink-0 overflow-x-auto" style={{ background: 'linear-gradient(90deg, #facc15, #f97316, #dc2626)' }}>
        <div ref={wrap} className="relative flex flex-nowrap gap-1.5 items-end w-max">
            <style>{LINHA_VIVA_CSS}</style>
            <svg aria-hidden width={geo.w} height={geo.h} className="absolute left-0 bottom-0 pointer-events-none" style={{ zIndex: 0, overflow: 'visible' }}>
                <defs>
                    <linearGradient id="faixaAbasGrad" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#facc15" />
                        <stop offset="50%" stopColor="#f97316" />
                        <stop offset="100%" stopColor="#dc2626" />
                    </linearGradient>
                </defs>
                {fundo && <path d={fundo} fill="#ffffff" stroke="none" />}
            </svg>
            {caixas.map((c, k) => (
                <button key={c.id} ref={(el) => { botoes.current[k] = el }} onClick={() => trocar({ sala: c.id, c: null })} aria-pressed={c.ativa}
                    className="relative flex items-center gap-2.5 h-11 pl-3.5 pr-4 rounded-t-2xl text-[12.5px] font-black whitespace-nowrap flex-shrink-0 transition active:scale-95"
                    style={{ zIndex: 1, background: c.ativa ? 'transparent' : '#000000', color: c.ativa ? '#000000' : '#ffffff', border: 'none' }}>
                    <Foto url={c.foto} nome={c.nome} loja={c.loja} tamanho={34} />
                    <span className="max-w-[140px] truncate">{c.nome}</span>
                    {c.badge > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black text-white flex items-center justify-center" style={{ background: '#16a34a' }}>{c.badge > 99 ? '99+' : c.badge}</span>}
                </button>
            ))}
        </div>
        </div>
    )
}

export default function ConversasScreenV4() {
    const store = useBarStore()
    return (
        <FrameV4>
            {/* a faixa de cima da página (pt-4 da moldura) fica para trás: a cor laranja das abas começa no topo */}
            <div style={{ marginTop: -16 }}>
                {/* a sala de chat não tem a divisória cinza em cima da barra de baixo (só enquanto esta tela está aberta) */}
                <style>{'[data-v4-barra] { border-top-color: transparent !important; }'}</style>
                <Suspense fallback={null}>
                    <ConversasInner defaultRoom={store} />
                </Suspense>
            </div>
        </FrameV4>
    )
}
