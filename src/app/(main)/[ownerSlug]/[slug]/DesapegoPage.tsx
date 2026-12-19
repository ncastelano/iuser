'use client'
// Página de um DESAPEGO do perfil (item usado, sem loja). Não tem carrinho: quem se interessa conversa com o vendedor
// e combina a entrega e o pagamento. Mesma conversa que a Comprar usa para os serviços de perfil.
import { useRouter } from 'next/navigation'
import { ArrowLeft, MessageCircle, Recycle } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { notifyChatMessage } from '@/lib/notifyRideStatus'
import { toast } from '@/lib/toast'
import { useCoresV4 } from '@/v4/paletaV4'

export function DesapegoPage({ ownerSlug, item }: { ownerSlug: string; item: any }) {
    const router = useRouter()
    const { colors } = useCoresV4()
    const { userId } = useProfile()
    const foto = item?.image_url ? supabase.storage.from('product-images').getPublicUrl(item.image_url).data.publicUrl : null
    const preco = item?.price != null ? `R$ ${Number(item.price).toFixed(2).replace('.', ',')}` : 'Preço a combinar'

    const conversar = async () => {
        if (!userId) { router.push(`/login?redirect=${encodeURIComponent(`/${ownerSlug}/${item.slug}`)}`); return }
        const { data, error } = await supabase.rpc('start_conversation_about_product', { p_product: item.id })
        if (error || !data) { toast.message('Esse vendedor não recebe conversas pelo iUser agora.'); return }
        notifyChatMessage(data as string)
        router.push(`/conversas?c=${data}`)
    }

    return (
        <main className="min-h-dvh px-4 pt-4 pb-28" style={{ color: colors.textPrimary }}>
            <div className="mx-auto max-w-[560px] flex flex-col gap-4">
                <button onClick={() => router.back()} className="flex items-center gap-2 text-[13px] font-black self-start" style={{ color: colors.textSecondary }}>
                    <ArrowLeft size={16} /> Voltar
                </button>

                <div className="rounded-3xl overflow-hidden flex items-center justify-center" style={{ background: colors.surface, aspectRatio: '4 / 3' }}>
                    {foto
                        ? <img src={foto} alt={item.name} className="w-full h-full object-cover" />
                        : <Recycle size={44} style={{ color: colors.textSecondary }} />}
                </div>

                <span className="self-start inline-flex items-center gap-1.5 px-2.5 h-6 rounded-full text-[11px] font-black" style={{ background: '#16a34a1f', color: '#16a34a', border: '1px solid #16a34a66' }}>
                    <Recycle size={12} /> Usado · desapego
                </span>

                <div>
                    <h1 className="text-[22px] font-black leading-tight">{item.name}</h1>
                    <p className="text-[20px] font-black mt-1" style={{ color: '#f97316' }}>{preco}</p>
                    <button onClick={() => router.push(`/${ownerSlug}`)} className="text-[13px] font-bold mt-1" style={{ color: colors.textSecondary }}>
                        Vendido por @{ownerSlug}
                    </button>
                </div>

                {item.description && (
                    <p className="text-[14px] leading-relaxed whitespace-pre-line" style={{ color: colors.textPrimary }}>{item.description}</p>
                )}

                <p className="text-[12px] leading-snug rounded-2xl p-3" style={{ background: colors.surface, color: colors.textSecondary }}>
                    Desapego não tem carrinho. Converse com o vendedor para combinar o pagamento e a entrega.
                </p>
            </div>

            <div className="fixed left-0 right-0 bottom-[var(--staging-banner-h,0px)] px-4 pb-4 pt-3" style={{ background: colors.background }}>
                <div className="mx-auto max-w-[560px]">
                    <button onClick={conversar} className="w-full h-12 rounded-full text-[15px] font-black text-white flex items-center justify-center gap-2 transition active:scale-[0.98]"
                        style={{ background: 'linear-gradient(90deg,#f97316,#dc2626)' }}>
                        <MessageCircle size={18} /> Conversar com o vendedor
                    </button>
                </div>
            </div>
        </main>
    )
}
