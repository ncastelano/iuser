'use client'
// O ícone da corrida na barra: bolinha lima com borda preta, carro no meio, anel de progresso por etapa e o ponto pulsando.
// É o mesmo desenho que voa entre o card e a barra (VooCorridaV4), por isso fica num componente só.
import { Car } from 'lucide-react'
import { PontoVivoV4 } from './PontoVivoV4'

const RAIO = 17
const CIRC = 2 * Math.PI * RAIO

export function IconeCorridaV4({ progresso, cor = '#bef264' }: { progresso: number; cor?: string }) {
    return (
        <span className="relative w-10 h-10 flex items-center justify-center" style={{ borderRadius: '50%' }}>
            <svg width="40" height="40" viewBox="0 0 40 40" className="absolute inset-0" style={{ transform: 'rotate(-90deg)' }} aria-hidden>
                <circle cx="20" cy="20" r="19" fill={cor} stroke="#000000" strokeWidth="2" />
                <circle cx="20" cy="20" r={RAIO} fill="none" stroke="rgba(0,0,0,0.18)" strokeWidth="2.5" />
                <circle cx="20" cy="20" r={RAIO} fill="none" stroke="#000000" strokeWidth="2.5" strokeLinecap="round"
                    strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - progresso)} style={{ transition: 'stroke-dashoffset 0.6s ease' }} />
            </svg>
            <span className="relative"><Car size={15} color="#000000" /></span>
            <span className="absolute -top-0.5 -right-0.5"><PontoVivoV4 cor={cor} tamanho={7} /></span>
        </span>
    )
}
