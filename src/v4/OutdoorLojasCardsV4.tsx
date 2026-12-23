'use client'
// Outdoor de lojas da home v4, com o DESENHO dos cartões de loja (imagem cheia, nome embaixo) no lugar das bolinhas.
// Os dados são os do outdoor (loadOutdoor 'lojas'): a colocação e os pontos vêm do banco, nada é calculado aqui.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { loadOutdoor, outdoorImageUrl } from '@/modules/outdoor'
import type { OutdoorItem } from '@/modules/outdoor'
import { ImagemV4 } from './Esqueleto'
import LojaIlustracaoV4 from './LojaIlustracaoV4'

const LIMITE = 12
const TEXTO = '#ffffff'

// cor do selo da colocação: ouro, prata e bronze nos três primeiros; o resto, grafite
function corDoRank(rank: number) {
    if (rank === 1) return '#eab308'
    if (rank === 2) return '#a1a1aa'
    if (rank === 3) return '#b45309'
    return '#27272a'
}

export default function OutdoorLojasCardsV4() {
    const router = useRouter()
    const [itens, setItens] = useState<OutdoorItem[] | null | undefined>(undefined)

    useEffect(() => {
        let vivo = true
        void loadOutdoor('lojas', LIMITE).then((r) => { if (vivo) setItens(r) })
        return () => { vivo = false }
    }, [])

    // sem dados ou falha: não ocupa lugar (como o outdoor antigo)
    if (itens === null || (itens && itens.length === 0)) return null

    return (
        <div className="flex gap-2.5 overflow-x-auto snap-x -mx-4 px-4 pb-1 scroll-pl-4" style={{ scrollbarWidth: 'none' }}>
            {itens === undefined
                ? Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="snap-start flex-shrink-0 rounded-2xl animate-pulse" style={{ width: 172, height: 220, background: 'rgba(127,127,127,0.25)' }} />
                ))
                : itens.map((item) => {
                    // o outdoor guarda o CAMINHO da imagem no armazenamento: o endereço público sai de outdoorImageUrl
                    const foto = outdoorImageUrl('lojas', item.image)
                    return (
                    <div key={item.id} className="snap-start flex-shrink-0" style={{ width: 172, height: 220 }}>
                        <button
                            onClick={() => router.push(`/${item.slug}`)}
                            aria-label={`${item.rank}º lugar: ${item.name}`}
                            className="relative w-full h-full text-left rounded-2xl overflow-hidden transition active:scale-[0.98]"
                            style={{ background: 'linear-gradient(135deg,#f97316,#dc2626)', color: TEXTO }}
                        >
                            {foto
                                ? <ImagemV4 src={foto} alt="" className="absolute inset-0" />
                                : <span className="absolute inset-0 flex items-center justify-center pt-0 pb-[58px] px-0"><LojaIlustracaoV4 nome={item.name} /></span>}
                            {/* degradê escuro de baixo para cima: o texto fica legível sobre a imagem */}
                            <span className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(11,13,16,0.92) 0%, rgba(11,13,16,0.55) 38%, rgba(11,13,16,0) 62%)' }} />
                            {/* colocação no canto de cima */}
                            <span className="absolute top-2 left-2 min-w-[28px] h-[22px] px-2 rounded-full text-[11px] font-black flex items-center justify-center" style={{ background: corDoRank(item.rank), color: item.rank <= 3 ? '#0b0d10' : TEXTO }}>
                                {item.rank}º
                            </span>
                            {/* nome e pontos embaixo */}
                            <span className="absolute left-0 right-0 bottom-0 flex flex-col gap-1 px-3 pb-3 min-w-0">
                                <span className="text-[13.5px] font-black leading-tight truncate" style={{ color: TEXTO }}>{item.name}</span>
                                <span className="self-start px-2 py-0.5 rounded-full text-[10.5px] font-black" style={{ background: 'rgba(11,13,16,0.6)', color: TEXTO }}>
                                    {Math.round(item.points).toLocaleString('pt-BR')} pts
                                </span>
                            </span>
                        </button>
                    </div>
                    )
                })}
        </div>
    )
}
