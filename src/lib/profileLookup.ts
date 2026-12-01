// Busca de perfis por id, em lote (auditoria A4).
// Quando várias seções da home pedem perfis ao mesmo tempo (autores das publicações, donos da vitrine, quem
// pediu a corrida...), cada uma fazia a sua consulta. Aqui os pedidos feitos no mesmo instante viram UMA consulta,
// e o resultado fica 60 s em memória (um perfil já lido não é pedido de novo nesse intervalo).
// Só colunas públicas (PROFILE_PUBLIC_COLUMNS): o que o app já mostra. Quem não existe ou não é visível vem sem linha.
import { supabase } from '@/lib/supabase/client'

const COLUMNS = 'id, name, "profileSlug", avatar_url, created_at, ratings_avg, service_mode_active'
const TTL_MS = 60_000
const CHUNK = 100

type Row = { id: string; name: string | null; profileSlug: string | null; avatar_url: string | null; [k: string]: any }

const cache = new Map<string, { row: Row | null; at: number }>()
const waiting = new Map<string, Array<(row: Row | null) => void>>()
let scheduled = false

function flush() {
    scheduled = false
    const batch = [...waiting.entries()]
    waiting.clear()
    if (!batch.length) return
    const ids = batch.map(([id]) => id)
    ;(async () => {
        const found = new Map<string, Row>()
        let failed = false
        for (let i = 0; i < ids.length; i += CHUNK) {
            const { data, error } = await supabase.from('profiles').select(COLUMNS).in('id', ids.slice(i, i + CHUNK))
            if (error) { failed = true; continue }
            ;((data as unknown as Row[]) || []).forEach((r) => found.set(r.id, r))
        }
        for (const [id, resolvers] of batch) {
            const row = found.get(id) ?? null
            // erro na consulta não vira "não existe": não guarda, e quem pediu recebe nada desta vez
            if (!failed || row) cache.set(id, { row, at: Date.now() })
            resolvers.forEach((resolve) => resolve(row))
        }
    })()
}

function lookupOne(id: string): Promise<Row | null> {
    const hit = cache.get(id)
    if (hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.row)
    return new Promise((resolve) => {
        const list = waiting.get(id) || []
        list.push(resolve)
        waiting.set(id, list)
        if (!scheduled) { scheduled = true; setTimeout(flush, 0) }
    })
}

/** Perfis pelos ids, no mesmo formato de `supabase.from('profiles').select(...).in('id', ids)`: `{ data: Row[] }`. */
export async function lookupProfiles(ids: string[]): Promise<{ data: Row[] }> {
    const unique = [...new Set(ids.filter(Boolean))]
    if (!unique.length) return { data: [] }
    const rows = await Promise.all(unique.map(lookupOne))
    return { data: rows.filter((r): r is Row => !!r) }
}
