// Configurações da conversa (botão "+" → Configurações): quem vê meu status e "visto por último",
// meu status (automático, sempre online, offline) e a confirmação de leitura (os traços de "visto").
'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'

type Visibility = 'all' | 'following' | 'none'
type Mode = 'auto' | 'online' | 'offline'
type Colors = { textPrimary: string; textSecondary: string; border: string; surface: string; background: string }

const ORANGE = '#f97316'
const VISIBILITY: { value: Visibility; title: string; text: string }[] = [
    { value: 'all', title: 'Todo mundo', text: 'Qualquer pessoa vê quando você esteve online.' },
    { value: 'following', title: 'Só quem eu sigo', text: 'Apenas as pessoas que você segue veem.' },
    { value: 'none', title: 'Ninguém', text: 'Ninguém vê quando você esteve online.' },
]
const MODES: { value: Mode; title: string }[] = [
    { value: 'auto', title: 'Automático' },
    { value: 'online', title: 'Sempre online' },
    { value: 'offline', title: 'Offline' },
]

export default function ChatSettingsSheet({ open, onClose, userId, colors }: { open: boolean; onClose: () => void; userId: string; colors: Colors }) {
    const [visibility, setVisibility] = useState<Visibility>('none')
    const [mode, setMode] = useState<Mode>('auto')
    const [receipts, setReceipts] = useState(true)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        if (!open) return
        supabase.from('profile_presence').select('visibility, mode, read_receipts').eq('profile_id', userId).maybeSingle()
            .then(({ data }) => {
                if (data?.visibility) setVisibility(data.visibility as Visibility)
                if (data?.mode) setMode(data.mode as Mode)
                if (typeof data?.read_receipts === 'boolean') setReceipts(data.read_receipts)
            })
    }, [open, userId])

    if (!open) return null

    const save = async (fn: string, args: Record<string, unknown>, revert: () => void, msg: string) => {
        setSaving(true)
        const { error } = await supabase.rpc(fn, args)
        setSaving(false)
        if (error) { revert(); toast.error(error.message); return }
        toast.success(msg)
    }

    const chooseVisibility = (next: Visibility) => {
        if (next === visibility || saving) return
        const prev = visibility
        setVisibility(next)
        void save('set_last_seen_visibility', { p_value: next }, () => setVisibility(prev), 'Preferência salva')
    }
    const chooseMode = (next: Mode) => {
        if (next === mode || saving) return
        const prev = mode
        setMode(next)
        void save('set_presence_mode', { p_mode: next }, () => setMode(prev), 'Status salvo')
    }
    const toggleReceipts = () => {
        if (saving) return
        const prev = receipts
        const next = !receipts
        setReceipts(next)
        void save('set_read_receipts', { p_value: next }, () => setReceipts(prev), next ? 'Confirmação de leitura ligada' : 'Confirmação de leitura desligada')
    }

    const section = 'text-[11px] font-black uppercase tracking-wider mt-4 mb-2'
    const option = (active: boolean) => ({ border: `1.5px solid ${active ? ORANGE : colors.border}`, background: active ? `${ORANGE}12` : 'transparent' })

    return (
        <div className="fixed inset-0 z-[95] flex flex-col justify-end" onClick={onClose}>
            <div className="absolute inset-0" style={{ background: 'rgba(8,8,10,0.45)' }} />
            <div role="dialog" aria-label="Configurações da conversa" onClick={(e) => e.stopPropagation()}
                className="relative max-h-[85dvh] overflow-y-auto rounded-t-[24px] px-4 pt-3 shadow-2xl"
                style={{ background: colors.background, color: colors.textPrimary, borderTop: `1px solid ${colors.border}`, paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
                <div className="mx-auto mb-2 h-1.5 w-10 rounded-full" style={{ background: colors.border }} />
                <div className="flex items-center justify-between">
                    <p className="text-base font-black">Configurações da conversa</p>
                    <button onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: `${colors.border}50` }}><X size={18} /></button>
                </div>

                <p className={section} style={{ color: colors.textSecondary }}>Quem vê quando eu estive online</p>
                <div className="flex flex-col gap-2">
                    {VISIBILITY.map((o) => (
                        <button key={o.value} onClick={() => chooseVisibility(o.value)} disabled={saving} className="text-left rounded-2xl px-3.5 py-2.5 transition active:scale-[0.99]" style={option(visibility === o.value)}>
                            <span className="block text-sm font-black">{o.title}</span>
                            <span className="block text-[11.5px] mt-0.5" style={{ color: colors.textSecondary }}>{o.text}</span>
                        </button>
                    ))}
                </div>

                <p className={section} style={{ color: colors.textSecondary }}>Meu status</p>
                <div className="grid grid-cols-3 gap-2">
                    {MODES.map((m) => (
                        <button key={m.value} onClick={() => chooseMode(m.value)} disabled={saving} className="rounded-2xl py-2.5 text-xs font-black transition active:scale-95" style={option(mode === m.value)}>
                            {m.title}
                        </button>
                    ))}
                </div>

                <p className={section} style={{ color: colors.textSecondary }}>Confirmação de leitura</p>
                <button onClick={toggleReceipts} disabled={saving} role="switch" aria-checked={receipts} className="w-full flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left" style={{ border: `1.5px solid ${colors.border}` }}>
                    <span>
                        <span className="block text-sm font-black">Enviar confirmação de leitura</span>
                        <span className="block text-[11.5px] mt-0.5" style={{ color: colors.textSecondary }}>
                            Com ela ligada, as pessoas veem dois traços laranja quando você leu. Desligada, você também não vê os das outras pessoas.
                        </span>
                    </span>
                    <span className="relative w-[46px] h-[26px] rounded-full flex-shrink-0" style={{ background: receipts ? ORANGE : `${colors.border}aa` }}>
                        <span className="absolute top-[3px] w-5 h-5 rounded-full bg-white transition-all" style={{ left: receipts ? '23px' : '3px' }} />
                    </span>
                </button>
            </div>
        </div>
    )
}
