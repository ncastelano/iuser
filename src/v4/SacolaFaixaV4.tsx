'use client'
// Sacola na faixa de cima da barra (v4), como a v3: "N itens · R$ X ›". Some na própria página do carrinho e quando a sacola está vazia.
import { ChevronRight, ShoppingCart } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { useCartStore, cartItemLineTotal } from '@/store/useCartStore'
import { useRouter } from './useRouterV4'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function SacolaFaixaV4({ claro }: { claro?: boolean }) {
    const router = useRouter()
    const caminho = usePathname() || ''
    const itemsByStore = useCartStore((s) => s.itemsByStore)
    // a sacola vem do armazenamento do aparelho: só mostra depois de montar (evita diferença entre servidor e navegador)
    const [pronto, setPronto] = useState(false)
    useEffect(() => { setPronto(true) }, [])

    const { quantidade, total } = useMemo(() => {
        let q = 0
        let t = 0
        for (const itens of Object.values(itemsByStore)) for (const it of itens || []) { q += it.quantity; t += cartItemLineTotal(it) }
        return { quantidade: q, total: t }
    }, [itemsByStore])

    // na própria sacola não repete (a página já mostra tudo)
    if (!pronto || quantidade === 0 || caminho.startsWith('/homepage/itens') || caminho.startsWith('/homepage/pedir-motorista')) return null

    // faixa laranja→vermelho com ícone e texto brancos: a sacola se distingue da barra pela cor (igual em claro e escuro)
    const cor = { texto: '#ffffff', sub: 'rgba(255,255,255,0.85)' }

    return (
        <button
            type="button"
            onClick={() => router.push('/homepage/itens?aba=carrinho')}
            aria-label={`Ver sacola, ${quantidade} ${quantidade === 1 ? 'item' : 'itens'}, ${brl(total)}`}
            className="flex items-center gap-2 w-full h-11 px-3 text-left"
            style={{ background: 'linear-gradient(90deg, #f97316, #dc2626)', color: cor.texto }}
        >
            <ShoppingCart size={15} className="flex-shrink-0" style={{ color: '#ffffff' }} />
            <span className="text-[12.5px] font-black truncate">{quantidade} {quantidade === 1 ? 'item' : 'itens'} · {brl(total)}</span>
            <ChevronRight size={14} className="ml-auto flex-shrink-0" style={{ color: '#ffffff' }} />
        </button>
    )
}
