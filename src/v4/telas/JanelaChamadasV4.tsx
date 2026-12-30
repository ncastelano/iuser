'use client'
// Janela das corridas com PREÇO FECHADO em QUALQUER página do app: o motorista chamado tem 1 minuto e não pode depender de estar na página de corridas.
// Montada uma vez em providers.tsx. Só consulta com o Modo motorista ligado. Na página que já lista as chamadas ela não aparece.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { onDriverMode } from '@/lib/driverMode'
import { playNotificationSound } from '@/lib/rideAlertSound'
import { CartaoChamada, useChamadasDiretas } from '@/v4/telas/ChamadasDiretasV4'

const LISTA = '/homepage/aceitar-corridas'

export default function JanelaChamadasV4() {
    const { userId } = useProfile()
    const pathname = usePathname()
    const [pref, setPref] = useState<{ modo: boolean; som: boolean }>({ modo: false, som: true })
    useEffect(() => {
        if (!userId) { setPref({ modo: false, som: true }); return }
        let vivo = true
        supabase.from('driver_pricing').select('driver_mode_active, alert_sound_enabled').eq('driver_id', userId).maybeSingle()
            .then(({ data }) => { if (vivo) setPref({ modo: !!data?.driver_mode_active, som: data?.alert_sound_enabled !== false }) })
        return () => { vivo = false }
    }, [userId, pathname])
    useEffect(() => onDriverMode((ativo) => setPref((p) => ({ ...p, modo: ativo }))), [])
    const naLista = !!pathname && (pathname === LISTA || pathname.startsWith(`${LISTA}/`))
    if (!userId || !pref.modo || naLista) return null
    // quem está pedindo uma corrida para si só é interrompido por quem chamou o carro DELE
    return <Janela som={pref.som} soChamado={pathname === '/homepage/pedir-motorista'} />
}

function Janela({ som, soChamado }: { som: boolean; soChamado: boolean }) {
    const { lista, falta, ocupado, aceitar, recusar } = useChamadasDiretas()
    const { colors } = useTheme()
    const [fora, setFora] = useState<string[]>([])
    const tocadas = useRef(new Set<string>())
    const visiveis = lista.filter((c) => falta(c) !== 0 && (c.direct_state === 'called' || (!soChamado && !fora.includes(c.ride_id))))
    const chaves = visiveis.map((c) => `${c.ride_id}:${c.direct_state}`).join(',')
    useEffect(() => {
        const novas = chaves.split(',').filter((k) => k && !tocadas.current.has(k))
        novas.forEach((k) => tocadas.current.add(k))
        if (novas.length > 0 && som) playNotificationSound('new_ride')
    }, [chaves, som])
    if (visiveis.length === 0) return null
    // acima da barra de baixo (a altura dela muda com a faixa de avisos)
    const barra = document.querySelector('[data-v4-barra]')?.getBoundingClientRect().height ?? 0
    return createPortal(
        <div role="dialog" aria-label="Pedidos de corrida" data-janela-chamadas className="fixed inset-x-0 z-[190] mx-auto flex max-w-md flex-col gap-2 overflow-y-auto rounded-3xl p-3 shadow-2xl"
            style={{ bottom: `calc(${Math.round(barra)}px + ${barra ? '8px' : 'var(--staging-banner-h, 0px) + env(safe-area-inset-bottom, 0px) + 84px'})`, width: 'calc(100% - 16px)', maxHeight: '62vh', background: colors.surface, border: `1px solid ${colors.border}` }}>
            <span className="px-1 text-[13px] font-black" style={{ color: colors.textPrimary }}>{visiveis.some((c) => c.direct_state === 'called') ? 'Chamaram você' : visiveis.length === 1 ? '1 corrida perto de você' : `${visiveis.length} corridas perto de você`}</span>
            {visiveis.map((c) => (
                <div key={c.ride_id} className="flex-shrink-0"><CartaoChamada c={c} falta={falta(c)} ocupado={ocupado === c.ride_id} aceitar={aceitar} recusar={recusar} dispensar={() => setFora((f) => [...f, c.ride_id])} /></div>
            ))}
        </div>, document.body)
}
