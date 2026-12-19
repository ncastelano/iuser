// /homepage/painel-perfil-completo — o painel do perfil COMPLETO (informações, notificações, radar, apoios, conta; ?secao=) dentro da moldura da v4.
// O miolo ainda tem o visual da v3; a lógica é a mesma.
import FrameV4 from '@/v4/screens/FrameV4'
import PainelPerfilPage from '@/app/(main)/(shell)/painel-perfil/page'

export default function V4PainelPerfilCompleto(props: any) {
    return <FrameV4><PainelPerfilPage {...props} /></FrameV4>
}
