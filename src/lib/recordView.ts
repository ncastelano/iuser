// src/lib/recordView.ts
//
// Conta VISUALIZAÇÕES pela função do banco record_views (migration 20261130000170). O app só pede; quem decide e grava é o
// banco (1 por pessoa, por item, por tipo e por dia; visitante com teto por hora). Aqui só evitamos pedir de novo o que
// esta aba já pediu (sessão), e juntamos os cartões de uma lista em uma chamada. Falha nunca aparece para a pessoa.
import { supabase } from '@/lib/supabase/client'

export type ViewKind =
    | 'flash' | 'publication' | 'digital_page' | 'digital_play' | 'impression' | 'community' | 'conversation'
    | 'forum_idea' | 'forum_release' | 'outdoor' | 'radar' | 'driver_call' | 'vehicle'

// página sem um item próprio (Outdoor, Radar): o banco guarda sob um id zerado
export const PAGE_REF = '00000000-0000-0000-0000-000000000000'

const seen = new Set<string>()

function alreadySent(key: string): boolean {
    if (seen.has(key)) return true
    try {
        if (typeof window !== 'undefined' && window.sessionStorage.getItem(`iuser_view:${key}`)) { seen.add(key); return true }
    } catch { /* sem sessionStorage: a memória basta */ }
    return false
}

function markSent(key: string) {
    seen.add(key)
    try { window.sessionStorage.setItem(`iuser_view:${key}`, '1') } catch { /* ignora */ }
}

/** Conta as visualizações de uma ou mais coisas do MESMO tipo. Ids já contados nesta sessão não são enviados de novo. */
export async function recordViews(kind: ViewKind, ids: Array<string | null | undefined>): Promise<void> {
    if (typeof window === 'undefined') return
    const fresh: string[] = []
    for (const id of ids) {
        if (!id) continue
        const key = `${kind}:${id}`
        if (alreadySent(key)) continue
        markSent(key)
        fresh.push(id)
    }
    if (fresh.length === 0) return
    try {
        await supabase.rpc('record_views', { p_kind: kind, p_refs: fresh.slice(0, 60) })
    } catch {
        // falha de rede não pode quebrar a tela; a visualização só não entra
    }
}

/** Conta uma visualização da página (Outdoor, Radar...). */
export function recordPageView(kind: ViewKind) {
    void recordViews(kind, [PAGE_REF])
}

/** Totais de visualização de uma lista de itens (só números). Vazio quando falha. */
export async function fetchViewTotals(kind: ViewKind, ids: string[]): Promise<Record<string, number>> {
    if (ids.length === 0) return {}
    try {
        const { data, error } = await supabase.rpc('get_view_totals', { p_kind: kind, p_refs: ids.slice(0, 200) })
        if (error || !Array.isArray(data)) return {}
        const out: Record<string, number> = {}
        for (const row of data as { ref_id: string; total: number | string }[]) out[row.ref_id] = Number(row.total) || 0
        return out
    } catch {
        return {}
    }
}
