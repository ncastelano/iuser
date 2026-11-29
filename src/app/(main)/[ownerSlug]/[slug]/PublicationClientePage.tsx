// app/(main)/[ownerSlug]/[slug]/PublicationClientPage.tsx

'use client'

import ReportButton from '@/components/moderation/ReportButton'
import { profileLabel } from '@/lib/profileDisplay'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useRef } from 'react'
import { supabase } from '@/lib/supabase/client'
import { Spinner } from '@/components/Spinner'
import {
    ArrowLeft,
    Store,
    Calendar,
    Eye,
    User,
    Share2,
    MessageCircle,
    Heart,
    Send,
    LogIn,
    X,
    Trash2,
} from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { handleShareLink } from '@/lib/share'
import { getAvatarUrl } from '@/lib/avatar'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from '@/lib/toast'
import { getWhatsAppLink } from '@/lib/whatsapp'
import PlanAvatarRing from '@/components/PlanAvatarRing'
import { trackProductView } from '@/lib/trackProductView'
import { trackProfileVisit } from '@/lib/trackProfileVisit'
import { flashGradient, setLiked, shortCount } from '@/modules/flash'

// ===== TIPOS =====
interface PublicationWithOwner {
    id: string
    name: string
    slug: string
    description: string | null
    image_url: string | null
    view_count: number | null
    created_at: string
    store_id: string
    owner_id?: string | null
    show_whatsapp: boolean
    // publicação de PESSOA (sem loja): quem publicou
    author?: { id: string; name: string; profileSlug: string; avatar_url: string | null } | null
    store?: {
        id: string
        name: string
        storeSlug: string
        logo_url: string | null
        whatsapp: string | null
        show_whatsapp: boolean | null
    } | null
}

interface Comment {
    id: string
    content: string
    profile_id: string
    created_at: string
    updated_at: string
    comment_type: 'publication'
    publication_id: string
    profile_target_id: null
    parent_comment_id: string | null
    profiles?: {
        id: string
        name: string
        avatar_url: string | null
        profileSlug: string
    }
    replies?: Comment[]
    like_count?: number
    is_liked?: boolean
}

interface PublicationClientPageProps {
    ownerSlug: string
    slug: string
    colors: any
    bgMode: string
    customBgUrl?: string | null
    profileSlug?: string | null
    avatarUrl?: string | null
    profileLoading?: boolean
}

function countAllComments(list: Comment[]): number {
    return list.reduce((n, c) => n + 1 + countAllComments(c.replies || []), 0)
}

