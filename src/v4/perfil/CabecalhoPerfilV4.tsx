'use client'
// Cabeçalho do perfil na v4: as mesmas informações do perfil da v3 (capa, foto, nota, visitas, seguidores,
// seguindo, bairro, descrição, redes e ações), no desenho da v4 e com as cores do tema (useCoresV4).
import { useEffect, useState } from 'react'
import { MapPin, Star, Eye } from 'lucide-react'
import { useRouter } from '@/v4/useRouterV4'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useCoresV4 } from '@/v4/paletaV4'
import { buildSocialLinks } from '@/lib/socialLinks'
import { LARANJA } from './BlocoPerfilV4'
import { joinIuser } from '@/modules/stories'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
interface Props {
    perfil: any
    dono: boolean
    verComoCliente: boolean
    setVerComoCliente: (v: boolean) => void
    userId: string | null
    seguidores: number
    seguindo: number
    visitas: number
}

export function CabecalhoPerfilV4({ perfil, dono, verComoCliente, setVerComoCliente, userId, seguidores: seguidoresInicial, seguindo: seguindoTotal, visitas }: Props) {
    const router = useRouter()
    const { colors } = useCoresV4()
    const [seguindoPessoa, setSeguindoPessoa] = useState<boolean | null>(null)
    const [enviando, setEnviando] = useState(false)
    const [seguidores, setSeguidores] = useState(seguidoresInicial)
    const souDono = !!userId && userId === perfil.id

    useEffect(() => setSeguidores(seguidoresInicial), [seguidoresInicial])

    useEffect(() => {
        if (!userId || souDono) return
        supabase.from('follows').select('following_id').eq('follower_id', userId).eq('following_id', perfil.id).maybeSingle()
            .then(({ data }) => setSeguindoPessoa(!!data))
    }, [userId, perfil.id, souDono])

    async function alternarSeguir() {
        if (!userId || enviando || seguindoPessoa === null) return
        setEnviando(true)
        const { error } = seguindoPessoa
            ? await supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', perfil.id)
            : await supabase.from('follows').insert({ follower_id: userId, following_id: perfil.id })
        setEnviando(false)
        if (error) { toast.error('Não foi possível mudar o seguir'); return }
        setSeguindoPessoa(!seguindoPessoa)
        setSeguidores((n) => Math.max(0, n + (seguindoPessoa ? -1 : 1)))
    }

    // "Contar que entrei": publica uma história de entrada no Flash
    async function contarEntrada() {
        if (enviando) return
        setEnviando(true)
        const r = await joinIuser()
        setEnviando(false)
        if (r.ok) toast.success('Publicado no Flash: você entrou no iUser!')
        else if (r.error === 'daily_limit') toast.error('Você já contou isso muitas vezes hoje. Tente amanhã.')
        else toast.error('Não deu para publicar agora. Tente de novo.')
    }

    const nota = Number(perfil.ratings_avg || 0)
    const avaliacoes = Number(perfil.ratings_count || 0)
    const links = buildSocialLinks({ instagram: perfil.instagram, youtube: perfil.youtube, facebook: perfil.facebook, x: perfil.x })
    const bairro = perfil.public_address || null
    const pilula = 'h-10 px-5 rounded-full text-[13px] font-black inline-flex items-center justify-center active:scale-[0.98] transition disabled:opacity-60'
    const cartao = 'flex flex-col items-center min-w-[72px] px-3 py-2 rounded-2xl'
    const secundaria = { background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }

    return (
        <header>
            {verComoCliente && (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-full px-4 py-2 text-[12px] font-black text-white" style={{ background: 'rgba(17,24,39,0.92)' }}>
                    Você está vendo como o cliente vê
                    <button onClick={() => setVerComoCliente(false)} className="h-7 px-3 rounded-full bg-white text-[#111827]">Voltar</button>
                </div>
            )}

            {/* capa: a imagem da capa quando existe, senão o tom da marca */}
            <div className="relative -mx-4 h-[150px] overflow-hidden"
                style={{ background: perfil.banner_url ? colors.surface : `linear-gradient(135deg, ${LARANJA}, #fb923c 55%, ${colors.surface})` }}>
                {perfil.banner_url && <img src={perfil.banner_url} alt="" className="absolute inset-0 w-full h-full object-cover" />}
            </div>

            {/* foto sobreposta à capa, nome e @ centralizados */}
            <div className="relative -mt-12 flex flex-col items-center text-center">
                <div className="rounded-full overflow-hidden flex items-center justify-center text-3xl font-black text-white flex-shrink-0"
                    style={{ width: 96, height: 96, background: LARANJA, border: `4px solid ${colors.background}`, boxShadow: `0 6px 20px -6px ${colors.border}` }}>
                    {perfil.avatar_url ? <img src={perfil.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (perfil.name || '?').charAt(0).toUpperCase()}
                </div>
                <h1 className="mt-3 text-[21px] font-black leading-tight" style={{ color: colors.textPrimary }}>{perfil.name}</h1>
                <p className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>@{perfil.profileSlug}</p>
                {bairro && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-semibold" style={{ color: colors.textSecondary }}><MapPin size={13} /> {bairro}</p>
                )}
            </div>

            {/* números: nota, visitas, seguidores e seguindo */}
            <div className="mt-4 flex justify-center gap-2 flex-wrap">
                <div className={cartao} style={{ background: colors.surface }}>
                    <span className="inline-flex items-center gap-1 text-[15px] font-black" style={{ color: colors.textPrimary }}>
                        <Star size={14} fill="#eab308" color="#eab308" /> {avaliacoes > 0 ? nota.toFixed(1) : '—'}
                    </span>
                    <span className="text-[11px] font-semibold" style={{ color: colors.textSecondary }}>{avaliacoes} {avaliacoes === 1 ? 'avaliação' : 'avaliações'}</span>
                </div>
                <div className={cartao} style={{ background: colors.surface }}>
                    <span className="inline-flex items-center gap-1 text-[15px] font-black" style={{ color: colors.textPrimary }}><Eye size={14} /> {visitas}</span>
                    <span className="text-[11px] font-semibold" style={{ color: colors.textSecondary }}>visitas</span>
                </div>
                <div className={cartao} style={{ background: colors.surface }}>
                    <span className="text-[15px] font-black" style={{ color: colors.textPrimary }}>{seguidores}</span>
                    <span className="text-[11px] font-semibold" style={{ color: colors.textSecondary }}>seguidores</span>
                </div>
                <div className={cartao} style={{ background: colors.surface }}>
                    <span className="text-[15px] font-black" style={{ color: colors.textPrimary }}>{seguindoTotal}</span>
                    <span className="text-[11px] font-semibold" style={{ color: colors.textSecondary }}>seguindo</span>
                </div>
            </div>

            {perfil.description && (
                <p className="mt-4 text-[14px] leading-relaxed text-center" style={{ color: colors.textPrimary }}>{perfil.description}</p>
            )}

            {links.length > 0 && (
                <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1">
                    {links.map((l) => (
                        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="text-[12.5px] font-bold underline underline-offset-2" style={{ color: colors.textSecondary }}>
                            {l.label}
                        </a>
                    ))}
                </div>
            )}

            {/* ações: o dono edita (no painel) e vê como cliente; o visitante segue ou conversa */}
            <div className="mt-5 flex flex-wrap justify-center gap-2">
                {dono && !verComoCliente && (
                    <>
                        <button onClick={() => router.push('/homepage/painel-perfil')} className={`${pilula} text-white`} style={{ background: DEGRADE_LARANJA_VERMELHO }}>Editar perfil</button>
                        <button onClick={() => setVerComoCliente(true)} className={pilula} style={secundaria}>Ver como cliente</button>
                        <button onClick={contarEntrada} disabled={enviando} className={pilula} style={secundaria}>Contar que entrei</button>
                    </>
                )}
                {!dono && userId && !souDono && seguindoPessoa !== null && (
                    <button onClick={alternarSeguir} disabled={enviando} className={pilula}
                        style={seguindoPessoa ? secundaria : { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' }}>
                        {seguindoPessoa ? 'Seguindo' : 'Seguir'}
                    </button>
                )}
            </div>
        </header>
    )
}
