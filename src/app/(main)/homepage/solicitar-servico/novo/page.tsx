// /homepage/solicitar-servico/novo — "Descreva o que você precisa" dentro da moldura da v4 (mesmo formulário; desenho v4).
import type { ReactNode } from 'react'
import FrameV4 from '@/v4/screens/FrameV4'
import Inner from '@/versions/v3/screens/SolicitarServicoScreen'

export default function V4NovoPedidoServico() {
    const Tela = Inner as (p: { v4?: boolean }) => ReactNode
    return <FrameV4><Tela v4 /></FrameV4>
}
