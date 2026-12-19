'use client'
// Banner "Você precisa. Alguém faz. O iUser conecta." da home (3.0), em cima de "Quem está procurando serviço".
// Mesmo desenho do banner "Quer ser motorista?" (texto à esquerda, fotos à direita em grade de 3 x 2, a foto cresce com a tela), em azul.
// Leva a /solicitar-servico. O botão "Quero me inscrever" dos pedidos usa esta mesma cor.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { photoPct } from './bannerPhoto'

type Foto = { src: string; alt: string; pos?: string }
const FOTOS: Foto[] = [
    { src: '/servicos/encanador.jpg', alt: 'Encanador consertando a pia' },
    { src: '/servicos/passeador.jpg', alt: 'Passeador com cães', pos: 'object-[50%_35%]' },
    { src: '/servicos/faxineira.webp', alt: 'Faxineira limpando a sala' },
    { src: '/servicos/confeiteira.jpg', alt: 'Confeiteira preparando chocolate', pos: 'object-[50%_62%]' },
    { src: '/servicos/jardineiro.jpg', alt: 'Jardineiro aparando a cerca' },
    { src: '/servicos/zelador.jpg', alt: 'Profissional de limpeza com produtos' },
]

/** colado: as fotos ficam encostadas, sem o espaço entre elas (usado na home v4; o padrão continua com espaço) */
export default function ServiceAdBannerCard({ colado = false }: { colado?: boolean } = {}) {
    const router = useRouter()
    const [vw, setVw] = useState<number | null>(null)
    useEffect(() => {
        const read = () => setVw(window.innerWidth)
        read()
        window.addEventListener('resize', read)
        return () => window.removeEventListener('resize', read)
    }, [])
    return (
        <div className="col-span-2 md:col-span-4">
            <button
                onClick={() => router.push('/solicitar-servico')}
                className="relative w-full min-h-[150px] max-h-[190px] rounded-2xl overflow-hidden flex items-stretch text-left text-white transition active:scale-[0.98]"
                style={{ background: 'linear-gradient(135deg, #7c3aed, #6d28d9)', boxShadow: '0 8px 20px -8px rgba(109,40,217,0.55)' }}
            >
                <span className="flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col justify-center gap-1.5 sm:gap-2">
                    <span className="text-[15px] sm:text-[18px] font-black leading-snug">Você precisa. Alguém faz. O iUser conecta.</span>
                    <span className="text-[11px] sm:text-[12px] font-bold leading-snug opacity-95">Descreva o tipo de serviço específico que você precisa!</span>
                    <span className="self-start mt-1 h-7 px-3 rounded-full flex items-center text-[11px] font-black" style={{ background: '#fff', color: '#6d28d9' }}>Solicite o serviço!</span>
                </span>
                {/* grade de 3 colunas x 2 linhas; a última foto é cortada pelo quadro se não couber */}
                <span className={`grid grid-cols-3 grid-rows-2 flex-shrink-0 ${colado ? '' : 'gap-1 p-1'}`} style={{ width: `${photoPct(vw)}%` }}>
                    {FOTOS.map((f) => (
                        <img key={f.src} src={f.src} alt={f.alt} loading="lazy" className={`w-full h-full min-h-0 min-w-0 object-cover ${colado ? '' : 'rounded-md'} ${f.pos ?? 'object-[50%_18%]'}`} />
                    ))}
                </span>
            </button>
        </div>
    )
}
