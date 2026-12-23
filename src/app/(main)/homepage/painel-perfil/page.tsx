// /homepage/painel-perfil — Painel do perfil da v4. As seções (?secao=) abrem as telas próprias da v4.
import { redirect } from 'next/navigation'
import PainelPerfilV4 from '@/v4/screens/PainelPerfilV4'

const DESTINO_DA_SECAO: Record<string, string> = {
    informacoes: '/homepage/painel-perfil/configurar',
    notificacoes: '/homepage/avisos',
    radar: '/homepage/radar-preferencias',
    apoios: '/homepage/apoios',
    conta: '/homepage/conta',
}

export default async function PainelPerfilV4Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const sp = await searchParams
    const secao = typeof sp.secao === 'string' ? sp.secao : null
    if (secao && DESTINO_DA_SECAO[secao]) redirect(DESTINO_DA_SECAO[secao])
    return <PainelPerfilV4 />
}
