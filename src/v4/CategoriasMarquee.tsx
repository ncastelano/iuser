'use client'
// Categorias coloridas em uma fileira horizontal que anda sozinha. Para quando a pessoa toca ou rola, e volta depois de um instante.
import { useEffect, useRef } from 'react'

export type CategoriaCor = { slug: string; nome: string; color: string }

export default function CategoriasMarquee({ itens, onPick }: { itens: CategoriaCor[]; onPick: (slug: string) => void }) {
    const ref = useRef<HTMLDivElement>(null)
    const pausado = useRef(false)
    const retomada = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        const el = ref.current
        if (!el || itens.length === 0) return
        let pos = el.scrollLeft
        let raf = 0
        const passo = () => {
            if (!pausado.current) {
                pos += 0.45
                const meio = el.scrollWidth / 2
                if (meio > 0 && pos >= meio) pos -= meio
                el.scrollLeft = pos
            }
            raf = requestAnimationFrame(passo)
        }
        raf = requestAnimationFrame(passo)
        return () => cancelAnimationFrame(raf)
    }, [itens.length])

    const pausar = () => {
        pausado.current = true
        if (retomada.current) clearTimeout(retomada.current)
    }
    const retomar = () => {
        if (retomada.current) clearTimeout(retomada.current)
        retomada.current = setTimeout(() => {
            if (ref.current) ref.current.dataset.pos = String(ref.current.scrollLeft)
            pausado.current = false
        }, 2500)
    }

    const lista = [...itens, ...itens]
    return (
        <div
            ref={ref}
            onPointerDown={pausar}
            onPointerUp={retomar}
            onPointerLeave={retomar}
            onTouchStart={pausar}
            onTouchEnd={retomar}
            onWheel={pausar}
            className="-mx-4 px-4 flex gap-2.5 overflow-x-auto scrollbar-hide pb-2"
        >
            {lista.map((c, k) => (
                <button key={`${c.slug}-${k}`} onClick={() => onPick(c.slug)} className="flex-shrink-0 rounded-full px-4 py-2.5 text-[13px] font-bold whitespace-nowrap text-white transition active:scale-95" style={{ background: c.color }}>
                    {c.nome}
                </button>
            ))}
        </div>
    )
}
