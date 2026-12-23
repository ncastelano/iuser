'use client'
// Bloco "Desapegando" da home v4: itens USADOS à venda — de loja (produto marcado como usado) e de perfil (desapego sem loja).
// Cartões de foto em fileira; tocar abre a página do item. Sem nenhum item, o bloco some.
// Desapego de perfil não tem carrinho: a página dele tem "Conversar com o vendedor".
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { supabase } from '@/lib/supabase/client'
import { TituloV4 } from './BlocoV4'
import { ImagemV4, Esqueleto } from './Esqueleto'
import { useCoresV4 } from './paletaV4'

interface Desapego { id: string; name: string; slug: string; price: number | null; imagem: string | null; vendedor: string; destino: string; perfil: boolean }

const LARGURA = 160
const ALTURA = 226
const preco = (v: number | null) => (v == null ? 'A combinar' : `R$ ${Number(v).toFixed(2).replace('.', ',')}`)

async function carregarDesapegos(): Promise<Desapego[]> {
    const { data, error } = await supabase
        .from('products')
        .select('id, name, slug, price, image_url, store_id, owner_id, listing_type, is_used')
        .eq('is_active', true)
        .or('is_used.eq.true,listing_type.eq.desapego')
        .order('created_at', { ascending: false })
        .limit(24)
    if (error || !data) return []
    const rows = data as any[]
    const lojaIds = [...new Set(rows.filter((r) => r.store_id).map((r) => r.store_id))]
    const donoIds = [...new Set(rows.filter((r) => !r.store_id).map((r) => r.owner_id).filter(Boolean))]
    const [{ data: lojas }, { data: perfis }] = await Promise.all([
        lojaIds.length ? supabase.from('stores').select('id, storeSlug, name').in('id', lojaIds) : Promise.resolve({ data: [] as any[] }),
        donoIds.length ? supabase.from('profiles').select('id, "profileSlug", name').in('id', donoIds) : Promise.resolve({ data: [] as any[] }),
    ])
    const lojaPor = new Map((lojas as any[] || []).map((l) => [l.id, l]))
    const perfilPor = new Map((perfis as any[] || []).map((p) => [p.id, p]))
    const out: Desapego[] = []
    for (const r of rows) {
        const img = r.image_url ? supabase.storage.from('product-images').getPublicUrl(r.image_url).data.publicUrl : null
        if (r.store_id) {
            const l = lojaPor.get(r.store_id)
            if (!l?.storeSlug) continue
            out.push({ id: r.id, name: r.name, slug: r.slug, price: r.price != null ? Number(r.price) : null, imagem: img, vendedor: l.name, destino: `/${l.storeSlug}/${r.slug}`, perfil: false })
        } else {
            const p = perfilPor.get(r.owner_id)
            if (!p?.profileSlug) continue
            out.push({ id: r.id, name: r.name, slug: r.slug, price: r.price != null ? Number(r.price) : null, imagem: img, vendedor: p.name || `@${p.profileSlug}`, destino: `/${p.profileSlug}/${r.slug}`, perfil: true })
        }
    }
    return out.slice(0, 12)
}

export function DesapegosV4() {
    const router = useRouter()
    const { colors } = useCoresV4()
    const [itens, setItens] = useState<Desapego[] | null>(null)
    useEffect(() => {
        let vivo = true
        carregarDesapegos().then((r) => vivo && setItens(r)).catch(() => vivo && setItens([]))
        return () => { vivo = false }
    }, [])
    if (itens !== null && itens.length === 0) return null
    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="desapego" sub="Coisas usadas à venda · de lojas e de pessoas" acao={{ label: 'Desapegar', onClick: () => router.push('/criar-desapego') }}>Desapegando</TituloV4>
            <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto scrollbar-hide snap-x pt-3 pb-6 -mt-3 -mb-4">
                {itens === null ? Array.from({ length: 3 }, (_, i) => (
                    <div key={i} className="snap-start flex-shrink-0" style={{ width: LARGURA, height: ALTURA }}><Esqueleto className="w-full h-full" /></div>
                )) : itens.map((d) => (
                    <div key={d.id} className="snap-start flex-shrink-0" style={{ width: LARGURA, height: ALTURA }}>
                        <button onClick={() => router.push(d.destino)} className="w-full h-full flex flex-col text-left rounded-2xl overflow-hidden border transition active:scale-[0.98]" style={{ background: colors.surface, borderColor: colors.border }}>
                            <span className="relative w-full flex-shrink-0" style={{ height: 116 }}>
                                {d.imagem ? <ImagemV4 src={d.imagem} alt={d.name} className="absolute inset-0" /> : <span className="absolute inset-0" style={{ background: colors.border }} />}
                                <span className="absolute left-2 top-2 px-2 py-0.5 rounded-full text-[10px] font-black" style={{ background: '#16a34a', color: '#ffffff' }}>Usado</span>
                            </span>
                            <span className="flex-1 min-w-0 flex flex-col gap-0.5 p-2.5">
                                <span className="text-[13px] font-black leading-tight line-clamp-2" style={{ color: colors.textPrimary }}>{d.name}</span>
                                <span className="text-[14px] font-black" style={{ color: '#f97316' }}>{preco(d.price)}</span>
                                <span className="text-[10.5px] font-bold truncate mt-auto" style={{ color: colors.textSecondary }}>{d.perfil ? 'Pessoa · ' : 'Loja · '}{d.vendedor}</span>
                            </span>
                        </button>
                    </div>
                ))}
            </div>
        </section>
    )
}
