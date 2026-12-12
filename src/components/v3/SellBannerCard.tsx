'use client'
// Banner "Quer vender um produto?" da home (3.0): para quem quer vender. A moeda (fundo transparente) encaixa à direita.
// Toque abre a mesma folha do "Vender" (a ação vem de quem monta a home).
import { Check } from 'lucide-react'

export default function SellBannerCard({ onClick }: { onClick: () => void }) {
    return (
        <div className="col-span-2 md:col-span-4">
            <button
                onClick={onClick}
                className="relative w-full min-h-[150px] max-h-[190px] rounded-2xl overflow-hidden flex items-stretch text-left text-white transition active:scale-[0.98]"
                style={{ background: 'linear-gradient(135deg, #dc2626, #facc15)', boxShadow: '0 8px 20px -8px rgba(220,38,38,0.55)' }}
            >
                <span className="flex-1 min-w-0 p-3 sm:p-3.5 flex flex-col justify-center gap-1 sm:gap-1.5">
                    <span className="text-[17px] sm:text-[20px] font-black leading-tight">Quer vender um produto?</span>
                    <span className="flex flex-col gap-0.5 text-[11px] sm:text-[12px] font-bold leading-snug">
                        <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" />Sem taxa abusiva</span>
                        <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" />Apenas R$ 0,50 no plano pós-pago</span>
                    </span>
                    <span className="self-start mt-1 h-7 px-3 rounded-full flex items-center text-[11px] font-black" style={{ background: '#fff', color: '#dc2626' }}>Quero vender</span>
                </span>
                <span className="relative flex-shrink-0 w-[42%]">
                    {/* a moeda e os dedos passam da borda de baixo e da direita: o próprio card recorta a imagem */}
                    <img src="/servicos/moeda-frente.png" alt="Moeda de 50 centavos sendo segurada" loading="lazy" className="absolute right-0 bottom-0 h-[118%] w-auto max-w-none brightness-150 contrast-105" />
                </span>
            </button>
        </div>
    )
}
