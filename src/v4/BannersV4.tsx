'use client'
// Banners da home v4 (cópias dos banners da v3, com o botão padrão da v4). Cada banner inteiro é o botão;
// o botão de dentro é o BotaoV4 (o mesmo laranja → vermelho dos atalhos).
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Check } from 'lucide-react'
import { photoPct } from '@/components/v3/bannerPhoto'

function useLargura() {
    const [vw, setVw] = useState<number | null>(null)
    useEffect(() => {
        const read = () => setVw(window.innerWidth)
        read()
        window.addEventListener('resize', read)
        return () => window.removeEventListener('resize', read)
    }, [])
    return vw
}

const FOTOS_ALUGUEL = [
    { src: '/imoveis/imovel-1.webp', alt: 'Sala e cozinha de um apartamento' },
    { src: '/imoveis/imovel-2.jpg', alt: 'Sala de estar e sala de jantar' },
    { src: '/imoveis/imovel-3.avif', alt: 'Casa com piscina' },
]

/** Banner "Quer alugar um imóvel?": fotos à esquerda, texto à direita. Leva a /anunciar-imovel. */
export function BannerAluguelV4() {
    const router = useRouter()
    const vw = useLargura()
    return (
        <div className="col-span-2 md:col-span-4">
            <button
                onClick={() => router.push('/anunciar-imovel')}
                className="relative w-full min-h-[150px] max-h-[190px] rounded-2xl overflow-hidden flex items-stretch text-left text-white transition active:scale-[0.98]"
                style={{ background: 'transparent', color: '#ffffff' }}
            >
                <span className="flex flex-shrink-0" style={{ width: `${photoPct(vw)}%` }}>
                    {FOTOS_ALUGUEL.map((f) => (
                        <img key={f.src} src={f.src} alt={f.alt} loading="lazy" className="h-full flex-1 min-w-0 object-cover object-[50%_18%]" />
                    ))}
                </span>
                <span className="flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col justify-center gap-1 sm:gap-1.5">
                    <span className="text-[17px] sm:text-[20px] font-black leading-tight">Quer alugar um imóvel?</span>
                    <span className="flex flex-col gap-0.5 text-[11px] sm:text-[12px] font-bold leading-snug">
                        <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" style={{ color: '#16a34a' }} />Mostre o que você tem para oferecer</span>
                        <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" style={{ color: '#16a34a' }} />Uma casa, um apartamento ou uma kitnet</span>
                    </span>
                    <span className="mt-1 self-start inline-flex items-center justify-center h-9 px-4 rounded-full text-[12px] font-black" style={{ background: 'linear-gradient(90deg,#f97316,#dc2626)', color: '#ffffff', boxShadow: '0 6px 16px -8px #dc2626' }}>Publique seu imóvel</span>
                </span>
            </button>
        </div>
    )
}

type Foto = { src: string; alt: string; pos?: string }
const FOTOS_SERVICO: Foto[] = [
    { src: '/servicos/encanador.jpg', alt: 'Encanador consertando a pia' },
    { src: '/servicos/passeador.jpg', alt: 'Passeador com cães', pos: 'object-[50%_35%]' },
    { src: '/servicos/faxineira.webp', alt: 'Faxineira limpando a sala' },
    { src: '/servicos/confeiteira.jpg', alt: 'Confeiteira preparando chocolate', pos: 'object-[50%_62%]' },
    { src: '/servicos/jardineiro.jpg', alt: 'Jardineiro aparando a cerca' },
    { src: '/servicos/zelador.jpg', alt: 'Profissional de limpeza com produtos' },
]

