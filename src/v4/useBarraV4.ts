'use client'
// Altura real da barra de baixo da v4 (a NavbarV4, com a faixa de avisos, do carrinho e da música).
// A página reserva exatamente esse espaço embaixo, para o último conteúdo nunca ficar atrás da barra.
// A altura muda sozinha: ResizeObserver na barra. Também grava --v4-barra-h no <html> (telas de mapa cheio usam).
import { useEffect, useState } from 'react'

export function useBarraV4(depende: unknown = null): number {
    const [h, setH] = useState(88)
    useEffect(() => {
        const barra = document.querySelector<HTMLElement>('[data-v4-barra]')
        if (!barra) return
        const medir = () => {
            const altura = Math.ceil(barra.getBoundingClientRect().height)
            setH(altura)
            document.documentElement.style.setProperty('--v4-barra-h', `${altura}px`)
        }
        medir()
        const ro = new ResizeObserver(medir)
        ro.observe(barra)
        return () => ro.disconnect()
    }, [depende])
    return h
}
