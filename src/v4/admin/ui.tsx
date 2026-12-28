'use client'
// Blocos de apresentação do Administrador da v4: cartão, título de bloco, botão e estado vazio.
import type { ReactNode } from 'react'
import { useCorAdmin, GRADIENTE } from './paletaAdmin'

export function Cartao({ children, className = '' }: { children: ReactNode; className?: string }) {
    const cor = useCorAdmin()
    return <div className={`rounded-3xl p-4 flex flex-col gap-3 ${className}`} style={{ background: cor.cinza }}>{children}</div>
}

export function Titulo({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
    const cor = useCorAdmin()
    return (
        <div>
            <p className="text-[14px] font-black leading-tight" style={{ color: cor.texto }}>{children}</p>
            {sub && <p className="text-[11.5px] mt-0.5" style={{ color: cor.sub }}>{sub}</p>}
        </div>
    )
}

export function Botao({ children, onClick, disabled, variante = 'primario', tipo = 'button' }: { children: ReactNode; onClick?: () => void; disabled?: boolean; variante?: 'primario' | 'suave' | 'perigo'; tipo?: 'button' | 'submit' }) {
    const cor = useCorAdmin()
    const estilo = variante === 'primario' ? { background: GRADIENTE, color: '#fff' }
        : variante === 'perigo' ? { background: cor.vermelho, color: '#fff' }
        : { background: cor.borda, color: cor.texto }
    return (
        <button type={tipo} onClick={onClick} disabled={disabled} className="px-4 py-2.5 rounded-full text-[12.5px] font-black disabled:opacity-50 transition active:scale-95" style={estilo}>{children}</button>
    )
}

export function Vazio({ texto }: { texto: string }) {
    const cor = useCorAdmin()
    return <p className="text-[12px] text-center py-6" style={{ color: cor.sub }}>{texto}</p>
}

export function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
    const cor = useCorAdmin()
    return (
        <label className="flex flex-col gap-1">
            <span className="text-[10.5px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{rotulo}</span>
            {children}
        </label>
    )
}

export function Entrada(props: React.InputHTMLAttributes<HTMLInputElement>) {
    const cor = useCorAdmin()
    return <input {...props} className={`w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none ${props.className || ''}`} style={{ background: cor.borda, color: cor.texto, ...(props.style || {}) }} />
}

export function Chip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: ReactNode }) {
    const cor = useCorAdmin()
    return (
        <button onClick={onClick} aria-pressed={ativo} className="px-3 py-1.5 rounded-full text-[11.5px] font-black whitespace-nowrap" style={{ background: ativo ? GRADIENTE : cor.borda, color: ativo ? '#fff' : cor.texto }}>{children}</button>
    )
}
