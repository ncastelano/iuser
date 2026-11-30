// /testehomepage — protótipo da nova homepage (estilo Windows Phone / Lumia). Aberta para todos; fora da casca e fora de busca (noindex).
import type { Metadata } from 'next'
import TesteHomepage from '@/components/testehome/TesteHomepage'

export const metadata: Metadata = { title: 'Teste da nova home', robots: { index: false, follow: false } }

export default function Page() {
    return <TesteHomepage />
}
