// /homepage/<dono>/<item> — produto, serviço ou publicação na v4, dentro da moldura da v4.
// Mesmo endereço da v3 (/<dono>/<item>), que continua valendo até a v4 ser a tela padrão.
import FrameV4 from '@/v4/screens/FrameV4'
import ProdutoV4 from '@/v4/screens/ProdutoV4'

type Props = { params: Promise<{ ownerSlug: string; slug: string }> }

export default async function V4ProdutoPage({ params }: Props) {
    const { ownerSlug, slug } = await params
    return <FrameV4><ProdutoV4 ownerSlug={ownerSlug} slug={slug} /></FrameV4>
}
