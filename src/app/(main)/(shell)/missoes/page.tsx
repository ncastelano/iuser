// app/(main)/(shell)/missoes/page.tsx — as missões do iUser (versions/v3/screens/MissoesScreen)
import type { Metadata } from 'next'
import MissoesScreen from '@/versions/v3/screens/MissoesScreen'
import { pageMetadata } from '@/lib/pageMetadata'

export const metadata: Metadata = pageMetadata({
    title: 'Missões',
    description: 'Cumpra missões no iUser, veja o progresso de cada uma e o XP que ganhou em cada trilha.',
    path: '/missoes',
})

export default function MissoesPage() {
    return <MissoesScreen />
}
