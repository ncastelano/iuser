// /homepage/comunidade — Comunidades na v4 (mesma lista da v3; só o cabeçalho muda).
'use client'

import FrameV4 from '@/v4/screens/FrameV4'
import ComunidadePage from '@/app/(main)/comunidade/page'

export default function V4ComunidadePage() {
    return <FrameV4><ComunidadePage v4 /></FrameV4>
}
