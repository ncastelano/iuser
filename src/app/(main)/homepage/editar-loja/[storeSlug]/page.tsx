// /homepage/editar-loja/<slug> — não existe mais "Editar loja": tudo se configura no painel da loja. Este endereço só leva para lá
// (links antigos continuam funcionando).
'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'

export default function EditarLojaPage() {
    const router = useRouter()
    const params = useParams()
    const storeSlug = (Array.isArray(params.storeSlug) ? params.storeSlug[0] : params.storeSlug) || ''

    useEffect(() => {
        router.replace(`/homepage/painel-loja/${encodeURIComponent(storeSlug)}`)
    }, [router, storeSlug])

    return null
}
