'use client'
// "Meus itens digitais" da v4: os cursos, aulas e arquivos que a pessoa comprou e a loja já liberou.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Package } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { supabase } from '@/lib/supabase/client'
import { fetchLibrary, type LibraryItem } from '@/modules/digital'
import { Esqueleto } from '../Esqueleto'

export default function BibliotecaDigitalV4({ userId }: { userId: string }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20' }
    const [itens, setItens] = useState<LibraryItem[] | null>(null)
    useEffect(() => { fetchLibrary().then(setItens).catch(() => setItens([])) }, [userId])

    if (!itens) return <div className="flex flex-col gap-2"><Esqueleto className="h-24 w-full rounded-2xl" /></div>
    if (itens.length === 0) {
        return (
            <div className="rounded-3xl p-6 text-center flex flex-col items-center gap-2" style={{ background: cor.cinza }}>
                <Package size={28} style={{ color: cor.sub }} />
                <p className="text-sm font-black" style={{ color: cor.texto }}>Nada liberado ainda</p>
                <p className="text-[12px]" style={{ color: cor.sub }}>Cursos, aulas e arquivos que você compra aparecem aqui quando a loja confirma o seu pagamento.</p>
            </div>
        )
    }
    return (
        <div className="flex flex-col gap-3">
            {itens.map((it) => (
                <button key={it.product_id} onClick={() => router.push(`/homepage/minhas-compras-digitais/${it.product_id}`)} className="flex items-center gap-3 rounded-3xl p-3 text-left" style={{ background: cor.cinza }}>
                    {it.image_url ? <img src={supabase.storage.from('product-images').getPublicUrl(it.image_url).data.publicUrl} alt="" className="w-20 h-20 rounded-2xl object-cover flex-shrink-0" /> : <span className="w-20 h-20 rounded-2xl flex-shrink-0" style={{ background: '#f9731622' }} />}
                    <div className="min-w-0">
                        <p className="text-sm font-black" style={{ color: cor.texto }}>{it.product_name}</p>
                        <p className="text-[12px]" style={{ color: cor.sub }}>{it.store_name || 'Loja'} · {it.items_count} {it.items_count === 1 ? 'item' : 'itens'}</p>
                        <p className="text-[11px] font-black mt-1" style={{ color: '#f97316' }}>Abrir conteúdo →</p>
                    </div>
                </button>
            ))}
        </div>
    )
}
