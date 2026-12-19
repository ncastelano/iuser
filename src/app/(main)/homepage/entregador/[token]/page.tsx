// /homepage/entregador/<token> — Página do entregador na v4 (mesma tela da v3; só o desenho dos cartões muda).
import type { ReactNode } from 'react'
import FrameV4 from '@/v4/screens/FrameV4'
import Inner from '@/app/(main)/entregador/[token]/page'

export default function V4EntregadorTokenPage(props: any) {
    const Tela = Inner as (p: any) => ReactNode
    return <FrameV4><Tela {...props} v4 /></FrameV4>
}
