// Figurinhas das publicações (flash e publicações das lojas/pessoas): a pessoa coloca na imagem o que quiser e onde quiser.
// Tipos: menção (uma pessoa), perfil, loja, produto, local, horário e TEXTO livre. A regra fica aqui (testável) e o banco confere de novo.
export const STICKER_KINDS = ['mencao', 'perfil', 'loja', 'produto', 'musica', 'local', 'horario', 'texto'] as const
export type StickerKind = (typeof STICKER_KINDS)[number]

/** Quem é referenciado (perfil, loja, produto). Texto, local e horário não têm referência. */
export const STICKER_REF_KINDS: StickerKind[] = ['mencao', 'perfil', 'loja', 'produto', 'musica']

export const MAX_STICKERS = 10
export const MAX_STICKER_TEXT = 60
export const MAX_STICKER_LABEL = 80
export const STICKER_SCALE = { min: 0.5, max: 3 } as const
export const STICKER_ROTATION = { min: -180, max: 180 } as const

export interface StickerLink {
    url: string
    host: string
    titulo?: string | null
    imagem?: string | null
}

export interface Sticker {
    tipo: StickerKind
    /** id do perfil, loja ou produto (só para os tipos com referência) */
    ref?: string
    /** endereço da página (ex.: "maria-silva" ou "loja/produto") — para abrir ao tocar */
    slug?: string
    /** o que aparece na figurinha (nome, texto, bairro, horário) */
    rotulo: string
    /** foto da figurinha (avatar, capa, logo): só http(s) */
    img?: string
    /** figurinha de texto que é um LINK: o endereço, o site e (se o site tiver) o título e a imagem do link */
    link?: StickerLink
    /** posição em % da imagem (0 a 100), a partir do canto de cima à esquerda */
    x: number
    y: number
    escala: number
    rot: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/**
 * Onde a figurinha pode ficar (em % da área do flash). Fora dessa faixa estão o rótulo de cima, os botões da direita
 * (curtir, comentar, enviar), o avatar e o texto de baixo (nome, descrição e "ver mais"). Vale na hora de arrastar e na exibição.
 */
export const STICKER_AREA = { minX: 3, maxX: 85, minY: 8, maxY: 62 } as const
/**
 * Mantém a figurinha INTEIRA dentro da área: `meia` é a metade do tamanho dela (em % da área). Sem `meia`, só o centro é prendido.
 */
export function dentroDaArea(x: number, y: number, meia?: { x: number; y: number }): { x: number; y: number } {
    const mx = meia?.x ?? 0
    const my = meia?.y ?? 0
    const loX = STICKER_AREA.minX + mx, hiX = STICKER_AREA.maxX - mx
    const loY = STICKER_AREA.minY + my, hiY = STICKER_AREA.maxY - my
    return {
        x: loX <= hiX ? clamp(x, loX, hiX) : (loX + hiX) / 2,
        y: loY <= hiY ? clamp(y, loY, hiY) : (loY + hiY) / 2,
    }
}
const numero = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

/** Deixa a figurinha no formato certo (corta o que passou dos limites). Não inventa referência. */
export function normalizeSticker(raw: Partial<Sticker>): Sticker | null {
    if (!raw || !STICKER_KINDS.includes(raw.tipo as StickerKind)) return null
    const tipo = raw.tipo as StickerKind
    const rotulo = String(raw.rotulo ?? '').trim().slice(0, tipo === 'texto' ? MAX_STICKER_TEXT : MAX_STICKER_LABEL)
    if (!rotulo) return null
    const ref = raw.ref && UUID.test(raw.ref) ? raw.ref : undefined
    if (STICKER_REF_KINDS.includes(tipo) && !ref) return null
    return {
        tipo,
        ...(ref ? { ref } : {}),
        ...(raw.slug ? { slug: String(raw.slug).slice(0, 200) } : {}),
        ...(typeof raw.img === 'string' && /^https?:\/\//.test(raw.img) ? { img: raw.img.slice(0, 500) } : {}),
        ...(tipo === 'texto' && raw.link ? linkValido(raw.link) : {}),
        rotulo,
        x: clamp(numero(raw.x, 50), 0, 100),
        y: clamp(numero(raw.y, 50), 0, 100),
        escala: clamp(numero(raw.escala, 1), STICKER_SCALE.min, STICKER_SCALE.max),
        rot: clamp(numero(raw.rot, 0), STICKER_ROTATION.min, STICKER_ROTATION.max),
    }
}

/** Só guarda o link se o endereço for http(s); o título e a imagem são opcionais e curtos. */
function linkValido(l: unknown): { link?: StickerLink } {
    const x = l as Partial<StickerLink>
    if (!x || typeof x.url !== 'string' || !/^https?:\/\//.test(x.url) || typeof x.host !== 'string') return {}
    return {
        link: {
            url: x.url.slice(0, 500),
            host: x.host.slice(0, 120),
            titulo: typeof x.titulo === 'string' ? x.titulo.slice(0, 120) : null,
            imagem: typeof x.imagem === 'string' && /^https:\/\//.test(x.imagem) ? x.imagem.slice(0, 500) : null,
        },
    }
}

/** Valida a lista inteira. Devolve a lista limpa ou o motivo (para mostrar à pessoa). */
export function validateStickers(list: unknown): { ok: true; stickers: Sticker[] } | { ok: false; error: string } {
    if (list == null) return { ok: true, stickers: [] }
    if (!Array.isArray(list)) return { ok: false, error: 'Figurinhas em formato inválido.' }
    if (list.length > MAX_STICKERS) return { ok: false, error: `No máximo ${MAX_STICKERS} figurinhas.` }
    const out: Sticker[] = []
    for (const raw of list) {
        const s = normalizeSticker(raw as Partial<Sticker>)
        if (!s) return { ok: false, error: 'Uma das figurinhas está incompleta.' }
        out.push(s)
    }
    return { ok: true, stickers: out }
}

export const STICKER_KIND_INFO: Record<StickerKind, { label: string; cor: string }> = {
    mencao: { label: 'Menção', cor: '#2563eb' },
    perfil: { label: 'Perfil', cor: '#7c3aed' },
    loja: { label: 'Loja', cor: '#f97316' },
    produto: { label: 'Produto', cor: '#14b8a6' },
    musica: { label: 'Música', cor: '#db2777' },
    local: { label: 'Local', cor: '#dc2626' },
    horario: { label: 'Horário', cor: '#eab308' },
    texto: { label: 'Texto', cor: '#ffffff' },
}

/** Para onde a figurinha leva ao tocar (none = não leva a lugar nenhum) */
export function stickerHref(s: Sticker): string | null {
    if ((s.tipo === 'mencao' || s.tipo === 'perfil' || s.tipo === 'loja' || s.tipo === 'produto' || s.tipo === 'musica') && s.slug) return `/${s.slug}`
    return null
}
