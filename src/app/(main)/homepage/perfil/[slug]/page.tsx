// /homepage/perfil/<@> — a página do perfil na v4 (dono e visitante), dentro da moldura da v4.
import FrameV4 from '@/v4/screens/FrameV4'
import PerfilV4 from '@/v4/perfil/PerfilV4'

export default async function V4Perfil({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    return <FrameV4><PerfilV4 slug={slug} /></FrameV4>
}
