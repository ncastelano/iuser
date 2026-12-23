'use client'
// Faixa dos pedidos em andamento na v4 (a mesma regra da barra da v3): até dois pedidos com loja, etapa, ícone e barra de progresso;
// o resto vira "+N pedidos" com um selo por status. Tocar leva ao Histórico da v4 (caminhoV4 traduz o endereço).
import { Bike, ChefHat, ChevronRight, Hourglass, PackageCheck, Search, Store, Truck } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useMyActiveOrders } from '@/hooks/useMyActiveOrders'
import { orderStripItems, type OrderIcon, type StripOrder } from '@/modules/orders'
import { useRouter } from './useRouterV4'
import { caminhoV4 } from './avisosV4'

const ICONES: Record<OrderIcon, typeof Store> = { hourglass: Hourglass, chef: ChefHat, package: PackageCheck, search: Search, bike: Bike, store: Store, truck: Truck }

export default function PedidosFaixaV4({ claro }: { claro?: boolean }) {
    const router = useRouter()
    const { userId } = useProfile()
    const pedidos = useMyActiveOrders(userId)
    const itens = orderStripItems(pedidos, 2)
    if (itens.length === 0) return null

    const cor = claro
        ? { fundo: '#f4f5f7', texto: '#0b0d10', sub: '#71717a', borda: '#e4e4e7' }
        : { fundo: '#161a20', texto: '#ffffff', sub: '#9ca3af', borda: '#1f242c' }

    const abrir = (caminho: string) => {
        const destino = caminhoV4(caminho) ?? caminho
        router.push(destino)
    }

    const principais = itens.filter((x) => x.key !== 'order-more')
    const mais = itens.find((x) => x.key === 'order-more')

    return (
        <div className="flex flex-col gap-1.5 px-3 py-2 border-b" style={{ background: cor.fundo, color: cor.texto, borderColor: cor.borda }}>
            {principais.map((x) => <LinhaPedido key={x.key} x={x} cor={cor} onClick={() => abrir(x.path)} />)}
            {mais && (
                <button type="button" onClick={() => abrir(mais.path)} aria-label={`Mais pedidos: ${mais.counts?.map((c) => c.n).join(', ') ?? ''}`} className="self-start h-7 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-black" style={{ background: cor.borda, color: cor.texto }}>
                    <span>{mais.text}</span>
                    {(mais.counts || []).map((c, i) => (
                        <span key={i} className="h-[18px] min-w-[20px] px-1.5 rounded-full flex items-center justify-center text-[10.5px] font-black text-white" style={{ background: c.color }}>{c.n}</span>
                    ))}
                </button>
            )}
        </div>
    )
}

function LinhaPedido({ x, cor, onClick }: { x: StripOrder; cor: { texto: string; sub: string }; onClick: () => void }) {
    const Icone = x.icon ? ICONES[x.icon] : null
    return (
        <button type="button" onClick={onClick} aria-label={`${x.label ? x.label + ': ' : ''}${x.text}`} className="relative flex items-center gap-2.5 w-full min-h-[44px] py-1.5 pr-2 text-left">
            <span className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-white" style={{ background: x.color }}>
                {Icone ? <Icone size={15} strokeWidth={2.4} /> : '+'}
            </span>
            <span className="min-w-0 flex-1">
                {x.label && <span className="block text-[10.5px] leading-snug truncate" style={{ color: cor.sub }}>{x.label}</span>}
                <span className="block text-[13px] font-black leading-snug" style={{ color: cor.texto }}>{x.text}</span>
            </span>
            <ChevronRight size={14} className="flex-shrink-0" style={{ color: cor.sub }} />
            {x.step ? <span aria-hidden className="absolute left-0 bottom-0 h-[3px] rounded-full" style={{ width: `${Math.min(100, (x.step / 4) * 100)}%`, background: x.color, transition: 'width 400ms ease' }} /> : null}
        </button>
    )
}
