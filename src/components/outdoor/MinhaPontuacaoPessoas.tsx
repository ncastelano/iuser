'use client'
// components/outdoor/MinhaPontuacaoPessoas.tsx — "Minha pontuação e graduação" na página do Outdoor iUser (/outdoor/pessoas).
// Fica recolhido numa linha para as pessoas do Outdoor aparecerem logo abaixo do título; tocar abre o cartão completo.
import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import Commission from '@/components/ProfileDashboard/Commission'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { ForceExpandedContext } from '@/hooks/usePersistedExpanded'

export default function MinhaPontuacaoPessoas() {
    const { userId, profileSlug } = useProfile()
    const { colors } = useTheme()
    const [aberto, setAberto] = useState(false)
    if (!userId) return null
    return (
        <div className="mb-3">
            <button onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
                className="w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left"
                style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                <span className="text-[14px] font-black" style={{ color: colors.textPrimary }}>Minha pontuação</span>
                {aberto ? <ChevronUp size={18} style={{ color: colors.textSecondary }} /> : <ChevronDown size={18} style={{ color: colors.textSecondary }} />}
            </button>
            {aberto && (
                <div className="mt-3">
                    <ForceExpandedContext.Provider value>
                        <Commission userId={userId} profileSlug={profileSlug || undefined} view="graduacao" soPontuacao />
                    </ForceExpandedContext.Provider>
                </div>
            )}
        </div>
    )
}
