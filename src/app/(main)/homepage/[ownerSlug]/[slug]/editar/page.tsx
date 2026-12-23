// /homepage/[ownerSlug]/[slug]/editar — Editar produto ou serviço na v4, dentro da moldura da v4 (navegação e avisos ficam na v4).
// O miolo ainda é a tela atual; cada uma ganha o desenho v4 em seguida. A lógica é a mesma.
import type { ReactNode } from 'react'
import FrameV4 from '@/v4/screens/FrameV4'
import Inner from '@/v4/telas/EditarProdutoPageV4'

export default function V4OwnerslugSlugEditarPage(props: any) {
    const Tela = Inner as (p: any) => ReactNode
    return <FrameV4><Tela {...props} v4 /></FrameV4>
}
