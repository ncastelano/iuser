// /homepage/publicacoes/<slug> — a página de uma publicação na v4 (mesma tela da v3, dentro da moldura da v4).
// Traz a denúncia da publicação e dos comentários, que a tela da v3 já tem.
import FrameV4 from '@/v4/screens/FrameV4'
import PublicationClientPage from '@/v4/telas/PublicacaoPaginaV4'

export default function V4PublicacaoPage() {
    return <FrameV4><PublicationClientPage /></FrameV4>
}
