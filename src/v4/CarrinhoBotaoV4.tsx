'use client'
// Botão do carrinho da v4 (ao lado da busca da home e do cartão Pessoa do menu de modos).
// Leva para o mesmo lugar do item "Itens" da barra de baixo (/homepage/itens) e mostra quantos itens há na sacola.
import { ShoppingCart } from 'lucide-react'
import { useRouter } from '@/v4/useRouterV4'
import { useCartStore } from '@/store/useCartStore'
import { iniciarProgresso } from './progressoV4'

export default function CarrinhoBotaoV4({ cor, fundo, borda, tamanho = 48 }: { cor: string; fundo: string; borda: string; tamanho?: number }) {
    const router = useRouter()
    const quantidade = useCartStore((s) => Object.values(s.itemsByStore).flat().reduce((n, i) => n + i.quantity, 0))
    return (
        <button
            type="button"
            onClick={() => { iniciarProgresso(); router.push('/homepage/carrinho') }}
            aria-label={quantidade > 0 ? `Carrinho, ${quantidade} ${quantidade === 1 ? 'item' : 'itens'}` : 'Carrinho'}
            className="relative flex-shrink-0 flex items-center justify-center rounded-full transition active:scale-95"
            style={{ width: tamanho, height: tamanho, background: fundo, border: `1px solid ${borda}`, color: cor }}
        >
            <ShoppingCart size={20} strokeWidth={2} />
            {quantidade > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full text-[11px] font-black flex items-center justify-center" style={{ background: '#f97316', color: '#ffffff' }}>
                    {quantidade > 99 ? '99+' : quantidade}
                </span>
            )}
        </button>
    )
}
