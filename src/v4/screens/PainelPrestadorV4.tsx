'use client'
// Painel do prestador na v4 (/homepage/painel-prestador). O modo prestador liga e desliga o aparecimento dos seus serviços como
// prestador (profiles.service_mode_active). Ligar exige o plano Prestador (a checagem é a mesma: useActivePlans).
// A gravação é pelo saveOwnProfile (regra do projeto para o próprio perfil), não por upsert.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Briefcase, ChevronLeft, Search, Wrench } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { saveOwnProfile } from '@/lib/saveOwnProfile'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { useActivePlans } from '@/hooks/useActivePlans'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

export default function PainelPrestadorV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading: carregandoPerfil } = useProfile()
    const { hasProvider, loading: carregandoPlanos } = useActivePlans(userId)
    const [ativo, setAtivo] = useState(false)
    const [carregado, setCarregado] = useState(false)
    const [trocando, setTrocando] = useState(false)

    useEffect(() => {
        if (carregandoPerfil) return
        if (!userId) { setCarregado(true); return }
        let vivo = true
        supabase.from('profiles').select('service_mode_active').eq('id', userId).maybeSingle().then(({ data }) => {
            if (!vivo) return
            setAtivo(!!data?.service_mode_active)
            setCarregado(true)
        })
        return () => { vivo = false }
    }, [userId, carregandoPerfil])

    const alternar = async () => {
        if (!userId) { router.push('/login?redirect=/homepage/painel-prestador'); return }
        const proximo = !ativo
        if (proximo && !hasProvider) {
            toast.error('Assine o plano Prestador para ativar esse modo.')
            router.push('/homepage/planos?plan=prestador')
            return
        }
        setTrocando(true)
        const { error } = await saveOwnProfile(supabase, userId, { service_mode_active: proximo })
        setTrocando(false)
        if (error) {
            toast.error('Erro ao atualizar o modo prestador: ' + (error.message || 'tente de novo'))
            return
        }
        setAtivo(proximo)
        toast.success(proximo ? 'Modo prestador ativado!' : 'Modo prestador desativado.')
    }

    const carregando = carregandoPerfil || carregandoPlanos || !carregado

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <p className="text-[18px] font-black">Painel do prestador</p>
            </div>

            {carregando && <Esqueleto className="h-[160px] w-full rounded-3xl" />}

            {!carregando && !userId && (
                <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[14px] font-black">Entre na sua conta para usar o painel do prestador.</p>
                    <button type="button" onClick={() => router.push('/login?redirect=/homepage/painel-prestador')} className="mt-3 h-11 px-6 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Entrar</button>
                </div>
            )}

            {!carregando && userId && (
                <>
                    <section className="rounded-3xl p-5 flex flex-col gap-3" style={{ background: cor.cinza, borderLeft: `4px solid ${ativo ? '#22c55e' : cor.borda}` }}>
                        <div className="flex items-center gap-3">
                            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: ativo ? '#22c55e20' : cor.borda }}>
                                <Briefcase size={20} style={{ color: ativo ? '#16a34a' : cor.sub }} />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="text-[15px] font-black">Modo prestador {ativo ? 'ligado' : 'desligado'}</p>
                                <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>
                                    {ativo ? 'Seus serviços aparecem para quem procura.' : hasProvider ? 'Ligue para aparecer como prestador.' : 'Precisa do plano Prestador para ligar.'}
                                </p>
                            </div>
                        </div>
                        <button type="button" disabled={trocando} onClick={alternar} className="h-12 rounded-full text-[14px] font-black disabled:opacity-50" style={ativo ? { background: cor.borda, color: cor.texto } : { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' }}>
                            {ativo ? 'Desligar modo prestador' : hasProvider ? 'Ligar modo prestador' : 'Ver o plano Prestador'}
                        </button>
                    </section>

                    <p className="text-[13px] font-black px-1" style={{ color: cor.texto }}>Atalhos</p>
                    <div className="grid grid-cols-2 gap-2.5">
                        <button type="button" onClick={() => router.push('/homepage/painel-perfil/servicos')} className="rounded-2xl p-4 flex flex-col items-start gap-2 text-left" style={{ background: cor.cinza }}>
                            <Wrench size={18} style={{ color: LARANJA }} />
                            <span className="text-[13px] font-black" style={{ color: cor.texto }}>Meus serviços</span>
                            <span className="text-[11px] font-semibold" style={{ color: cor.sub }}>Publicar e editar</span>
                        </button>
                        <button type="button" onClick={() => router.push('/homepage/procurar-servico')} className="rounded-2xl p-4 flex flex-col items-start gap-2 text-left" style={{ background: cor.cinza }}>
                            <Search size={18} style={{ color: LARANJA }} />
                            <span className="text-[13px] font-black" style={{ color: cor.texto }}>Pedidos de serviço</span>
                            <span className="text-[11px] font-semibold" style={{ color: cor.sub }}>Ver quem procura</span>
                        </button>
                    </div>
                </>
            )}
        </div>
    )
}
