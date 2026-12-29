// Prévia clara da home v4 (?claro=1): cada texto fica BRANCO só quando está sobre um fundo que não é branco
// (cards, botões, banners coloridos); o que está sobre a página branca fica preto.
// Lê o fundo real de cada elemento (inline ou calculado) subindo pelos pais até achar uma cor.

const ATRIBUTO = 'data-claro-txt'

const TRANSPARENTE = /^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/

/** Fundo claro = quase branco (ex.: a pílula da busca, rgb(244, 246, 240)); fundo colorido ou escuro = não. */
function ehClaro(cor: string): boolean {
    const m = cor.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/)
    if (!m) return false
    // luminância relativa (WCAG): fundos bem claros (branco, cinza claro, lima) pedem texto preto; laranja e vermelho ficam com branco
    const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
    const l = 0.2126 * lin(Number(m[1])) + 0.7152 * lin(Number(m[2])) + 0.0722 * lin(Number(m[3]))
    return l >= 0.4
}

/** Fundo translúcido (ex.: branco a 20%) não conta: o fundo de verdade está mais acima. */
function opacoSuficiente(cor: string): boolean {
    const m = cor.match(/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*([\d.]+)\s*\)/)
    return !m || Number(m[1]) >= 0.5
}

function fundoEhClaro(el: Element): boolean {
    let atual: Element | null = el
    while (atual) {
        const cs = getComputedStyle(atual)
        // degradê: vale a cor da primeira parada (o fundo claro ou escuro que o texto encontra)
        if (cs.backgroundImage && cs.backgroundImage !== 'none') {
            const cor = cs.backgroundImage.match(/rgba?\([^)]*\)/)
            return cor ? ehClaro(cor[0]) : false
        }
        const bg = cs.backgroundColor
        if (bg && bg !== 'transparent' && !TRANSPARENTE.test(bg) && opacoSuficiente(bg)) return ehClaro(bg)
        atual = atual.parentElement
    }
    return true
}

function temTextoProprio(el: Element): boolean {
    return Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 0)
}

/** Ícone (svg) que está direto dentro do elemento: a cor dele segue o fundo, como o texto. */
function temIconeProprio(el: Element): boolean {
    return Array.from(el.children).some((c) => c instanceof SVGElement)
}

/** Aplica preto/branco em cada texto da área, conforme o fundo que está por trás dele. */
export function aplicarTextoClaro(raiz: HTMLElement) {
    raiz.querySelectorAll('*').forEach((el) => {
        if (el.closest('[data-claro-skip]')) return   // a barra de baixo define as próprias cores
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return
        if (!temTextoProprio(el) && !temIconeProprio(el)) return
        const cor = fundoEhClaro(el) ? '#0b0d10' : '#ffffff'
        const html = el as HTMLElement
        if (html.getAttribute(ATRIBUTO) === cor) return
        html.style.setProperty('color', cor, 'important')
        html.setAttribute(ATRIBUTO, cor)
        Array.from(el.children).forEach((c) => {
            if (c instanceof SVGElement) (c as unknown as HTMLElement).style.setProperty('color', cor, 'important')
        })
    })
}

/** Devolve a cor original dos textos (sai do modo claro). */
export function limparTextoClaro(raiz: HTMLElement) {
    raiz.querySelectorAll(`[${ATRIBUTO}]`).forEach((el) => {
        const html = el as HTMLElement
        html.style.removeProperty('color')
        html.removeAttribute(ATRIBUTO)
        Array.from(el.children).forEach((c) => {
            if (c instanceof SVGElement) (c as unknown as HTMLElement).style.removeProperty('color')
        })
    })
}
