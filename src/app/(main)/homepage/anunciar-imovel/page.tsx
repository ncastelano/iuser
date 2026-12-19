// /homepage/anunciar-imovel — anunciar (ou editar, com ?editar=<id>) um imóvel na v4 (mesma tela da v3; desenho v4).
'use client'

import FrameV4 from '@/v4/screens/FrameV4'
import AnunciarImovelScreen from '@/versions/v3/screens/AnunciarImovelScreen'

export default function V4AnunciarImovelPage() {
    return <FrameV4><AnunciarImovelScreen v4 /></FrameV4>
}
