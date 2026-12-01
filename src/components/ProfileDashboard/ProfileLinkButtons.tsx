// "Ver meu Perfil" e "Convidar para o iUser" — ficam no topo do painel, em cima de "Informações do Perfil" (junto de "Conta").
'use client'

import { useRouter } from 'next/navigation'
import { Store, User } from 'lucide-react'
import { handleShareLink } from '@/lib/share'
import InviteButton from '@/components/InviteButton'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

export default function ProfileLinkButtons({ profileSlug }: { profileSlug: string }) {
    const router = useRouter()
    const base = {
        padding: '0.75rem 1.25rem',
        borderRadius: '9999px',
        fontWeight: 700,
        fontSize: '0.875rem',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.5rem',
        flex: 1,
        border: 'none',
        cursor: 'pointer',
        background: GRADIENT,
        color: '#ffffff',
        boxShadow: '0 4px 12px #f9731640',
    } as const

    return (
        <div className="flex gap-2 flex-wrap">
            <button onClick={() => router.push(`/${profileSlug}`)} style={base} className="hover:scale-105 transition-transform">
                <User size={18} />
                Ver meu Perfil
            </button>
            <InviteButton className="!w-auto flex-1 min-w-[160px]" />
            <button
                onClick={() => {
                    // Link para enviar a quem vai cadastrar a loja: cria a loja e o perfil juntos e já fica ligado a quem convidou (?ref=)
                    const origin = typeof window !== 'undefined' ? window.location.origin : ''
                    handleShareLink({
                        title: 'Cadastre sua loja no iUser',
                        text: `@${profileSlug} te convida para cadastrar sua loja no iUser. Você cria a loja e o seu perfil juntos e já entra na rede dele:`,
                        url: `${origin}/criar-loja-com-cadastro?ref=${profileSlug}`,
                    })
                }}
                style={{ ...base, background: '#111827', boxShadow: '0 4px 12px #11182740' }}
                className="hover:scale-105 transition-transform"
            >
                <Store size={18} />
                Convidar para cadastrar loja
            </button>
        </div>
    )
}