/** Banner "Você precisa. Alguém faz. O iUser conecta.": texto à esquerda, fotos em grade 3 x 2 coladas à direita. Leva a /solicitar-servico. */
export function BannerServicoV4() {
    const router = useRouter()
    const vw = useLargura()
    return (
        <div className="col-span-2 md:col-span-4">
            <button
                onClick={() => router.push('/solicitar-servico')}
                className="relative w-full min-h-[150px] max-h-[190px] rounded-2xl overflow-hidden flex items-stretch text-left text-white transition active:scale-[0.98]"
                style={{ background: 'transparent', color: '#ffffff' }}
            >
                <span className="flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col justify-center gap-1.5 sm:gap-2">
                    <span className="text-[15px] sm:text-[18px] font-black leading-snug">Você precisa. Alguém faz. O iUser conecta.</span>
                    <span className="text-[11px] sm:text-[12px] font-bold leading-snug opacity-95">Descreva o tipo de serviço específico que você precisa!</span>
                    <span className="mt-1 self-start inline-flex items-center justify-center h-9 px-4 rounded-full text-[12px] font-black" style={{ background: 'linear-gradient(90deg,#f97316,#dc2626)', color: '#ffffff', boxShadow: '0 6px 16px -8px #dc2626' }}>Solicite o serviço!</span>
                </span>
                <span className="grid grid-cols-3 grid-rows-2 flex-shrink-0" style={{ width: `${photoPct(vw)}%` }}>
                    {FOTOS_SERVICO.map((f) => (
                        <img key={f.src} src={f.src} alt={f.alt} loading="lazy" className={`w-full h-full min-h-0 min-w-0 object-cover ${f.pos ?? 'object-[50%_18%]'}`} />
                    ))}
                </span>
            </button>
        </div>
    )
}

/** Banner "Novo ou usado?": só texto e o botão "Quero vender" (abre a folha de venda). Fica embaixo da lista de produtos. */
export function BannerProdutoV4({ onClick }: { onClick: () => void }) {
    return (
        <div className="col-span-2 md:col-span-4">
            <button
                onClick={onClick}
                className="relative w-full min-h-[140px] max-h-[180px] rounded-2xl overflow-hidden flex items-stretch text-center text-white transition active:scale-[0.98]"
                style={{ background: 'transparent', color: '#ffffff' }}
            >
                <span className="flex-1 min-w-0 p-4 sm:p-5 flex flex-col items-center justify-center gap-2 sm:gap-2.5">
                    <span className="text-[24px] sm:text-[28px] font-black leading-tight">Novo ou usado?</span>
                    <span className="text-[13px] sm:text-[15px] font-bold leading-snug opacity-95">Mostre o que você tem de melhor para oferecer!</span>
                    <span className="mt-1 inline-flex items-center justify-center h-10 px-6 rounded-full text-[14px] font-black" style={{ background: 'linear-gradient(90deg,#f97316,#dc2626)', color: '#ffffff', boxShadow: '0 6px 16px -8px #dc2626' }}>Quero vender</span>
                </span>
            </button>
        </div>
    )
}

/** Banner "Quer vender um produto?": a moeda encaixa à direita. Toque abre a folha do "Vender" (a ação vem de quem monta a home). */
// A borda animada (amarelo → laranja → vermelho) vem da classe v4-borda-animada (globals.css); o miolo fica transparente.
export function BannerVendaV4({ onClick }: { onClick: () => void }) {
    return (
        <div className="col-span-2 md:col-span-4">
            <div className="v4-borda-animada">
            <button
                onClick={onClick}
                className="relative w-full min-h-[150px] max-h-[190px] rounded-2xl overflow-hidden flex items-stretch text-left transition active:scale-[0.98]"
                style={{ background: '#facc15', color: '#000000' }}
            >
                <span className="flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col justify-center gap-1">
                    {/* duas linhas: a de cima tem o dobro do tamanho da de baixo */}
                    <span className="text-[22px] sm:text-[26px] font-black leading-tight">Quer vender?</span>
                    <span className="text-[11px] sm:text-[13px] font-bold leading-snug">Clique aqui, vamos tirar a moeda...</span>
                </span>
                <span className="relative flex-shrink-0 w-[42%]">
                    {/* a moeda e os dedos passam da borda de baixo e da direita: o próprio card recorta a imagem */}
                    <img src="/servicos/moeda-frente.png" alt="Moeda de 50 centavos sendo segurada" loading="lazy" className="absolute right-0 bottom-0 h-[118%] w-auto max-w-none brightness-150 contrast-105" />
                </span>
            </button>
            </div>
        </div>
    )
}
