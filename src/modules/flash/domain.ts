import { validateStickers, type Sticker } from '../stickers/domain.ts'  // extensão explícita: o teste node --test carrega o .ts direto
// src/modules/flash/domain.ts — regras puras do Flash (o feed de pessoas): validação do que se posta, tipo de mídia, tempo, cores e tamanho do texto.
// Sem React nem rede; testado em scripts/test-flash.mjs (npm run test:flash).

export const FLASH_MAX_CHARS = 500
export const FLASH_COMMENT_MAX_CHARS = 300
export const FLASH_MAX_BYTES = 15 * 1024 * 1024

export type FlashKind = 'flash' | 'publication'
export type FlashMode = 'all' | 'following'

// FILTROS DO FLASH (29/11/2026, decisão do dono): cada parte do Social vira um filtro (get_flash_filtered, migration ...163).
export type FlashFilter = 'all' | 'following' | 'followers' | 'nearby' | 'new' | 'top' | 'services' | 'stores' | 'publications'
export const FLASH_FILTERS: { id: FlashFilter; label: string; needsLogin?: boolean; needsPlace?: boolean; empty: string }[] = [
    { id: 'all', label: 'Para você', empty: 'Seja a primeira pessoa a postar um flash.' },
    { id: 'following', label: 'Seguindo', needsLogin: true, empty: 'Siga pessoas para ver os flashes e as publicações delas aqui.' },
    { id: 'followers', label: 'Me seguem', needsLogin: true, empty: 'Quem segue você ainda não postou nada.' },
    { id: 'nearby', label: 'Perto de mim', needsPlace: true, empty: 'Ninguém postou um flash com o lugar marcado perto de você.' },
    { id: 'new', label: 'Novos por aqui', empty: 'Quem entrou no iUser neste mês ainda não postou.' },
    { id: 'top', label: 'Em alta', empty: 'Nada em alta nas últimas 72 horas.' },
    { id: 'services', label: 'Serviços', empty: 'Quem oferece serviço ainda não postou.' },
    { id: 'stores', label: 'Lojas', empty: 'As lojas ainda não publicaram nada.' },
    { id: 'publications', label: 'Publicações', empty: 'As publicações das pessoas aparecem aqui, uma por card.' },
]
/** o filtro do endereço (?filtro=), com os nomes em português; ?aba=publicacoes (link antigo) também vale */
const FILTER_SLUGS: Record<string, FlashFilter> = {
    'para-voce': 'all', seguindo: 'following', 'me-seguem': 'followers', perto: 'nearby', novos: 'new', 'em-alta': 'top',
    servicos: 'services', lojas: 'stores', publicacoes: 'publications',
}
export const filterSlug = (f: FlashFilter): string => Object.keys(FILTER_SLUGS).find((k) => FILTER_SLUGS[k] === f) || 'para-voce'
export function filterFromParam(filtro: string | null, aba?: string | null): FlashFilter | null {
    if (filtro && FILTER_SLUGS[filtro]) return FILTER_SLUGS[filtro]
    if (aba === 'publicacoes') return 'publications'
    return null
}
/** "a 800 m" / "a 2,4 km" */
export function distanceText(km: number | null): string | null {
    if (km == null || !isFinite(km)) return null
    return km < 1 ? `a ${Math.max(100, Math.round((km * 1000) / 100) * 100)} m` : `a ${km.toFixed(1).replace('.', ',')} km`
}
export interface FlashItem {
    kind: FlashKind
    id: string
    createdAt: string
    authorId: string
    authorName: string
    authorSlug: string
    authorAvatar: string | null
    /** só publicação: o título dela */
    title: string | null
    content: string
    /** caminho no Storage (flash-media para flash, product-images para publicação) ou link completo */
    mediaUrl: string | null
    mediaType: 'image' | 'video' | null
    likeCount: number
    commentCount: number
    shareCount: number
    liked: boolean
    following: boolean
    /** só publicação: o slug dela (a página é /<autor>/<slug>) */
    link: string | null
    /** "Rua, Bairro" quando quem postou marcou o local (migration ...70; o flash aparece no Radar) */
    placeLabel: string | null
    /** quem é o "autor": uma pessoa ou, no filtro Lojas, a loja (o @ e o logo são da loja) */
    authorKind: 'profile' | 'store'
    /** o que o autor TEM, para os botões do cartão: a loja (Ver loja), serviço (Contratar) e veículo (Chamar) */
    storeSlug: string | null
    storeName: string | null
    hasServices: boolean
    hasVehicle: boolean
    /** só no filtro Perto de mim: a distância até o lugar do flash */
    distanceKm: number | null
    /** figurinhas sobre a mídia (menção, loja, produto, texto...) */
    stickers: Sticker[]
}

/** O local que a pessoa escolhe ao postar: a posição vai ao banco, que a ARREDONDA (~330 m) e tira o número do texto. */
export interface FlashPlace { lat: number; lng: number; label: string }

/** "Rua X, 123, Bairro, Cidade - UF" → "Rua X, Bairro" (sem número; no máximo rua e bairro). Igual ao que o banco guarda. */
export function placeLabelOf(address: string): string {
    const parts = address.split(',').map((p) => p.trim()).filter(Boolean)
        .filter((p) => !/^(n[ºo°.]?\s*)?\d+[a-z]?$/i.test(p))   // o número da casa
        .filter((p) => !/\s-\s[A-Z]{2}$/.test(p) && !/^\d{5}-?\d{3}$/.test(p) && !/^brasil$/i.test(p))   // "Cidade - UF", CEP, país
    return parts.slice(0, 2).join(', ').slice(0, 80)
}

