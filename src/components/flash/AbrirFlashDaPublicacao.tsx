'use client'

// Link antigo de publicação (/<loja>/<slug> de um item do tipo publicação): abre o flash dela.
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'

export default function AbrirFlashDaPublicacao({ productId }: { productId: string }) {
    const router = useRouter()
    useEffect(() => {
        let cancelado = false
        ;(async () => {
            const { data } = await supabase.from('flashes').select('id').eq('origin_publication_id', productId).limit(1).maybeSingle()
            if (cancelado) return
            router.replace(data?.id ? `/flash?de=${data.id}` : '/flash')
        })()
        return () => { cancelado = true }
    }, [productId, router])
    return <div className="p-6 text-sm opacity-60">Abrindo o flash…</div>
}
