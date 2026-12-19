// /homepage/<slug> — página de perfil ou de loja na v4, dentro da moldura da v4 (navegação e avisos ficam na v4).
// Mesmo endereço da v3 (/<slug>), que continua valendo até a v4 ser a tela padrão.
import FrameV4 from '@/v4/screens/FrameV4'
import PerfilLojaV4 from '@/v4/screens/PerfilLojaV4'

type Props = { params: Promise<{ ownerSlug: string }> }

export default async function V4OwnerPage({ params }: Props) {
    const { ownerSlug } = await params
    return <FrameV4><PerfilLojaV4 slug={ownerSlug} /></FrameV4>
}
