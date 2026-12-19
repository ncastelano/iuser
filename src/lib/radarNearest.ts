// src/lib/radarNearest.ts
//
// Os 3 mais próximos de cada tipo (lojas, produtos, serviços, pessoas, imóveis para alugar e pedidos de serviço), do mais perto pro mais
// longe — o Radar da home alterna entre eles. Mesmas fontes e mesma leitura de coordenadas do /radar
// (stores.location; products.location ou lat/lng, senão a loja dona do item).
import { supabase } from '@/lib/supabase/client'
import { parseCoords } from '@/lib/geoParse'
import { haversineKm } from '@/lib/mapboxRoute'
import { getRequestTitle } from '@/lib/serviceTypes'
import { lookupProfiles } from '@/lib/profileLookup'

// 'imovel' = anúncio de aluguel; 'pedido' = pedido de serviço que alguém PRECISA (não o serviço que alguém oferece: esse é 'servico')
export type NearestKind = 'loja' | 'produto' | 'servico' | 'pessoa' | 'imovel' | 'pedido'

export interface NearestItem {
    kind: NearestKind
    id: string
    name: string
    subtitle: string | null
    imageUrl: string | null
    price: number | null
    // null quando não há local de referência (aí a lista é a dos mais vistos)
    distanceKm: number | null
    viewCount: number
    // Pontuação (só pessoas): sem local de referência, a lista é por pontos
    points?: number
    href: string
    // Posição (para pôr no mapa do mini radar); ausente quando o item não tem coordenada
    lat?: number
    lng?: number
}

