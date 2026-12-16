import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'

/**
 * Conteúdo digital (cursos, músicas, programas, clube da loja, apoio ao
 * artista) NÃO aparece no app do iPhone: a App Store exige compra no app
 * (In-App Purchase) para conteúdo digital, e o iUser ainda não a implementa.
 * O site continua igual em todos os outros aparelhos.
 *
 * Use useDigitalHidden() em toda tela que mostra ou vende conteúdo digital.
 * Começa como false (igual ao servidor) e vira true depois de montar, para
 * não dar erro de hidratação.
 */
export function digitalHiddenHere(): boolean {
    try {
        return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'
    } catch {
        return false
    }
}

export function useDigitalHidden(): boolean {
    const [hidden, setHidden] = useState(false)
    useEffect(() => { setHidden(digitalHiddenHere()) }, [])
    return hidden
}
