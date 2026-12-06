// app/(main)/aceitar-corridas/page.tsx
//
// As abas de corridas (Privado · Solicitações de motorista · Me candidatei) moram no Canal do Motorista.
// Este endereço só leva para lá, mantendo a corrida (?ride=) e a aba (?tab=) que vieram no link.
'use client'

import { Suspense, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

function ToCanal() {
    const router = useRouter()
    const searchParams = useSearchParams()
    useEffect(() => {
        const q = new URLSearchParams(searchParams.toString())
        q.set('aba', searchParams.get('tab') === 'candidatos' ? 'candidaturas' : 'solicitacoes')
        router.replace(`/canal-do-motorista?${q.toString()}`)
    }, [router, searchParams])
    return null
}

export default function AceitarCorridasPage() {
    return (
        <Suspense fallback={null}>
            <ToCanal />
        </Suspense>
    )
}
