'use client'

// Interruptor "Mostrar na minha agenda pessoal" de UM agendamento de loja (14/12/2026).
// Só quem atende (o dono da loja, como provider_profile_id) vê e muda. A regra mora no banco
// (set_appointment_profile_visibility): este componente só mostra e chama a função.
import { useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'

export default function ProfileAgendaToggle({ appointmentId, initial, onChanged }: {
    appointmentId: string
    initial: boolean
    onChanged?: () => void
}) {
    const [on, setOn] = useState(initial)
    const [busy, setBusy] = useState(false)

    const toggle = async () => {
        if (busy) return
        setBusy(true)
        const next = !on
        const { data, error } = await supabase.rpc('set_appointment_profile_visibility', { p_appointment: appointmentId, p_show: next })
        setBusy(false)
        if (error) {
            toast.error(error.message)
            return
        }
        setOn(!!data)
        onChanged?.()
    }

    return (
        <button
            onClick={toggle}
            disabled={busy}
            aria-pressed={on}
            className="w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-sm font-bold disabled:opacity-60"
            style={{ background: on ? '#0d948822' : 'rgba(255,255,255,0.05)', color: '#fff', border: `1px solid ${on ? '#0d9488' : '#ffffff22'}` }}
        >
            <span>
                Mostrar na minha agenda pessoal
                <span className="block text-[11px] font-normal" style={{ color: '#94a3b8' }}>
                    {on ? 'Aparece na sua agenda pessoal.' : 'Só aparece na agenda da loja.'}
                </span>
            </span>
            <span className="h-6 w-11 rounded-full p-0.5 flex-shrink-0" style={{ background: on ? '#0d9488' : '#475569' }}>
                <span className="block h-5 w-5 rounded-full bg-white transition-transform" style={{ transform: on ? 'translateX(20px)' : 'translateX(0)' }} />
            </span>
        </button>
    )
}
