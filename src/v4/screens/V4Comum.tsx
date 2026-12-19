'use client'
// Peças comuns das telas da v4 que o painel do perfil abre: cabeçalho com voltar e a moldura de cartão, nos dois temas.
import type { ReactNode } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ArrowLeft } from 'lucide-react'
import { useCoresV4 } from '../paletaV4'

export function CabecalhoV4({ titulo, sub }: { titulo: string; sub?: string }) {
    const router = useRouter()
    const { colors } = useCoresV4()
    return (
        <div className="mb-4">
            <div className="flex items-center gap-2">
                <button onClick={() => router.back()} aria-label="Voltar" className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                    <ArrowLeft size={16} />
                </button>
                <h1 className="text-[22px] font-black" style={{ color: colors.textPrimary }}>{titulo}</h1>
            </div>
            {sub && <p className="text-[12.5px] font-semibold mt-1.5 px-1" style={{ color: colors.textSecondary }}>{sub}</p>}
        </div>
    )
}

export function CartaoV4({ children }: { children: ReactNode }) {
    const { colors } = useCoresV4()
    return <div className="rounded-2xl p-4 mb-3" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>{children}</div>
}

export function TituloSecaoV4({ children }: { children: ReactNode }) {
    const { colors } = useCoresV4()
    return <p className="text-[11px] font-black uppercase tracking-wider mb-2 px-1 mt-5" style={{ color: colors.textSecondary }}>{children}</p>
}
