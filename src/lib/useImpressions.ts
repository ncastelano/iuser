// src/lib/useImpressions.ts
//
// Conta IMPRESSÕES de cartões de lista/vitrine (tipo 'impression'): um cartão conta quando fica pelo menos meio visível
// por 1 s. Use: const ref = useImpressions<HTMLAnchorElement>(id) e ponha ref no elemento do cartão.
// Os ids que aparecem juntos vão numa só chamada (record_views). Respeita quem não quer animação/dados? Não afeta a tela.
'use client'

import { useEffect, useRef, type MutableRefObject } from 'react'
import { recordViews } from './recordView'

const pending = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null

function flush() {
    timer = null
    const ids = Array.from(pending)
    pending.clear()
    if (ids.length) void recordViews('impression', ids)
}

function queue(id: string) {
    pending.add(id)
    if (!timer) timer = setTimeout(flush, 400)
}

export function useImpressions<T extends HTMLElement>(id: string | null | undefined) {
    // ref gravável: o cartão pode dividir a mesma ref com outro observador (ex.: a prévia do digital)
    const ref = useRef<T | null>(null) as MutableRefObject<T | null>
    useEffect(() => {
        const el = ref.current
        if (!el || !id || typeof IntersectionObserver === 'undefined') return
        let visibleTimer: ReturnType<typeof setTimeout> | null = null
        const io = new IntersectionObserver((entries) => {
            for (const e of entries) {
                if (e.isIntersecting && e.intersectionRatio >= 0.5) {
                    if (!visibleTimer) visibleTimer = setTimeout(() => { queue(id); io.disconnect() }, 1000)
                } else if (visibleTimer) {
                    clearTimeout(visibleTimer); visibleTimer = null
                }
            }
        }, { threshold: [0, 0.5] })
        io.observe(el)
        return () => { if (visibleTimer) clearTimeout(visibleTimer); io.disconnect() }
    }, [id])
    return ref
}
