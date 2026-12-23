// src/modules/stories/domain.ts — histórias do iUser no Flash (regras em docs/decisions/0010-historias-do-iuser-no-flash.md).
// Puro: sem banco, sem React. O banco escreve as histórias; aqui só se mostra e se mistura no feed.

export const STORY_KINDS = [
    'pessoa_entrou', 'loja_abriu', 'produto_publicado', 'servico_publicado', 'publicacao_feita',
    'veiculo_cadastrado', 'venda_loja', 'servico_feito', 'agendamento_loja', 'agendamento_pessoa',
] as const
export type StoryKind = (typeof STORY_KINDS)[number]

/** rótulo curto e cor de cada tipo (o cartão da história usa a cor no fundo) */
export const STORY_TONE: Record<StoryKind, { label: string; color: string }> = {
    pessoa_entrou: { label: 'Entrou no iUser', color: '#f97316' },
    loja_abriu: { label: 'Loja nova', color: '#16a34a' },
    produto_publicado: { label: 'Produto à venda', color: '#2563eb' },
    servico_publicado: { label: 'Serviço novo', color: '#0d9488' },
    publicacao_feita: { label: 'Publicação', color: '#7c3aed' },
    veiculo_cadastrado: { label: 'Veículo novo', color: '#475569' },
    venda_loja: { label: 'Venda', color: '#16a34a' },
    servico_feito: { label: 'Serviço feito', color: '#0d9488' },
    agendamento_loja: { label: 'Agendamento', color: '#2563eb' },
    agendamento_pessoa: { label: 'Agendamento', color: '#2563eb' },
}

export function isStoryKind(v: unknown): v is StoryKind {
    return typeof v === 'string' && (STORY_KINDS as readonly string[]).includes(v)
}

export interface StoryItem {
    id: string
    kind: StoryKind
    text: string
    createdAt: string
    actorName: string
    actorSlug: string | null
    actorAvatar: string | null
    storeName: string | null
    storeSlug: string | null
    storeLogo: string | null
    /** a história é minha (ou da minha loja): mostra os botões de esconder e apagar */
    mine: boolean
}

/** converte a linha de get_iuser_stories; devolve null para um tipo que esta versão do app não conhece */
export function storyFromRow(r: Record<string, any>): StoryItem | null {
    if (!r || !isStoryKind(r.kind) || typeof r.text !== 'string') return null
    return {
        id: String(r.id),
        kind: r.kind,
        text: r.text,
        createdAt: String(r.created_at),
        actorName: r.actor_name || 'Alguém',
        actorSlug: r.actor_slug || null,
        actorAvatar: r.actor_avatar || null,
        storeName: r.store_name || null,
        storeSlug: r.store_slug || null,
        storeLogo: r.store_logo || null,
        mine: !!r.mine,
    }
}

/** para onde o toque na história leva: a loja quando é de loja, senão a pessoa */
export function storyLink(s: StoryItem): string | null {
    if (s.storeSlug) return `/${s.storeSlug}`
    if (s.actorSlug) return `/${s.actorSlug}`
    return null
}

/**
 * Mistura as histórias no feed: uma a cada `every` flashes. Se acabarem as histórias, o feed segue só com os flashes.
 * Cada história entra uma vez (a ordem é a da lista recebida).
 */
export function interleaveStories<T, S>(base: T[], stories: S[], every: number): Array<{ tipo: 'base'; v: T } | { tipo: 'historia'; v: S }> {
    const out: Array<{ tipo: 'base'; v: T } | { tipo: 'historia'; v: S }> = []
    const passo = Math.max(1, Math.floor(every))
    let h = 0
    base.forEach((v, i) => {
        out.push({ tipo: 'base', v })
        if ((i + 1) % passo === 0 && h < stories.length) out.push({ tipo: 'historia', v: stories[h++] })
    })
    return out
}

/** o que a pessoa decide na pergunta de agendamento (ver story_booking_decide) */
export type BookingDecision = 'show' | 'remove' | 'later'
export const BOOKING_DECISION_LABEL: Record<BookingDecision, string> = {
    show: 'Mostrar no Flash',
    remove: 'Tirar do público',
    later: 'Decidir depois',
}

/** modo do perfil para agendamentos com pessoas: perguntar (padrão), mostrar sempre ou nunca mostrar */
export type BookingMode = 'ask' | 'show' | 'hide'
export const BOOKING_MODE_LABEL: Record<BookingMode, string> = {
    ask: 'Perguntar antes',
    show: 'Mostrar sempre',
    hide: 'Nunca mostrar',
}
