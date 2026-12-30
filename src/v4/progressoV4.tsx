'use client'
// Barra de progresso no topo da tela enquanto uma página da v4 abre (carrinho, avisos...).
// Quem navega chama `iniciarProgresso()`; a página de destino chama `concluirProgresso()` ao montar (pelo FrameV4).
// Tem um limite de segurança: se a página não confirmar em 15 s, a barra some sozinha.
import { useSyncExternalStore } from 'react'

let ativo = false
let timer: ReturnType<typeof setTimeout> | null = null
const ouvintes = new Set<() => void>()

function avisar() { ouvintes.forEach((f) => f()) }

export function iniciarProgresso() {
    ativo = true
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { ativo = false; avisar() }, 15000)
    avisar()
}

export function concluirProgresso() {
    if (!ativo) return
    ativo = false
    if (timer) { clearTimeout(timer); timer = null }
    avisar()
}

function assinar(f: () => void) { ouvintes.add(f); return () => { ouvintes.delete(f) } }

/** Faixa fina no topo, com uma luz que corre da esquerda para a direita. */
export default function BarraProgressoV4() {
    const on = useSyncExternalStore(assinar, () => ativo, () => false)
    if (!on) return null
    return (
        <div aria-hidden className="fixed top-0 left-0 right-0 z-[90] h-[3px] overflow-hidden pointer-events-none" style={{ background: 'rgba(249,115,22,0.18)' }}>
            <div className="h-full w-1/3" style={{ background: '#f97316', animation: 'v4ProgressoCorre 0.9s ease-in-out infinite' }} />
            <style>{`@keyframes v4ProgressoCorre { from { transform: translateX(-100%); } to { transform: translateX(300%); } }`}</style>
        </div>
    )
}
