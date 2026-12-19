// /homepage/painel-loja-completo/<loja> — o painel completo da loja (pedidos, agenda, vendas, edição com ?secao=) dentro da moldura da v4.
// O miolo ainda tem o visual da v3; a lógica é a mesma.
import FrameV4 from '@/v4/screens/FrameV4'
import PainelLojaPage from '@/app/(main)/(shell)/painel-loja/[storeSlug]/page'

export default function V4PainelLojaCompleto(props: any) {
    return <FrameV4><PainelLojaPage {...props} /></FrameV4>
}
