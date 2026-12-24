// /homepage/flashdemo — demonstração do novo Flash (um feed só). Não linkada; não substitui /homepage/flash.
import type { Metadata } from 'next'
import FlashCicloV4 from '@/v4/screens/FlashCicloV4'

export const metadata: Metadata = { title: 'Flash · demonstração', robots: { index: false, follow: false } }

export default function Page() {
    return <FlashCicloV4 />
}
