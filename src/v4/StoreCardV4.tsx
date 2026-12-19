'use client'
// Cartão de loja da home v4 (cópia do StoreImageCard da v3, com o desenho da v4). A imagem da loja ocupa o card inteiro;
// por cima dela, um degradê escuro embaixo segura o nome e as informações, e o selo Aberto/Fechado fica no canto de cima.
import { Clock, Star, Store as StoreIcon, Tag, Truck } from 'lucide-react'
import { useImpressions } from '@/lib/useImpressions'
import { resolveCategoria } from '@/lib/categorias'
import type { StoreCardItem } from '@/components/StoreImageCard'
import { ImagemV4 } from './Esqueleto'

const TEXTO = '#ffffff'
const TEXTO_SUAVE = 'rgba(255,255,255,0.78)'

export default function StoreCardV4({ s, onClick }: { s: StoreCardItem; onClick: () => void }) {
    const impressionRef = useImpressions<HTMLButtonElement>(s.id)
    const cat = resolveCategoria(s.category)
    const catLabel = cat?.nome || s.category
    const catColor = cat?.color || '#f97316'
    const status = s.open ? '#16a34a' : '#dc2626'
    return (
        <button
            ref={impressionRef}
            onClick={onClick}
            className="relative w-full h-full text-left rounded-2xl overflow-hidden transition active:scale-[0.98]"
            style={{ background: `linear-gradient(135deg, ${catColor}, ${catColor}66)`, color: TEXTO }}
        >
            {/* a imagem da loja ocupa o card inteiro; sem logo, fica a cor da categoria com o ícone de loja */}
            {s.logo
                ? <ImagemV4 src={s.logo} alt="" className="absolute inset-0" />
                : <span className="absolute inset-0 flex items-center justify-center"><StoreIcon size={44} color={TEXTO} /></span>}

            {/* degradê escuro de baixo para cima: o texto fica legível sobre a imagem */}
            <span className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(11,13,16,0.92) 0%, rgba(11,13,16,0.55) 38%, rgba(11,13,16,0) 62%)' }} />

            {/* selo de aberto/fechado no canto de cima */}
            <span className="absolute top-2 right-2 text-[9px] font-black uppercase tracking-wide px-2 py-0.5 rounded-full" style={{ background: status, color: TEXTO }}>
                {s.open ? 'Aberto' : 'Fechado'}
            </span>

            {/* informações na parte de baixo */}
            <span className="absolute left-0 right-0 bottom-0 flex flex-col gap-1 px-3 pb-3 min-w-0">
                <span className="text-[13.5px] font-black leading-tight truncate" style={{ color: TEXTO }}>{s.name}</span>
                <span className="flex items-center justify-between gap-2 min-w-0">
                    {catLabel && <span className="truncate text-[10.5px] font-black" style={{ color: catColor }}>{catLabel}</span>}
                    <span className="flex items-center gap-1 text-[11px] font-bold flex-shrink-0" style={{ color: TEXTO_SUAVE }}>
                        {s.rating != null
                            ? <><Star size={11} className="text-yellow-400 fill-yellow-400" /><span style={{ color: TEXTO }}>{s.rating.toFixed(1)}</span></>
                            : <span>Nova</span>}
                    </span>
                </span>
                <span className="flex flex-wrap gap-1 mt-0.5">
                    {s.price && <Pilula icone={<Tag size={10} />} texto={s.price} />}
                    {s.delivery && <Pilula icone={<Truck size={10} />} texto={s.delivery} />}
                    {s.time && <Pilula icone={<Clock size={10} />} texto={s.time} />}
                </span>
            </span>
        </button>
    )
}

function Pilula({ icone, texto }: { icone: React.ReactNode; texto: string }) {
    return (
        <span className="flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full text-[10px] font-bold" style={{ background: 'rgba(11,13,16,0.6)', color: TEXTO_SUAVE }}>
            <span className="flex-shrink-0">{icone}</span>
            <span className="truncate">{texto}</span>
        </span>
    )
}
