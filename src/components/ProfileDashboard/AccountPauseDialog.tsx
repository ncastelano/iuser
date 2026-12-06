// components/ProfileDashboard/AccountPauseDialog.tsx — confirmação de PAUSAR a conta (sem senha: é reversível).
'use client'

import { useState } from 'react'
import { useTheme } from '@/app/contexts/theme'
import { Spinner } from '@/components/Spinner'
import { PauseCircle, X } from 'lucide-react'

interface AccountPauseDialogProps {
    onConfirm: () => Promise<void>
    onClose: () => void
}

export default function AccountPauseDialog({ onConfirm, onClose }: AccountPauseDialogProps) {
    const { colors } = useTheme()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const submit = async () => {
        if (busy) return
        setBusy(true)
        setError(null)
        try {
            await onConfirm()
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Não foi possível pausar a conta.')
            setBusy(false)
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={busy ? undefined : onClose}>
            <div className="w-full max-w-sm rounded-2xl p-6 relative" style={{ background: colors.surface, border: `1px solid ${colors.border}` }} onClick={(e) => e.stopPropagation()}>
                {!busy && (
                    <button onClick={onClose} className="absolute top-4 right-4" style={{ color: colors.textSecondary }}>
                        <X size={20} />
                    </button>
                )}
                <div className="flex flex-col items-center gap-3 text-center">
                    <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: '#f59e0b20', color: '#f59e0b' }}>
                        <PauseCircle size={24} />
                    </div>
                    <h2 className="text-lg font-black" style={{ color: colors.textPrimary }}>Pausar conta</h2>
                    <p className="text-xs" style={{ color: colors.textSecondary }}>
                        Seu perfil some para todo mundo: não abre por link, não aparece na busca, nas listas nem no radar.
                        Você continua logado e pode despausar quando quiser, e tudo volta como estava.
                    </p>
                    {error && <p className="text-xs font-bold" style={{ color: '#ef4444' }}>{error}</p>}
                    <div className="flex gap-2 w-full">
                        <button
                            onClick={onClose}
                            disabled={busy}
                            className="flex-1 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50"
                            style={{ background: `${colors.border}30`, color: colors.textSecondary }}
                        >
                            Cancelar
                        </button>
                        <button
                            onClick={submit}
                            disabled={busy}
                            className="flex-1 py-2.5 rounded-xl font-bold text-sm text-white disabled:opacity-50"
                            style={{ background: 'linear-gradient(135deg, #f59e0b, #f97316)' }}
                        >
                            {busy ? <Spinner size={14} color="#ffffff" /> : 'Pausar conta'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}
