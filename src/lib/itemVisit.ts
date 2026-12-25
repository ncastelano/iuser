// src/lib/itemVisit.ts
//
// Registra no mapa de visitas (item_visits, migração 20261230000207) quem viu uma loja, um perfil, um produto ou um flash,
// POR ONDE chegou (flash, catálogo, link direto, busca, radar, social) e quem colocou um produto na sacola.
// O app só informa; quem decide e grava é o banco (uma vez por 30 min por pessoa e item; o dono não conta a si mesmo).
// A origem vai no endereço (?src=flash|catalogo|busca|radar|social) e fica guardada por item nesta aba, para a sacola
// saber de onde veio a visita. Falha nunca aparece para a pessoa.
import { supabase } from '@/lib/supabase/client'

export type VisitTarget = 'store' | 'profile' | 'product' | 'flash'
export type VisitSource = 'flash' | 'catalogo' | 'link' | 'busca' | 'radar' | 'social' | 'outro'

const ORIGENS: VisitSource[] = ['flash', 'catalogo', 'busca', 'radar', 'social']

export const ORIGEM_LABEL: Record<VisitSource, string> = {
    flash: 'Pelo flash',
    catalogo: 'Pelo catálogo',
    link: 'Link direto',
    busca: 'Pela busca',
    radar: 'Pelo radar',
    social: 'Pelo social',
    outro: 'Outro caminho',
}

/** Por onde a pessoa chegou nesta página (o parâmetro ?src= que os cartões do flash, do catálogo etc. põem no endereço). */
export function origemDaPagina(): VisitSource {
    if (typeof window === 'undefined') return 'link'
    const s = new URLSearchParams(window.location.search).get('src')
    return s && (ORIGENS as string[]).includes(s) ? (s as VisitSource) : 'link'
}

/** Acrescenta a origem a um endereço interno (ex.: o cartão do flash leva o produto com ?src=flash). */
export function comOrigem(href: string, origem: VisitSource): string {
    if (!href || href.startsWith('http')) return href
    return `${href}${href.includes('?') ? '&' : '?'}src=${origem}`
}

// listas e telas de entrada: o endereço delas não leva a origem (só as páginas de loja, perfil, produto e publicação)
const LISTAS = new Set(['/lojas', '/produtos', '/servicos-disponiveis', '/imoveis', '/social', '/flash', '/comprar', '/radar', '/publicacoes', '/digitais', '/homepage', '/homepage/social', '/homepage/flash'])

/** Como comOrigem, mas só para páginas de item: uma lista (ex.: /produtos) volta sem mudança. */
export function origemSeItem(href: string, origem: VisitSource): string {
    if (!href || href.startsWith('http') || LISTAS.has(href.split('?')[0])) return href
    return comOrigem(href, origem)
}

const chaveOrigem = (tipo: VisitTarget, id: string) => `iuser_src:${tipo}:${id}`

function sessao(): string {
    try {
        let id = sessionStorage.getItem('iuser_session_id')
        if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('iuser_session_id', id) }
        return id
    } catch { return crypto.randomUUID() }
}

function anonimo(): string | null {
    try {
        let id = localStorage.getItem('iuser_anon_id')
        if (!id) { id = crypto.randomUUID(); localStorage.setItem('iuser_anon_id', id) }
        return id
    } catch { return null }
}

/** Registra uma visita ('view') ou a ida à sacola ('cart_add') de um item. */
export async function registrarVisita(tipo: VisitTarget, id: string | null | undefined, acao: 'view' | 'cart_add' = 'view', origem?: VisitSource): Promise<void> {
    if (!id || typeof window === 'undefined') return
    let src: VisitSource
    if (acao === 'view') {
        src = origem ?? origemDaPagina()
        try { sessionStorage.setItem(chaveOrigem(tipo, id), src) } catch { /* sem sessionStorage: segue */ }
    } else {
        try { src = (sessionStorage.getItem(chaveOrigem(tipo, id)) as VisitSource) || 'link' } catch { src = 'link' }
    }
    try {
        await supabase.rpc('record_item_visit', { p_target_type: tipo, p_target_id: id, p_source: src, p_action: acao, p_session: sessao(), p_anon: anonimo() })
    } catch { /* falha de rede não entra na tela da pessoa */ }
}
