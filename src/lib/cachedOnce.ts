// src/lib/cachedOnce.ts — uma busca por vez para cada chave, guardada por um tempo curto (auditoria A4).
// Vários cartões da mesma tela pedem o mesmo dado ao mesmo tempo (ex.: o feed de flash em 4 lugares da home):
// com isto, a primeira chamada busca e as outras reaproveitam a mesma resposta. Falha não fica guardada.
const store = new Map<string, { at: number; p: Promise<unknown> }>()

export function cachedOnce<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
    const now = Date.now()
    const hit = store.get(key)
    if (hit && now - hit.at < ttlMs) return hit.p as Promise<T>
    const p = fn().catch((e) => { store.delete(key); throw e })
    store.set(key, { at: now, p })
    return p
}

/** Esquece tudo (ex.: depois de entrar, sair ou publicar algo). */
export function clearCachedOnce(prefix?: string) {
    for (const k of [...store.keys()]) if (!prefix || k.startsWith(prefix)) store.delete(k)
}
