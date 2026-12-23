// Implementação da v4 (PublicacaoPaginaV4): antes morava na rota da versão antiga (src/app/(main)/publicacoes/[slug]/PublicationClientPage.tsx); a rota antiga agora só reexporta.
//app/(main)/publicacoes/[slug]/PublicationClientPage.tsx

'use client'

import DeleteCommentButton from '@/components/DeleteCommentButton'
import ReportButton from '@/components/moderation/ReportButton'
import { profileLabel } from '@/lib/profileDisplay'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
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
    UserCircle
} from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { handleShareLink } from '@/lib/share'
import { getAvatarUrl } from '@/lib/avatar'
import { captureReferral } from '@/lib/referralCapture'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { toast } from '@/lib/toast'
import { getWhatsAppLink } from '@/lib/whatsapp'
import PlanAvatarRing from '@/components/PlanAvatarRing'

// ===== TIPOS =====
interface PublicationWithStore {
    id: string
    name: string
    slug: string
    description: string | null
    image_url: string | null
    view_count: number | null
    created_at: string
    store_id: string | null
    owner_id: string | null
    show_whatsapp: boolean
    store?: {
        id: string
        name: string
        storeSlug: string
        logo_url: string | null
        whatsapp: string | null
        show_whatsapp: boolean | null
    } | null
    profile?: {
        id: string
        name: string
        avatar_url: string | null
        profileSlug: string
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

export default function PublicationClientPage() {
    const params = useParams()
    const router = useRouter()
    const { colors } = useTheme()
    const { userId: currentUserId, avatarUrl, bgMode, customBgUrl, profileSlug, loading: profileLoading } = useProfile()

    const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug

    const [loading, setLoading] = useState(true)
    const [publication, setPublication] = useState<PublicationWithStore | null>(null)
    const [error, setError] = useState<string | null>(null)

    // ===== COMMENT STATES =====
    const [comments, setComments] = useState<Comment[]>([])
    const [loadingComments, setLoadingComments] = useState(false)
    const [commentContent, setCommentContent] = useState('')
    const [submittingComment, setSubmittingComment] = useState(false)
    const [replyTo, setReplyTo] = useState<Comment | null>(null)
    const [expandedComments, setExpandedComments] = useState<Set<string>>(new Set())

    // ===== OUTRAS PUBLICAÇÕES DO MESMO DONO (loja ou perfil) =====
    const [otherPublications, setOtherPublications] = useState<{
        id: string
        name: string
        slug: string
        image_url: string | null
    }[]>([])

    const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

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

                let publicationWithData: PublicationWithStore = {
                    ...pubData,
                    store: null,
                    profile: null
                }

                // Se tem store_id, busca os dados da loja
                if (pubData?.store_id) {
                    const { data: storeData, error: storeErr } = await supabase
                        .from('stores')
                        .select(`
                            id,
                            name,
                            storeSlug,
                            logo_url,
                            owner_id,
                            show_whatsapp
                        `)
                        .eq('id', pubData.store_id)
                        .maybeSingle()

                    if (!storeErr && storeData) {
                        // Telefone da loja só por RPC (exige login)
                        const { data: storeWa } = await supabase.rpc('get_store_whatsapp', { p_store: storeData.id })
                        publicationWithData = {
                            ...pubData,
                            store: { ...storeData, whatsapp: (storeWa as string | null) || null },
                            profile: null
                        }

                        // Link da publicação compartilhado também vale como
                        // convite: visitante ainda não logado vira indicado
                        // da loja dona da publicação se se cadastrar depois.
                        if (!currentUserId) {
                            captureReferral(supabase, { ownerId: storeData.owner_id })
                        }
                    }
                }
                // Se não tem store_id, busca o perfil do owner
                else if (pubData?.owner_id) {
                    const { data: profile } = await supabase
                        .from('profiles')
                        .select('id, name, avatar_url, profileSlug')
                        .eq('id', pubData.owner_id)
                        .maybeSingle()

                    publicationWithData = {
                        ...pubData,
                        store: null,
                        profile: profile || null
                    }

                    if (!currentUserId && profile?.profileSlug) {
                        captureReferral(supabase, { profileSlug: profile.profileSlug })
                    }
                }

                setPublication(publicationWithData)

                if (pubData?.id) {
                    await supabase
                        .from('products')
                        .update({ view_count: (pubData.view_count || 0) + 1 })
                        .eq('id', pubData.id)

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

    // ===== OUTRAS PUBLICAÇÕES DO MESMO DONO =====
    useEffect(() => {
        const storeId = publication?.store_id
        const ownerId = publication?.owner_id
        const currentId = publication?.id
        if (!currentId || (!storeId && !ownerId)) {
            setOtherPublications([])
            return
        }

        let isMounted = true

        let query = supabase
            .from('products')
            .select('id, name, slug, image_url')
            .eq('listing_type', 'publication')
            .neq('id', currentId)
            .order('created_at', { ascending: false })
            .limit(12)

        query = storeId ? query.eq('store_id', storeId) : query.eq('owner_id', ownerId)

        query.then(({ data }) => {
            if (isMounted) setOtherPublications(data || [])
        })

        return () => { isMounted = false }
    }, [publication?.store_id, publication?.owner_id, publication?.id])

    // ========== CARREGAR COMENTÁRIOS ==========
    const loadPublicationComments = async (publicationId: string) => {
        try {
            setLoadingComments(true)
            const { data, error } = await supabase
                .from('comments')
                .select(`
                    *,
                    profiles:profile_id (
                        id,
                        name,
                        avatar_url,
                        profileSlug
                    ),
                    replies:comments!parent_comment_id (
                        *,
                        profiles:profile_id (
                            id,
                            name,
                            avatar_url,
                            profileSlug
                        )
                    )
                `)
                .eq('publication_id', publicationId)
                .is('parent_comment_id', null)
                .order('created_at', { ascending: false })

            if (error) throw error

            const processed = await Promise.all((data || []).map(async (comment: any) => {
                const { count: likeCount } = await supabase
                    .from('comment_likes')
                    .select('*', { count: 'exact', head: true })
                    .eq('comment_id', comment.id)

                let isLiked = false
                if (currentUserId) {
                    const { data: likeData } = await supabase
                        .from('comment_likes')
                        .select('id')
                        .eq('comment_id', comment.id)
                        .eq('profile_id', currentUserId)
                        .maybeSingle()
                    isLiked = !!likeData
                }

                const repliesWithLikes = await Promise.all((comment.replies || []).map(async (reply: any) => {
                    const { count: replyLikeCount } = await supabase
                        .from('comment_likes')
                        .select('*', { count: 'exact', head: true })
                        .eq('comment_id', reply.id)

                    let replyIsLiked = false
                    if (currentUserId) {
                        const { data: replyLikeData } = await supabase
                            .from('comment_likes')
                            .select('id')
                            .eq('comment_id', reply.id)
                            .eq('profile_id', currentUserId)
                            .maybeSingle()
                        replyIsLiked = !!replyLikeData
                    }

                    return {
                        ...reply,
                        like_count: replyLikeCount || 0,
                        is_liked: replyIsLiked
                    }
                }))

                return {
                    ...comment,
                    like_count: likeCount || 0,
                    is_liked: isLiked,
                    replies: repliesWithLikes.sort((a: any, b: any) =>
                        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
                    )
                }
            }))

            setComments(processed)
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
                setComments(prev =>
                    prev.map(c =>
                        c.id === replyTo.id
                            ? { ...c, replies: [...(c.replies || []), newComment] }
                            : c
                    )
                )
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
    const handleDeleteComment = async (commentId: string) => {
        try {
            const { error } = await supabase
                .from('comments')
                .delete()
                .eq('id', commentId)

            if (error) throw error

            setComments(prev => prev.filter(c => c.id !== commentId))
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
    const renderCommentTree = (commentsList: Comment[], isReply = false) => {
        return commentsList.map((comment) => {
            const isBeingReplied = replyTo?.id === comment.id

            return (
                <div key={comment.id} className={`${isReply ? 'ml-8' : ''}`}>
                    <div className="flex gap-3 p-3 rounded-xl" style={{
                        background: isReply ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.05)',
                        border: `1px solid ${isBeingReplied ? '#f97316' : colors.border}`,
                        boxShadow: isBeingReplied ? '0 0 0 2px rgba(249, 115, 22, 0.2)' : 'none',
                        transition: 'all 0.2s ease',
                    }}>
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

                        <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between flex-wrap gap-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                        {profileLabel(comment.profiles)}
                                    </span>
                                    <span className="text-[10px]" style={{ color: colors.textSecondary }}>
                                        {formatDistanceToNow(new Date(comment.created_at), {
                                            addSuffix: true,
                                            locale: ptBR
                                        })}
                                    </span>
                                </div>
                                {currentUserId === comment.profile_id && (
                                    <DeleteCommentButton colors={colors} onConfirm={() => handleDeleteComment(comment.id)} />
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
                                <ReportButton type="comment" id={comment.id} authorId={comment.profile_id} size={12} label="Denunciar" className="text-xs" />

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
                                className="text-xs font-bold transition hover:opacity-70 ml-3"
                                style={{ color: colors.textSecondary }}
                            >
                                {expandedComments.has(comment.id) ? 'Ocultar' : 'Mostrar'} {comment.replies.length} respostas
                            </button>

                            {expandedComments.has(comment.id) && (
                                <div className="space-y-2 mt-2">
                                    {renderCommentTree(comment.replies, true)}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )
        })
    }

    // ===== FUNÇÃO PARA IR PARA A LOJA OU PERFIL =====
    const goToOwner = () => {
        if (!publication) return

        if (publication.store) {
            if (publication.store.storeSlug) {
                router.push(`/${publication.store.storeSlug}`)
                return
            }
            if (publication.store.id) {
                router.push(`/loja/${publication.store.id}`)
            }
            return
        }

        if (publication.profile?.profileSlug) {
            router.push(`/${publication.profile.profileSlug}`)
            return
        }

        if (publication.owner_id) {
            router.push(`/perfil/${publication.owner_id}`)
        }
    }

    // ===== DETERMINA O NOME E IMAGEM PARA EXIBIR =====
    // Sempre os dados da própria loja (nome/logo) quando há loja - o perfil do
    // dono é só metadado interno, não o que deve aparecer como "de onde é essa publicação".
    const getOwnerDisplayInfo = () => {
        if (!publication) {
            return {
                name: 'Carregando...',
                imageUrl: null,
                type: 'unknown',
                isProfileAvatar: false
            }
        }

        if (publication.store) {
            return {
                name: publication.store.name,
                imageUrl: publication.store.logo_url,
                type: 'store',
                isProfileAvatar: false
            }
        }

        if (publication.profile) {
            return {
                name: profileLabel(publication.profile),
                imageUrl: publication.profile.avatar_url,
                type: 'profile',
                isProfileAvatar: true
            }
        }

        return {
            name: 'Usuário desconhecido',
            imageUrl: null,
            type: 'unknown',
            isProfileAvatar: false
        }
    }

    const ownerDisplay = getOwnerDisplayInfo()

    // ===== FUNÇÃO PARA OBTER A IMAGEM CORRETA =====
    const getOwnerImageUrl = () => {
        if (!ownerDisplay.imageUrl) return null

        // Se for avatar de perfil, usa getAvatarUrl
        if (ownerDisplay.isProfileAvatar) {
            return getAvatarUrl(supabase, ownerDisplay.imageUrl)
        }

        // Se for logo de loja, usa o bucket store-logos
        try {
            const { data } = supabase.storage.from('store-logos').getPublicUrl(ownerDisplay.imageUrl)
            return data?.publicUrl || null
        } catch {
            return null
        }
    }

    const finalOwnerImage = getOwnerImageUrl()

    // ===== ÍCONE DO TIPO =====
    const OwnerIcon = ownerDisplay.type === 'store' ? Store : UserCircle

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
                        onClick={() => router.push('/publicacoes')}
                        className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold transition hover:scale-105"
                        style={{ background: colors.accent, color: '#fff' }}
                    >
                        <ArrowLeft size={18} />
                        Ver todas as publicações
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
                className="md:hidden sticky top-0 z-30"
                style={{
                    background: colors.background,
                    borderBottom: `1px solid ${colors.border}`,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                    paddingTop: 'env(safe-area-inset-top)',
                }}
            >
                <div className="flex items-center gap-2 px-4 py-3">
                    <button
                        onClick={() => router.back()}
                        aria-label="Voltar"
                        className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition hover:scale-105"
                        style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                    >
                        <ArrowLeft size={20} />
                    </button>
                    <h1 className="flex-1 min-w-0 truncate text-base font-black" style={{ color: colors.textPrimary }}>
                        {publication.name || 'Publicação'}
                    </h1>
                </div>
            </div>

            {/* Header no fluxo normal (web) */}
            <div className="hidden md:flex items-center gap-3 max-w-4xl mx-auto px-6 pt-6">
                <button
                    onClick={() => router.back()}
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
                        className={`relative mx-4 md:mx-0 mt-4 md:mt-0 rounded-3xl overflow-hidden md:sticky md:top-6 ${imageUrl ? 'flex flex-col' : 'h-[26vh] min-h-[200px] max-h-[320px] md:h-auto md:aspect-square'}`}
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
                            <div className="w-full h-full flex items-center justify-center" style={{ background: `${colors.accentLight}25` }}>
                                <OwnerIcon size={72} style={{ color: colors.accent, opacity: 0.5 }} />
                            </div>
                        )}

                    </div>

                    {/* Sheet de conteúdo (mobile: sobreposto à imagem / web: coluna ao lado) */}
                    <main className="relative z-10" style={{ background: colors.background }}>
                        <div className="px-5 pt-4 md:px-0 md:pt-0 space-y-3">
                            {/* Quem publicou: em cima do título, pra descrição longa não empurrar o perfil pra baixo */}
                            <div
                                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-2xl"
                                style={{ background: colors.surface, border: `1px solid ${colors.border}` }}
                            >
                                <button
                                    onClick={goToOwner}
                                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left transition hover:opacity-90"
                                >
                                    <PlanAvatarRing userId={ownerDisplay.type === 'profile' ? publication.profile?.id : null}>
                                    <div
                                        className="w-10 h-10 rounded-full overflow-hidden border flex-shrink-0 flex items-center justify-center"
                                        style={{ borderColor: colors.border, background: `${colors.accentLight}25` }}
                                    >
                                        {finalOwnerImage ? (
                                            <img src={finalOwnerImage} alt={ownerDisplay.name} className="w-full h-full object-cover" />
                                        ) : (
                                            <OwnerIcon size={16} style={{ color: colors.accent }} />
                                        )}
                                    </div>
                                    </PlanAvatarRing>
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
                                <button
                                    onClick={async () => {
                                        if (await handleShareLink({
                                            title: `${publication.name || 'Publicação'} | ${ownerDisplay.name}`,
                                            text: publication.description || 'Confira no iUser!'
                                        })) void supabase.rpc('increment_product_share_count', { p_product: publication.id })
                                    }}
                                    aria-label="Compartilhar"
                                    className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition hover:scale-105"
                                    style={{ background: `${colors.border}40`, color: colors.textPrimary }}
                                >
                                    <Share2 size={18} />
                                </button>
                                {/* denúncia da publicação (some para a autora) */}
                                <span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `${colors.border}40` }}>
                                    <ReportButton type="publication" id={publication.id} authorId={publication.owner_id} size={17} />
                                </span>
                            </div>

                            {/* Título (mobile - no header web já mostra) */}
                            <h1 className="md:hidden text-2xl font-black leading-tight" style={{ color: colors.textPrimary }}>
                                {publication.name || 'Sem título'}
                            </h1>

                            {publication.view_count !== null && publication.view_count !== undefined && publication.view_count > 0 && (
                                <span className="flex items-center gap-1 text-xs font-medium" style={{ color: colors.textSecondary, opacity: 0.7 }}>
                                    <Eye size={13} />
                                    {publication.view_count} visualizações
                                </span>
                            )}

                            {/* Descrição */}
                            {publication.description && (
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
                                        className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition hover:scale-105"
                                        style={{ background: '#25D366', color: '#fff' }}
                                    >
                                        <MessageCircle size={18} />
                                        Falar no WhatsApp
                                    </a>
                                )}
                            </div>
                        </div>
                    </main>
                </div>

                {/* Outras publicações do mesmo dono */}
                {otherPublications.length > 0 && (
                    <div className="px-5 md:px-0 mt-3 md:mt-6">
                        <h2 className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: colors.textSecondary, opacity: 0.6 }}>
                            Outras publicações {ownerDisplay.type === 'store' ? 'desta loja' : 'deste perfil'}
                        </h2>
                        <div className="flex gap-3 overflow-x-auto pb-1 -mx-5 px-5 md:mx-0 md:px-0 scrollbar-hide">
                            {otherPublications.map((other) => {
                                const otherImageUrl = other.image_url
                                    ? supabase.storage.from('product-images').getPublicUrl(other.image_url).data.publicUrl
                                    : finalOwnerImage

                                return (
                                    <button
                                        key={other.id}
                                        onClick={() => router.push(`/publicacoes/${other.slug}`)}
                                        className="text-left rounded-2xl overflow-hidden flex-shrink-0 w-36 md:w-44 transition-transform hover:scale-[1.02]"
                                        style={{
                                            background: colors.surface,
                                            border: `1px solid ${colors.border}`,
                                            boxShadow: colors.shadow,
                                        }}
                                    >
                                        <div className="w-full aspect-square" style={{ background: `${colors.accentLight}20` }}>
                                            {otherImageUrl ? (
                                                <img
                                                    src={otherImageUrl}
                                                    alt={other.name}
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center">
                                                    <OwnerIcon size={24} style={{ color: colors.textSecondary }} />
                                                </div>
                                            )}
                                        </div>
                                        <div className="p-2.5">
                                            <p className="text-xs font-bold truncate" style={{ color: colors.textPrimary }}>
                                                {other.name}
                                            </p>
                                        </div>
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                )}

                {/* ===== SEÇÃO DE COMENTÁRIOS ===== */}
                <div className="mx-5 md:mx-0 mt-6 rounded-2xl border p-6" style={{
                    background: colors.surface,
                    borderColor: colors.border,
                }}>
                        <div className="flex items-center gap-2 mb-4">
                            <MessageCircle size={20} style={{ color: '#f97316' }} />
                            <h3 className="text-lg font-black" style={{ color: colors.textPrimary }}>
                                Comentários
                            </h3>
                            <span className="text-sm font-bold px-3 py-1 rounded-full" style={{ background: '#f9731620', color: '#f97316' }}>
                                {comments.length}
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
                                    placeholder={replyTo ? `Respondendo a ${replyTo.profiles?.name}...` : "Escreva um comentário..."}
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
                            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                                {renderCommentTree(comments)}
                            </div>
                        )}
                    </div>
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