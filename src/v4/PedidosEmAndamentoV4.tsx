'use client'
// Pedidos em andamento no Histórico (v4): o que estava na faixa pequena acima do carrinho, agora em cartões maiores,
// com a loja, a etapa, a barra de progresso, se é entrega ou retirada e há quanto tempo mudou.
import { Bike, ChefHat, ChevronRight, Hourglass, PackageCheck, Search, Store, Truck, type LucideIcon } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useMyActiveOrders } from '@/hooks/useMyActiveOrders'
import { orderStage, type OrderIcon } from '@/modules/orders'
import { useRouter } from './useRouterV4'
import { useCoresV4 } from './paletaV4'

const ICONES: Record<OrderIcon, LucideIcon> = { hourglass: Hourglass, chef: ChefHat, package: PackageCheck, search: Search, bike: Bike, store: Store, truck: Truck }

function ha(iso: string | null | undefined) {
    if (!iso) return ''
    const min = Math.round((Date.now() - Date.parse(iso)) / 60000)
    if (min < 1) return 'agora'
    if (min < 60) return `há ${min} min`
    const h = Math.round(min / 60)
    return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`
}

export default function PedidosEmAndamentoV4() {
    const router = useRouter()
    const { userId } = useProfile()
    const { colors } = useCoresV4()
    const pedidos = useMyActiveOrders(userId)
    const lista = pedidos.map((o) => ({ o, st: orderStage(o) })).filter((x) => x.st)
    if (lista.length === 0) return null

    return (
        <section className="flex flex-col gap-2.5 mb-3">
            <p className="text-[12px] font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Em andamento · {lista.length}</p>
            {lista.map(({ o, st }) => {
                const Icone = ICONES[st!.icon] ?? Store
                return (
                    <button key={o.key} type="button" onClick={() => router.push('/homepage/itens?aba=historico')}
                        className="relative w-full rounded-2xl p-3.5 text-left overflow-hidden border transition active:scale-[0.99]"
                        style={{ background: colors.surface, borderColor: st!.color }}>
                        <span className="flex items-center gap-3">
                            <span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 text-white" style={{ background: st!.color }}>
                                <Icone size={20} strokeWidth={2.4} />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[15px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{o.storeName || 'Seu pedido'}</span>
                                <span className="block text-[13px] font-black mt-0.5" style={{ color: st!.color }}>{st!.text}</span>
                                <span className="block text-[11.5px] mt-0.5" style={{ color: colors.textSecondary }}>
                                    {o.delivery ? 'Entrega' : 'Retirada na loja'}{o.updatedAt ? ` · atualizado ${ha(o.updatedAt)}` : ''}
                                </span>
                            </span>
                            <ChevronRight size={16} className="flex-shrink-0" style={{ color: colors.textSecondary }} />
                        </span>
                        <span className="mt-3 flex gap-1.5">
                            {[1, 2, 3, 4].map((n) => (
                                <span key={n} className="h-1.5 flex-1 rounded-full" style={{ background: n <= st!.step ? st!.color : colors.border }} />
                            ))}
                        </span>
                    </button>
                )
            })}
        </section>
    )
}
