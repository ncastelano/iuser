'use client'
// "Avisos do celular" da loja na v4 (painel → Avisos do celular, /homepage/painel-loja/<loja>/configurar?secao=notificacoes): o dono liga
// ou desliga visita, produto visto e item na sacola. Pedido novo sempre avisa, sem interruptor. Mesmas RPCs da v3 (só o dono lê e altera).
import { useEffect, useState } from 'react'
import { Eye, Package, ShoppingBag } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { Esqueleto } from '@/v4/Esqueleto'

type Chave = 'visit_push' | 'product_view_push' | 'cart_push'
type Ajustes = Record<Chave, boolean>

const LINHAS: { k: Chave; icone: React.ReactNode; cor: string; t: string; sub: string }[] = [
    { k: 'visit_push', icone: <Eye size={18} />, cor: '#2563eb', t: 'Visitas na loja', sub: 'Quando alguém abre a sua loja' },
    { k: 'product_view_push', icone: <Package size={18} />, cor: '#7c3aed', t: 'Produtos vistos', sub: 'Quando alguém abre um produto' },
    { k: 'cart_push', icone: <ShoppingBag size={18} />, cor: '#16a34a', t: 'Itens na sacola', sub: 'Quando alguém coloca um item na sacola' },
]

export default function NotificacoesLojaV4({ storeId, cor }: { storeId: string; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const [ajustes, setAjustes] = useState<Ajustes | null>(null)
    const [salvando, setSalvando] = useState(false)

    useEffect(() => {
        let vivo = true
        supabase.rpc('get_store_notification_settings', { p_store: storeId }).then(({ data, error }) => {
            if (!vivo) return
            if (error) { setAjustes({ visit_push: true, product_view_push: true, cart_push: true }); return }
            const linha = Array.isArray(data) ? data[0] : data
            setAjustes({ visit_push: linha?.visit_push !== false, product_view_push: linha?.product_view_push !== false, cart_push: linha?.cart_push !== false })
        })
        return () => { vivo = false }
    }, [storeId])

    const alternar = async (k: Chave) => {
        if (!ajustes || salvando) return
        const proximo = { ...ajustes, [k]: !ajustes[k] }
        setAjustes(proximo)
        setSalvando(true)
        const { error } = await supabase.rpc('set_store_notification_settings', {
            p_store: storeId, p_visit: proximo.visit_push, p_product_view: proximo.product_view_push, p_cart: proximo.cart_push,
        })
        setSalvando(false)
        if (error) { setAjustes(ajustes); toast.error('Não deu para salvar agora', { description: error.message }) }
    }

    if (!ajustes) return <Esqueleto className="h-[200px] w-full rounded-3xl" />

    return (
        <div className="flex flex-col gap-3 mt-2">
            <p className="text-[16px] font-black px-1 pr-14">Avisos do celular</p>
            <section className="rounded-3xl overflow-hidden" style={{ background: cor.cinza }}>
                {LINHAS.map((l, i) => (
                    <div key={l.k} className="flex items-center gap-3 px-4 py-3" style={{ borderTop: i ? `1px solid ${cor.borda}` : undefined }}>
                        <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${l.cor}26`, color: l.cor }}>{l.icone}</span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[13.5px] font-black leading-tight">{l.t}</span>
                            <span className="block text-[11.5px] font-semibold leading-tight mt-0.5" style={{ color: cor.sub }}>{l.sub}</span>
                        </span>
                        <button type="button" role="switch" aria-checked={ajustes[l.k]} aria-label={l.t} onClick={() => alternar(l.k)}
                            className="relative inline-flex flex-shrink-0 rounded-full transition-colors duration-200" style={{ width: 44, height: 24, background: ajustes[l.k] ? '#f97316' : cor.borda }}>
                            <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${ajustes[l.k] ? 'translate-x-5' : 'translate-x-0'}`} />
                        </button>
                    </div>
                ))}
            </section>
            <p className="text-[11.5px] font-semibold px-1" style={{ color: cor.sub }}>Pedido novo sempre avisa. Visitas, produtos e sacola chegam no máximo um aviso a cada 10 minutos.</p>
        </div>
    )
}
