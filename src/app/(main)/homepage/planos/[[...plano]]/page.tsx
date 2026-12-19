// /homepage/planos — Planos na v4. Mesma escolha de conteúdo da v3 (/planos, /planos/pre-pago, /planos/pos-pago), no desenho v4.
import { notFound } from 'next/navigation'
import FrameV4 from '@/v4/screens/FrameV4'
import PlanosOverview from '@/app/(main)/planos/PlanosOverview'
import PosPagoDetails from '@/app/(main)/planos/PosPagoDetails'

export const dynamic = 'force-dynamic'

export default async function V4PlanosPage({ params }: { params: Promise<{ plano?: string[] }> }) {
    const plano = (await params).plano
    const vista = !plano || plano.length === 0 ? 'todos' : plano.length === 1 && (plano[0] === 'pos-pago' || plano[0] === 'pre-pago') ? plano[0] : null
    if (!vista) notFound()
    if (vista === 'pos-pago') return <FrameV4><PosPagoDetails /></FrameV4>
    if (vista === 'pre-pago') return <FrameV4><PlanosOverview focusPlan="pre_pago" v4 /></FrameV4>
    return <FrameV4><PlanosOverview v4 /></FrameV4>
}
