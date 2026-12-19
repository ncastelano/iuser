// app/(main)/[ownerSlug]/[slug]/SlugClientPage.tsx
'use client'

import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { Spinner } from '@/components/Spinner'
import { useProfile } from '@/app/contexts/ProfileContext'
import AnimatedBackgroundiUser from '@/components/AnimatedBackground'
import { ProductClientPage } from './ProductClientPage'
import { PublicationClientPage } from './PublicationClientePage'
import { ServiceClientPage } from './ServiceClientPage'
import { DesapegoPage } from './DesapegoPage'
import { captureReferral } from '@/lib/referralCapture'

type ItemType = 'publication' | 'product' | 'service' | 'desapego' | null

export default function SlugClientPage() {
    const params = useParams()
    const router = useRouter()
    const { colors } = useTheme()
    const { userId, avatarUrl, bgMode, customBgUrl, profileSlug, loading: profileLoading } = useProfile()

    const ownerSlug = (Array.isArray(params.ownerSlug) ? params.ownerSlug[0] : params.ownerSlug) ?? ''
    const slug = (Array.isArray(params.slug) ? params.slug[0] : params.slug) ?? ''

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [itemType, setItemType] = useState<ItemType>(null)
    const [itemData, setItemData] = useState<any>(null)
    const [storeData, setStoreData] = useState<any>(null)

    useEffect(() => {
        const detectItemType = async () => {
            if (!slug || !ownerSlug) {
                setError('Parâmetros inválidos')
                setLoading(false)
                return
            }

            setLoading(true)
            setError(null)

            try {
                // Busca já com todos os campos que o ProductClientPage precisa,
                // pra não ter que refazer essa mesma query lá.
                const columns = 'id, name, slug, description, image_url, price, view_count, created_at, store_id, owner_id, listing_type, type, has_addons, service_type, address, lat, lng, show_whatsapp, show_chat, is_used'

                // Primeiro, tenta buscar pelo slug
                let { data: item, error: itemError } = await supabase
                    .from('products')
                    .select(columns)
                    .eq('slug', slug)
                    .maybeSingle()

                // Se não encontrou pelo slug, tenta pelo ID
                if (itemError || !item) {
                    const { data: itemById, error: byIdErr } = await supabase
                        .from('products')
                        .select(columns)
                        .eq('id', slug)
                        .maybeSingle()

                    if (byIdErr || !itemById) {
                        throw new Error('Item não encontrado')
                    }
                    item = itemById
                }

                let store: any = null

                // Verifica se o item pertence ao ownerSlug correto. Isso tem que
                // decidir pelo que está de fato preenchido (store_id ou owner_id),
                // não pelo listing_type — uma publicação de loja tem os dois
                // preenchidos (store_id da loja + owner_id do dono da loja), e
                // checar só o owner_id nesse caso rejeitava a própria loja dona
                // do post com "Publicação não pertence a este perfil".
                if (item.store_id) {
                    const { data: storeRow, error: storeErr } = await supabase
                        .from('stores')
                        .select('id, name, storeSlug, logo_url, owner_id')
                        .eq('id', item.store_id)
                        .maybeSingle()

                    if (storeErr || !storeRow || storeRow.storeSlug !== ownerSlug) {
                        throw new Error(item.listing_type === 'sale' ? 'Produto não pertence a esta loja' : 'Publicação não pertence a esta loja')
                    }
                    store = storeRow
                }
                else if (item.owner_id) {
                    const { data: profile, error: profileErr } = await supabase
                        .from('profiles')
                        .select('profileSlug')
                        .eq('id', item.owner_id)
                        .maybeSingle()

                    if (profileErr || !profile || profile.profileSlug !== ownerSlug) {
                        throw new Error('Publicação não pertence a este perfil')
                    }
                }

                setItemType(item.listing_type === 'publication' ? 'publication' : item.listing_type === 'service_offer' ? 'service' : item.listing_type === 'desapego' ? 'desapego' : 'product')
                setItemData(item)
                setStoreData(store)

                // Link de produto/serviço/publicação compartilhado também
                // vale como convite: visitante ainda não logado vira
                // indicado da loja (ou da pessoa) dona do item se se
                // cadastrar depois.
                if (!userId) {
                    if (store) {
                        captureReferral(supabase, { ownerId: store.owner_id })
                    } else if (item.owner_id) {
                        captureReferral(supabase, { profileSlug: ownerSlug })
                    }
                }

            } catch (err: any) {
                console.error('Erro ao detectar tipo do item:', err)
                setError(err.message || 'Item não encontrado')
            } finally {
                setLoading(false)
            }
        }

        detectItemType()
    }, [slug, ownerSlug])

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{ background: colors.background }}>
                <div className="text-center">
                    <Spinner size={48} color={colors.accent} className="mx-auto mb-4" />
                    <p className="text-sm font-bold" style={{ color: colors.textSecondary }}>Carregando...</p>
                </div>
            </div>
        )
    }

    if (error || !itemType || !itemData) {
        return (
            <div className="min-h-screen flex items-center justify-center px-4" style={{ background: colors.background }}>
                <div className="flex flex-col items-center gap-4 max-w-sm text-center">
                    <div className="text-6xl">🔍</div>
                    <h2 className="text-2xl font-black" style={{ color: colors.textPrimary }}>
                        {error || 'Item não encontrado'}
                    </h2>
                    <p className="text-sm" style={{ color: colors.textSecondary }}>
                        O item que você está procurando não existe ou foi removido.
                    </p>
                    <button
                        onClick={() => router.push(`/${ownerSlug}`)}
                        className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold transition hover:scale-105"
                        style={{ background: colors.accent, color: '#fff' }}
                    >
                        Voltar para {ownerSlug}
                    </button>
                </div>
            </div>
        )
    }

    // Renderiza o componente correto baseado no tipo
    if (itemType === 'publication') {
        return (
            <div className="relative min-h-dvh" style={{ background: colors.background }}>
                {/* Background animado - igual ao OwnerClientPage */}
                <div className="fixed inset-0 z-0">
                    <AnimatedBackgroundiUser bgMode={bgMode} customBgUrl={customBgUrl} />
                </div>

                {/* Conteúdo com z-index */}
                <div className="relative z-10 min-h-dvh">
                    <PublicationClientPage
                        ownerSlug={ownerSlug}
                        slug={slug}
                        colors={colors}
                        bgMode={bgMode}
                        customBgUrl={customBgUrl}
                        profileSlug={profileSlug}
                        avatarUrl={avatarUrl}
                        profileLoading={profileLoading}
                    />
                </div>
            </div>
        )
    }

    // Desapego do perfil (usado, sem loja): página própria, combina-se pela conversa
    if (itemType === 'desapego') {
        return (
            <div className="relative min-h-dvh" style={{ background: colors.background }}>
                <div className="fixed inset-0 z-0">
                    <AnimatedBackgroundiUser bgMode={bgMode} customBgUrl={customBgUrl} />
                </div>
                <div className="relative z-10 min-h-dvh">
                    <DesapegoPage ownerSlug={ownerSlug} item={itemData} />
                </div>
            </div>
        )
    }

    // Serviço publicado por um perfil (service_offer): página própria
    if (itemType === 'service') {
        return (
            <div className="relative min-h-dvh" style={{ background: colors.background }}>
                <div className="fixed inset-0 z-0">
                    <AnimatedBackgroundiUser bgMode={bgMode} customBgUrl={customBgUrl} />
                </div>
                <div className="relative z-10 min-h-dvh">
                    <ServiceClientPage ownerSlug={ownerSlug} colors={colors} initialService={itemData} />
                </div>
            </div>
        )
    }

    if (itemType === 'product') {
        return (
            <div className="relative min-h-dvh" style={{ background: colors.background }}>

                {/* Background animado */}
                <div className="fixed inset-0 z-0">
                    <AnimatedBackgroundiUser bgMode={bgMode} customBgUrl={customBgUrl} />
                </div>


                {/* Conteúdo com z-index */}
                <div className="relative z-10 min-h-dvh">
                    <ProductClientPage
                        ownerSlug={ownerSlug}
                        slug={slug}
                        colors={colors}
                        bgMode={bgMode}
                        customBgUrl={customBgUrl}
                        profileSlug={profileSlug}
                        avatarUrl={avatarUrl}
                        profileLoading={profileLoading}
                        initialProduct={itemData}
                        initialStore={storeData}
                    />
                </div>
            </div>
        )
    }

    return null
}