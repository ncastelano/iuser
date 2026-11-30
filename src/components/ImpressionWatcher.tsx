// src/components/ImpressionWatcher.tsx
//
// Conta IMPRESSÕES de qualquer cartão marcado com o atributo data-imp="<id do item>" (o item é uma loja, produto,
// serviço, pessoa, imóvel, flash, pedido de serviço...). Vale para elementos que aparecem em listas feitas com map,
// sem precisar de um hook em cada cartão. Um cartão conta quando fica pelo menos meio visível por 1 s.
// Monta uma vez no app (providers) e acompanha as mudanças do DOM (listas que carregam depois).
'use client'

import { useEffect } from 'react'
import { recordViews } from '@/lib/recordView'

const VISIBLE_MS = 1000
const SEL = '[data-imp]'

export default function ImpressionWatcher() {
    useEffect(() => {
        if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return
        const timers = new Map<Element, ReturnType<typeof setTimeout>>()
        const counted = new Set<string>()
        const batch = new Set<string>()
        let flushTimer: ReturnType<typeof setTimeout> | null = null

        const flush = () => {
            flushTimer = null
            const ids = Array.from(batch)
            batch.clear()
            if (ids.length) void recordViews('impression', ids)
        }

        const io = new IntersectionObserver((entries) => {
            for (const e of entries) {
                const el = e.target
                const id = (el as HTMLElement).dataset.imp
                if (!id) continue
                if (e.isIntersecting && e.intersectionRatio >= 0.5) {
                    if (!timers.has(el) && !counted.has(id)) {
                        timers.set(el, setTimeout(() => {
                            timers.delete(el)
                            counted.add(id)
                            batch.add(id)
                            if (!flushTimer) flushTimer = setTimeout(flush, 400)
                            io.unobserve(el)
                        }, VISIBLE_MS))
                    }
                } else if (timers.has(el)) {
                    clearTimeout(timers.get(el)!)
                    timers.delete(el)
                }
            }
        }, { threshold: [0, 0.5] })

        const watch = (root: ParentNode) => {
            root.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
                if (!counted.has(el.dataset.imp || '')) io.observe(el)
            })
        }
        watch(document)

        // listas que carregam depois (ou mudam de tamanho) entram sozinhas
        const mo = new MutationObserver((muts) => {
            for (const m of muts) m.addedNodes.forEach((n) => {
                if (n instanceof HTMLElement) {
                    if (n.matches(SEL)) io.observe(n)
                    watch(n)
                }
            })
        })
        mo.observe(document.body, { childList: true, subtree: true })

        return () => {
            mo.disconnect()
            io.disconnect()
            timers.forEach((t) => clearTimeout(t))
            if (flushTimer) clearTimeout(flushTimer)
        }
    }, [])
    return null
}
