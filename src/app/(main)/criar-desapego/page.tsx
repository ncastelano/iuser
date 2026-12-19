// Desapego do próprio perfil: um item USADO que a pessoa vende (sem loja). Combina-se pela conversa, como o serviço de perfil.
import CriarDesapegoClient from './CriarDesapegoClient'

export const metadata = { title: 'Desapegar um item · iUser', robots: { index: false, follow: false } }

export default function Page() {
    return <CriarDesapegoClient />
}
