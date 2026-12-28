'use client'
// O ícone da corrida na barra: bolinha lima com borda preta, carro no meio, anel de progresso por etapa e o ponto pulsando.
// É o mesmo desenho que voa entre o card e a barra (VooCorridaV4), por isso fica num componente só.
import { Car } from 'lucide-react'
import { textoSobre } from './pedidosVivosV4'

const RAIO = 17
const CIRC = 2 * Math.PI * RAIO

export function IconeCorridaV4({ progresso, cor = '#bef264' }: { progresso: number; cor?: string }) {
    // a cor do ícone segue a do texto do card (preto ou branco, o que lê melhor sobre a cor do status)
    const tinta = textoSobre(cor)
    const trilha = tinta === '#ffffff' ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.18)'
    return (
        <span className="relative w-10 h-10 flex items-center justify-center" style={{ borderRadius: '50%' }}>
            <svg width="40" height="40" viewBox="0 0 40 40" className="absolute inset-0" style={{ transform: 'rotate(-90deg)' }} aria-hidden>
                <circle cx="20" cy="20" r="19" fill={cor} stroke={tinta} strokeWidth="2" />
                <circle cx="20" cy="20" r={RAIO} fill="none" stroke={trilha} strokeWidth="2.5" />
                <circle cx="20" cy="20" r={RAIO} fill="none" stroke={tinta} strokeWidth="2.5" strokeLinecap="round"
                    strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - progresso)} style={{ transition: 'stroke-dashoffset 0.6s ease' }} />
            </svg>
            <span className="relative"><Car size={15} color={tinta} /></span>
        </span>
    )
}
