// /homepage/compromisso/<id> — compromisso compartilhado na v4, dentro da moldura da v4. Mesmo endereço de dados da v3.
'use client'

import { use } from 'react'
import FrameV4 from '@/v4/screens/FrameV4'
import CompromissoV4 from '@/v4/screens/CompromissoV4'

export default function V4CompromissoPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params)
    return <FrameV4><CompromissoV4 id={id} /></FrameV4>
}
