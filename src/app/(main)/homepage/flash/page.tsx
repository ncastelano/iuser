// /homepage/flash — endereço antigo: o Flash agora mora em /flash. Mantém os parâmetros (ex.: ?novo=1).
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const sp = await searchParams
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(sp)) {
        if (typeof v === 'string') q.set(k, v)
        else if (Array.isArray(v) && v[0]) q.set(k, v[0])
    }
    const qs = q.toString()
    redirect(qs ? `/flash?${qs}` : '/flash')
}