/** A linha que o banco devolve em get_flash_feed → o item do app */
export function rowToItem(r: Record<string, any>): FlashItem {
    return {
        kind: r.kind === 'publication' ? 'publication' : 'flash',
        id: String(r.id), createdAt: String(r.created_at), authorId: String(r.author_id),
        authorName: r.author_name || 'Pessoa', authorSlug: r.author_slug || '', authorAvatar: r.author_avatar || null,
        title: r.title || null, content: r.content || '', mediaUrl: r.media_url || null,
        mediaType: r.media_type === 'video' ? 'video' : r.media_type === 'image' ? 'image' : null,
        likeCount: Number(r.like_count) || 0, commentCount: Number(r.comment_count) || 0, shareCount: Number(r.share_count) || 0,
        liked: !!r.liked, following: !!r.following, link: r.link || null, placeLabel: r.place_label || null,
        authorKind: r.author_kind === 'store' ? 'store' : 'profile', storeSlug: r.store_slug || null, storeName: r.store_name || null,
        hasServices: !!r.has_services, hasVehicle: !!r.has_vehicle, distanceKm: r.distance_km != null ? Number(r.distance_km) : null,
        stickers: validateStickers(r.stickers).ok ? (validateStickers(r.stickers) as { ok: true; stickers: Sticker[] }).stickers : [],
    }
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime']

export function mediaKindOf(mime: string): 'image' | 'video' | null {
    if (IMAGE_TYPES.includes(mime)) return 'image'
    if (VIDEO_TYPES.includes(mime)) return 'video'
    return null
}

/** Vídeo pesado no Cloudflare R2: a chave é `<id da pessoa>/<uuid>.<mp4|webm|mov>` (o servidor escolhe o nome). O caminho do Supabase é `<id>/<ms>-<código>.<ext>`: nunca tem um uuid no nome. */
export function isR2Key(path: string | null | undefined): boolean {
    return !!path && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$/.test(path)
}

export { r2FallbackAllowed } from '../../lib/r2Types.ts'

const mbText = (bytes: number) => `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`.replace('.', ',').replace(/,0 MB$/, ' MB')

/** null = pode postar; senão, o motivo (em português). `videoMaxBytes` = o limite do vídeo quando o R2 está ligado (padrão: os 15 MB do Supabase). */
export function validateFlash(input: { content: string; file?: { type: string; size: number } | null; videoMaxBytes?: number }): string | null {
    const text = (input.content || '').trim()
    if (!text && !input.file) return 'Escreva algo ou escolha uma foto ou vídeo.'
    if (text.length > FLASH_MAX_CHARS) return `O texto passa de ${FLASH_MAX_CHARS} caracteres.`
    if (input.file) {
        if (!mediaKindOf(input.file.type)) return 'Use uma foto (JPG, PNG, WebP, GIF) ou um vídeo (MP4, WebM, MOV).'
        const max = mediaKindOf(input.file.type) === 'video' && input.videoMaxBytes ? Math.max(input.videoMaxBytes, FLASH_MAX_BYTES) : FLASH_MAX_BYTES
        if (input.file.size > max) return `O arquivo passa de ${mbText(max)}.`
    }
    return null
}

export function validateComment(text: string): string | null {
    const t = (text || '').trim()
    if (!t) return 'Escreva um comentário.'
    if (t.length > FLASH_COMMENT_MAX_CHARS) return `O comentário passa de ${FLASH_COMMENT_MAX_CHARS} caracteres.`
    return null
}

/** Nome do arquivo no bucket: <uid>/<ms>-<aleatório>.<ext> (só caracteres que o banco aceita) */
export function mediaPath(userId: string, mime: string, now = Date.now(), rand = Math.random().toString(36).slice(2, 8)): string {
    const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' } as Record<string, string>)[mime] || 'bin'
    return `${userId}/${now}-${rand.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'x'}.${ext}`
}

/** "agora", "há 5 min", "há 3 h", "há 2 d" ou a data */
export function timeAgo(iso: string, now = Date.now()): string {
    const s = Math.max(0, (now - new Date(iso).getTime()) / 1000)
    if (s < 45) return 'agora'
    if (s < 3600) return `há ${Math.max(1, Math.round(s / 60))} min`
    if (s < 86400) return `há ${Math.round(s / 3600)} h`
    if (s < 86400 * 7) return `há ${Math.round(s / 86400)} d`
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

/** 1.2 mil, 3,4 mi: contagens curtas nos botões */
export function shortCount(n: number): string {
    if (n < 1000) return String(n)
    if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace('.', ',').replace(',0', '')} mil`
    return `${(n / 1_000_000).toFixed(1).replace('.', ',').replace(',0', '')} mi`
}

const GRADIENTS: [string, string][] = [
    ['#f97316', '#be123c'], ['#7c3aed', '#1e3a8a'], ['#0ea5e9', '#1d4ed8'], ['#16a34a', '#064e3b'], ['#db2777', '#7c2d12'], ['#eab308', '#9a3412'], ['#14b8a6', '#1e293b'], ['#6366f1', '#831843'],
]
/** O mesmo flash sempre ganha a mesma cor de fundo (flash só de texto) */
export function flashGradient(id: string): [string, string] {
    let h = 0
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
    return GRADIENTS[h % GRADIENTS.length]
}

/** Tamanho da letra (px) do flash só de texto: curto = grande, longo = menor */
export function fitFontSize(text: string): number {
    const n = (text || '').length
    if (n <= 40) return 34
    if (n <= 90) return 28
    if (n <= 180) return 22
    if (n <= 320) return 18
    return 16
}
