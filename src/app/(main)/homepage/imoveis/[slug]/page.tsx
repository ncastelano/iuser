// /homepage/imoveis/<slug> — a página de um imóvel na v4 (mesma tela da v3; só o desenho muda).
import FrameV4 from '@/v4/screens/FrameV4'
import ImovelScreen from '@/versions/v3/screens/ImovelScreen'

export default async function V4ImovelPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    return <FrameV4><ImovelScreen slug={slug} v4 /></FrameV4>
}
