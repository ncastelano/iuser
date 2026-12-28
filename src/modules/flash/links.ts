// Links na legenda do flash. Regra pura (testável): acha os endereços do texto e garante que só http(s) vira link.
// Nada aqui abre nada nem busca a página: quem abre é um toque da pessoa, depois de ver o endereço inteiro.

export type TrechoTexto = { tipo: 'texto'; valor: string } | { tipo: 'link'; valor: string; url: string; host: string }

const PADRAO = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi
const PONTUACAO_FINAL = /[.,;:!?)\]]+$/

/** Endereço seguro para abrir: só http ou https, com nome de site. Qualquer outro esquema (javascript:, data:, ...) é recusado. */
export function urlSegura(bruto: string): string | null {
    const texto = bruto.trim()
    const candidato = /^www\./i.test(texto) ? `https://${texto}` : texto
    try {
        const u = new URL(candidato)
        if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
        if (!u.hostname || !u.hostname.includes('.')) return null
        return u.toString()
    } catch {
        return null
    }
}

/** Quebra o texto em pedaços: texto comum e links (o que não é endereço seguro continua sendo texto). */
export function quebrarLinks(texto: string): TrechoTexto[] {
    const saida: TrechoTexto[] = []
    let ultimo = 0
    for (const m of texto.matchAll(PADRAO)) {
        const limpo = m[0].replace(PONTUACAO_FINAL, '')
        const inicio = m.index ?? 0
        const url = urlSegura(limpo)
        if (!url || !limpo) continue
        if (inicio > ultimo) saida.push({ tipo: 'texto', valor: texto.slice(ultimo, inicio) })
        saida.push({ tipo: 'link', valor: limpo, url, host: new URL(url).hostname.replace(/^www\./, '') })
        ultimo = inicio + limpo.length
    }
    if (ultimo < texto.length) saida.push({ tipo: 'texto', valor: texto.slice(ultimo) })
    return saida
}

/** Os próprios endereços do iUser: o link para eles abre dentro do app, sem a confirmação de "site de fora". */
const DOMINIOS_IUSER = ['iuser.com.br', 'www.iuser.com.br']

/** Se o endereço é do próprio iUser (o domínio oficial ou o endereço em que o app está aberto), devolve o caminho interno. Senão, null. */
export function caminhoDoIuser(url: string, hostAtual: string): string | null {
    let u: URL
    try { u = new URL(url) } catch { return null }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    const host = u.hostname.toLowerCase()
    const confiaveis = [...DOMINIOS_IUSER, hostAtual.toLowerCase()].filter(Boolean)
    if (!confiaveis.includes(host)) return null
    return `${u.pathname}${u.search}${u.hash}` || '/'
}
