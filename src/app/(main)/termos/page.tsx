// termos (v3): o texto mora em src/legal/Termos.tsx e é o mesmo que a v4 mostra.
import TermosConteudo from '@/legal/Termos'

export const metadata = {
    title: 'Termos de Uso | iUser',
    description: 'As regras para usar o iUser: contas, lojas, motoristas, pedidos, planos e conduta.',
}

export default function TermosPage() {
    return <TermosConteudo />
}
