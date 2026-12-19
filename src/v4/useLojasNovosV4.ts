'use client'
// Pedidos NOVOS das lojas da pessoa (produtos a aceitar e serviços pendentes), para a faixa da barra da v4.
// É a mesma conta da casca da v3 (ModeShell): pedidos pendentes por loja + agendamentos pendentes.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import type { StoreNewOrders } from '@/hooks/useShellLive'

export function useLojasNovosV4(userId: string | null | undefined, pathname: string | null): StoreNewOrders | null {
    const [lojas, setLojas] = useState<{ id: string; name: string; slug: string; products: number; services: number }[]>([])

    useEffect(() => {
        if (!userId) { setLojas([]); return }
        let cancelado = false
        const load = async () => {
            if (document.hidden) return
            const { data: st } = await supabase.from('stores').select('id, name, storeSlug').eq('owner_id', userId).eq('is_active', true)
            const lista = (st as any[] | null) ?? []
            if (lista.length === 0) { if (!cancelado) setLojas([]); return }
            const ids = lista.map((l) => l.id)
            const [{ data: pedidos }, { data: servicos }] = await Promise.all([
                supabase.from('orders').select('store_id').in('store_id', ids).eq('status', 'pending'),
                supabase.from('appointments').select('store_id').in('store_id', ids).eq('status', 'pending'),
            ])
            if (cancelado) return
            const contaP: Record<string, number> = {}, contaS: Record<string, number> = {}
            for (const r of (pedidos as any[] | null) ?? []) contaP[r.store_id] = (contaP[r.store_id] || 0) + 1
            for (const r of (servicos as any[] | null) ?? []) contaS[r.store_id] = (contaS[r.store_id] || 0) + 1
            setLojas(lista.map((l) => ({ id: l.id, name: l.name, slug: l.storeSlug, products: contaP[l.id] || 0, services: contaS[l.id] || 0 })))
        }
        load()
        const t = setInterval(load, 20_000)
        return () => { cancelado = true; clearInterval(t) }
    }, [userId])

    // a loja que está aberta no painel tem prioridade; senão, a primeira com algo a atender
    const daPagina = pathname ? lojas.find((l) => pathname.includes(`/painel-loja/${encodeURIComponent(l.slug)}`)) : undefined
    const escolhida = daPagina ?? lojas.find((l) => l.products + l.services > 0)
    if (!escolhida) return null
    return {
        products: escolhida.products,
        services: escolhida.services,
        name: escolhida.name,
        path: `/painel-loja/${encodeURIComponent(escolhida.slug)}`,
        prefer: !!daPagina,
    }
}

/** Status dos pedidos da loja que está aberta no painel (em preparo e prontos), para a faixa no modo loja. */
export function useLojaStatusV4(userId: string | null | undefined, pathname: string | null): { preparing: number; ready: number; path: string } | null {
    const [st, setSt] = useState<{ preparing: number; ready: number; path: string } | null>(null)
    useEffect(() => {
        if (!userId || !pathname) { setSt(null); return }
        let cancelado = false
        const load = async () => {
            if (document.hidden) return
            const { data: lojas } = await supabase.from('stores').select('id, storeSlug').eq('owner_id', userId).eq('is_active', true)
            const daPagina = ((lojas as any[] | null) ?? []).find((l) => pathname.includes(`/painel-loja/${encodeURIComponent(l.storeSlug)}`))
            if (!daPagina) { if (!cancelado) setSt(null); return }
            const { data: pedidos } = await supabase.from('orders').select('status').eq('store_id', daPagina.id).in('status', ['preparing', 'ready'])
            if (cancelado) return
            const rows = (pedidos as any[] | null) ?? []
            setSt({ preparing: rows.filter((r) => r.status === 'preparing').length, ready: rows.filter((r) => r.status === 'ready').length, path: `/painel-loja/${encodeURIComponent(daPagina.storeSlug)}` })
        }
        load()
        const t = setInterval(load, 20_000)
        return () => { cancelado = true; clearInterval(t) }
    }, [userId, pathname])
    return st
}
