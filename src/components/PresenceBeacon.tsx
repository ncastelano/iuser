// src/components/PresenceBeacon.tsx
//
// Avisa ao banco que a pessoa está ativa (touch_presence), a cada 2 min, só com a aba visível e logada.
// Quando ela volta depois de um tempo parado, o banco registra "ficou online" (pessoa e lojas dela), uma vez por dia.
// Falha nunca aparece para a pessoa.
'use client'

import { useEffect } from 'react'
import { supabase } from '@/lib/supabase/client'

const EVERY_MS = 2 * 60 * 1000

export default function PresenceBeacon() {
    useEffect(() => {
        let alive = true
        const ping = async () => {
            if (!alive || document.hidden) return
            try {
                const { data: { session } } = await supabase.auth.getSession()
                if (!session) return
                await supabase.rpc('touch_presence')
            } catch {
                // sem presença não quebra nada
            }
        }
        void ping()
        const t = setInterval(ping, EVERY_MS)
        const onVisible = () => { if (!document.hidden) void ping() }
        document.addEventListener('visibilitychange', onVisible)
        return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
    }, [])
    return null
}
