'use client'
// Meus itens (digitais) na v4 (/homepage/minhas-compras-digitais). Mesma fonte da v3 (fetchLibrary: só o que a loja já liberou).
// Tocar num produto abre a sala de conteúdo na v4. Só o desenho muda.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Package } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { fetchLibrary, type LibraryItem } from '@/modules/digital'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

export default function MinhasComprasDigitaisV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading: carregandoPerfil } = useProfile()
    const [itens, setItens] = useState<LibraryItem[] | null>(null)

    useEffect(() => {
        if (carregandoPerfil) return
        if (!userId) { setItens([]); return }
        let vivo = true
        fetchLibrary().then((r) => { if (vivo) setItens(r) }).catch(() => { if (vivo) setItens([]) })
        return () => { vivo = false }
    }, [carregandoPerfil, userId])

    const topo = (
        <div className="flex items-center gap-3 pt-2">
            <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                <ChevronLeft size={20} />
            </button>
            <div className="min-w-0">
                <p className="text-[18px] font-black leading-tight">Meus itens</p>
                <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Cursos, aulas e arquivos que você já pode abrir.</p>
            </div>
        </div>
    )

    if (!carregandoPerfil && !userId) {
        return (
            <div className="flex flex-col gap-4 pb-6">
                {topo}
                <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[14px] font-black">Entre na sua conta para ver seus itens.</p>
                    <button type="button" onClick={() => router.push('/login?redirect=/homepage/minhas-compras-digitais')} className="mt-3 h-11 px-6 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Entrar</button>
                </div>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-4 pb-6">
            {topo}

            {itens === null ? (
                <div className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-[96px] rounded-3xl" />)}</div>
            ) : itens.length === 0 ? (
                <div className="rounded-3xl p-6 text-center flex flex-col items-center gap-2" style={{ background: cor.cinza }}>
                    <Package size={28} style={{ color: cor.sub }} />
                    <p className="text-[14px] font-black">Nada liberado ainda</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Cursos, aulas e arquivos que você compra aparecem aqui quando a loja confirma o seu pagamento.</p>
                </div>
            ) : (
                itens.map((it) => (
                    <button key={it.product_id} type="button" onClick={() => router.push(`/homepage/minhas-compras-digitais/${it.product_id}`)}
                        className="flex items-center gap-3 rounded-3xl p-3 text-left active:scale-[0.99] transition" style={{ background: cor.cinza }}>
                        {it.image_url
                            ? <img src={supabase.storage.from('product-images').getPublicUrl(it.image_url).data.publicUrl} alt="" className="w-20 h-20 rounded-2xl object-cover flex-shrink-0" />
                            : <span className="w-20 h-20 rounded-2xl flex-shrink-0" style={{ background: cor.borda }} />}
                        <span className="min-w-0 flex-1">
                            <span className="block text-[14px] font-black truncate" style={{ color: cor.texto }}>{it.product_name}</span>
                            <span className="block text-[12px] font-semibold truncate" style={{ color: cor.sub }}>{it.store_name || 'Loja'} · {it.items_count} {it.items_count === 1 ? 'item' : 'itens'}</span>
                            <span className="block text-[11.5px] font-black mt-1" style={{ color: LARANJA }}>Abrir conteúdo →</span>
                        </span>
                    </button>
                ))
            )}
        </div>
    )
}
