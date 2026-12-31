'use client'

import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { getCurrentPosition as getNativeCurrentPosition, watchPosition as watchNativePosition, GeoWatchHandle } from '@/lib/nativeGeolocation'

const PARADO_MS = 2 * 60_000

// Global, montado em providers.tsx: mantém a localização ao vivo do motorista
// sendo enviada pro banco (driver_pricing.live_lat/lng) sempre que
// "Sincronização para motorista" está ativada — não importa em qual página
// do app ele esteja (Definir local, o dialog de corrida aceita, ou qualquer
// outra), o comportamento é sempre o mesmo.
export function DriverLiveLocationBroadcaster() {
    const { userId: contextUserId } = useProfile()
    const userIdRef = useRef<string | null>(null)
    const syncOnRef = useRef(false)
    const watchIdRef = useRef<GeoWatchHandle | null>(null)
    const ultimoEnvioRef = useRef(0)
    const batimentoRef = useRef<ReturnType<typeof setInterval> | null>(null)

    useEffect(() => {
        let cancelled = false

        const stopWatch = () => {
            if (batimentoRef.current) { clearInterval(batimentoRef.current); batimentoRef.current = null }
            if (watchIdRef.current != null) {
                watchIdRef.current.clear()
                watchIdRef.current = null
            }
        }

        const startWatch = (userId: string) => {
            if (watchIdRef.current != null) return
            const enviar = (pos: GeolocationPosition) => {
                ultimoEnvioRef.current = Date.now()
                supabase
                    .from('driver_pricing')
                    .update({
                        live_lat: pos.coords.latitude,
                        live_lng: pos.coords.longitude,
                        live_updated_at: new Date().toISOString(),
                    })
                    .eq('driver_id', userId)
                    .then(() => {})
            }
            watchIdRef.current = watchNativePosition(
                enviar,
                () => { /* sem permissão: fica sem posição ao vivo até liberar */ },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
            )
            // o GPS só avisa quando o aparelho ANDA: parado, o motorista sumiria da lista em 10 min. A cada 2 min sem envio, manda de novo
            batimentoRef.current = setInterval(() => {
                if (Date.now() - ultimoEnvioRef.current < PARADO_MS) return
                getNativeCurrentPosition(enviar, () => { /* tenta na próxima */ }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 })
            }, 30_000)
        }

        if (!contextUserId) {
            userIdRef.current = null
            syncOnRef.current = false
            stopWatch()
            return
        }
        userIdRef.current = contextUserId

        const tick = async () => {
            const { data } = await supabase
                .from('driver_pricing')
                .select('live_location_sync, driver_mode_active')
                .eq('driver_id', contextUserId)
                .maybeSingle()
            if (cancelled) return

            // Só transmite com o Modo motorista ligado (a sincronização acompanha o modo).
            const syncOn = !!data?.live_location_sync && !!data?.driver_mode_active
            if (syncOn !== syncOnRef.current) {
                syncOnRef.current = syncOn
                if (syncOn) startWatch(contextUserId)
                else stopWatch()
            }
        }

        tick()
        const poll = setInterval(tick, 10000)

        return () => {
            cancelled = true
            clearInterval(poll)
            stopWatch()
        }
    }, [contextUserId])

    return null
}
