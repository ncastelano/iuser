// /homepage/<loja>/catalogo — catálogo da loja na v4, dentro da moldura da v4. Mesmo endereço da v3 (/<loja>/catalogo).
import FrameV4 from '@/v4/screens/FrameV4'
import CatalogoLojaV4 from '@/v4/screens/CatalogoLojaV4'

type Props = { params: Promise<{ ownerSlug: string }> }

export default async function V4CatalogoPage({ params }: Props) {
    const { ownerSlug } = await params
    return <FrameV4><CatalogoLojaV4 slug={ownerSlug} /></FrameV4>
}
