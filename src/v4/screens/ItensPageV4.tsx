'use client'
// Página ITENS da v4 (/homepage/itens): três abas — Histórico (pedidos), Carrinho e Itens (o que a pessoa já tem).
// Endereço: ?aba=historico|carrinho|itens (&ver= para as partes de Itens). Endereços antigos da v3 (?aba=pedidos|avaliacoes|biblioteca|digital)
// continuam valendo e caem na aba certa.
import PedidosEmAndamentoV4 from '../PedidosEmAndamentoV4'
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { History, ShoppingCart, Package } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import CarrinhoScreen from '@/v4/telas/CarrinhoScreen'
import CarrinhoV4 from './CarrinhoV4'
import { isItemsView, viewFromLegacy } from '@/modules/items'
import FrameV4 from './FrameV4'
import ItensV4 from './ItensV4'

type Aba = 'historico' | 'carrinho' | 'itens'
const ABAS: { key: Aba; label: string; icon: typeof History }[] = [
    { key: 'historico', label: 'Histórico', icon: History },
    { key: 'carrinho', label: 'Carrinho', icon: ShoppingCart },
    { key: 'itens', label: 'Itens', icon: Package },
]
const ORANGE = '#f97316'

function abaDe(param: string | null): Aba {
    if (param === 'historico' || param === 'pedidos' || param === 'avaliacoes') return 'historico'
    if (param === 'carrinho') return 'carrinho'
    return 'itens'
}

function Inner() {
    const router = useRouter()
    const sp = useSearchParams()
    const { colors } = useTheme()
    const aba = abaDe(sp.get('aba'))
    const ver = viewFromLegacy(sp.get('aba'), sp.get('ver'))

    const ir = (nova: Aba) => router.replace(nova === 'itens' ? '/homepage/itens?aba=itens' : `/homepage/itens?aba=${nova}`, { scroll: false })

    return (
        <div className="pb-6">
            <h1 className="text-[22px] font-black mb-3" style={{ color: colors.textPrimary }}>Itens</h1>
            <div className="grid grid-cols-3 gap-2 mb-4" role="tablist">
                {ABAS.map((a) => {
                    const Icon = a.icon
                    const ativa = aba === a.key
                    return (
                        <button
                            key={a.key}
                            role="tab"
                            aria-selected={ativa}
                            onClick={() => ir(a.key)}
                            className="h-11 rounded-full flex items-center justify-center gap-1.5 text-[13px] font-black"
                            style={ativa ? { background: ORANGE, color: '#ffffff' } : { background: 'transparent', border: `1px solid ${colors.border}`, color: colors.textPrimary }}
                        >
                            <Icon size={15} /> {a.label}
                        </button>
                    )
                })}
            </div>

            {aba === 'historico' && (<><PedidosEmAndamentoV4 /><CarrinhoScreen hideTabs tab={sp.get('aba') === 'avaliacoes' ? 'avaliacoes' : 'pedidos'} /></>)}
            {aba === 'carrinho' && <CarrinhoV4 />}
            {aba === 'itens' && <ItensV4 ver={isItemsView(ver) ? ver : 'tudo'} />}
        </div>
    )
}

export default function ItensPageV4() {
    return (
        <FrameV4>
            <Suspense fallback={null}><Inner /></Suspense>
        </FrameV4>
    )
}
