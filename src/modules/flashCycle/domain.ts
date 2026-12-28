import type { Sticker } from '@/modules/stickers/domain'
// Regras puras do ciclo do Flash (sem React, sem banco). As posições, a ordem e as regras de não repetir
// vêm do banco (get_flash_cycle_config). Doc: docs/estudos/2026-12-23-flash-ciclo-regras.md
// Rodar: npm run test:flash-cycle

export type CycleKind =
    | 'followed_store_news' | 'followed_person_news' | 'promotion' | 'joined'
    | 'flash' | 'store_last_item' | 'product_other_store' | 'person_post' | 'store_post'
    | 'new_store_first_product' | 'desapegando' | 'digital'
    | 'near_person' | 'near_store' | 'near_service' | 'near_product'
    | 'new_store' | 'new_product' | 'new_agenda'

export const NEAR_KINDS: CycleKind[] = ['near_person', 'near_store', 'near_service', 'near_product']

export type CycleSlot = { position: number; key: string; title: string; reason: string; kind: CycleKind }

export type CycleSettings = {
    author_window: number
    item_window: number
    no_same_kind_in_row: boolean
    skip_empty_silently: boolean
}

export type CycleItem = {
    /** figurinhas do flash (sem elas, o cartão só mostra a foto e o texto) */
    stickers?: Sticker[]
    key: string
    /** id da coisa (produto, perfil ou loja), para curtir/comentar/seguir */
    id: string | null
    title: string
    text: string | null
    at: string | null
    price: number | null
    href: string
    who: { name: string; slug: string | null; avatarUrl: string | null }
    store: { id: string; name: string; slug: string; logoUrl: string | null } | null
    imageUrl: string | null
    distanceKm: number | null
    /** vídeo do flash (se houver): toca no card e define a duração da postagem */
    videoUrl?: string | null
}

/** Uma posição já escolhida para o feed. `item` é null quando a posição está vazia e o banco pede para mostrar o aviso. */
export type CycleEntry = { slot: CycleSlot; item: CycleItem | null }

/** Quem é o "dono" do item, para não repetir a mesma pessoa ou loja nas últimas entradas. */
export function autorDoItem(i: CycleItem): string | null {
    if (i.store) return `loja:${i.store.slug}`
    if (i.who.slug) return `pessoa:${i.who.slug}`
    return null
}

/** Chaves do item: o próprio item e o destino dele. */
export function chavesDoItem(i: CycleItem): string[] {
    return [i.key, `href:${i.href}`, ...(i.id ? [`id:${i.id}`] : [])]
}

/** O item já apareceu? Olha o que foi mostrado nos últimos `item_window` cards (mesmo item) e `author_window` (mesma pessoa ou loja). */
export function repetido(i: CycleItem, recentes: CycleEntry[], settings: CycleSettings, mostrados: Set<string>, ignorarJanelas = false): boolean {
    // o que já foi mostrado nesta volta nunca volta (nem na passada que ignora as janelas)
    if (mostrados.has(i.key) || (i.id !== null && mostrados.has(i.id))) return true
    if (ignorarJanelas) return false
    const ultimos = recentes.slice(-settings.item_window)
    const chaves = new Set(ultimos.flatMap((e) => (e.item ? chavesDoItem(e.item) : [])))
    if (chavesDoItem(i).some((c) => chaves.has(c))) return true
    const autor = autorDoItem(i)
    if (!autor) return false
    return recentes.slice(-settings.author_window).some((e) => e.item !== null && autorDoItem(e.item) === autor)
}

/** Já apareceu nesta rodada das posições (uma volta pelas 19 categorias)? Compara o item e o destino dele. */
export function jaNaRodada(i: CycleItem, rodada: Set<string>): boolean {
    return chavesDoItem(i).some((c) => rodada.has(c))
}

export type Escolha =
    | { tipo: 'item'; slot: CycleSlot; indice: number; cursor: number }
    | { tipo: 'vazia'; slot: CycleSlot; cursor: number }
    | null

/**
 * Escolhe a próxima posição do ciclo. Gira a partir de `cursor`; pula a posição igual à última (se a regra estiver
 * ligada) e as posições sem item que não repete. Não altera nada: quem chama tira o item da fila.
 * `buffers` tem os itens já buscados de cada posição; `feitas` são as posições que o banco já esgotou.
 */
export function escolherProximo(args: {
    slots: CycleSlot[]
    buffers: Record<string, CycleItem[]>
    feitas: Set<string>
    cursor: number
    ultimo: CycleSlot | null
    recentes: CycleEntry[]
    settings: CycleSettings
    mostrados: Set<string>
    /** passada de socorro: ignora as janelas de autor e de item (quem acabou de passar pode voltar), mas nunca o que já foi mostrado */
    ignorarJanelas?: boolean
    /** o que já apareceu nesta rodada das posições: prefere o que ainda não apareceu, mas aceita repetir se não houver outro */
    rodada?: Set<string>
}): Escolha {
    const { slots, buffers, feitas, recentes, settings, mostrados } = args
    const n = slots.length
    if (!n) return null
    for (let k = 0; k < n; k++) {
        const idx = (args.cursor + k) % n
        const slot = slots[idx]
        if (settings.no_same_kind_in_row && args.ultimo && slot.key === args.ultimo.key && n > 1) continue
        const fila = buffers[slot.key] || []
        const livre = (i: CycleItem) => !repetido(i, recentes, settings, mostrados, !!args.ignorarJanelas)
        const rodada = args.rodada || new Set<string>()
        // preferência: primeiro o que ainda não apareceu nesta rodada; sem outro item, mostra um que já apareceu
        let indice = fila.findIndex((i) => livre(i) && !jaNaRodada(i, rodada))
        if (indice < 0) indice = fila.findIndex(livre)
        if (indice >= 0) return { tipo: 'item', slot, indice, cursor: (idx + 1) % n }
        // sem item: se a posição já foi esgotada e o banco não quer silêncio, mostra o aviso da posição
        if (feitas.has(slot.key) && !settings.skip_empty_silently) return { tipo: 'vazia', slot, cursor: (idx + 1) % n }
    }
    return null
}

/** Posições que ainda precisam de busca: fila vazia e o banco ainda não disse que acabou. */
export function posicoesParaBuscar(slots: CycleSlot[], buffers: Record<string, CycleItem[]>, feitas: Set<string>): CycleSlot[] {
    return slots.filter((s) => !feitas.has(s.key) && (buffers[s.key] || []).length === 0)
}
