'use client'
// Ação em tempo real da barra da v4 (ao lado do botão de avisos): o que está acontecendo AGORA com os meus pedidos e
// a minha corrida. Um por vez: o que mudou por último entre a corrida pedida e os pedidos das lojas.
// Só ação, sem aviso: os avisos (o que já aconteceu) ficam no botão de avisos e na página de Avisos.
import { Bike, ChefHat, Car, Hourglass, PackageCheck, Search, Store, Truck, type LucideIcon } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useMyActiveOrders } from '@/hooks/useMyActiveOrders'
import { orderStage, type MyOrder } from '@/modules/orders'
import { useEstadoPedidosV4, corDaFase, textoSobre, type Corrida } from './pedidosVivosV4'

const ICONE_ORDEM: Record<string, LucideIcon> = { hourglass: Hourglass, chef: ChefHat, package: PackageCheck, search: Search, bike: Bike, store: Store, truck: Truck }

export type AcaoTempoReal = { titulo: string; texto: string; cor: string; corTexto: string; Icone: LucideIcon; passo: number; destino: string }

// texto e cor da corrida pedida, do jeito que o passageiro entende
function acaoDaCorrida(c: Corrida): { texto: string; cor: string; Icone: LucideIcon } {
    if (c.started) return { texto: 'Corrida em andamento', cor: corDaFase(c), Icone: Car }
    if (c.arrived) return { texto: 'Seu motorista chegou', cor: corDaFase(c), Icone: Car }
    if (c.enRoute) return { texto: 'Motorista a caminho', cor: corDaFase(c), Icone: Car }
    if (c.status === 'accepted') return { texto: 'Motorista escolhido, chegando em breve', cor: corDaFase(c), Icone: Car }
    const n = c.candidatos.length
    return { texto: n === 0 ? 'Buscando um motorista' : n === 1 ? '1 motorista se candidatou: escolha' : `${n} motoristas se candidataram: escolha`, cor: corDaFase(c), Icone: Car }
}

/** A ação em tempo real mais recente (corrida ou pedido da loja), ou null quando não há nenhuma. */
export function useAcaoTempoReal(opcoes: { semCorrida?: boolean } = {}): AcaoTempoReal | null {
    const { userId } = useProfile()
    const pedidos = useMyActiveOrders(userId)
    const { pedido, pedidoEm } = useEstadoPedidosV4()

    const comHora = pedidos
        .map((o: MyOrder) => ({ o, em: o.updatedAt ? Date.parse(o.updatedAt) : 0 }))
        .filter((x) => orderStage(x.o))
        .sort((a, b) => b.em - a.em)
    const pedidoLoja = comHora[0]

    // um só: o mais novo. Sem hora da corrida, ou empate, fica o pedido da loja.
    const usaCorrida = !opcoes.semCorrida && !!pedido && (!pedidoLoja || (pedidoEm ?? 0) > pedidoLoja.em)
    if (usaCorrida && pedido) {
        const a = acaoDaCorrida(pedido)
        return { titulo: 'Corrida', texto: a.texto, cor: a.cor, corTexto: textoSobre(a.cor), Icone: a.Icone, passo: 0, destino: '/pedir-motorista' }
    }
    if (!pedidoLoja) return null
    const st = orderStage(pedidoLoja.o)!
    return {
        titulo: pedidoLoja.o.storeName || 'Seu pedido', texto: st.text, cor: st.color, corTexto: '#ffffff',
        Icone: ICONE_ORDEM[st.icon] ?? Store, passo: st.step, destino: '/homepage/itens?aba=historico',
    }
}
