'use client'
// Carrinho da v4 (aba Carrinho de /homepage/itens), remodelado a partir da sacola da v3 (CarrinhoScreen).
// Mostra a sacola por loja (foto, nome, preço, quantidade, remover, subtotal e total) usando a mesma loja de sacola (useCartStore).
// Finalizar a compra é POR LOJA: cada loja tem o seu botão e abre o checkout da v4 (CheckoutV4) só com os itens dela.
import Link from 'next/link'
import CheckoutV4 from '../CheckoutV4'
import { useEffect, useMemo, useState } from 'react'
import { Minus, Plus, ShoppingCart, Store as StoreIcon, Trash2, ChevronRight } from 'lucide-react'
import { useCartStore, cartItemUnitPrice, cartItemLineTotal } from '@/store/useCartStore'
import { useTheme } from '@/app/contexts/theme'
import { Esqueleto } from '../Esqueleto'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function CarrinhoV4() {
    const tema = useTheme((s) => s.current)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { itemsByStore, storeDetails, updateQuantity, removeItem, clearStoreCart } = useCartStore()
    // a sacola vem do armazenamento do aparelho: só mostra depois de montar (evita diferença entre servidor e navegador)
    const [pronto, setPronto] = useState(false)
    useEffect(() => { setPronto(true) }, [])

    const lojas = useMemo(() => Object.keys(itemsByStore).filter((slug) => (itemsByStore[slug] || []).length > 0), [itemsByStore])
    const total = useMemo(() => lojas.reduce((acc, slug) => acc + (itemsByStore[slug] || []).reduce((t, it) => t + cartItemLineTotal(it), 0), 0), [lojas, itemsByStore])
    const quantidade = useMemo(() => lojas.reduce((acc, slug) => acc + (itemsByStore[slug] || []).reduce((t, it) => t + it.quantity, 0), 0), [lojas, itemsByStore])
    // loja cujo checkout está aberto (a folha de finalizar mostra só os itens dela)
    const [checkoutLoja, setCheckoutLoja] = useState<string | null>(null)

    if (!pronto) {
        return <div className="flex flex-col gap-3 mt-4"><Esqueleto className="h-[72px] w-full rounded-3xl" /><Esqueleto className="h-[120px] w-full rounded-3xl" /></div>
    }

    if (lojas.length === 0) {
        return (
            <div className="mt-6 rounded-3xl p-8 text-center flex flex-col items-center gap-3" style={{ background: cor.cinza }}>
                <span className="w-14 h-14 rounded-full flex items-center justify-center text-white" style={{ background: GRADIENT }}><ShoppingCart size={24} /></span>
                <p className="text-[15px] font-black">Sua sacola está vazia</p>
                <p className="text-[12.5px]" style={{ color: cor.sub }}>Quando você adicionar produtos, eles aparecem aqui, separados por loja.</p>
                <Link href="/comprar" className="mt-1 h-11 px-6 rounded-full text-[13.5px] font-black flex items-center justify-center text-white" style={{ background: GRADIENT }}>Ver lojas e produtos</Link>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-3">
            {/* resumo */}
            <div className="rounded-3xl p-4 flex items-center justify-between gap-3" style={{ background: cor.cinza }}>
                <div>
                    <p className="text-[12px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{lojas.length} {lojas.length === 1 ? 'loja' : 'lojas'} · {quantidade} {quantidade === 1 ? 'item' : 'itens'}</p>
                    <p className="text-[24px] font-black leading-none mt-1">{brl(total)}</p>
                </div>
            </div>

            {lojas.map((slug) => {
                const itens = itemsByStore[slug] || []
                const loja = storeDetails[slug]
                const subtotal = itens.reduce((t, it) => t + cartItemLineTotal(it), 0)
                return (
                    <section key={slug} className="rounded-3xl p-3.5 flex flex-col gap-3" style={{ background: cor.cinza }}>
                        <div className="flex items-center gap-3">
                            <span className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                                {loja?.logo_url ? <img src={loja.logo_url} alt="" className="w-full h-full object-cover" /> : <StoreIcon size={18} style={{ color: LARANJA }} />}
                            </span>
                            <Link href={`/${slug}`} className="min-w-0 flex-1 flex items-center gap-1">
                                <span className="text-[15px] font-black truncate">{loja?.name || slug}</span>
                                <ChevronRight size={15} style={{ color: cor.sub }} />
                            </Link>
                            <button onClick={() => clearStoreCart(slug)} aria-label={`Esvaziar a sacola de ${loja?.name || slug}`} className="text-[11.5px] font-black px-2.5 h-8 rounded-full" style={{ color: cor.sub, background: cor.borda }}>Esvaziar</button>
                        </div>

                        {itens.map((it, i) => {
                            const unit = cartItemUnitPrice(it)
                            return (
                                <div key={`${it.product.id}-${i}`} className="flex items-center gap-3">
                                    <span className="w-14 h-14 rounded-2xl overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                                        {it.product.image_url ? <img src={it.product.image_url} alt="" className="w-full h-full object-cover" /> : <ShoppingCart size={18} style={{ color: cor.sub }} />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[13.5px] font-black leading-tight truncate">{it.product.name}</span>
                                        {it.comment && <span className="block text-[11px] truncate" style={{ color: cor.sub }}>Obs.: {it.comment}</span>}
                                        {it.addons && it.addons.length > 0 && <span className="block text-[11px] truncate" style={{ color: cor.sub }}>+ {it.addons.map((a) => a.name).join(', ')}</span>}
                                        <span className="block text-[12px] font-black mt-0.5" style={{ color: LARANJA }}>{brl(unit)}</span>
                                    </span>
                                    <span className="flex items-center gap-1 rounded-full px-1 h-9 flex-shrink-0" style={{ background: cor.borda }}>
                                        <button aria-label="Diminuir" onClick={() => it.quantity <= 1 ? removeItem(slug, it.product.id, it.comment, it.addons) : updateQuantity(slug, it.product.id, -1, it.comment, it.addons)} className="w-7 h-7 rounded-full flex items-center justify-center">
                                            {it.quantity <= 1 ? <Trash2 size={14} /> : <Minus size={14} />}
                                        </button>
                                        <span className="w-5 text-center text-[13px] font-black tabular-nums">{it.quantity}</span>
                                        <button aria-label="Aumentar" onClick={() => updateQuantity(slug, it.product.id, 1, it.comment, it.addons)} className="w-7 h-7 rounded-full flex items-center justify-center" style={{ color: LARANJA }}><Plus size={14} /></button>
                                    </span>
                                </div>
                            )
                        })}

                        <div className="flex items-center justify-between pt-2" style={{ borderTop: `1px solid ${cor.borda}` }}>
                            <span className="text-[12.5px] font-semibold" style={{ color: cor.sub }}>Subtotal da loja</span>
                            <span className="text-[15px] font-black">{brl(subtotal)}</span>
                        </div>

                        <button onClick={() => setCheckoutLoja(slug)} className="h-12 rounded-full text-[14px] font-black text-white transition active:scale-[0.98]" style={{ background: GRADIENT }}>
                            Finalizar compra da loja
                        </button>
                    </section>
                )
            })}

            <p className="text-[11.5px] text-center px-2" style={{ color: cor.sub }}>Entrega, endereço e pagamento são escolhidos na hora de finalizar.</p>

            {checkoutLoja && (lojas.includes(checkoutLoja)) && (
                <CheckoutV4
                    slug={checkoutLoja}
                    itens={itemsByStore[checkoutLoja] || []}
                    nomeLoja={storeDetails[checkoutLoja]?.name || checkoutLoja}
                    onClose={() => setCheckoutLoja(null)}
                    onDone={() => setCheckoutLoja(null)}
                />
            )}
        </div>
    )
}
