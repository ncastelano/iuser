// /homepage/criar-loja — Criar loja na v4 (mesmo formulário da v3; só o desenho muda).
'use client'

import FrameV4 from '@/v4/screens/FrameV4'
import CriarLojaPage from '@/app/(main)/criar-loja/page'

export default function V4CriarLojaPage() {
    return <FrameV4><CriarLojaPage v4 /></FrameV4>
}
