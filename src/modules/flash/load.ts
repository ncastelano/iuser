import type { Sticker } from '@/modules/stickers/domain'
// src/modules/flash/load.ts — o Flash falando com o banco (feed, postar, curtir, comentar, seguir). As regras de quem pode o quê moram no banco (RLS).
import { supabase } from '@/lib/supabase/client'
import { cachedOnce } from '@/lib/cachedOnce'
import { getAvatarUrl } from '@/lib/avatar'
import { FlashFilter, FlashItem, FlashMode, FlashPlace, FLASH_MAX_BYTES, isR2Key, mediaKindOf, mediaPath, placeLabelOf, r2FallbackAllowed, rowToItem, validateComment, validateFlash } from './domain'
import { r2Availability, removeFromR2, uploadToR2 } from '@/lib/r2Upload'

export const PAGE_SIZE = 12

export async function fetchFeed(mode: FlashMode, before?: string | null, kind?: 'flash' | 'publication' | null): Promise<FlashItem[]> {
    // (auditoria A4) cartões que pedem o mesmo feed ao mesmo tempo dividem uma só chamada (60 s); a página seguinte (com `before`) é outra chave
    const { data: sess } = await supabase.auth.getSession()
    const who = sess.session?.user?.id ?? 'anon'
    return cachedOnce(`flash:${who}:${mode}:${kind ?? ''}:${before ?? ''}`, 60_000, async () => {
        const { data, error } = await supabase.rpc('get_flash_feed', { p_mode: mode, p_limit: PAGE_SIZE, p_before: before ?? null, p_kind: kind ?? null })
        if (error) throw error
        return ((data || []) as Record<string, any>[]).map(rowToItem)
    })
}

/** O feed com um FILTRO (get_flash_filtered). Sem a função no banco (migration ...163 ainda não aplicada), cai no feed de sempre. */
export async function fetchFiltered(filter: FlashFilter, before?: string | null, place?: { lat: number; lng: number } | null): Promise<FlashItem[]> {
    const { data, error } = await supabase.rpc('get_flash_filtered', { p_filter: filter, p_limit: PAGE_SIZE, p_before: before ?? null, p_lat: place?.lat ?? null, p_lng: place?.lng ?? null })
    if (error) {
        if ((error as any).code === 'PGRST202' || (error as any).code === '42883') {
            if (filter === 'all' || filter === 'following') return fetchFeed(filter, before)
            if (filter === 'publications') return fetchFeed('all', before, 'publication')
            return []
        }
        throw error
    }
    return ((data || []) as Record<string, any>[]).map(rowToItem)
}

/**
 * O próximo lote do feed SEM o que a pessoa já viu (decisão 18/12/2026: nunca repetir até acabar tudo). O banco anda pelo feed do
 * filtro e pula o visto; `done` = o feed daquele filtro acabou. Sem a função no banco cai no feed de sempre (com repetição).
 */
export async function fetchUnseen(filter: FlashFilter, before?: string | null, place?: { lat: number; lng: number } | null): Promise<{ items: FlashItem[]; next: string | null; done: boolean }> {
    const { data, error } = await supabase.rpc('get_flash_unseen', { p_filter: filter, p_limit: PAGE_SIZE, p_before: before ?? null, p_lat: place?.lat ?? null, p_lng: place?.lng ?? null })
    if (error) {
        if ((error as any).code === 'PGRST202' || (error as any).code === '42883') {
            const linhas = await fetchFiltered(filter, before, place)
            return { items: linhas, next: linhas.length ? linhas[linhas.length - 1].createdAt : null, done: linhas.length < PAGE_SIZE }
        }
        throw error
    }
    const j = (data || {}) as { items?: Record<string, any>[]; next?: string | null; done?: boolean }
    return { items: (j.items || []).map(rowToItem), next: j.next ?? null, done: !!j.done }
}

/** Marca como vistos (o banco confere quem é e ignora o que não é flash/publicação). Falha não atrapalha a tela. */
export async function markFlashSeen(items: Pick<FlashItem, 'kind' | 'id'>[]): Promise<void> {
    if (!items.length) return
    const lista = items.map((i) => ({ kind: i.kind === 'publication' ? 'publication' : 'flash', id: i.id }))
    try { await supabase.rpc('mark_flash_seen', { p_items: lista }) } catch { /* sem a função, só deixa de lembrar */ }
}

