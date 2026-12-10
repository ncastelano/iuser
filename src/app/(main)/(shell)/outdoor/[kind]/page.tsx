// app/(main)/(shell)/outdoor/[kind]/page.tsx — a lista completa de um Outdoor (o "Ver mais" das vitrines). Tipo desconhecido = 404.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import OutdoorFull from '@/components/outdoor/OutdoorFull'
import MinhaPontuacaoPessoas from '@/components/outdoor/MinhaPontuacaoPessoas'
import { isOutdoorKind, OUTDOOR_INFO } from '@/modules/outdoor/domain'
import { pageMetadata } from '@/lib/pageMetadata'

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }): Promise<Metadata> {
    const { kind } = await params
    if (!isOutdoorKind(kind)) return {}
    return pageMetadata({ title: OUTDOOR_INFO[kind].title, description: OUTDOOR_INFO[kind].subtitle, path: `/outdoor/${kind}` })
}

export default async function OutdoorPage({ params }: { params: Promise<{ kind: string }> }) {
    const { kind } = await params
    if (!isOutdoorKind(kind)) notFound()
    return kind === 'pessoas'
        ? <OutdoorFull kind={kind} hero between={<MinhaPontuacaoPessoas />} />
        : <OutdoorFull kind={kind} />
}