export function PublicationClientPage({
    ownerSlug,
    slug,
    colors,
    bgMode,
    customBgUrl,
    profileSlug,
    avatarUrl,
    profileLoading = false
}: PublicationClientPageProps) {
    const router = useRouter()
    const { userId: currentUserId } = useProfile()
    // APAGAR A PUBLICAÇÃO (29/11/2026): o dono apaga por aqui mesmo (antes só pela lista do perfil); pede confirmação na própria tela
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)

    const [loading, setLoading] = useState(true)
    const [publication, setPublication] = useState<PublicationWithOwner | null>(null)
    const [error, setError] = useState<string | null>(null)

    // ===== COMMENT STATES =====
    const [comments, setComments] = useState<Comment[]>([])
    const [loadingComments, setLoadingComments] = useState(false)
    const [commentContent, setCommentContent] = useState('')
    const [submittingComment, setSubmittingComment] = useState(false)
    const [replyTo, setReplyTo] = useState<Comment | null>(null)
    const [expandedComments, setExpandedComments] = useState<Set<string>>(new Set())
    // v3: mostra poucos comentários e abre aos poucos; ordena por curtidas ou por data
    const [commentsShown, setCommentsShown] = useState(3)
    const [commentSort, setCommentSort] = useState<'top' | 'recent'>('top')

    // Vindo de "Meus comentários" (?comentario=<id>&de=meus-comentarios): a câmera vai até o comentário e ele é destacado;
    // o "voltar" retorna ao painel (onde a pessoa estava)
    const [focusCommentId, setFocusCommentId] = useState<string | null>(null)
    const [highlightId, setHighlightId] = useState<string | null>(null)
    const focusedRef = useRef(false)
    useEffect(() => {
        const q = new URLSearchParams(window.location.search)
        setFocusCommentId(q.get('comentario'))
    }, [])
    // Volta para a página de onde a pessoa veio (lista, Flash, Radar, comentários...); só quem abriu o link direto cai no perfil.
    const goBack = () => { if (window.history.length > 1) router.back(); else router.push(`/${ownerSlug}`) }

    useEffect(() => {
        if (!focusCommentId || focusedRef.current || comments.length === 0) return
        // o comentário pode ser uma resposta: acha o caminho até ele (as respostas dos pais precisam estar abertas)
        const path: string[] = []
        const find = (list: Comment[], trail: string[]): boolean => {
            for (const c of list) {
                if (c.id === focusCommentId) { path.push(...trail); return true }
                if (c.replies?.length && find(c.replies, [...trail, c.id])) return true
            }
            return false
        }
        if (!find(comments, [])) return
        focusedRef.current = true
        setCommentSort('recent')
        setCommentsShown(Math.max(comments.length, 3))
        if (path.length > 0) setExpandedComments((prev) => new Set([...Array.from(prev), ...path]))
        // sem "cleanup" de propósito: os comentários podem ser recarregados logo depois (login, curtidas) e isso cancelaria o movimento
        setTimeout(() => {
            const el = document.getElementById(`comment-${focusCommentId}`)
            if (!el) return
            el.scrollIntoView({ behavior: 'smooth', block: 'center' })
            setHighlightId(focusCommentId)
            setTimeout(() => setHighlightId(null), 4500)
        }, 600)
    }, [focusCommentId, comments])

    // ===== CONTA A VISITA (publicação + perfil de quem publicou, quando é de pessoa) =====
    useEffect(() => {
        const id = publication?.id
        if (!id || profileLoading) return
        const ownerId = publication?.owner_id ?? null
        if (currentUserId && ownerId && currentUserId === ownerId) return
        trackProductView(id).then(total => {
            if (total !== null) setPublication(prev => (prev ? { ...prev, view_count: total } : prev))
        })
        if (!publication?.store_id && ownerId) trackProfileVisit(ownerId, currentUserId)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [publication?.id, profileLoading, currentUserId])

    // ===== OUTRAS PUBLICAÇÕES DA MESMA LOJA =====
    const [otherPublications, setOtherPublications] = useState<{
        id: string
        name: string
        slug: string
        image_url: string | null
    }[]>([])

    // Curtidas da publicação (tabela `likes`; o contador sobe/desce por gatilho do banco)
    const [likeCount, setLikeCount] = useState(0)
    const [liked, setLiked_] = useState(false)

    const GRADIENT = '#f97316'

    // ========== CARREGAR PUBLICAÇÃO ==========
    useEffect(() => {
        const fetchPublication = async () => {
            if (!slug) return

            setLoading(true)
            setError(null)

            try {
                let { data: pubData, error: pubErr } = await supabase
                    .from('products')
                    .select(`
                        id,
                        name,
                        slug,
                        description,
                        image_url,
                        view_count,
                        created_at,
                        store_id,
                        owner_id,
                        show_whatsapp
                    `)
                    .eq('slug', slug)
                    .eq('listing_type', 'publication')
                    .maybeSingle()

                if (pubErr || !pubData) {
                    const { data: pubById, error: byIdErr } = await supabase
                        .from('products')
                        .select(`
                            id,
                            name,
                            slug,
                            description,
                            image_url,
                            view_count,
                            created_at,
                            store_id,
                            owner_id,
                            show_whatsapp
                        `)
                        .eq('id', slug)
                        .eq('listing_type', 'publication')
                        .maybeSingle()

                    if (byIdErr || !pubById) {
                        throw new Error('Publicação não encontrada')
                    }

                    pubData = pubById
                }

                // Buscar dados da loja dona da publicação
                let storeData = null
                if (pubData?.store_id) {
                    const { data: store } = await supabase
                        .from('stores')
                        .select('id, name, "storeSlug", logo_url, show_whatsapp')
                        .eq('id', pubData.store_id)
                        .maybeSingle()
                    // Telefone da loja só por RPC (exige login)
                    const { data: storeWa } = store ? await supabase.rpc('get_store_whatsapp', { p_store: store.id }) : { data: null }
                    storeData = store
                        ? {
                            ...store,
                            whatsapp: (storeWa as string | null) || null,
                            logo_url: store.logo_url
                                ? supabase.storage.from('store-logos').getPublicUrl(store.logo_url).data.publicUrl
                                : null,
                        }
                        : null
                }

                // Publicação de PESSOA (sem loja): busca quem publicou (só colunas públicas)
                let authorData: PublicationWithOwner['author'] = null
                if (!pubData?.store_id && pubData?.owner_id) {
                    const { data: au } = await supabase.from('profiles').select('id, name, "profileSlug", avatar_url').eq('id', pubData.owner_id).maybeSingle()
                    authorData = au ? { id: au.id, name: au.name, profileSlug: au.profileSlug, avatar_url: au.avatar_url } : null
                }

                const publicationWithOwner = {
                    ...pubData,
                    author: authorData,
                    store: storeData
                }

                setPublication(publicationWithOwner)

                if (pubData?.id) {
                    await loadPublicationComments(pubData.id)
                }

            } catch (err: any) {
                console.error('Erro ao carregar publicação:', err)
                setError(err.message || 'Publicação não encontrada')
            } finally {
                setLoading(false)
            }
        }

        fetchPublication()
    }, [slug])

    // ===== CURTIDAS (total + se EU curti) =====
    useEffect(() => {
        const id = publication?.id
        if (!id) return
        let on = true
        ;(async () => {
            const { count } = await supabase.from('likes').select('profile_id', { count: 'exact', head: true }).eq('publication_id', id)
            if (on) setLikeCount(count || 0)
            if (currentUserId) {
                const { data } = await supabase.from('likes').select('profile_id').eq('publication_id', id).eq('profile_id', currentUserId).maybeSingle()
                if (on) setLiked_(!!data)
            } else if (on) setLiked_(false)
        })()
        return () => { on = false }
    }, [publication?.id, currentUserId])

    const toggleLike = async () => {
        if (!publication) return
        if (!currentUserId) { toast.info('Entre na sua conta para curtir.'); router.push(`/login?redirect=${encodeURIComponent(window.location.pathname)}`); return }
        const next = !liked
        setLiked_(next); setLikeCount((n) => Math.max(0, n + (next ? 1 : -1)))
        try { await setLiked({ kind: 'publication', id: publication.id }, currentUserId, next) } catch { setLiked_(!next); setLikeCount((n) => Math.max(0, n + (next ? -1 : 1))); toast.error('Não foi possível curtir.') }
    }

    // ===== OUTRAS PUBLICAÇÕES DE QUEM PUBLICOU (loja ou pessoa) =====
    useEffect(() => {
        const storeId = publication?.store_id
        const ownerId = publication?.owner_id
        const currentId = publication?.id
        if ((!storeId && !ownerId) || !currentId) {
            setOtherPublications([])
            return
        }

        let isMounted = true

        let q = supabase
            .from('products')
            .select('id, name, slug, image_url')
        q = storeId ? q.eq('store_id', storeId) : q.eq('owner_id', ownerId!).is('store_id', null)
        q
            .eq('listing_type', 'publication')
            .neq('id', currentId)
            .order('created_at', { ascending: false })
            .limit(12)
            .then(({ data }) => {
                if (isMounted) setOtherPublications(data || [])
            })

        return () => { isMounted = false }
    }, [publication?.store_id, publication?.owner_id, publication?.id])

    // ========== CARREGAR COMENTÁRIOS ==========
    const loadPublicationComments = async (publicationId: string) => {
        try {
            setLoadingComments(true)
            // Uma consulta com todos os comentários da publicação (respostas e respostas de respostas) e as curtidas em lote:
            // a árvore é montada aqui. (Antes eram 2 consultas por comentário e só 1 nível de resposta.)
            const { data, error } = await supabase
                .from('comments')
                .select(`
                    *,
                    profiles:profile_id (
                        id,
                        name,
                        avatar_url,
                        profileSlug
                    )
                `)
                .eq('publication_id', publicationId)
                .order('created_at', { ascending: true })

            if (error) throw error
            const rows = (data || []) as any[]

            const counts = new Map<string, number>()
            const mine = new Set<string>()
            const ids = rows.map((r) => r.id as string)
            for (let i = 0; i < ids.length; i += 100) {
                const { data: likes } = await supabase
                    .from('comment_likes')
                    .select('comment_id, profile_id')
                    .in('comment_id', ids.slice(i, i + 100))
                for (const l of (likes || []) as { comment_id: string; profile_id: string }[]) {
                    counts.set(l.comment_id, (counts.get(l.comment_id) || 0) + 1)
                    if (currentUserId && l.profile_id === currentUserId) mine.add(l.comment_id)
                }
            }

            const byId = new Map<string, Comment>()
            for (const r of rows) byId.set(r.id, { ...r, like_count: counts.get(r.id) || 0, is_liked: mine.has(r.id), replies: [] })
            const roots: Comment[] = []
            for (const c of byId.values()) {
                const parent = c.parent_comment_id ? byId.get(c.parent_comment_id) : null
                if (parent) parent.replies!.push(c)
                else roots.push(c)
            }
            // comentários principais: mais recentes primeiro (como antes); respostas: em ordem de conversa
            roots.reverse()
            setComments(roots)
        } catch (error) {
            console.error('Erro ao carregar comentários:', error)
        } finally {
            setLoadingComments(false)
        }
    }

    // ========== ADICIONAR COMENTÁRIO ==========
    const handleAddComment = async () => {
        if (!currentUserId) {
            toast.error('Faça login para comentar')
            return
        }

        if (!commentContent.trim() || !publication) return

        setSubmittingComment(true)
        try {
            const insertData: any = {
                content: commentContent.trim(),
                profile_id: currentUserId,
                comment_type: 'publication',
                publication_id: publication.id,
            }

            if (replyTo) {
                insertData.parent_comment_id = replyTo.id
            }

            const { data, error } = await supabase
                .from('comments')
                .insert(insertData)
                .select(`
                    *,
                    profiles:profile_id (
                        id,
                        name,
                        avatar_url,
                        profileSlug
                    )
                `)
                .single()

            if (error) throw error

            const newComment = {
                ...data,
                like_count: 0,
                is_liked: false,
                replies: []
            }

            if (replyTo) {
                const addReply = (list: Comment[]): Comment[] => list.map(c =>
                    c.id === replyTo.id
                        ? { ...c, replies: [...(c.replies || []), newComment] }
                        : { ...c, replies: addReply(c.replies || []) })
                setComments(prev => addReply(prev))
                setExpandedComments(prev => new Set(prev).add(replyTo.id))
                setReplyTo(null)
                toast.success('Resposta adicionada!')
            } else {
                setComments(prev => [newComment, ...prev])
                toast.success('Comentário adicionado!')
            }

            setCommentContent('')
        } catch (error: any) {
            toast.error('Erro ao comentar: ' + error.message)
        } finally {
            setSubmittingComment(false)
        }
    }

    // ========== DELETAR COMENTÁRIO ==========
    // Confirmação no próprio comentário (o confirm() do navegador some em alguns aparelhos/navegadores embutidos)
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
    const handleDeleteComment = async (commentId: string) => {
        setConfirmDeleteId(null)
        try {
            const { error } = await supabase
                .from('comments')
                .delete()
                .eq('id', commentId)

            if (error) throw error

            const removeFrom = (list: Comment[]): Comment[] => list.filter(c => c.id !== commentId).map(c => ({ ...c, replies: removeFrom(c.replies || []) }))
            setComments(prev => removeFrom(prev))
            toast.success('Comentário excluído')
        } catch (error: any) {
            toast.error('Erro ao excluir: ' + error.message)
        }
    }

    // ========== CURTIR COMENTÁRIO ==========
    const handleLikeComment = async (commentId: string) => {
        if (!currentUserId) {
            toast.error('Faça login para curtir')
            return
        }

        try {
            const { data: existing } = await supabase
                .from('comment_likes')
                .select('id')
                .eq('comment_id', commentId)
                .eq('profile_id', currentUserId)
                .maybeSingle()

            if (existing) {
                const { error } = await supabase
                    .from('comment_likes')
                    .delete()
                    .eq('comment_id', commentId)
                    .eq('profile_id', currentUserId)

                if (error) throw error

                const updateComment = (comments: Comment[]): Comment[] => {
                    return comments.map(c => {
                        if (c.id === commentId) {
                            return { ...c, is_liked: false, like_count: Math.max(0, (c.like_count || 0) - 1) }
                        }
                        if (c.replies) {
                            return { ...c, replies: updateComment(c.replies) }
                        }
                        return c
                    })
                }

                setComments(prev => updateComment(prev))
            } else {
                const { error } = await supabase
                    .from('comment_likes')
                    .insert({
                        comment_id: commentId,
                        profile_id: currentUserId
                    })

                if (error) throw error

                const updateComment = (comments: Comment[]): Comment[] => {
                    return comments.map(c => {
                        if (c.id === commentId) {
                            return { ...c, is_liked: true, like_count: (c.like_count || 0) + 1 }
                        }
                        if (c.replies) {
                            return { ...c, replies: updateComment(c.replies) }
                        }
                        return c
                    })
                }

                setComments(prev => updateComment(prev))
            }
        } catch (error: any) {
            toast.error('Erro ao curtir: ' + error.message)
        }
    }

    // ========== RENDER COMENTÁRIO ==========
    const renderCommentTree = (commentsList: Comment[], depth = 0) => {
        const isReply = depth > 0
        return commentsList.map((comment) => {
            const isBeingReplied = replyTo?.id === comment.id

            return (
                <div
                    key={comment.id}
                    id={`comment-${comment.id}`}
                    className={isReply ? (depth <= 2 ? 'ml-6' : '') : ''}
                    style={highlightId === comment.id ? { borderRadius: 16, background: '#f9731622', boxShadow: '0 0 0 2px #f97316, 0 0 22px #f9731666', transition: 'all .4s ease' } : { transition: 'all .6s ease' }}
                >
                    <div className={'flex gap-2.5 py-2 rounded-xl'} style={(isBeingReplied ? { background: '#f9731612' } : undefined)}>
                        <a
                            href={comment.profiles?.profileSlug ? `/${comment.profiles.profileSlug}` : undefined}
                            aria-label={`Ver perfil de ${profileLabel(comment.profiles)}`}
                            className="flex-shrink-0 self-start"
                        >
                        <PlanAvatarRing userId={comment.profile_id}>
                        <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0" style={{ background: 'rgba(255,255,255,0.1)' }}>
                            {comment.profiles?.avatar_url ? (
                                <img src={getAvatarUrl(supabase, comment.profiles.avatar_url) || ''} alt="" className="w-full h-full object-cover" />
                            ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                    <User size={14} style={{ color: colors.textSecondary }} />
                                </div>
                            )}
                        </div>
                        </PlanAvatarRing>
                        </a>

                        <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between flex-wrap gap-1">
                                <div className="flex items-center gap-2">
                                    <a
                                        href={comment.profiles?.profileSlug ? `/${comment.profiles.profileSlug}` : undefined}
                                        className="text-sm font-bold hover:underline"
                                        style={{ color: colors.textPrimary }}
                                    >
                                        {profileLabel(comment.profiles)}
                                    </a>
                                    <span className="text-[10px]" style={{ color: colors.textSecondary }}>
                                        {formatDistanceToNow(new Date(comment.created_at), {
                                            addSuffix: true,
                                            locale: ptBR
                                        })}
                                    </span>
                                </div>
                                {currentUserId === comment.profile_id && (
                                    confirmDeleteId === comment.id ? (
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                onClick={() => handleDeleteComment(comment.id)}
                                                className="px-3 py-1.5 rounded-full text-xs font-black text-white"
                                                style={{ background: '#ef4444' }}
                                            >
                                                Excluir
                                            </button>
                                            <button
                                                onClick={() => setConfirmDeleteId(null)}
                                                className="px-3 py-1.5 rounded-full text-xs font-bold"
                                                style={{ color: colors.textSecondary, border: `1px solid ${colors.border}` }}
                                            >
                                                Cancelar
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            onClick={() => setConfirmDeleteId(comment.id)}
                                            aria-label="Excluir meu comentário"
                                            title="Excluir meu comentário"
                                            className="w-9 h-9 rounded-full flex items-center justify-center transition hover:scale-105"
                                            style={{ background: '#ef444414' }}
                                        >
                                            <Trash2 size={16} style={{ color: '#ef4444' }} />
                                        </button>
                                    )
                                )}
                            </div>

                            <p className="text-sm mt-1 leading-relaxed" style={{ color: colors.textPrimary }}>
                                {comment.content}
                            </p>

                            <div className="flex items-center gap-4 mt-2">
                                <button
                                    onClick={() => handleLikeComment(comment.id)}
                                    className="flex items-center gap-1 text-xs transition hover:opacity-70"
                                    style={{ color: comment.is_liked ? '#ef4444' : colors.textSecondary }}
                                >
                                    <Heart size={12} fill={comment.is_liked ? '#ef4444' : 'none'} />
                                    <span>{comment.like_count || 0}</span>
                                </button>

                                <button
                                    onClick={() => {
                                        if (!currentUserId) {
                                            toast.error('Faça login para responder')
                                            return
                                        }
                                        if (replyTo?.id === comment.id) {
                                            setReplyTo(null)
                                            setCommentContent('')
                                        } else {
                                            setReplyTo(comment)
                                            setCommentContent('')
                                        }
                                    }}
                                    className="flex items-center gap-1 text-xs transition hover:opacity-70"
                                    style={{
                                        color: isBeingReplied ? '#ef4444' : '#f97316',
                                        fontWeight: isBeingReplied ? 'bold' : 'normal',
                                    }}
                                >
                                    <MessageCircle size={12} />
                                    {isBeingReplied ? 'Cancelar' : 'Responder'}
                                </button>
                                <ReportButton type="comment" id={comment.id} authorId={comment.profile_id} size={12} label="Denunciar" className="text-xs" />
                            </div>
                        </div>
                    </div>

                    {isBeingReplied && (
                        <div className="mt-2 ml-11 animate-slide-up">
                            <div className="flex items-center justify-between px-3 py-1.5 rounded-lg mb-2" style={{
                                background: 'rgba(249, 115, 22, 0.08)',
                                border: `1px solid rgba(249, 115, 22, 0.2)`,
                            }}>
                                <span className="text-xs" style={{ color: colors.textSecondary }}>
                                    Respondendo a <strong>{profileLabel(comment.profiles)}</strong>
                                </span>
                                <button
                                    onClick={() => {
                                        setReplyTo(null)
                                        setCommentContent('')
                                    }}
                                    className="p-1 rounded hover:bg-white/10 transition"
                                >
                                    <X size={14} style={{ color: colors.textSecondary }} />
                                </button>
                            </div>

                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={commentContent}
                                    onChange={(e) => setCommentContent(e.target.value)}
                                    placeholder={`Escreva sua resposta para ${profileLabel(comment.profiles)}...`}
                                    className="flex-1 rounded-xl py-2 px-3 text-sm focus:outline-none transition"
                                    style={{
                                        background: 'rgba(255,255,255,0.05)',
                                        border: `1px solid ${colors.border}`,
                                        color: colors.textPrimary,
                                    }}
                                    disabled={submittingComment}
                                    autoFocus
                                />
                                <button
                                    onClick={handleAddComment}
                                    disabled={!commentContent.trim() || submittingComment}
                                    className="px-4 py-2 rounded-xl transition-all hover:scale-105 disabled:opacity-50 flex items-center gap-1"
                                    style={{
                                        background: GRADIENT,
                                        color: '#ffffff',
                                        boxShadow: '0 2px 10px rgba(249, 115, 22, 0.3)',
                                    }}
                                >
                                    {submittingComment ? (
                                        <Spinner size={16} />
                                    ) : (
                                        <Send size={16} />
                                    )}
                                </button>
                            </div>
                        </div>
                    )}

                    {comment.replies && comment.replies.length > 0 && (
                        <div className="mt-2">
                            <button
                                onClick={() => {
                                    const key = comment.id
                                    if (expandedComments.has(key)) {
                                        expandedComments.delete(key)
                                    } else {
                                        expandedComments.add(key)
                                    }
                                    setExpandedComments(new Set(expandedComments))
                                }}
                                className={`text-xs font-bold transition hover:opacity-70 ${'ml-[42px] py-1'}`}
                                style={{ color: colors.textSecondary }}
                            >
                                {expandedComments.has(comment.id) ? 'Ocultar' : ('Ver')} {comment.replies.length} {comment.replies.length === 1 ? 'resposta' : 'respostas'}
                            </button>

                            {expandedComments.has(comment.id) && (
                                <div className="space-y-2 mt-2">
                                    {renderCommentTree(comment.replies, depth + 1)}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )
        })
    }

    // ===== FUNÇÃO PARA IR PARA QUEM PUBLICOU (loja ou pessoa) =====
    const goToStore = () => {
        if (publication?.store?.storeSlug) router.push(`/${publication.store.storeSlug}`)
        else if (publication?.author?.profileSlug) router.push(`/${publication.author.profileSlug}`)
        else router.push(`/${ownerSlug}`)
    }

    // ===== NOME E IMAGEM DE QUEM PUBLICOU =====
    // Publicação de loja = nome e logo da loja; de pessoa (sem loja) = nome e foto do perfil.
    const getOwnerDisplay = () => {
        if (publication?.store) return { name: publication.store.name, imageUrl: publication.store.logo_url, type: 'store' as const }
        if (publication?.author) return { name: publication.author.name, imageUrl: getAvatarUrl(supabase, publication.author.avatar_url) || null, type: 'person' as const }
        return { name: 'Publicação', imageUrl: null, type: 'unknown' as const }
    }

    const ownerDisplay = getOwnerDisplay()
    const finalOwnerImage = ownerDisplay.imageUrl

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{ background: colors.background }}>
                <div className="text-center">
                    <Spinner size={48} color={colors.accent} className="mx-auto mb-4" />
                    <p className="text-sm font-bold" style={{ color: colors.textSecondary }}>Carregando publicação...</p>
                </div>
            </div>
        )
    }

    if (error || !publication) {
        return (
            <div className="min-h-screen flex items-center justify-center px-4" style={{ background: colors.background }}>
                <div className="flex flex-col items-center gap-4 max-w-sm text-center">
                    <div className="text-6xl">🔍</div>
                    <h2 className="text-2xl font-black" style={{ color: colors.textPrimary }}>
                        {error || 'Publicação não encontrada'}
                    </h2>
                    <p className="text-sm" style={{ color: colors.textSecondary }}>
                        A publicação que você está procurando não existe ou foi removida.
                    </p>
                    <button
                        onClick={() => router.push(`/${ownerSlug}`)}
                        className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold transition hover:scale-105"
                        style={{ background: colors.accent, color: '#fff' }}
                    >
                        Voltar para a loja
                    </button>
                </div>
            </div>
        )
    }

    const imageUrl = publication.image_url
        ? supabase.storage.from('product-images').getPublicUrl(publication.image_url).data.publicUrl
        : null

    const formattedDate = publication.created_at
        ? new Date(publication.created_at).toLocaleDateString('pt-BR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        })
        : ''

    return (
        <div className="relative min-h-dvh" style={{ background: colors.background }}>
            {/* Barra do topo (mobile): fica grudada no topo enquanto rola. */}
            <div
                className={'md:hidden'}
                style={undefined}
            >
                <div className="flex items-center gap-2 px-4 py-3">
                    <button
                        onClick={goBack}
                        aria-label="Voltar"
                        className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition hover:scale-105"
                        style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                    >
                        <ArrowLeft size={20} />
                    </button>
                    
                </div>
            </div>

            {/* Header no fluxo normal (web) */}
            <div className="hidden md:flex items-center gap-3 max-w-4xl mx-auto px-6 pt-6">
                <button
                    onClick={goBack}
                    aria-label="Voltar"
                    className="flex items-center gap-2 pl-3 pr-4 py-2 rounded-full text-sm font-medium flex-shrink-0 transition hover:scale-105"
                    style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                >
                    <ArrowLeft size={16} />
                    Voltar
                </button>
                <h1 className="flex-1 min-w-0 truncate text-lg font-black" style={{ color: colors.textPrimary }}>
                    {publication.name || 'Sem título'}
                </h1>
            </div>

            <div className="pb-8 md:pb-0 md:max-w-4xl md:mx-auto md:px-6 md:pt-6">
                <div className="md:grid md:grid-cols-2 md:gap-10 md:items-start">
                    {/* Imagem em destaque, tipo capa de publicação */}
                    <div
                        className={`relative mx-4 md:mx-0 mt-4 md:mt-0 rounded-[28px] overflow-hidden md:sticky md:top-6 ${imageUrl ? 'flex flex-col' : 'h-[26vh] min-h-[200px] max-h-[320px] md:h-auto md:aspect-square'}`}
                        style={imageUrl ? { background: `${colors.accentLight}25` } : undefined}
                    >
                        {imageUrl ? (
                            // Imagem inteira, sem cortar: altura natural (limitada à tela, com a
                            // imagem inteira dentro do limite) em vez de um quadro fixo com object-cover. A barra
                            // do dono/data/compartilhar fica embaixo da imagem, sem cobrir nada dela.
                            <img
                                src={imageUrl}
                                alt={publication.name || 'Publicação'}
                                className="block w-full h-auto max-h-[80vh] object-contain"
                            />
                        ) : (
                            // Sem foto: o próprio texto vira a capa (cor estável pela publicação, como o flash só de texto)
                            <div className="w-full h-full flex items-center justify-center px-7 py-8 text-center" style={{ background: `linear-gradient(160deg, ${flashGradient(publication.id)[0]}, ${flashGradient(publication.id)[1]})` }}>
                                <p className="text-white font-black leading-tight break-words" style={{ fontSize: (publication.name || '').length > 60 ? 22 : (publication.name || '').length > 28 ? 28 : 34, textShadow: '0 2px 14px rgba(0,0,0,0.25)' }}>{publication.name || 'Publicação'}</p>
                            </div>
                        )}

                    </div>

                    {/* Sheet de conteúdo (mobile: sobreposto à imagem / web: coluna ao lado) */}
                    <main className="relative z-10" style={{ background: colors.background }}>
                        <div className="px-5 pt-4 md:px-0 md:pt-0 space-y-3">
                            {/* Quem publicou: em cima do título, pra descrição longa não empurrar o perfil pra baixo */}
                            <div
                                className={'w-full flex items-center gap-2 py-1'}
                                style={undefined}
                            >
                                <button
                                    onClick={goToStore}
                                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left transition hover:opacity-90"
                                >
                                    <div
                                        className="w-10 h-10 rounded-full overflow-hidden border flex-shrink-0 flex items-center justify-center"
                                        style={{ borderColor: colors.border, background: `${colors.accentLight}25` }}
                                    >
                                        {finalOwnerImage ? (
                                            <img src={finalOwnerImage} alt={ownerDisplay.name} className="w-full h-full object-cover" />
                                        ) : ownerDisplay.type === 'person' ? (
                                            <User size={16} style={{ color: colors.accent }} />
                                        ) : (
                                            <Store size={16} style={{ color: colors.accent }} />
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-bold truncate" style={{ color: colors.textPrimary }}>
                                            {ownerDisplay.name}
                                        </p>
                                        <p className="flex items-center gap-1 text-[11px]" style={{ color: colors.textSecondary }}>
                                            <Calendar size={10} />
                                            {formattedDate}
                                        </p>
                                    </div>
                                </button>
                            </div>

                            {/* Ações no desenho do Flash: curtir, comentar, compartilhar, denunciar */}
                            <div className="flex items-center gap-2">
                                <button onClick={toggleLike} aria-label={liked ? 'Descurtir' : 'Curtir'} className="h-10 px-4 rounded-full flex items-center gap-1.5 text-[13px] font-black transition active:scale-95" style={{ background: liked ? '#ef444418' : `${colors.border}40`, color: liked ? '#ef4444' : colors.textPrimary }}>
                                    <Heart size={18} fill={liked ? '#ef4444' : 'none'} color={liked ? '#ef4444' : 'currentColor'} /> {shortCount(likeCount)}
                                </button>
                                <button onClick={() => document.getElementById('comentarios-publicacao')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} aria-label="Comentários" className="h-10 px-4 rounded-full flex items-center gap-1.5 text-[13px] font-black transition active:scale-95" style={{ background: `${colors.border}40`, color: colors.textPrimary }}>
                                    <MessageCircle size={18} /> {shortCount(countAllComments(comments))}
                                </button>
                                <button
                                    onClick={async () => {
                                        if (await handleShareLink({
                                            title: `${publication.name || 'Publicação'} | ${ownerDisplay.name}`,
                                            text: publication.description || 'Confira no iUser!'
                                        })) void supabase.rpc('increment_product_share_count', { p_product: publication.id })
                                    }}
                                    aria-label="Compartilhar"
                                    className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-95"
                                    style={{ background: `${colors.border}40`, color: colors.textPrimary }}
                                >
                                    <Share2 size={18} />
                                </button>
                                {currentUserId && publication.owner_id === currentUserId ? (
                                    <button onClick={() => setConfirmDelete(true)} aria-label="Apagar publicação" className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-95" style={{ background: '#ef444418', color: '#ef4444' }}>
                                        <Trash2 size={17} />
                                    </button>
                                ) : (
                                    <span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `${colors.border}40` }}><ReportButton type="publication" id={publication.id} authorId={publication.owner_id} size={17} /></span>
                                )}
                                {publication.view_count !== null && publication.view_count !== undefined && publication.view_count > 0 && (
                                    <span className="ml-auto flex items-center gap-1 text-xs font-medium" style={{ color: colors.textSecondary, opacity: 0.75 }}><Eye size={13} /> {publication.view_count}</span>
                                )}
                            </div>
                            {confirmDelete && (
                                <div className="mt-3 rounded-2xl p-3 flex flex-col gap-2" style={{ background: '#ef444412', border: '1px solid #ef444440' }}>
                                    <p className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Apagar esta publicação?</p>
                                    <p className="text-[12px]" style={{ color: colors.textSecondary }}>Ela sai do Social e do seu perfil, com as curtidas e os comentários. Não dá para desfazer.</p>
                                    <div className="flex gap-2">
                                        <button onClick={() => setConfirmDelete(false)} disabled={deleting} className="flex-1 h-10 rounded-full text-[13px] font-black" style={{ background: `${colors.border}40`, color: colors.textPrimary }}>Cancelar</button>
                                        <button disabled={deleting} className="flex-1 h-10 rounded-full text-[13px] font-black text-white disabled:opacity-60" style={{ background: '#ef4444' }}
                                            onClick={async () => {
                                                setDeleting(true)
                                                const { error } = await supabase.from('products').delete().eq('id', publication.id).eq('owner_id', currentUserId!)
                                                setDeleting(false)
                                                if (error) { toast.error('Não foi possível apagar: ' + error.message); return }
                                                toast.success('Publicação apagada')
                                                const back = publication.store?.storeSlug || publication.author?.profileSlug
                                                router.replace(back ? `/${back}` : '/')
                                            }}>
                                            {deleting ? 'Apagando…' : 'Apagar'}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Título (mobile - no header web já mostra) */}
                            <h1 className="md:hidden text-2xl font-black leading-tight" style={{ color: colors.textPrimary }}>
                                {publication.name || 'Sem título'}
                            </h1>

                            {/* Descrição */}
                            {publication.description && publication.description.trim() !== (publication.name || '').trim() && (
                                <div>
                                    <h2 className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: colors.textSecondary, opacity: 0.6 }}>
                                        Sobre a publicação
                                    </h2>
                                    <p className="text-sm" style={{ color: colors.textSecondary, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                                        {publication.description}
                                    </p>
                                </div>
                            )}

                            <div className="flex flex-wrap gap-2">

                                {publication.show_whatsapp && publication.store?.whatsapp && publication.store?.show_whatsapp !== false && (
                                    <a
                                        href={getWhatsAppLink(publication.store.whatsapp, encodeURIComponent(`Olá! Vi "${publication.name}" no iUser e quero saber mais.`))}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={'text-[13px] underline underline-offset-2 active:opacity-70'}
                                        style={{ color: colors.textSecondary }}
                                    >
                                        
                                        {'WhatsApp'}
                                    </a>
                                )}
                            </div>
                        </div>
                    </main>
                </div>

                {/* ===== SEÇÃO DE COMENTÁRIOS ===== */}
                <div id="comentarios-publicacao" className={'mx-5 md:mx-0 mt-6 scroll-mt-20'} style={undefined}>
                        <div className="flex items-center gap-2 mb-4">
                            <MessageCircle size={20} style={{ color: '#f97316' }} />
                            <h3 className="text-lg font-black" style={{ color: colors.textPrimary }}>
                                Comentários
                            </h3>
                            <span className="text-sm font-bold px-3 py-1 rounded-full" style={{ background: '#f9731620', color: '#f97316' }}>
                                {countAllComments(comments)}
                            </span>
                        </div>

                        {/* Input para novo comentário */}
                        {currentUserId ? (
                            <div className="flex gap-2 mb-4">
                                <input
                                    type="text"
                                    value={commentContent}
                                    onChange={(e) => {
                                        setCommentContent(e.target.value)
                                        if (replyTo) setReplyTo(null)
                                    }}
                                    placeholder={replyTo ? `Respondendo a ${profileLabel(replyTo.profiles)}...` : "Escreva um comentário..."}
                                    className="flex-1 rounded-xl py-2 px-3 text-sm focus:outline-none transition"
                                    style={{
                                        background: 'rgba(255,255,255,0.05)',
                                        border: `1px solid ${colors.border}`,
                                        color: colors.textPrimary,
                                    }}
                                    disabled={submittingComment}
                                />
                                {replyTo && (
                                    <button
                                        onClick={() => {
                                            setReplyTo(null)
                                            setCommentContent('')
                                        }}
                                        className="px-3 py-2 rounded-xl text-xs font-bold transition-all hover:scale-105"
                                        style={{
                                            background: 'rgba(255,255,255,0.05)',
                                            color: colors.textSecondary,
                                            border: `1px solid ${colors.border}`,
                                        }}
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                                <button
                                    onClick={handleAddComment}
                                    disabled={!commentContent.trim() || submittingComment}
                                    className="px-4 py-2 rounded-xl transition-all hover:scale-105 disabled:opacity-50 flex items-center gap-1"
                                    style={{
                                        background: GRADIENT,
                                        color: '#ffffff',
                                        boxShadow: '0 2px 10px rgba(249, 115, 22, 0.3)',
                                    }}
                                >
                                    {submittingComment ? (
                                        <Spinner size={16} />
                                    ) : (
                                        <Send size={16} />
                                    )}
                                </button>
                            </div>
                        ) : (
                            <div className="p-3 rounded-xl text-center mb-4" style={{
                                background: 'rgba(255,255,255,0.05)',
                                border: `1px dashed ${colors.border}`
                            }}>
                                <p className="text-sm" style={{ color: colors.textSecondary }}>
                                    <button
                                        onClick={() => router.push('/login')}
                                        className="font-bold hover:underline inline-flex items-center gap-1"
                                        style={{ color: '#f97316' }}
                                    >
                                        <LogIn size={16} />
                                        Faça login
                                    </button>
                                    {' '}para comentar
                                </p>
                            </div>
                        )}

                        {/* Lista de comentários */}
                        {loadingComments ? (
                            <div className="flex justify-center py-8">
                                <Spinner size={24} color={colors.textSecondary} />
                            </div>
                        ) : comments.length === 0 ? (
                            <div className="py-8 text-center rounded-xl" style={{
                                background: `rgba(255,255,255,0.02)`,
                                border: `1px dashed ${colors.border}`,
                            }}>
                                <MessageCircle className="w-10 h-10 mx-auto mb-3" style={{ color: colors.textSecondary }} />
                                <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>Nenhum comentário ainda</p>
                                <p className="text-xs" style={{ color: colors.textSecondary }}>Seja o primeiro a comentar!</p>
                            </div>
                        ) : (
                            (() => {
                                const sorted = commentSort === 'top'
                                    ? [...comments].sort((a, b) => (b.like_count || 0) - (a.like_count || 0) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                                    : comments
                                return (
                                    <div>
                                        <div className="flex gap-1.5 mb-2">
                                            {(['top', 'recent'] as const).map((k) => (
                                                <button
                                                    key={k}
                                                    onClick={() => setCommentSort(k)}
                                                    className="h-8 px-3 rounded-full text-[12px] font-black transition active:scale-95"
                                                    style={commentSort === k ? { background: colors.textPrimary, color: colors.background } : { background: `${colors.border}40`, color: colors.textSecondary }}
                                                >
                                                    {k === 'top' ? 'Mais curtidos' : 'Mais recentes'}
                                                </button>
                                            ))}
                                        </div>
                                        <div className="space-y-1">{renderCommentTree(sorted.slice(0, commentsShown))}</div>
                                        {commentsShown < sorted.length && (
                                            <button
                                                onClick={() => setCommentsShown((n) => n + 10)}
                                                className="mt-2 w-full h-10 rounded-full text-[13px] font-black transition active:scale-95"
                                                style={{ background: `${colors.border}40`, color: colors.textPrimary }}
                                            >
                                                Ver mais comentários ({sorted.length - commentsShown})
                                            </button>
                                        )}
                                    </div>
                                )
                            })()
                        )}
                    </div>

                {/* Mais publicações de quem publicou: mini-cartões 9:16, o mesmo desenho do Flash */}
                {otherPublications.length > 0 && (
                    <div className="px-5 md:px-0 mt-6">
                        <h2 className="text-sm font-black mb-2.5" style={{ color: colors.textPrimary }}>
                            Mais de {ownerDisplay.name}
                        </h2>
                        <div className="flex gap-3 overflow-x-auto pb-1 -mx-5 px-5 md:mx-0 md:px-0 scrollbar-hide snap-x">
                            {otherPublications.map((other) => {
                                const otherImageUrl = other.image_url
                                    ? supabase.storage.from('product-images').getPublicUrl(other.image_url).data.publicUrl
                                    : null
                                const [c1, c2] = flashGradient(other.id)
                                return (
                                    <button
                                        key={other.id}
                                        onClick={() => router.push(`/${ownerSlug}/${other.slug}`)}
                                        className="snap-start text-left flex-shrink-0 w-[128px] h-[210px] rounded-3xl overflow-hidden relative transition active:scale-95"
                                        style={{ background: `linear-gradient(160deg, ${c1}, ${c2})` }}
                                    >
                                        {otherImageUrl
                                            ? <img src={otherImageUrl} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                                            : <span className="absolute inset-0 flex items-center justify-center px-3 pb-10 text-white text-[14px] font-black leading-tight text-center line-clamp-6" style={{ textShadow: '0 2px 10px rgba(0,0,0,0.25)' }}>{other.name}</span>}
                                        <span className="absolute inset-x-0 bottom-0 h-24" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.78), transparent)' }} />
                                        {otherImageUrl && <span className="absolute left-2.5 right-2.5 bottom-2.5 text-white text-[12px] font-black leading-snug line-clamp-3" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.5)' }}>{other.name}</span>}
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                )}

                </div>

            <style jsx global>{`
                @keyframes slideUp {
                    from { opacity: 0; transform: translateY(10px) scale(0.95); }
                    to { opacity: 1; transform: translateY(0) scale(1); }
                }
                .animate-slide-up {
                    animation: slideUp 0.25s ease-out forwards;
                }
            `}</style>
        </div>
    )
}