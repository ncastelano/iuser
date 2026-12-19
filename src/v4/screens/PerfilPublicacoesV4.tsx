'use client'
// Publicações do perfil na v4 (painel do perfil → Publicações, /homepage/painel-perfil/publicacoes): a mesma tela de publicações da loja,
// com o dono sendo a pessoa (owner_id, sem loja). Voltar leva ao painel do perfil.
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import PublicacoesLojaV4 from '@/v4/screens/PublicacoesLojaV4'
import { Esqueleto } from '@/v4/Esqueleto'

export default function PerfilPublicacoesV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()

    if (loading) return <Esqueleto className="h-[160px] w-full rounded-3xl" />
    if (!userId) return <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Entre na sua conta para ver suas publicações.</p></div>

    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3 mt-2 pr-14">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage/painel-perfil'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                <p className="text-[16px] font-black">Minhas publicações</p>
            </div>
            <PublicacoesLojaV4 alvo={{ tipo: 'perfil', profileId: userId }} cor={cor} />
        </div>
    )
}
