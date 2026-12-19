// /homepage/acompanhar-corrida/<token> — Acompanhamento de corrida na v4 (mesma tela da v3; só o desenho dos cartões muda).
'use client'

import FrameV4 from '@/v4/screens/FrameV4'
import AcompanharCorridaPage from '@/app/(main)/acompanhar-corrida/[token]/page'

export default function V4AcompanharCorridaPage() {
    return <FrameV4><AcompanharCorridaPage v4 /></FrameV4>
}
