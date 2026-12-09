'use client'
// components/credit/TituloComExclamacao.tsx — padrão dos cartões de missão: o TÍTULO aparece sempre e a descrição
// abre no "!" (sem descrição visível no cartão). Usado nos planos, nas missões diárias e na lista de Comissões.
import { useState, type ReactNode } from 'react'

const PURPLE = '#7c3aed'

export default function TituloComExclamacao({ titulo, descricao, colors, grande }: {
    titulo: string
    descricao?: ReactNode
    colors: { textPrimary: string; textSecondary: string }
    grande?: boolean
}) {
    const [aberto, setAberto] = useState(false)
    return (
        <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-start gap-1.5">
                <span className={`${grande ? 'text-[14px]' : 'text-[12.5px]'} font-black leading-tight`} style={{ color: colors.textPrimary }}>{titulo}</span>
                {descricao && (
                    <button
                        type="button"
                        onClick={() => setAberto((v) => !v)}
                        aria-expanded={aberto}
                        aria-label={`Sobre: ${titulo}`}
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black flex-shrink-0"
                        style={{ background: aberto ? PURPLE : `${PURPLE}1f`, color: aberto ? '#fff' : PURPLE }}
                    >!</button>
                )}
            </div>
            {aberto && descricao && (
                <div className="text-[11px] leading-snug" style={{ color: colors.textSecondary }}>{descricao}</div>
            )}
        </div>
    )
}
