// src/components/profile/blocks/DesapegosBlock.tsx
//
// BLOCO "DESAPEGOS" do perfil: os itens USADOS que a pessoa vende sem loja (listing_type 'desapego').
// Não tem carrinho: tocar no cartão abre a página do desapego, onde se conversa com o vendedor.
// Se não há nenhum, o bloco some para quem visita; para o dono aparece um convite para desapegar.
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Recycle } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'

const VERDE = '#16a34a'

interface Item { id: string; name: string; slug: string; price: number | null; image_url: string | null }

export default function DesapegosBlock({ ownerId, ownerSlug, colors, isOwner }: { ownerId: string; ownerSlug: string; colors: any; isOwner: boolean }) {
    const router = useRouter()
    const [items, setItems] = useState<Item[] | null>(null)

    useEffect(() => {
        let vivo = true
        supabase.from('products')
            .select('id, name, slug, price, image_url')
            .eq('listing_type', 'desapego').eq('owner_id', ownerId).is('store_id', null).eq('is_active', true)
            .order('created_at', { ascending: false }).limit(30)
            .then(({ data }) => { if (vivo) setItems((data as Item[]) || []) })
        return () => { vivo = false }
    }, [ownerId])

    if (items === null) return null
    if (items.length === 0 && !isOwner) return null

    return (
        <section className="rounded-[28px] p-4" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
            <div className="flex items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: VERDE }}>
                        <Recycle size={17} color="#ffffff" />
                    </span>
                    <div className="min-w-0">
                        <div className="text-[15px] font-black leading-tight" style={{ color: colors.textPrimary }}>Desapegos</div>
                        <div className="text-[12px]" style={{ color: colors.textSecondary }}>Coisas usadas à venda</div>
                    </div>
                </div>
                {isOwner && (
                    <button onClick={() => router.push('/criar-desapego')} className="flex items-center gap-1 h-8 px-3 rounded-full text-[12px] font-black text-white" style={{ background: VERDE }}>
                        <Plus size={14} /> Desapegar
                    </button>
                )}
            </div>

            {items.length === 0 ? (
                <p className="text-[13px] rounded-2xl p-4 text-center" style={{ background: `${colors.border}55`, color: colors.textSecondary }}>
                    Nenhum item à venda agora. Tem algo usado que não usa mais? Desapegue.
                </p>
            ) : (
                <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto snap-x pb-1">
                    {items.map((it) => {
                        const foto = it.image_url ? supabase.storage.from('product-images').getPublicUrl(it.image_url).data.publicUrl : null
                        return (
                            <button key={it.id} onClick={() => router.push(`/${ownerSlug}/${it.slug}`)} className="snap-start flex-shrink-0 w-[140px] rounded-2xl overflow-hidden text-left border transition active:scale-[0.98]" style={{ background: colors.background, borderColor: colors.border }}>
                                <div className="w-full aspect-square flex items-center justify-center" style={{ background: colors.border }}>
                                    {foto ? <img src={foto} alt="" className="w-full h-full object-cover" loading="lazy" /> : <Recycle size={22} style={{ color: colors.textSecondary }} />}
                                </div>
                                <div className="p-2.5">
                                    <div className="text-[13px] font-black leading-tight line-clamp-2" style={{ color: colors.textPrimary }}>{it.name}</div>
                                    <div className="text-[12px] font-black mt-1" style={{ color: '#f97316' }}>{it.price != null ? `R$ ${Number(it.price).toFixed(2).replace('.', ',')}` : 'A combinar'}</div>
                                </div>
                            </button>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