/** A foto do autor: a de perfil ou, quando o autor é a LOJA, o logo dela */
export function authorImage(item: Pick<FlashItem, 'authorAvatar' | 'authorKind'>): string | null {
    const p = item.authorAvatar
    if (!p) return null
    if (item.authorKind === 'store') return /^https?:\/\//.test(p) ? p : supabase.storage.from('store-logos').getPublicUrl(p).data.publicUrl
    return getAvatarUrl(supabase, p) ?? null
}

/** Foto/vídeo do item. Vídeo vai direto do Storage (o proxy de imagens só serve imagem). */
export function mediaSrc(item: Pick<FlashItem, 'kind' | 'mediaUrl' | 'mediaType'>): string | null {
    const m = item.mediaUrl
    if (!m) return null
    if (/^https?:\/\//.test(m)) return m
    if (item.kind === 'flash' && item.mediaType === 'video' && isR2Key(m)) {
        const base = (process.env.NEXT_PUBLIC_R2_PUBLIC_BASE || '').replace(/\/+$/, '')
        return base ? `${base}/${m}` : `/api/media/r2?key=${encodeURIComponent(m)}`   // sem o domínio de mídia, o servidor abre o vídeo por link assinado
    }
    if (item.kind === 'flash' && item.mediaType === 'video') return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/flash-media/${m}`
    // foto de publicação copiada para flash: continua no bucket de produtos (ver publications_to_flash)
    if (item.kind === 'flash' && m.startsWith('product-images:')) return supabase.storage.from('product-images').getPublicUrl(m.slice('product-images:'.length)).data.publicUrl
    return supabase.storage.from(item.kind === 'flash' ? 'flash-media' : 'product-images').getPublicUrl(m).data.publicUrl
}

export const authorAvatarUrl = (path: string | null): string | null => getAvatarUrl(supabase, path) ?? null

export async function postFlash(userId: string, content: string, file: File | null, opts: { onProgress?: (percent: number) => void; onStage?: (texto: string) => void; place?: FlashPlace | null; privateChat?: boolean; stickers?: Sticker[]; storeId?: string | null } = {}): Promise<string> {
    // vídeo: se o R2 está pronto, o limite é o dele; senão, os 15 MB do Supabase
    const isVideo = !!file && mediaKindOf(file.type) === 'video'
    const r2 = isVideo ? await r2Availability('media_r2') : ({ available: false } as const)
    const problem = validateFlash({ content, file, videoMaxBytes: r2.available ? r2.maxBytes : undefined })
    if (problem) throw new Error(problem)
    let media_url: string | null = null
    let media_type: 'image' | 'video' | null = null
    if (file) {
        media_type = mediaKindOf(file.type)
        if (isVideo && r2.available) {
            const up = await uploadToR2(file, 'media_r2', { onProgress: opts.onProgress })
            if (up.ok) media_url = up.key
            else if (!r2FallbackAllowed(up.code) || file.size > FLASH_MAX_BYTES) throw new Error(up.message)   // regra recusou (ou o arquivo não cabe no Supabase): mostra o motivo
        }
        if (!media_url) {
            media_url = mediaPath(userId, file.type)
            const up = await supabase.storage.from('flash-media').upload(media_url, file, { contentType: file.type, cacheControl: '31536000' })
            if (up.error) throw new Error('Não foi possível enviar o arquivo.')
        }
    }
    const place = opts.place ? { place_lat: opts.place.lat, place_lng: opts.place.lng, place_label: placeLabelOf(opts.place.label) || null } : {}
    opts.onStage?.('Publicando o flash')
    const { data, error } = await supabase.from('flashes').insert({ author_id: userId, store_id: opts.storeId ?? null, content: content.trim(), media_url, media_type, ...place, stickers: opts.stickers ?? [], private_chat: opts.privateChat ?? true }).select('id').single()
    if (error || !data) {
        if (isR2Key(media_url)) void removeFromR2(media_url!)   // o flash não entrou: não deixa o vídeo sobrando no R2
        throw new Error(error?.message || 'Não foi possível postar.')
    }
    // só diz que está no ar depois de conferir que o flash já pode ser lido (o feed lê do mesmo jeito)
    opts.onStage?.('Conferindo no feed')
    const id = (data as { id: string }).id
    const { data: lido } = await supabase.from('flashes').select('id').eq('id', id).maybeSingle()
    if (!lido) throw new Error('O flash foi salvo, mas ainda não apareceu. Tente abrir de novo.')
    return id
}

export async function deleteFlash(id: string, mediaUrl?: string | null): Promise<void> {
    const { error } = await supabase.from('flashes').delete().eq('id', id)
    if (error) throw error
    if (isR2Key(mediaUrl)) void removeFromR2(mediaUrl!)   // libera o espaço no R2 (limpeza: nunca atrapalha apagar o flash)
}

/** Curtir/descurtir (flash: flash_likes; publicação: likes). O contador sobe/desce pelo gatilho do banco. */
export async function setLiked(item: Pick<FlashItem, 'kind' | 'id'>, userId: string, liked: boolean): Promise<void> {
    if (item.kind === 'flash') {
        const r = liked
            ? await supabase.from('flash_likes').insert({ flash_id: item.id, profile_id: userId })
            : await supabase.from('flash_likes').delete().eq('flash_id', item.id).eq('profile_id', userId)
        if (r.error && r.error.code !== '23505') throw r.error
    } else {
        const r = liked
            ? await supabase.from('likes').insert({ publication_id: item.id, profile_id: userId })
            : await supabase.from('likes').delete().eq('publication_id', item.id).eq('profile_id', userId)
        if (r.error && r.error.code !== '23505') throw r.error
    }
}

export async function setFollowing(authorId: string, userId: string, follow: boolean): Promise<void> {
    const r = follow
        ? await supabase.from('follows').insert({ follower_id: userId, following_id: authorId })
        : await supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', authorId)
    if (r.error && r.error.code !== '23505') throw r.error
}

export interface FlashComment { id: string; authorId: string; authorName: string; authorSlug: string; authorAvatar: string | null; content: string; createdAt: string }

export async function fetchComments(flashId: string): Promise<FlashComment[]> {
    const { data, error } = await supabase.from('flash_comments').select('id, author_id, content, created_at').eq('flash_id', flashId).order('created_at', { ascending: true }).limit(100)
    if (error) throw error
    const rows = (data || []) as { id: string; author_id: string; content: string; created_at: string }[]
    const ids = Array.from(new Set(rows.map((r) => r.author_id)))
    const { data: people } = ids.length ? await supabase.from('profiles').select('id, name, profileSlug, avatar_url').in('id', ids) : { data: [] as any[] }
    const by = new Map((people || []).map((p: any) => [p.id, p]))
    return rows.map((r) => {
        const p: any = by.get(r.author_id)
        return { id: r.id, authorId: r.author_id, authorName: p?.name || 'Pessoa', authorSlug: p?.profileSlug || '', authorAvatar: authorAvatarUrl(p?.avatar_url ?? null), content: r.content, createdAt: r.created_at }
    })
}

export async function addComment(flashId: string, userId: string, text: string): Promise<void> {
    const problem = validateComment(text)
    if (problem) throw new Error(problem)
    const { error } = await supabase.from('flash_comments').insert({ flash_id: flashId, author_id: userId, content: text.trim() })
    if (error) throw new Error(error.message || 'Não foi possível comentar.')
}

export async function deleteComment(id: string): Promise<void> {
    const { error } = await supabase.from('flash_comments').delete().eq('id', id)
    if (error) throw error
}

export async function countShare(item: Pick<FlashItem, 'kind' | 'id'>): Promise<void> {
    if (item.kind === 'flash') await supabase.rpc('increment_flash_share_count', { p_flash: item.id })
}

/** Um flash com local no Radar (get_radar_flashes: só os recentes, perto, de autor ativo, sem os ocultados) */
export interface RadarFlash {
    id: string; createdAt: string; authorId: string; authorName: string; authorSlug: string; authorAvatar: string | null
    content: string; mediaUrl: string | null; mediaType: 'image' | 'video' | null; likeCount: number; commentCount: number
    placeLabel: string | null; lat: number; lng: number; distanceKm: number | null
}

export async function fetchRadarFlashes(lat: number, lng: number, radiusKm = 15, hours = 72): Promise<RadarFlash[]> {
    const { data, error } = await supabase.rpc('get_radar_flashes', { p_lat: lat, p_lng: lng, p_radius_km: radiusKm, p_hours: hours, p_limit: 150 })
    if (error) throw error
    return ((data as any[]) || []).map((r) => ({
        id: String(r.id), createdAt: String(r.created_at), authorId: String(r.author_id), authorName: r.author_name || 'Pessoa',
        authorSlug: r.author_slug || '', authorAvatar: r.author_avatar || null, content: r.content || '', mediaUrl: r.media_url || null,
        mediaType: r.media_type === 'video' ? 'video' : r.media_type === 'image' ? 'image' : null,
        likeCount: Number(r.like_count) || 0, commentCount: Number(r.comment_count) || 0, placeLabel: r.place_label || null,
        lat: Number(r.lat), lng: Number(r.lng), distanceKm: r.distance_km != null ? Number(r.distance_km) : null,
    }))
}
