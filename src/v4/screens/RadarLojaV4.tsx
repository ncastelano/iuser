'use client'
// "Visível no Radar" da loja (v4): o dono decide se a loja aparece no mapa do Radar. Padrão: aparece.
// Grava stores.show_on_radar (coluna pública, o dono grava pelo GRANT de coluna). Esconder não apaga nada: a loja segue
// na busca, na página e nos pedidos; só sai do mapa e da lista "perto de você".
import { useEffect, useState } from 'react'
import { MapPin } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'

export default function RadarLojaV4({ storeId, cor }: { storeId: string; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const [noRadar, setNoRadar] = useState<boolean | null>(null)
    const [ocupado, setOcupado] = useState(false)

    useEffect(() => {
        let vivo = true
        supabase.from('stores').select('show_on_radar').eq('id', storeId).maybeSingle()
            .then(({ data }) => { if (vivo) setNoRadar((data as { show_on_radar?: boolean } | null)?.show_on_radar !== false) })
        return () => { vivo = false }
    }, [storeId])

    const alternar = async () => {
        if (noRadar === null) return
        const proximo = !noRadar
        setOcupado(true)
        const { error } = await supabase.from('stores').update({ show_on_radar: proximo }).eq('id', storeId)
        setOcupado(false)
        if (error) { toast.error('Não deu para mudar agora', { description: error.message }); return }
        setNoRadar(proximo)
        toast.success(proximo ? 'A loja voltou a aparecer no Radar' : 'A loja saiu do Radar')
    }

    return (
        <section className="rounded-3xl p-4 flex items-center gap-3" style={{ background: cor.cinza }}>
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: '#f9731622', color: '#f97316' }}><MapPin size={18} /></span>
            <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-black">Aparecer no Radar</span>
                <span className="block text-[11.5px] font-semibold" style={{ color: cor.sub }}>
                    {noRadar === false ? 'A loja está escondida do mapa. Ela segue na busca e na página.' : 'A loja aparece no mapa do Radar para quem está perto.'}
                </span>
            </span>
            <button type="button" role="switch" aria-checked={!!noRadar} aria-label="Aparecer no Radar" disabled={ocupado || noRadar === null} onClick={alternar}
                className="relative inline-flex flex-shrink-0 rounded-full transition-colors disabled:opacity-50" style={{ width: 44, height: 24, background: noRadar ? '#f97316' : cor.borda }}>
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${noRadar ? 'translate-x-5' : ''}`} />
            </button>
        </section>
    )
}
