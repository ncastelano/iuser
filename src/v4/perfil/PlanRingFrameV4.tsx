'use client'
// Moldura de borda do avatar na v4: a borda que a pessoa escolheu gira em volta da foto (sem nada da v3).
import type { ReactNode } from 'react'
import { borderGradient } from '@/lib/planRing'

type PropsMoldura = { children?: ReactNode; width?: number; radius?: string; className?: string; colors?: string[]; onClick?: (e: React.MouseEvent) => void }

export default function PlanRingFrameV4({ children, width = 2, radius = 'full', className = '', colors, onClick }: PropsMoldura) {
    const round = radius === 'full'
    const r = round ? '9999px' : radius
    const list = colors && colors.length >= 2 ? colors : ['#4ade80', '#86efac', '#fde047', '#38bdf8', '#3b82f6', '#22c55e']
    const stops = [...list, list[0]].map((c, i) => `${c} ${Math.round((i / list.length) * 360)}deg`).join(', ')
    return (
        <span
            className={`relative inline-flex flex-shrink-0 ${onClick ? 'cursor-pointer' : ''} ${className}`}
            style={{ borderRadius: r, width: 'fit-content', height: 'fit-content' }}
            onClick={onClick}
        >
            <span
                aria-hidden
                className={`${round ? 'plan-ring-spin' : 'plan-ring-inset'} pointer-events-none absolute`}
                style={{
                    inset: -(width + 1),
                    borderRadius: round ? r : `calc(${r} + ${width + 1}px)`,
                    padding: width,
                    background: round ? borderGradient(list) : `conic-gradient(from var(--plan-ring-angle), ${stops})`,
                    WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
                    WebkitMaskComposite: 'xor',
                    mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
                    maskComposite: 'exclude',
                }}
            />
            {children}
            <style>{`
                @property --plan-ring-angle { syntax: '<angle>'; initial-value: 0deg; inherits: false; }
                @keyframes planRingSpin { to { transform: rotate(360deg); } }
                @keyframes planRingInset { to { --plan-ring-angle: 360deg; } }
                .plan-ring-spin { animation: planRingSpin 2.4s linear infinite; }
                .plan-ring-inset { animation: planRingInset 2.4s linear infinite; }
                @media (prefers-reduced-motion: reduce) { .plan-ring-spin, .plan-ring-inset { animation: none; } }
            `}</style>
        </span>
    )
}

/** Borda por DENTRO de um card/foto que ocupa o quadrado todo (o pai precisa ser `relative` e `overflow-hidden`).
 *  Gira trocando o ângulo do gradiente (e não rotacionando o quadrado, que sairia do card). */
