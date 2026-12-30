// /homepage/aceitar-corridas — o Canal do Motorista na v4: cabeçalho e abas no desenho v4; as funções são as mesmas da tela de sempre.
import FrameV4 from '@/v4/screens/FrameV4'
import CanalMotoristaScreen from '@/v4/telas/CanalMotoristaV4'
import ChamadasDiretasV4 from '@/v4/telas/ChamadasDiretasV4'

export default function V4CanalMotoristaPage() {
    return <FrameV4><ChamadasDiretasV4 /><CanalMotoristaScreen v4 /></FrameV4>
}