export function formatDistance(km: number): string {
    if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`
    return `${km.toFixed(1).replace('.', ',')} km`
}

// userId: o que é da própria pessoa (loja, produto ou serviço dela) nunca entra.
export async function fetchNearest(origin: { lat: number; lng: number } | null, userId?: string | null): Promise<Record<NearestKind, NearestItem[]>> {
    const from: [number, number] | null = origin ? [origin.lng, origin.lat] : null

    const [{ data: stores }, { data: products }] = await Promise.all([
        supabase.from('stores').select('id, name, storeSlug, logo_url, location, owner_id, category, view_count, show_on_radar').neq('show_on_radar', false),
        supabase
            .from('products')
            .select('id, name, slug, image_url, price, type, listing_type, store_id, owner_id, location, lat, lng, service_type, view_count')
            .eq('is_active', true)
            .in('listing_type', ['sale', 'service_offer']),
    ])

    // Perfis que não querem aparecer no mapa não entram com os serviços dele
    // "Visível no Radar" é só da PESSOA: serviço e produto seguem a regra de cada um (ativo + local próprio)
    const visibleProducts = products || []

    const storeById = new Map((stores || []).map((s: any) => [s.id, s]))
    // Com local: distância até o item (e ignora o que não tem coordenada). Sem local: não
    // precisa de coordenada nenhuma, a ordem é por visualizações.
    const km = (coords: [number, number] | null): number | null | undefined => {
        if (!from) return null
        return coords ? haversineKm(from, coords) : undefined
    }
    const storeImage = (path: string | null) => (path ? supabase.storage.from('store-logos').getPublicUrl(path).data.publicUrl : null)
    const productImage = (path: string | null) => (path ? supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl : null)

    // --- loja mais próxima ---
    const nearestStores: NearestItem[] = []
    for (const s of (stores || []) as any[]) {
        const c = parseCoords(s.location)
        const d = km(c)
        if (d === undefined || !s.storeSlug) continue
        if (userId && s.owner_id === userId) continue
        nearestStores.push({ kind: 'loja', id: s.id, name: s.name, subtitle: s.category || null, imageUrl: storeImage(s.logo_url), price: null, distanceKm: d, viewCount: Number(s.view_count) || 0, href: `/${s.storeSlug}`, ...(c ? { lat: c[1], lng: c[0] } : {}) })
    }

    // --- produto e serviço mais próximos ---
    const coordsOf = (p: any): [number, number] | null =>
        parseCoords(p.location)
        || (Number.isFinite(p.lat) && Number.isFinite(p.lng) ? [p.lng, p.lat] as [number, number] : null)
        || parseCoords(storeById.get(p.store_id)?.location)

    const ownerIds = Array.from(new Set(visibleProducts.filter((p: any) => p.listing_type === 'service_offer' && p.owner_id).map((p: any) => p.owner_id)))
    const { data: owners } = ownerIds.length
        ? await lookupProfiles(ownerIds)
        : { data: [] as any[] }
    const ownerById = new Map((owners || []).map((o: any) => [o.id, o]))

    const nearestProducts: NearestItem[] = []
    const nearestServices: NearestItem[] = []
    for (const p of visibleProducts as any[]) {
        const c = coordsOf(p)
        const d = km(c)
        if (d === undefined) continue
        const store = storeById.get(p.store_id)
        const owner = ownerById.get(p.owner_id)
        if (userId && (p.owner_id === userId || store?.owner_id === userId)) continue
        const baseSlug = store?.storeSlug || owner?.profileSlug
        if (!baseSlug || !p.slug) continue
        const isService = p.listing_type === 'service_offer' || p.type === 'service'
        if (isService) {
            nearestServices.push({ kind: 'servico', id: p.id, name: p.name, subtitle: store?.name || owner?.name || null, imageUrl: productImage(p.image_url), price: p.price != null && Number(p.price) > 0 ? Number(p.price) : null, distanceKm: d, viewCount: Number(p.view_count) || 0, href: `/${baseSlug}/${p.slug}`, ...(c ? { lat: c[1], lng: c[0] } : {}) })
        } else if (p.listing_type === 'sale' && p.type === 'physical') {
            nearestProducts.push({
                kind: 'produto', id: p.id, name: p.name, subtitle: store?.name || null,
                imageUrl: productImage(p.image_url), price: p.price != null ? Number(p.price) : null, distanceKm: d, viewCount: Number(p.view_count) || 0, href: `/${baseSlug}/${p.slug}`,
                ...(c ? { lat: c[1], lng: c[0] } : {}),
            })
        }
    }

    // --- pessoas que escolheram aparecer no mapa (já vem filtrado pelo banco: perfil + "Aparecer no mapa") ---
    const { data: peopleRows } = await supabase.rpc('get_people_on_map', { p_limit: 200 })
    const nearestPeople: NearestItem[] = []
    for (const p of (peopleRows || []) as any[]) {
        if (!p.profile_slug || (userId && p.id === userId)) continue
        const c = Number.isFinite(p.lat) && Number.isFinite(p.lng) ? [p.lng, p.lat] as [number, number] : null
        const d = km(c)
        if (d === undefined) continue
        const avatar = p.avatar_url ? (String(p.avatar_url).startsWith('http') ? p.avatar_url : supabase.storage.from('avatars').getPublicUrl(p.avatar_url).data.publicUrl) : null
        nearestPeople.push({ kind: 'pessoa', id: p.id, name: `@${p.profile_slug}`, subtitle: null, imageUrl: avatar, price: null, distanceKm: d, viewCount: 0, points: Number(p.points) || 0, href: `/${p.profile_slug}`, ...(c ? { lat: c[1], lng: c[0] } : {}) })
    }

    // Com local: os 3 mais perto. Sem local: os 3 mais vistos.
    const top3 = (list: NearestItem[]) => list
        .sort((a, b) => (from ? (a.distanceKm as number) - (b.distanceKm as number) : b.viewCount - a.viewCount))
        .slice(0, 3)
    // Pessoas sem local de referência: as de mais pontos
    const top3People = nearestPeople
        .sort((a, b) => (from ? (a.distanceKm as number) - (b.distanceKm as number) : (b.points || 0) - (a.points || 0)))
        .slice(0, 3)

    // --- imóveis para alugar (posição aproximada pública do anúncio) ---
    const { data: rentals } = await supabase.from('rental_listings')
        .select('id, slug, title, photos, price, rental_kind, neighborhood, approx_lat, approx_lng, view_count, owner_id').eq('status', 'active').limit(200)
    const nearestRentals: NearestItem[] = []
    for (const r of (rentals || []) as any[]) {
        if (userId && r.owner_id === userId) continue
        const c = Number.isFinite(r.approx_lat) && Number.isFinite(r.approx_lng) ? [r.approx_lng, r.approx_lat] as [number, number] : null
        const d = km(c)
        if (d === undefined) continue
        const price = `R$ ${Number(r.price).toLocaleString('pt-BR')}/${r.rental_kind === 'temporada' ? 'dia' : 'mês'}`
        const photo = ((r.photos as string[]) || [])[0]
        nearestRentals.push({ kind: 'imovel', id: r.id, name: r.title, subtitle: `${r.neighborhood} · ${price}`, imageUrl: photo ? productImage(photo) : null, price: null, distanceKm: d, viewCount: Number(r.view_count) || 0, href: `/imoveis/${r.slug}`, ...(c ? { lat: c[1], lng: c[0] } : {}) })
    }

    // --- pedidos de serviço em aberto (o que as pessoas PEDEM). Com a posição aproximada do pedido (guardada ao publicar) e um local de
    //     referência, vão do mais perto ao mais longe; os que não têm posição (antigos, ou endereço digitado à mão, ou "online") completam
    //     a lista pelos mais novos, sem distância. Mostra só a rua/bairro, sem número ---
    const { data: requests } = await supabase.from('service_requests')
        .select('id, requester_id, service_type, custom_service, description, location_address, photo_urls, created_at, view_count, approx_lat, approx_lng').eq('status', 'pending').order('created_at', { ascending: false }).limit(60)
    const place = (a: string | null) => (a || '').split(',')[0].trim().replace(/[,\s]+\d+\s*\w*$/, '')
    const asItem = (r: any, d: number | null): NearestItem => ({ kind: 'pedido', id: r.id, name: getRequestTitle(r.description, r.service_type, r.custom_service, 60), subtitle: place(r.location_address) || null, imageUrl: (r.photo_urls as string[] | null)?.[0] || null, price: null, distanceKm: d, viewCount: Number(r.view_count) || 0, href: `/procurar-servico?ver=${r.id}` })
    const others = ((requests || []) as any[]).filter((r) => !(userId && r.requester_id === userId))
    const located = from
        ? others.filter((r) => Number.isFinite(r.approx_lat) && Number.isFinite(r.approx_lng))
            .map((r) => asItem(r, haversineKm(from, [r.approx_lng, r.approx_lat] as [number, number]))).sort((a, b) => (a.distanceKm as number) - (b.distanceKm as number))
        : []
    const usedIds = new Set(located.slice(0, 3).map((i) => i.id))
    const nearestRequests: NearestItem[] = [
        ...located.slice(0, 3),
        ...others.filter((r) => !usedIds.has(r.id)).map((r) => asItem(r, null)),     // já vêm do mais novo para o mais antigo
    ].slice(0, 3)

    return { loja: top3(nearestStores), produto: top3(nearestProducts), servico: top3(nearestServices), pessoa: top3People, imovel: top3(nearestRentals), pedido: nearestRequests }
}
