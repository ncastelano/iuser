// /homepage/painel-perfil — Painel do perfil da v4 (moldura em src/v4).
// Com ?secao= (Informações, Notificações, Radar, Apoios, Conta) abre o painel completo v4 nessa seção.
import { redirect } from 'next/navigation'
import PainelPerfilV4 from '@/v4/screens/PainelPerfilV4'

export default async function PainelPerfilV4Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const sp = await searchParams
    const secao = typeof sp.secao === 'string' ? sp.secao : null
    if (secao) redirect(`/homepage/painel-perfil-completo?secao=${encodeURIComponent(secao)}`)
    return <PainelPerfilV4 />
}
