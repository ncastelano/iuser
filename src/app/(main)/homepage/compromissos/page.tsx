'use client'
// /homepage/compromissos — leva para a agenda da própria pessoa dentro da v4 (/homepage/compromissos/<meu perfil>).
// Sem login, pede para entrar. A agenda da loja continua em /homepage/compromissos/<slug da loja>.
import { useEffect } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { useProfile } from '@/app/contexts/ProfileContext'
import FrameV4 from '@/v4/screens/FrameV4'
import { Esqueleto } from '@/v4/Esqueleto'

function Redirecionar() {
    const router = useRouter()
    const { userId, profileSlug, loading } = useProfile()
    useEffect(() => {
        if (loading) return
        if (!userId || !profileSlug) { router.replace('/login?redirect=/homepage/compromissos'); return }
        router.replace(`/homepage/compromissos/${profileSlug}`)
    }, [loading, userId, profileSlug, router])
    return <Esqueleto className="h-[160px] w-full rounded-3xl" />
}

export default function V4CompromissosPage() {
    return <FrameV4><Redirecionar /></FrameV4>
}
