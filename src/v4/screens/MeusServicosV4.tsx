'use client'
// Meus serviços publicados na v4 (/homepage/meus-servicos). Cabeçalho e apresentação no desenho v4. A lista dos serviços (MyServicesBoard)
// e os pedidos em aberto (MyOpenServiceRequests) são os mesmos componentes da v3, com as mesmas props.
import { useEffect } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import MyServicesBoard from '@/components/ProfileDashboard/MyServicesBoard'
import MyOpenServiceRequests from '@/components/MyOpenServiceRequests'
import { Esqueleto } from '@/v4/Esqueleto'

export default function MeusServicosV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, profileSlug, loading: carregandoPerfil } = useProfile()

    useEffect(() => {
        if (!carregandoPerfil && !userId) router.replace('/login?redirect=/homepage/meus-servicos')
    }, [carregandoPerfil, userId, router])

    if (carregandoPerfil || !userId) {
        return <Esqueleto className="h-[240px] w-full rounded-3xl" />
    }

    return (
        <div className="flex flex-col gap-5 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <p className="text-[18px] font-black">Meus serviços</p>
            </div>

            <MyOpenServiceRequests limit={30} title="Seus pedidos em aberto" />

            <section className="flex flex-col gap-1.5">
                <p className="text-[20px] font-black leading-tight" style={{ color: cor.texto }}>Meus serviços publicados</p>
                <p className="text-[13px] font-semibold" style={{ color: cor.sub }}>
                    Os serviços das suas lojas (o valor é opcional) e os do seu perfil (sem valor: o cliente combina com você).
                </p>
            </section>

            <MyServicesBoard profileId={userId} profileSlug={profileSlug || ''} linkToProfile v4 />
        </div>
    )
}
