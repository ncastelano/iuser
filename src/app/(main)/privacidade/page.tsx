// privacidade (v3): o texto mora em src/legal/Privacidade.tsx e é o mesmo que a v4 mostra.
import PrivacidadeConteudo from '@/legal/Privacidade'

export const metadata = {
    title: 'Política de Privacidade | iUser',
    description: 'Quais dados o iUser coleta, para quê, com quem compartilha, por quanto tempo guarda e como exercer seus direitos (LGPD).',
}

export default function PrivacidadePage() {
    return <PrivacidadeConteudo />
}
