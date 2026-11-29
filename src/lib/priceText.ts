// Valor digitado pela pessoa ("45", "45,90", "1.250,00") → número; vazio ou inválido = 0 ("a combinar").
export function parsePriceText(t: string): number {
    const s = (t || '').trim()
    if (!s) return 0
    const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
}
export const priceToText = (n: number) => n.toFixed(2).replace('.', ',')
