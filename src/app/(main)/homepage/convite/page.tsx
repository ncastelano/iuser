// /homepage/convite — Convite na v4 (mesma tela da v3; só o desenho muda).
'use client'

import FrameV4 from '@/v4/screens/FrameV4'
import ConviteClientPage from '@/app/(main)/convite/ConviteClientPage'

export default function V4ConvitePage() {
    return <FrameV4><ConviteClientPage v4 /></FrameV4>
}
