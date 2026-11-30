// /testehomepage — protótipo da nova homepage (estilo Windows Phone / Lumia). Só o administrador geral vê (AdminOnlyGate).
// Fora da casca e fora de busca (noindex).
import type { Metadata } from 'next'
import TesteHomepage from '@/components/testehome/TesteHomepage'
import AdminOnlyGate from '@/components/testehome/AdminOnlyGate'

export const metadata: Metadata = { title: 'Teste da nova home', robots: { index: false, follow: false } }

export default function Page() {
    return <AdminOnlyGate><TesteHomepage /></AdminOnlyGate>
}
