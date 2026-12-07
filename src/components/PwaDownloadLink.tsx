// components/PwaDownloadLink.tsx
//
// Cartão "Baixar o app" do menu de modos (o hub da barra). Usa o MESMO caminho do aviso de primeira visita
// (PwaInstallPrompt): no Android/Chrome abre o instalador do navegador (beforeinstallprompt); no iPhone/iPad,
// que não tem esse instalador, mostra o passo a passo (Compartilhar > Adicionar à Tela de Início).
// Some quando o app já está instalado, quando é o app nativo (Capacitor) e quando o navegador não oferece instalar.
'use client'

import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Download } from 'lucide-react'
import { toast } from '@/lib/toast'

function isStandalone() {
    if (typeof window === 'undefined') return false
    return (
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true
    )
}

function isIOS() {
    if (typeof navigator === 'undefined') return false
    return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

export default function PwaDownloadLink() {
    const [deferred, setDeferred] = useState<any>(null)
    const [ios, setIos] = useState(false)
    const [installed, setInstalled] = useState(false)

    useEffect(() => {
        if (Capacitor.isNativePlatform() || isStandalone()) { setInstalled(true); return }
        setIos(isIOS())
        const onBefore = (e: Event) => { e.preventDefault(); setDeferred(e) }
        const onInstalled = () => { setInstalled(true); setDeferred(null) }
        window.addEventListener('beforeinstallprompt', onBefore)
        window.addEventListener('appinstalled', onInstalled)
        return () => {
            window.removeEventListener('beforeinstallprompt', onBefore)
            window.removeEventListener('appinstalled', onInstalled)
        }
    }, [])

    if (installed || (!deferred && !ios)) return null

    const click = async () => {
        if (deferred) {
            deferred.prompt()
            await deferred.userChoice
            setDeferred(null)
            return
        }
        toast.info('Toque em Compartilhar e depois em "Adicionar à Tela de Início"')
    }

    // cartão do menu de modos (como "Criar minha loja" / "Ser motorista"): ícone colorido, título, uma frase e o +
    return (
        <button
            type="button"
            onClick={click}
            className="w-full rounded-2xl p-3 flex items-center gap-3 text-left transition active:scale-[0.99]"
            style={{ background: 'transparent', border: '1px dashed var(--hub-line, #d1d5db)', color: 'var(--hub-fg, #111827)' }}
        >
            <span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#f97316', color: '#fff' }}>
                <Download size={20} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black leading-tight">Baixar o app</span>
                <span className="block text-[12px] opacity-70 leading-snug mt-0.5">Instale o iUser no seu aparelho</span>
            </span>
            <span className="text-[22px] font-light opacity-60 flex-shrink-0">+</span>
        </button>
    )
}
