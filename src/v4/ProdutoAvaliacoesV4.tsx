'use client'
// Avaliações do produto na página de produto da v4. Carrega as avaliações e as curtidas do mesmo jeito que a página da v3
// (ProductClientPage) e mostra com o cartão que gira da v3 (ProductReviewsV3), que já traz a denúncia de cada avaliação.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { getAvatarUrl } from '@/lib/avatar'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import ProductReviewsV3, { type ProductReviewV3 } from '@/components/v3/ProductReviewsV3'

export default function ProdutoAvaliacoesV4({ productId }: { productId: string }) {
    const { colors } = useTheme()
    const { userId } = useProfile()
    const [avaliacoes, setAvaliacoes] = useState<ProductReviewV3[]>([])

    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data } = await supabase
                .from('product_reviews')
                .select('id, rating, comment, photo_path, is_anonymous, created_at, profiles(id, name, avatar_url, "profileSlug")')
                .eq('product_id', productId)
                .order('created_at', { ascending: false })
            if (!vivo) return
            const linhas = (data || []).map((r: any) => ({
                ...r,
                profiles: Array.isArray(r.profiles) ? r.profiles[0] : r.profiles,
                like_count: 0,
                is_liked: false,
            })) as ProductReviewV3[]
            if (linhas.length > 0) {
                // curtidas: contagem pública; "curtiu" só para quem está logado
                const { data: curtidas } = await supabase
                    .from('product_review_likes')
                    .select('review_id, profile_id')
                    .in('review_id', linhas.map((r) => r.id))
                const contagem = new Map<string, number>()
                const minhas = new Set<string>()
                for (const l of (curtidas || []) as { review_id: string; profile_id: string }[]) {
                    contagem.set(l.review_id, (contagem.get(l.review_id) || 0) + 1)
                    if (userId && l.profile_id === userId) minhas.add(l.review_id)
                }
                for (const r of linhas) { r.like_count = contagem.get(r.id) || 0; r.is_liked = minhas.has(r.id) }
            }
            if (vivo) setAvaliacoes(linhas)
        })()
        return () => { vivo = false }
    }, [productId, userId])

    const media = useMemo(() => {
        if (avaliacoes.length === 0) return 0
        return avaliacoes.reduce((t, r) => t + (Number(r.rating) || 0), 0) / avaliacoes.length
    }, [avaliacoes])

    const alternarCurtida = useCallback(async (reviewId: string) => {
        if (!userId) { toast.error('Faça login para curtir'); return }
        const alvo = avaliacoes.find((r) => r.id === reviewId)
        if (!alvo) return
        const proximo = !alvo.is_liked
        const aplicar = (curtida: boolean) => setAvaliacoes((lista) => lista.map((r) => r.id === reviewId ? { ...r, is_liked: curtida, like_count: Math.max(0, r.like_count + (curtida ? 1 : -1)) } : r))
        aplicar(proximo)
        const { error } = proximo
            ? await supabase.from('product_review_likes').insert({ review_id: reviewId, profile_id: userId })
            : await supabase.from('product_review_likes').delete().eq('review_id', reviewId).eq('profile_id', userId)
        if (error) { aplicar(!proximo); toast.error('Não foi possível curtir agora') }
    }, [avaliacoes, userId])

    if (avaliacoes.length === 0) return null

    return (
        <ProductReviewsV3
            reviews={avaliacoes}
            colors={colors}
            avgRating={media}
            onToggleLike={alternarCurtida}
            renderAvatar={(r) => {
                const url = getAvatarUrl(supabase, r.profiles?.avatar_url)
                const inicial = (r.profiles?.name || '?').trim().charAt(0).toUpperCase()
                return (
                    <span className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center text-[12px] font-black flex-shrink-0" style={{ background: 'linear-gradient(135deg,#ffedd5,#fee2e2)', color: '#f97316' }}>
                        {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : inicial}
                    </span>
                )
            }}
        />
    )
}
