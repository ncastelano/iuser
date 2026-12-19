import type { Metadata } from 'next'
import HomeV4 from '@/v4/HomeV4'
import CompararV4 from '@/v4/CompararV4'

export const metadata: Metadata = {
    title: 'iUser',
    robots: { index: false, follow: false },
}

// /homepage?comparar=1 mostra a v4 e a home original do iUser lado a lado (para conferir as diferenças)
export default async function HomepageV4Page({ searchParams }: { searchParams: Promise<{ comparar?: string }> }) {
    const { comparar } = await searchParams
    return comparar === '1' ? <CompararV4 /> : <HomeV4 />
}
