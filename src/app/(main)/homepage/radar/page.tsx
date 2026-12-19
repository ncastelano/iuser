// app/(main)/homepage/radar/page.tsx
// Radar na v4 (remodelado a partir de /radar da v3). Só compõe a tela v4.
import RadarV4 from '@/v4/screens/RadarV4'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Radar · iUser',
}

export default function Page() {
  return <RadarV4 />
}
