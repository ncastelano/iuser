// Largura do bloco de fotos dos banners de motorista e de aluguel (em %): 46% até 456 px, depois cresce de forma contínua até 70% em 900 px.
export function photoPct(w: number | null): number {
    if (w == null || w <= 456) return 46
    if (w >= 900) return 70
    return 46 + ((w - 456) * 24) / 444
}
