// src/components/profile/blocks/StoreBlock.tsx
//
// BLOCO "LOJA" do perfil: uma loja da pessoa com o que ela tem de melhor para mostrar — os produtos e os serviços mais vistos.
// Cada loja tem o próprio bloco (a ordem entre os blocos é escolhida pelo dono do perfil). Ele busca os próprios destaques.
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Store, Wrench, Star } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'

const ORANGE = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

export interface ProfileStoreBlockData { id: string; name: string; slug: string; logoUrl: string | null; category?: string | null; ratingsAvg?: number | null; ratingsCount?: number | null }

interface Item { id: string; name: string; slug: string; price: number; image_url: string | null; listing_type: string | null; type: string | null; compare_at_price: number | null }

export default function StoreBlock({ store, ownerSlug, colors }: { store: ProfileStoreBlockData; ownerSlug: string; colors: any }) {
    const router = useRouter()
    const [items, setItems] = useState<Item[] | null>(null)
    const soft = `${colors.border}30`

    useEffect(() => {
        let alive = true
        supabase
            .from('products')
            .select('id, name, slug, price, image_url, listing_type, type, compare_at_price, view_count')
            .eq('store_id', store.id)
            .eq('is_active', true)
            .order('view_count', { ascending: false, nullsFirst: false })
            .limit(12)
            .then(({ data }) => { if (alive) setItems((data || []) as Item[]) })
        return () => { alive = false }
    }, [store.id])

    const produtos = (items || []).filter((i) => i.listing_type !== 'service' && i.type !== 'service' && i.listing_type !== 'publication').slice(0, 6)
    const servicos = (items || []).filter((i) => i.type === 'service' || i.listing_type === 'service').slice(0, 3)
    const rating = Number(store.ratingsAvg) || 0
    const count = Number(store.ratingsCount) || 0

    return (
        <section id={`bloco-loja-${store.id}`} className="rounded-[28px] p-4 scroll-mt-24" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
            {/* cabeçalho da loja */}
            <div className="flex items-center gap-3">
                <span className="w-12 h-12 rounded-2xl overflow-hidden flex-shrink-0 flex items-center justify-center text-white font-black" style={{ background: store.logoUrl ? soft : GRADIENT }}>
                    {store.logoUrl ? <img src={store.logoUrl} alt="" className="w-full h-full object-cover" /> : (store.name || '?').charAt(0).toUpperCase()}
                </span>
                <div className="flex-1 min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1" style={{ color: ORANGE }}><Store size={11} /> Loja</p>
                    <h2 className="text-[16px] font-black truncate" style={{ color: colors.textPrimary }}>{store.name}</h2>
                    <p className="text-[11.5px] font-semibold truncate" style={{ color: colors.textSecondary }}>
                        {store.category || 'Loja'}{count > 0 && <> · <Star size={10} className="inline -mt-0.5" style={{ color: ORANGE, fill: ORANGE }} /> {rating.toFixed(1).replace('.', ',')} ({count})</>}
                    </p>
                </div>
                <button onClick={() => router.push(`/${store.slug}`)} className="h-9 px-4 rounded-full text-[12px] font-black text-white flex-shrink-0 active:scale-95" style={{ background: GRADIENT }}>Ver loja</button>
            </div>

            {items === null ? (
                <div className="mt-3 h-24 rounded-2xl animate-pulse" style={{ background: soft }} aria-hidden />
            ) : produtos.length === 0 && servicos.length === 0 ? (
                <p className="mt-3 text-[12.5px]" style={{ color: colors.textSecondary }}>Esta loja ainda não tem produtos à mostra.</p>
            ) : (
                <>
                    {produtos.length > 0 && (
                        <div className="mt-3">
                            <p className="text-[11px] font-black uppercase tracking-wide mb-2" style={{ color: colors.textSecondary }}>Produtos em destaque</p>
                            <div className="flex gap-2.5 overflow-x-auto snap-x -mx-4 px-4 scroll-px-4 pb-1" style={{ scrollbarWidth: 'none' }}>
                                {produtos.map((p) => (
                                    <button key={p.id} onClick={() => router.push(`/${store.slug}/${p.slug}`)} className="snap-start flex-shrink-0 w-[124px] rounded-2xl overflow-hidden text-left active:scale-95" style={{ background: soft }}>
                                        <span className="block w-full h-[104px] flex items-center justify-center" style={{ background: `${colors.border}55` }}>
                                            {/* image_url guarda só o nome do arquivo no bucket product-images: a URL pública sai daí */}
                                            {p.image_url ? <img src={supabase.storage.from('product-images').getPublicUrl(p.image_url).data.publicUrl} alt={p.name} className="w-full h-full object-cover" loading="lazy" /> : <Store size={22} style={{ color: colors.textSecondary }} />}
                                        </span>
                                        <span className="block p-2">
                                            <span className="block text-[12px] font-black leading-tight line-clamp-2" style={{ color: colors.textPrimary }}>{p.name}</span>
                                            <span className="block text-[12px] font-black mt-0.5" style={{ color: ORANGE }}>R$ {Number(p.price).toFixed(2).replace('.', ',')}</span>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                    {servicos.length > 0 && (
                        <div className="mt-3">
                            <p className="text-[11px] font-black uppercase tracking-wide mb-2 flex items-center gap-1" style={{ color: colors.textSecondary }}><Wrench size={11} /> Serviços</p>
                            <div className="flex flex-col gap-2">
                                {servicos.map((s) => (
                                    <button key={s.id} onClick={() => router.push(`/${store.slug}/${s.slug}`)} className="flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-left active:scale-95" style={{ background: soft }}>
                                        <span className="text-[13px] font-black truncate" style={{ color: colors.textPrimary }}>{s.name}</span>
                                        <span className="text-[12px] font-black flex-shrink-0" style={{ color: ORANGE }}>{Number(s.price) > 0 ? `R$ ${Number(s.price).toFixed(2).replace('.', ',')}` : 'A combinar'}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </>
            )}
        </section>
    )
}
