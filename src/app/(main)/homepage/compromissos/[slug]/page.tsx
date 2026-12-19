// /homepage/compromissos/<slug> — agenda na v4 (parte 1, só leitura). As ações continuam na tela atual até a parte 3.
'use client'

import { use } from 'react'
import FrameV4 from '@/v4/screens/FrameV4'
import AgendaV4 from '@/v4/screens/AgendaV4'

export default function V4AgendaPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = use(params)
    return <FrameV4><AgendaV4 slug={decodeURIComponent(slug)} /></FrameV4>
}
