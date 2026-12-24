// Memória do Flash por pessoa (neste aparelho): a lista das últimas coisas que a pessoa viu no feed.
// Só guarda o necessário para mostrar a lista e abrir de novo (título, destino, quem e quando).
export type VistoFlash = { key: string; title: string; href: string; who: string; at: number }

const MAX = 200

function chave(uid: string | null): string {
    return `iuser_flash_visto:${uid || 'visitante'}`
}

export function lerVistos(uid: string | null): VistoFlash[] {
    if (typeof window === 'undefined') return []
    try {
        const raw = window.localStorage.getItem(chave(uid))
        const lista = raw ? (JSON.parse(raw) as VistoFlash[]) : []
        return Array.isArray(lista) ? lista : []
    } catch {
        return []
    }
}

/** Anota o item visto. Se já estava na lista, sobe para o topo (a lista é do mais recente ao mais antigo). */
export function anotarVisto(uid: string | null, visto: Omit<VistoFlash, 'at'>): void {
    if (typeof window === 'undefined') return
    try {
        const atual = lerVistos(uid).filter((v) => v.key !== visto.key)
        const nova = [{ ...visto, at: Date.now() }, ...atual].slice(0, MAX)
        window.localStorage.setItem(chave(uid), JSON.stringify(nova))
    } catch {
        // armazenamento cheio ou bloqueado: a lista simplesmente não guarda
    }
}
