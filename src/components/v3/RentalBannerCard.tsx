'use client'
// Banner "Quer alugar um imóvel?" da home (3.0): as fotos à ESQUERDA e o texto à direita (igual ao banner de motorista).
// Mesmo método do banner de motorista: a foto cresce de forma contínua, a altura para em 190 px e o recorte mostra a parte de cima.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check } from 'lucide-react'
import { photoPct } from './bannerPhoto'

const FOTOS = [
    { src: '/imoveis/imovel-1.webp', alt: 'Sala e cozinha de um apartamento' },
    { src: '/imoveis/imovel-2.jpg', alt: 'Sala de estar e sala de jantar' },
    { src: '/imoveis/imovel-3.avif', alt: 'Casa com piscina' },
]

export default function RentalBannerCard() {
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
                onClick={() => router.push('/anunciar-imovel')}
                className="relative w-full min-h-[150px] max-h-[190px] rounded-2xl overflow-hidden flex items-stretch text-left text-white transition active:scale-[0.98]"
                style={{ background: 'linear-gradient(135deg, #16a34a, #15803d)', boxShadow: '0 8px 20px -8px rgba(22,163,74,0.55)' }}
            >
                <span className="flex flex-shrink-0" style={{ width: `${photoPct(vw)}%` }}>
                    {FOTOS.map((f) => (
                        <img key={f.src} src={f.src} alt={f.alt} loading="lazy" className="h-full flex-1 min-w-0 object-cover object-[50%_18%]" />
                    ))}
                </span>
                <span className="flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col justify-center gap-1 sm:gap-1.5">
                    <span className="text-[17px] sm:text-[20px] font-black leading-tight">Quer alugar um imóvel?</span>
                    <span className="flex flex-col gap-0.5 text-[11px] sm:text-[12px] font-bold leading-snug">
                        <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" />Mostre o que você tem para oferecer</span>
                        <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" />Uma casa, um apartamento ou uma kitnet</span>
                    </span>
                    <span className="self-start mt-1 h-7 px-3 rounded-full flex items-center text-[11px] font-black" style={{ background: '#fff', color: '#15803d' }}>Publique seu imóvel</span>
                </span>
            </button>
        </div>
    )
}
