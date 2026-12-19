'use client'
// Roteador da v4: igual ao useRouter do Next, mas push/replace levam a rota v4 equivalente quando ela existe (caminhoV4).
// Todo arquivo de src/v4 deve importar useRouter DAQUI, não de 'next/navigation'; assim nenhum botão da v4 leva para a v3 sem querer.
import { useMemo } from 'react'
import { useRouter as useNextRouter } from 'next/navigation'
import { caminhoV4 } from './avisosV4'

export function useRouter() {
    const router = useNextRouter()
    return useMemo(() => ({
        ...router,
        push: (href: string, opts?: Parameters<typeof router.push>[1]) => router.push(caminhoV4(href) ?? href, opts),
        replace: (href: string, opts?: Parameters<typeof router.replace>[1]) => router.replace(caminhoV4(href) ?? href, opts),
    }), [router])
}
