'use client'
// Banner "Quer ser motorista?" do Painel do Canal (v4), o mesmo desenho do banner da home. Quem já começou o cadastro vê
// "Continue seu cadastro". Tocar leva ao cadastro do veículo (a mesma tela de sempre).
import { Car, Check } from 'lucide-react'

export default function BannerMotoristaV4({ incompleto, faltam, onClick }: { incompleto: boolean; faltam: number; onClick: () => void }) {
    return (
        <button onClick={onClick} className="relative w-full min-h-[150px] max-h-[190px] rounded-2xl overflow-hidden flex items-stretch text-left transition active:scale-[0.99]" style={{ background: 'linear-gradient(135deg,#0f172a,#1e3a8a)', color: '#ffffff' }}>
            <span className="flex-1 min-w-0 p-3.5 flex flex-col justify-center gap-1.5">
                <span className="text-[19px] font-black leading-tight">{incompleto ? 'Continue seu cadastro' : 'Quer ser motorista?'}</span>
                <span className="flex flex-col gap-0.5 text-[11.5px] font-bold leading-snug">
                    {incompleto
                        ? <span>Falta {faltam} {faltam === 1 ? 'item' : 'itens'} para você começar a receber corridas.</span>
                        : <>
                            <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" style={{ color: '#4ade80' }} />Taxa 0% no pré-pago</span>
                            <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" style={{ color: '#4ade80' }} />Taxa de R$ 0,50 no pós-pago</span>
                            <span className="flex items-center gap-1.5"><Check size={13} strokeWidth={3} className="flex-shrink-0" style={{ color: '#4ade80' }} />Você determina o valor da corrida</span>
                        </>}
                </span>
                <span className="mt-1 self-start inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-[12px] font-black" style={{ background: '#f97316', color: '#ffffff' }}>
                    <Car size={14} /> {incompleto ? 'Continuar' : 'Quero ser motorista'}
                </span>
            </span>
            <span className="flex flex-shrink-0" style={{ width: '38%' }}>
                <img src="/motoristas/carro.jpg" alt="Motorista no carro" className="h-full flex-1 min-w-0 object-cover object-[50%_18%]" />
            </span>
        </button>
    )
}
