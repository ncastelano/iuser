'use client'
// Moldura das telas de seção do painel do perfil (v4): voltar + título, e o conteúdo embaixo.
import { type ReactNode } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ArrowLeft } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import FrameV4 from './FrameV4'

export default function SecaoPainelV4({ titulo, children }: { titulo: string; children: ReactNode }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const texto = claro ? '#0b0d10' : '#ffffff'
    const cinza = claro ? '#f4f5f7' : '#161a20'
    return (
        <FrameV4>
            <div className="flex items-center gap-3 mb-4">
                <button onClick={() => router.push('/homepage/painel-perfil')} aria-label="Voltar ao painel do perfil"
                    className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-90" style={{ background: cinza, color: texto }}>
                    <ArrowLeft size={18} />
                </button>
                <h1 className="text-[20px] font-black truncate" style={{ color: texto }}>{titulo}</h1>
            </div>
            {children}
        </FrameV4>
    )
}
