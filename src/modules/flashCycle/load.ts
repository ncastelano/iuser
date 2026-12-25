// Leitura do ciclo do Flash: as posições e as regras vêm do banco (get_flash_cycle_config); os itens de cada posição
// vêm de get_flash_cycle_items; os "mais perto de mim" vêm de fetchNearest (a mesma fonte do Radar).
import { supabase } from '@/lib/supabase/client'
import { fetchNearest, type NearestItem, type NearestKind } from '@/lib/radarNearest'
import { loadMyLocation } from '@/lib/myLocation'
import type { CycleItem, CycleKind, CycleSettings, CycleSlot } from './domain'

const NEAR_TO_KIND: Partial<Record<CycleKind, NearestKind>> = {
    near_person: 'pessoa', near_store: 'loja', near_service: 'servico', near_product: 'produto',
}

const PADRAO: CycleSettings = { author_window: 5, item_window: 10, no_same_kind_in_row: true, skip_empty_silently: true }

function publicUrl(bucket: string | null, path: string | null): string | null {
    if (!path) return null
    if (/^https?:\/\//.test(path)) return path
    if (!bucket) return null
    return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

/** Posições e regras do ciclo (só posições ligadas, na ordem). Sem resposta, cai no padrão de fábrica. */
export async function fetchCycleConfig(): Promise<{ slots: CycleSlot[]; settings: CycleSettings }> {
    const { data, error } = await supabase.rpc('get_flash_cycle_config')
    if (error || !data) return { slots: [], settings: PADRAO }
    const d = data as { slots: { position: number; key: string; title: string; reason: string; kind: CycleKind }[]; settings: Partial<CycleSettings> | null }
    return {
        slots: (d.slots || []).map((s) => ({ position: s.position, key: s.key, title: s.title, reason: s.reason, kind: s.kind })),
        settings: { ...PADRAO, ...(d.settings || {}) },
    }
}

type Linha = {
    key: string; id: string | null; kind: string; title: string; text: string | null; at: string | null; price: number | null;
    href: string; reason: string
    who: { name: string; slug: string | null; avatar: string | null; bucket: string | null }
    store: { id: string; name: string; slug: string; logo: string | null } | null
    image: { bucket: string; path: string } | null
}

function daLinha(l: Linha): CycleItem {
    return {
        key: l.key, id: l.id, title: l.title, text: l.text, at: l.at, price: l.price, href: l.href,
        who: { name: l.who.name, slug: l.who.slug, avatarUrl: publicUrl(l.who.bucket, l.who.avatar) },
        store: l.store ? { id: l.store.id, name: l.store.name, slug: l.store.slug, logoUrl: publicUrl('store-logos', l.store.logo) } : null,
        imageUrl: l.image ? publicUrl(l.image.bucket, l.image.path) : null,
        distanceKm: null,
    }
}

/** Itens de uma posição que ainda não foram mostrados. `mostrados` são as chaves já usadas; a loja da posição 5 fica de fora da 6. */
export async function fetchSlotItems(slot: CycleSlot, mostrados: string[], lojaAnterior: string | null, origem: { lat: number; lng: number } | null, userId: string | null): Promise<CycleItem[]> {
    if (NEAR_TO_KIND[slot.kind]) {
        // "mais perto de mim": sem local da pessoa não há o que medir, então a posição fica vazia
        if (!origem) return []
        const todos = await fetchNearest(origem, userId)
        const tipo = NEAR_TO_KIND[slot.kind] as NearestKind
        return (todos[tipo] || []).filter((n) => !mostrados.includes(chaveDoPerto(n))).map(doPerto)
    }
    const { data, error } = await supabase.rpc('get_flash_cycle_items', {
        p_kind: slot.kind,
        p_limit: 6,
        p_exclude: mostrados,
        p_exclude_store: slot.kind === 'product_other_store' ? lojaAnterior : null,
    })
    if (error || !Array.isArray(data)) return []
    const itens = (data as Linha[]).map((l) => {
        const item = { ...daLinha(l), key: l.key }
        // "Acabou de entrar no iUser" não mostra o tempo: a pessoa entrou há dias e a frase já diz o que importa
        if (slot.kind === 'joined') item.at = null
        // o "Ver" do flash abre o próprio flash (no feed do Flash), não o perfil de quem postou
        if (slot.kind === 'flash' && l.id) item.href = `/flash?de=${l.id}`
        // produto, serviço e publicação: a página v4 (/homepage/<dono>/<item>), não a antiga
        else item.href = paginaV4(item.href)
        return item
    })
    if (slot.kind === 'flash') await fotosDosFlashes(itens)
    return itens
}

/** A foto do flash fica na tabela de flashes (o ciclo só traz o texto). Vídeo não entra aqui: o cartão mostra o texto. */
async function fotosDosFlashes(itens: CycleItem[]): Promise<void> {
    const ids = itens.map((i) => i.id).filter((x): x is string => !!x)
    if (!ids.length) return
    const { data } = await supabase.from('flashes').select('id, media_url, media_type').in('id', ids)
    const porId = new Map(((data || []) as { id: string; media_url: string | null; media_type: string | null }[]).map((f) => [f.id, f]))
    for (const item of itens) {
        const f = item.id ? porId.get(item.id) : undefined
        if (!f || !f.media_url || f.media_type === 'video') continue
        item.imageUrl = /^https?:\/\//.test(f.media_url) ? f.media_url : supabase.storage.from('flash-media').getPublicUrl(f.media_url).data.publicUrl
    }
}

/** /<dono>/<item> (dois segmentos) é uma página de item: passa para a versão v4. Perfis e lojas (um segmento) ficam como estão. */
function paginaV4(href: string): string {
    if (/^\/[^/]+\/[^/]+$/.test(href) && !href.startsWith('/flash')) return `/homepage${href}`
    return href
}

function chaveDoPerto(n: NearestItem): string {
    if (n.kind === 'pessoa') return `profile:${n.id}`
    if (n.kind === 'loja') return `store:${n.id}`
    return `product:${n.id}`
}

function doPerto(n: NearestItem): CycleItem {
    const pessoa = n.kind === 'pessoa'
    return {
        key: chaveDoPerto(n),
        id: n.id,
        title: n.name,
        text: n.subtitle,
        at: null,
        price: n.price,
        href: paginaV4(n.href),
        who: { name: pessoa ? n.name : (n.subtitle || ''), slug: pessoa ? (n.href.replace(/^\//, '').split('/')[0] || null) : null, avatarUrl: n.imageUrl },
        store: null,
        imageUrl: n.imageUrl,
        distanceKm: n.distanceKm,
    }
}

/** Local da pessoa para os "mais perto": o salvo no perfil ou neste aparelho. null = sem local. */
export async function fetchOrigem(userId: string | null): Promise<{ lat: number; lng: number } | null> {
    try {
        const salvo = await loadMyLocation(supabase, userId)
        return salvo ? { lat: salvo.lat, lng: salvo.lng } : null
    } catch {
        return null
    }
}
