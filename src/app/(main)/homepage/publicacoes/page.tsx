// /homepage/publicacoes — Todas as publicações na v4 (mesma lista da v3; só o cabeçalho muda).
'use client'

import FrameV4 from '@/v4/screens/FrameV4'
import TodasPublicacoesPage from '@/app/(main)/publicacoes/page'

export default function V4PublicacoesPage() {
    return <FrameV4><TodasPublicacoesPage v4 /></FrameV4>
}
