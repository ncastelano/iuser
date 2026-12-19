// /homepage/minhas-compras-digitais/[productId] — a tela atual, dentro da moldura da v4 (a navegação e os avisos ficam na v4).
// O miolo ainda tem o visual da v3: cada tela é redesenhada na v4 em seguida; a lógica é a mesma.
import type { ReactNode } from 'react'
import FrameV4 from '@/v4/screens/FrameV4'
import Inner from '@/app/(main)/minhas-compras-digitais/[productId]/page'

export default function V4Page(props: any) {
    const Tela = Inner as (p: any) => ReactNode
    return <FrameV4><Tela {...props} /></FrameV4>
}
