// app/(main)/(shell)/saldo/page.tsx — Saldo iUser (antes Comissões em /comissoes): a lista de missões de crédito, a carteira e a rede (versions/v3/screens/ConvidadosScreen)
import type { Metadata } from 'next'
import ConvidadosScreen from '@/versions/v3/screens/ConvidadosScreen'
import { pageMetadata } from '@/lib/pageMetadata'

export const metadata: Metadata = pageMetadata({
    title: 'Saldo iUser',
    description: 'Veja como ganhar com o iUser: quem você indicar e pagar um plano, as missões da sua loja e o seu cadastro. Veja a sua rede, a carteira e o saque por Pix.',
    path: '/saldo',
})

export default function ComissoesPage() {
    return <ConvidadosScreen />
}
