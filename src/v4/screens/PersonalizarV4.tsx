'use client'
// Personalizar (v4, /homepage/personalizar): o tema (claro ou escuro) e o tamanho das letras. Escolha vale na hora e fica salva
// no perfil (app_theme e font_size, como nas configurações da v3). Sem conta, vale só neste aparelho.
import { useRouter } from '@/v4/useRouterV4'
import { ArrowLeft, Check, Moon, Sun } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useFontStore } from '@/store/useFontStore'
import { supabase } from '@/lib/supabase/client'
import { saveOwnProfile } from '@/lib/saveOwnProfile'
import { toast } from '@/lib/toast'
import FrameV4 from './FrameV4'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
type Tamanho = 'normal' | 'large' | 'extra-large'
const TAMANHOS: { id: Tamanho; label: string; exemplo: string; px: number }[] = [
    { id: 'normal', label: 'Normal', exemplo: 'Pedir motorista', px: 15 },
    { id: 'large', label: 'Grande', exemplo: 'Pedir motorista', px: 17 },
    { id: 'extra-large', label: 'Extra grande', exemplo: 'Pedir motorista', px: 19 },
]

export default function PersonalizarV4() {
    const router = useRouter()
    const tema = useTheme((s) => s.current)
    const setTema = useTheme((s) => s.setTheme)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId } = useProfile()
    const tamanho = useFontStore((s) => s.fontSize)
    const setTamanho = useFontStore((s) => s.setFontSize)

    // grava no perfil (se houver conta); sem conta, a escolha fica só neste aparelho
    const salvar = async (campos: { app_theme?: string; font_size?: string }) => {
        if (!userId) return
        const { error } = await saveOwnProfile(supabase, userId, campos)
        if (error) toast.error('Não foi possível salvar. Tente de novo.')
    }
    const escolherTema = (t: 'claro-v4' | 'escuro-v4') => { setTema(t); salvar({ app_theme: t }) }
    const escolherTamanho = (t: Tamanho) => { setTamanho(t); salvar({ font_size: t }) }

    return (
        <FrameV4>
            <div className="flex items-center gap-2 mb-4">
                <button onClick={() => router.back()} aria-label="Voltar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ border: `1px solid ${cor.borda}`, color: cor.texto }}>
                    <ArrowLeft size={16} />
                </button>
                <h1 className="text-[22px] font-black" style={{ color: cor.texto }}>Personalizar</h1>
            </div>

            <p className="text-[11px] font-black uppercase tracking-wider mb-2 px-1" style={{ color: cor.sub }}>Tema</p>
            <div className="grid grid-cols-2 gap-2 mb-6">
                {([
                    { t: 'claro-v4' as const, l: 'Claro', icone: <Sun size={16} /> },
                    { t: 'escuro-v4' as const, l: 'Escuro', icone: <Moon size={16} /> },
                ]).map((op) => {
                    const ativo = tema === op.t
                    return (
                        <button key={op.t} onClick={() => escolherTema(op.t)} aria-pressed={ativo}
                            className="h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-black transition active:scale-95"
                            style={ativo ? { background: LARANJA, color: '#ffffff' } : { background: cor.cinza, color: cor.texto }}>
                            {op.icone} {op.l}
                        </button>
                    )
                })}
            </div>

            <p className="text-[11px] font-black uppercase tracking-wider mb-2 px-1" style={{ color: cor.sub }}>Tamanho das letras</p>
            <div className="flex flex-col gap-2">
                {TAMANHOS.map((t) => {
                    const ativo = tamanho === t.id
                    return (
                        <button key={t.id} onClick={() => escolherTamanho(t.id)} aria-pressed={ativo}
                            className="rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left transition active:scale-[0.99]"
                            style={{ background: cor.cinza, border: ativo ? `2px solid ${LARANJA}` : `2px solid transparent` }}>
                            <span className="min-w-0">
                                <span className="block text-[14px] font-black" style={{ color: cor.texto }}>{t.label}</span>
                                <span className="block font-semibold mt-1" style={{ color: cor.sub, fontSize: t.px }}>{t.exemplo}</span>
                            </span>
                            {ativo && <span className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: LARANJA }}><Check size={14} color="#ffffff" /></span>}
                        </button>
                    )
                })}
            </div>
            <p className="text-[12px] mt-3 px-1" style={{ color: cor.sub }}>
                {userId ? 'Sua escolha fica salva na sua conta e vale em qualquer aparelho.' : 'Sem conta: a escolha vale só neste aparelho.'}
            </p>
        </FrameV4>
    )
}
