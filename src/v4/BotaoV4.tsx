'use client'
// Botão padrão da v4 (o mesmo gradiente laranja → vermelho dos atalhos da home): usado em banners e nos botões do iUser.
// `como="span"` desenha só o visual (para ficar dentro de um banner que já é o botão, sem botão aninhado).
import type { ReactNode } from 'react'

export const GRADIENTE_V4 = 'linear-gradient(90deg,#f97316,#dc2626)'

const ESTILO = { background: GRADIENTE_V4, color: '#ffffff', boxShadow: '0 6px 16px -8px #dc2626' }

export default function BotaoV4({ children, onClick, className = '', como = 'button' }: { children: ReactNode; onClick?: () => void; className?: string; como?: 'button' | 'span' }) {
    const classe = `inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full text-[12px] font-black transition active:scale-[0.97] ${className}`
    if (como === 'span') return <span className={classe} style={ESTILO}>{children}</span>
    return <button onClick={onClick} className={classe} style={ESTILO}>{children}</button>
}
