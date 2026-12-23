// src/modules/timeline/load.ts — busca a timeline "Movimento" pela função get_timeline (só leitura, no banco).
import { supabase } from '@/lib/supabase/client'
import { isKnownItem, type TimelineItem } from './domain'

export const TIMELINE_PAGE = 20

/** Uma página da timeline. `antes` é o horário do último item já mostrado (para carregar mais). */
export async function fetchTimeline(antes: string | null = null): Promise<TimelineItem[]> {
    const { data, error } = await supabase.rpc('get_timeline', { p_limit: TIMELINE_PAGE, p_before: antes })
    if (error) throw error
    const lista = Array.isArray(data) ? data : []
    return lista.filter(isKnownItem)
}

/** URL pública de uma imagem da timeline (o cliente já passa pelo proxy /img). Sem caminho, sem imagem. */
export function timelineImageUrl(item: TimelineItem): string | null {
    if (item.image?.path) return publicOrSelf(item.image.bucket, item.image.path)
    if (!item.who.avatar) return null
    // foto de reserva: a logo da loja (bucket store-logos) ou a foto da pessoa (bucket avatars)
    return publicOrSelf(item.store ? 'store-logos' : 'avatars', item.who.avatar)
}

function publicOrSelf(bucket: string, path: string): string {
    if (/^https?:\/\//.test(path)) return path
    return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}
