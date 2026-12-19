// /homepage/criar-loja-com-cadastro — Criar loja com cadastro na v4 (mesma tela da v3; só o desenho muda).
import type { ReactNode } from 'react'
import FrameV4 from '@/v4/screens/FrameV4'
import Inner from '@/app/(main)/criar-loja-com-cadastro/page'

export default function V4CriarLojaComCadastroPage(props: any) {
    const Tela = Inner as (p: any) => ReactNode
    return <FrameV4><Tela {...props} v4 /></FrameV4>
}
