// LINKS PESSOAIS (29/11/2026): "Acompanhe minha corrida" (/acompanhar-corrida/<segredo>, a posição AO VIVO de quem está na corrida) e o
// link do entregador (/entregador/<segredo>) são para mandar a UMA pessoa (conversa ou para fora do app), nunca para o Social, publicações,
// Flash, comunidades ou comentários. O banco recusa também (migration 20261130000162, `_has_private_link`, HINT private_link).
export const PRIVATE_LINK_RE = /\/(acompanhar-corrida|entregador)\/[A-Za-z0-9_-]{8,}/i

export function isPrivateLink(url: string | null | undefined): boolean {
    return !!url && PRIVATE_LINK_RE.test(url)
}

export const PRIVATE_LINK_MESSAGE = 'Este link é pessoal: mande numa conversa, não em lugar público.'
