// /homepage/aceitar-corridas/mapa — Navegação do motorista na v4. Mesma lógica da v3 (mapa, câmera, voz, ações da corrida); só o desenho
// do card muda (prop v4 da tela da v3).
import FrameV4 from '@/v4/screens/FrameV4'
import MapaCorridaPage from '@/v4/telas/MapaCorridaPageV4'

export default function V4AceitarCorridasMapaPage() {
    return <FrameV4><MapaCorridaPage v4 /></FrameV4>
}
