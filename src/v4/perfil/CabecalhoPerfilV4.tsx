'use client'
// Cabeçalho da página de perfil (padrão da home v4): foto, nome e @ lado a lado, a descrição e, embaixo, as ações
// numa fileira horizontal. Não tem chips de ativação: cada coisa que a pessoa tem é um bloco abaixo.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useCoresV4 } from '@/v4/paletaV4'
import { LARANJA } from './BlocoPerfilV4'
import { joinIuser } from '@/modules/stories'

interface Props {
    perfil: any
    dono: boolean
    verComoCliente: boolean
    setVerComoCliente: (v: boolean) => void
    userId: string | null
}

export function CabecalhoPerfilV4({ perfil, dono, verComoCliente, setVerComoCliente, userId }: Props) {
    const router = useRouter()
    const { colors } = useCoresV4()
    const [seguindo, setSeguindo] = useState<boolean | null>(null)
    const [enviando, setEnviando] = useState(false)
    const souDono = !!userId && userId === perfil.id

    useEffect(() => {
        if (!userId || souDono) return
        supabase.from('follows').select('following_id').eq('follower_id', userId).eq('following_id', perfil.id).maybeSingle()
            .then(({ data }) => setSeguindo(!!data))
    }, [userId, perfil.id, souDono])

    async function alternarSeguir() {
        if (!userId || enviando || seguindo === null) return
        setEnviando(true)
        const { error } = seguindo
            ? await supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', perfil.id)
            : await supabase.from('follows').insert({ follower_id: userId, following_id: perfil.id })
        setEnviando(false)
        if (error) { toast.error('Não foi possível mudar o seguir'); return }
        setSeguindo(!seguindo)
    }

    const pilula = 'flex-shrink-0 h-9 px-4 rounded-full text-[12.5px] font-black'

    // "Contar que entrei": publica uma história de entrada no Flash (um toque por vez; cada toque vira uma história)
    async function contarEntrada() {
        if (enviando) return
        setEnviando(true)
        const r = await joinIuser()
        setEnviando(false)
        if (r.ok) toast.success('Publicado no Flash: você entrou no iUser!')
        else if (r.error === 'daily_limit') toast.error('Você já contou isso muitas vezes hoje. Tente amanhã.')
        else toast.error('Não deu para publicar agora. Tente de novo.')
    }

    return (
        <header className="pt-2">
            {verComoCliente && (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-full px-4 py-2 text-[12px] font-black text-white" style={{ background: 'rgba(17,24,39,0.92)' }}>
                    Você está vendo como o cliente vê
                    <button onClick={() => setVerComoCliente(false)} className="h-7 px-3 rounded-full bg-white text-[#111827]">Voltar</button>
                </div>
            )}

            <div className="flex items-center gap-4">
                <div className="w-[72px] h-[72px] rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center text-2xl font-black text-white" style={{ background: LARANJA }}>
                    {perfil.avatar_url ? <img src={perfil.avatar_url} alt="" className="w-full h-full object-cover" /> : (perfil.name || '?').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                    <h1 className="text-[19px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{perfil.name}</h1>
                    <p className="text-[12.5px] font-semibold truncate" style={{ color: colors.textSecondary }}>@{perfil.profileSlug}</p>
                </div>
            </div>

            {perfil.description && (
                <p className="mt-3 text-[13.5px] leading-relaxed" style={{ color: colors.textPrimary }}>{perfil.description}</p>
            )}

            <div className="mt-4 -mx-4 px-4 flex gap-2 overflow-x-auto pb-1 v4-rail">
                {dono && !verComoCliente && (
                    <>
                        <button onClick={() => router.push('/homepage/painel-perfil/configurar')} className={`${pilula} text-white`} style={{ background: LARANJA }}>Editar perfil</button>
                        <button onClick={() => setVerComoCliente(true)} className={pilula} style={{ background: colors.border, color: colors.textPrimary }}>Ver como cliente</button>
                        <button onClick={contarEntrada} disabled={enviando} className={`${pilula} disabled:opacity-60`} style={{ background: colors.border, color: colors.textPrimary }}>Contar que entrei</button>
                    </>
                )}
                {!dono && userId && !souDono && seguindo !== null && (
                    <button onClick={alternarSeguir} disabled={enviando} className={`${pilula} disabled:opacity-60`}
                        style={seguindo ? { background: colors.border, color: colors.textPrimary } : { background: LARANJA, color: '#fff' }}>
                        {seguindo ? 'Seguindo' : 'Seguir'}
                    </button>
                )}
            </div>
        </header>
    )
}
