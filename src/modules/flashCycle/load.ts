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
    return (data as Linha[]).map((l) => {
        const item = { ...daLinha(l), key: l.key }
        // o "Ver" do flash abre o próprio flash (no feed do Flash), não o perfil de quem postou
        if (slot.kind === 'flash' && l.id) item.href = `/flash?de=${l.id}`
        return item
    })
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
        href: n.href,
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
