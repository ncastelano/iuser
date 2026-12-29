'use client'
// Serviços da loja na v4 (painel da loja → Serviços, /homepage/painel-loja/<loja>/configurar?secao=servicos): a lista dos serviços
// (tipo 'service', venda), com o preço (ou "a combinar"), as vendas e o interruptor "no ar" (products.is_active). Criar e editar o serviço
// ainda abrem a tela de produto da v3 (o formulário completo não foi reescrito).
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Plus, Wrench } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
interface Servico { id: string; name: string; price: number | null; slug: string | null; is_active: boolean; sales: number }

export default function ServicosLojaV4({ storeSlug, cor }: { storeSlug: string; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const router = useRouter()
    const [storeId, setStoreId] = useState<string | null | undefined>(undefined)
    const [lista, setLista] = useState<Servico[] | null>(null)
    const [mudando, setMudando] = useState<string | null>(null)

    useEffect(() => {
        let vivo = true
        supabase.from('my_stores').select('id').eq('storeSlug', storeSlug).maybeSingle().then(({ data }) => { if (vivo) setStoreId((data as { id: string } | null)?.id ?? null) })
        return () => { vivo = false }
    }, [storeSlug])

    const carregar = async (id: string) => {
        const { data } = await supabase.from('products').select('id, name, price, slug, is_active')
            .eq('store_id', id).eq('listing_type', 'sale').eq('type', 'service').order('created_at', { ascending: false })
        const linhas = (data || []) as { id: string; name: string; price: number | null; slug: string | null; is_active: boolean }[]
        // vendas pelo pedido (uma consulta), como o catálogo da v3
        const ids = linhas.map((s) => s.id)
        const vendas = new Map<string, number>()
        if (ids.length) {
            const { data: itens } = await supabase.from('order_items').select('product_id, quantity, orders!inner(store_id, status)')
                .eq('orders.store_id', id).eq('orders.status', 'paid').in('product_id', ids)
            ;(itens || []).forEach((r: any) => vendas.set(r.product_id, (vendas.get(r.product_id) || 0) + (r.quantity || 1)))
        }
        setLista(linhas.map((s) => ({ ...s, sales: vendas.get(s.id) || 0 })))
    }

    useEffect(() => { if (storeId) void carregar(storeId) }, [storeId])

    const alternar = async (s: Servico) => {
        setMudando(s.id)
        const { data, error } = await supabase.from('products').update({ is_active: !s.is_active }).eq('id', s.id).select('id, is_active')
        setMudando(null)
        if (error || !data || data.length === 0) { toast.error('Não foi possível mudar. Confira se você tem acesso a este serviço.'); return }
        setLista((ls) => (ls || []).map((x) => (x.id === s.id ? { ...x, is_active: !s.is_active } : x)))
    }

    const campo = { background: cor.borda, color: cor.texto }
    const criarHref = `/${storeSlug}/criar-produto?type=service`

    if (storeId === undefined || lista === null) return <Esqueleto className="h-[160px] w-full rounded-3xl" />
    if (storeId === null) return <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Você não tem acesso a esta loja.</p></div>

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1 pr-14 mt-2">
                <p className="text-[16px] font-black">Serviços</p>
                <button type="button" onClick={() => router.push(criarHref)} className="h-9 px-3.5 rounded-full text-[12.5px] font-black text-white flex items-center gap-1" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                    <Plus size={14} /> Novo
                </button>
            </div>

            {lista.length === 0 && (
                <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <Wrench size={26} style={{ color: LARANJA }} className="mx-auto" />
                    <p className="text-[13.5px] font-black mt-2">Nenhum serviço cadastrado</p>
                    <p className="text-[12px] font-semibold mt-1" style={{ color: cor.sub }}>Cadastre o que a loja faz e atende. Quem quiser pode agendar.</p>
                </div>
            )}

            {lista.map((s) => (
                <article key={s.id} className="rounded-3xl p-3.5 flex items-center gap-3" style={{ background: cor.cinza, opacity: s.is_active ? 1 : 0.6 }}>
                    <button type="button" onClick={() => router.push(`/${storeSlug}/${s.slug || s.id}/editar`)} className="min-w-0 flex-1 text-left">
                        <span className="block text-[14px] font-black truncate">{s.name}</span>
                        <span className="block text-[12px] font-bold" style={{ color: cor.sub }}>
                            {s.price && s.price > 0 ? `R$ ${s.price.toFixed(2).replace('.', ',')}` : 'Valor a combinar'} · {s.sales} {s.sales === 1 ? 'venda' : 'vendas'}
                        </span>
                    </button>
                    <button type="button" role="switch" aria-checked={s.is_active} aria-label={s.is_active ? 'Tirar do ar' : 'Colocar no ar'} disabled={mudando === s.id} onClick={() => alternar(s)}
                        className="h-7 w-12 rounded-full relative flex-shrink-0 disabled:opacity-50" style={{ background: s.is_active ? '#16a34a' : cor.borda }}>
                        <span className="absolute top-0.5 w-6 h-6 rounded-full bg-white transition-all" style={{ left: s.is_active ? 22 : 2 }} />
                    </button>
                </article>
            ))}
            <p className="text-[11.5px] font-semibold px-1" style={{ color: cor.sub }}>Tocar no serviço abre a edição. Criar e editar ainda usam a tela de produto.</p>
        </div>
    )
}
