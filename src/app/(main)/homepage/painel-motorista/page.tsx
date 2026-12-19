// /homepage/painel-motorista — o painel do motorista mora no Canal do Motorista (16/11/2026). Este endereço só leva ao canal v4,
// com a mesma aba; sem aba, abre a aba "Painel" (igual ao endereço da v3).
'use client'

import { useEffect } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import FrameV4 from '@/v4/screens/FrameV4'

export default function V4PainelMotoristaPage() {
    const router = useRouter()
    useEffect(() => {
        const q = new URLSearchParams(window.location.search)
        if (!q.has('aba')) q.set('aba', 'painel')
        router.replace(`/homepage/canal-do-motorista?${q.toString()}`)
    }, [router])
    return <FrameV4><div className="h-[120px]" /></FrameV4>
}
