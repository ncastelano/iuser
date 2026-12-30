// app/(main)/(shell)/chamar/[driverSlug]/page.tsx — /chamar/<@>: chamar UM motorista é da v4 (preço fechado); este endereço só leva para lá
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

export const metadata: Metadata = { title: 'Chamar motorista · iUser', robots: { index: false } }

export default async function ChamarPage({ params, searchParams }: { params: Promise<{ driverSlug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const { driverSlug } = await params
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(await searchParams)) if (typeof v === 'string') q.set(k, v)
    redirect(`/homepage/chamar/${driverSlug}${q.toString() ? `?${q}` : ''}`)
}
