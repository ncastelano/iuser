// src/modules/timeline/domain.ts — regras puras da timeline "Movimento" do Flash. Sem React, sem banco.
// Os itens chegam prontos de get_timeline (no banco fica a regra de não repetir e de juntar o resumo da loja).

export type TimelineKind = 'joined' | 'person_post' | 'store_post' | 'product' | 'store_service' | 'person_service' | 'store_items'

export interface TimelineItem {
    kind: TimelineKind
    at: string
    count: number
    title: string | null
    names: string[]
    who: { name: string; slug: string | null; avatar: string | null }
    store: { name: string; slug: string; logo: string | null } | null
    image: { bucket: string; path: string } | null
    href: string
    keys: string[]
}

export const TIMELINE_KINDS: TimelineKind[] = ['joined', 'person_post', 'store_post', 'product', 'store_service', 'person_service', 'store_items']

/** Frase curta do que aconteceu. Sempre com o nome de quem fez, nunca com dado privado. */
export function timelineText(item: TimelineItem): string {
    const quem = item.who.name || 'Alguém'
    const loja = item.store?.name || quem
    switch (item.kind) {
        case 'joined': return `${quem} entrou no iUser`
        case 'person_post': return `${quem} publicou`
        case 'store_post': return `${loja} publicou`
        case 'product': return `${loja} adicionou ${item.title ?? 'um produto'}`
        case 'store_service': return `${loja} adicionou o serviço ${item.title ?? ''}`.trim()
        case 'person_service': return `${quem} oferece ${item.title ?? 'um serviço'}`
        case 'store_items': return `${loja} adicionou ${item.count} ${item.count === 1 ? 'item' : 'itens'}`
    }
}

/** Nomes dos itens de um resumo, separados por vírgula, sem repetir e com "e mais N" quando passa de 3. */
export function summaryNames(item: TimelineItem): string {
    const nomes = Array.from(new Set(item.names.filter(Boolean)))
    if (nomes.length === 0) return ''
    const resto = item.count - nomes.length
    return resto > 0 ? `${nomes.join(', ')} e mais ${resto}` : nomes.join(', ')
}

/** Item que o app sabe mostrar: tipo conhecido e destino interno. Os outros são descartados. */
export function isKnownItem(item: unknown): item is TimelineItem {
    return !!item && typeof item === 'object' && TIMELINE_KINDS.includes((item as TimelineItem).kind) && typeof (item as TimelineItem).href === 'string' && (item as TimelineItem).href.startsWith('/')
}
