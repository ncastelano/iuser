// Leitura do ciclo do Flash: as posições e as regras vêm do banco (get_flash_cycle_config); os itens de cada posição
// vêm de get_flash_cycle_items; os "mais perto de mim" vêm de fetchNearest (a mesma fonte do Radar).
import { supabase } from '@/lib/supabase/client'
import { fetchNearest, type NearestItem, type NearestKind } from '@/lib/radarNearest'
import { loadMyLocation } from '@/lib/myLocation'
import type { CycleItem, CycleKind, CycleSettings, CycleSlot } from './domain'
import { validateStickers } from '@/modules/stickers/domain'
import { mediaSrc } from '@/modules/flash/load'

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
const CONFIG_TTL_MS = 5 * 60 * 1000
let configCache: { at: number; valor: { slots: CycleSlot[]; settings: CycleSettings } } | null = null

export async function fetchCycleConfig(): Promise<{ slots: CycleSlot[]; settings: CycleSettings }> {
    // a configuração muda raramente: guarda 5 min na memória da aba (sem cache quando a busca falha)
    if (configCache && Date.now() - configCache.at < CONFIG_TTL_MS) return configCache.valor
    const { data, error } = await supabase.rpc('get_flash_cycle_config')
    if (error || !data) return { slots: [], settings: PADRAO }
    const d = data as { slots: { position: number; key: string; title: string; reason: string; kind: CycleKind }[]; settings: Partial<CycleSettings> | null }
    const valor = {
        slots: (d.slots || []).map((s) => ({ position: s.position, key: s.key, title: s.title, reason: s.reason, kind: s.kind })),
        settings: { ...PADRAO, ...(d.settings || {}) },
    }
    configCache = { at: Date.now(), valor }
    return valor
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
export async function fetchSlotItems(slot: CycleSlot, mostrados: string[], lojaAnterior: string | null, origem: { lat: number; lng: number } | null, userId: string | null, ignorarVistos = false): Promise<CycleItem[]> {
    if (NEAR_TO_KIND[slot.kind]) {
        // "mais perto de mim": sem local da pessoa não há o que medir, então a posição fica vazia
        if (!origem) return []
        const todos = await fetchNearest(origem, userId)
        const tipo = NEAR_TO_KIND[slot.kind] as NearestKind
        // o que a pessoa já viu nesta categoria fica no banco (não só na tela): não volta depois de recarregar
        // (na volta do ciclo o histórico é ignorado: o iUser recomeça e mostra tudo de novo)
        const vistos = ignorarVistos ? [] : await categoriaVistos(slot.kind)
        return (todos[tipo] || []).filter((n) => !mostrados.includes(chaveDoPerto(n)) && !vistos.includes(chaveDoPerto(n))).map(doPerto)
    }
    const { data, error } = await supabase.rpc('get_flash_cycle_items', {
        p_kind: slot.kind,
        p_limit: 6,
        p_exclude: mostrados,
        p_exclude_store: slot.kind === 'product_other_store' ? lojaAnterior : null,
        p_ignore_seen: ignorarVistos,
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
    // as figurinhas e a foto vêm do próprio flash, em qualquer posição do ciclo
    await fotosDosFlashes(itens)
    return itens
}

/** Chaves que a pessoa já viu nesta categoria (guardadas no banco). Sem a função, nada é filtrado. */
export async function categoriaVistos(kind: string): Promise<string[]> {
    const { data, error } = await supabase.rpc('get_flash_category_seen', { p_kind: kind })
    if (error || !Array.isArray(data)) return []
    return data as string[]
}

/** Marca os itens que a pessoa viu (o cartão apareceu na tela) nesta categoria. Falha em silêncio. */
export async function marcarCategoriaVista(kind: string, keys: string[]): Promise<void> {
    if (!keys.length) return
    try { await supabase.rpc('mark_flash_category_seen', { p_kind: kind, p_keys: keys }) } catch { /* sem a função, só não lembra */ }
}

/** A foto do flash fica na tabela de flashes (o ciclo só traz o texto). Vídeo não entra aqui: o cartão mostra o texto. */
async function fotosDosFlashes(itens: CycleItem[]): Promise<void> {
    const ids = itens.map((i) => i.id).filter((x): x is string => !!x)
    if (!ids.length) return
    const { data } = await supabase.from('flashes').select('id, media_url, media_type, stickers').in('id', ids)
    const porId = new Map(((data || []) as { id: string; media_url: string | null; media_type: string | null; stickers: unknown }[]).map((f) => [f.id, f]))
    for (const item of itens) {
        const f = item.id ? porId.get(item.id) : undefined
        if (f) {
            const figuras = validateStickers(f.stickers)
            if (figuras.ok && figuras.stickers.length) item.stickers = figuras.stickers
        }
        if (!f || !f.media_url) continue
        if (f.media_type === 'video') { item.videoUrl = mediaSrc({ kind: 'flash', mediaUrl: f.media_url, mediaType: 'video' } as never); continue }
        item.imageUrl = mediaSrc({ kind: 'flash', mediaUrl: f.media_url, mediaType: 'image' } as never)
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

/**
 * Um flash (ou uma publicação, que agora é um flash) pelo id, para abrir direto em /flash?de=<id>.
 * Lê só o que é público (nome, @, foto; loja: nome, endereço da loja e logo). Escondido ou de conta bloqueada = null.
 */
export async function fetchFlashById(id: string): Promise<{ slot: CycleSlot; item: CycleItem } | null> {
    const { data, error } = await supabase.from('flashes')
        .select('id, content, media_url, media_type, created_at, author_id, store_id, origin_publication_id, profiles!author_id(name, profileSlug, avatar_url), stores!store_id(name, storeSlug, logo_url)')
        .eq('id', id).maybeSingle()
    if (error || !data) return null
    const r = data as any
    const pessoa = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
    const loja = Array.isArray(r.stores) ? r.stores[0] : r.stores
    if (!pessoa || !pessoa.profileSlug) return null
    if (r.store_id && !loja) return null
    const copia = !!r.origin_publication_id
    const kind: CycleKind = copia ? (r.store_id ? 'store_post' : 'person_post') : 'flash'
    const primeira = String(r.content || '').split('\n')[0].trim()
    const imagem = r.media_url && r.media_type !== 'video' ? mediaSrc({ kind: 'flash', mediaUrl: r.media_url, mediaType: r.media_type || 'image' } as never) : null
    const video = r.media_url && r.media_type === 'video' ? mediaSrc({ kind: 'flash', mediaUrl: r.media_url, mediaType: 'video' } as never) : null
    const item: CycleItem = {
        key: `${copia ? 'publicacao' : 'flash'}:${r.id}`, id: r.id,
        title: copia ? (primeira || 'Publicação') : (String(r.content || '').trim() || 'Flash'),
        text: r.content || null, at: r.created_at, price: null,
        href: `/flash?de=${r.id}`,
        who: { name: pessoa.name || 'Pessoa', slug: pessoa.profileSlug, avatarUrl: pessoa.avatar_url ? publicUrl('avatars', pessoa.avatar_url) : null },
        store: r.store_id && loja ? { id: r.store_id, name: loja.name, slug: loja.storeSlug, logoUrl: publicUrl('store-logos', loja.logo_url) } : null,
        imageUrl: imagem, videoUrl: video, distanceKm: null,
    }
    const slot: CycleSlot = { position: 0, key: 'de', title: copia ? (r.store_id ? 'Publicação de loja' : 'Publicação de pessoa') : 'Flash', reason: copia ? 'Publicação' : 'Flash', kind }
    return { slot, item }
}
