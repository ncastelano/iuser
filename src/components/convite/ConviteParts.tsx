// Casco e avatar de quem convidou: a mesma primeira tela do convite de pessoa (convite) e do convite de loja.
'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { useTheme } from '@/app/contexts/theme'
import Header from '@/components/Header'
import { PlanRingFrame, useAvatarBorder } from '@/components/PlanAvatarRing'
import { HOME_GRADIENT } from '@/app/(main)/inicio/sections/HomeSectionKit'

// Cartão no padrão da versão 3.0: superfície sólida, borda do tema, sem vidro nem sombra
export function V3Card({ children, className = '', style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
    const { colors } = useTheme()
    return (
        <div className={`rounded-3xl p-5 ${className}`} style={{ background: colors.surface, border: `1px solid ${colors.border}`, ...style }}>
            {children}
        </div>
    )
}

export function InviterAvatar({ id, url, name }: { id: string; url?: string | null; name?: string | null }) {
    const border = useAvatarBorder(id)
    const photo = url ? (
        <img src={url} alt={name || ''} className="w-24 h-24 rounded-full object-cover block" />
    ) : (
        <span className="w-24 h-24 rounded-full flex items-center justify-center text-3xl font-black text-white" style={{ background: HOME_GRADIENT }}>
            {name?.charAt(0) || '?'}
        </span>
    )
    return (
        <div className="relative flex items-center justify-center" style={{ filter: 'drop-shadow(0 0 22px rgba(249,115,22,0.45))' }}>
            {border ? (
                <PlanRingFrame colors={border} width={4}>{photo}</PlanRingFrame>
            ) : (
                <span className="rounded-full p-1 block" style={{ background: HOME_GRADIENT }}>
                    <span className="block rounded-full p-0.5 bg-white/90">{photo}</span>
                </span>
            )}
        </div>
    )
}

/** Casco da página igual ao da home: fundo animado + Header "iUser" com "Olá, @..." + coluna central */
export function ConviteShell({ children }: { children: React.ReactNode }) {
    const router = useRouter()
    const { colors } = useTheme()
    return (
        <div className="min-h-dvh" style={{ background: colors.background }}>
            <main className="min-h-dvh pb-28">
                <Header
                    title="iUser"
                    showBack={false}
                    showSearch={false}
                />
                <div className="px-4 pt-6 flex justify-center">
                    <div className="w-full max-w-md flex flex-col gap-4">{children}</div>
                </div>
            </main>
        </div>
    )
}
