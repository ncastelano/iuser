import type { Metadata } from 'next'
import { generateInviteMetadata } from '@/lib/getOwnerMetadata'
import CriarLojaComCadastroClientPage from './CriarLojaClientPage'

type Props = {
    searchParams: Promise<{ ref?: string }>
}

// A prévia do link (WhatsApp, redes) mostra a foto de quem convida, não a logo do iUser.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
    const resolved = await searchParams
    return generateInviteMetadata(resolved.ref, { kind: 'loja', path: '/criar-loja-com-cadastro' })
}

export default function Page() {
    return <CriarLojaComCadastroClientPage />
}
