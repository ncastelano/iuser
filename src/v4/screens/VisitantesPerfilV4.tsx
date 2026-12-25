'use client'
// Quem visitou o seu perfil (v4). Lê as visitas do próprio dono (profile_visits, política "Dono ve todas as visitas")
// e junta com o nome, @ e foto públicos de quem visitou. Quem não tem conta aparece como "Visitante sem conta".
// Vem do aviso "Alguém visitou o seu perfil": ?quem=<id> destaca a pessoa e ?quando=<hora> destaca a visita.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { useSearchParams } from 'next/navigation'
import { ArrowLeft, Eye, UserRound } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useCoresV4 } from '../paletaV4'
import { Esqueleto } from '../Esqueleto'
import FrameV4 from './FrameV4'
import QuemVisitouV4 from '../QuemVisitouV4'
import { avatarPublico } from '@/lib/avatarPublico'

type Visita = { viewer_id: string | null; anonymous_id: string | null; created_at: string }
type Gente = { id: string; name: string | null; profileSlug: string | null; avatar_url: string | null }
type Grupo = { chave: string; visitas: Visita[]; ultima: string; gente: Gente | null }

function quando(iso: string) {
    const d = new Date(iso)
    const min = Math.round((Date.now() - d.getTime()) / 60000)
    if (min < 1) return 'agora'
    if (min < 60) return `há ${min} min`
    const hoje = new Date().toDateString() === d.toDateString()
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    const dia = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    return hoje ? `hoje, ${hora}` : `${dia}, ${hora}`
}

export default function VisitantesPerfilV4() {
    const router = useRouter()
    const sp = useSearchParams()
    const quem = sp.get('quem')
    const quando0 = sp.get('quando')
    const { colors } = useCoresV4()
    const { userId, loading } = useProfile()
    const [visitas, setVisitas] = useState<Visita[] | null>(null)
    const [gente, setGente] = useState<Record<string, Gente>>({})
    const [totais, setTotais] = useState<{ total: number; unique: number } | null>(null)
    const destaque = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        if (!userId) return
        let vivo = true
        ;(async () => {
            const { data } = await supabase.from('profile_visits')
                .select('viewer_id, anonymous_id, created_at')
                .eq('profile_id', userId).order('created_at', { ascending: false }).limit(300)
            const linhas = (data as Visita[] | null) ?? []
            const ids = Array.from(new Set(linhas.map((v) => v.viewer_id).filter((x): x is string => !!x)))
            const mapa: Record<string, Gente> = {}
            if (ids.length) {
                const { data: g } = await supabase.from('profiles').select('id, name, profileSlug, avatar_url').in('id', ids)
                for (const x of (g as Gente[] | null) ?? []) mapa[x.id] = x
            }
            const { data: t } = await supabase.rpc('profile_visit_totals', { p_profile: userId })
            if (!vivo) return
            const tt = (t ?? {}) as { total?: number; unique?: number }
            setVisitas(linhas)
            setGente(mapa)
            setTotais({ total: Number(tt.total ?? linhas.length), unique: Number(tt.unique ?? 0) })
        })()
        return () => { vivo = false }
    }, [userId])

    // agrupa por pessoa (ou por visitante anônimo), com a visita mais recente primeiro
    const grupos = useMemo<Grupo[]>(() => {
        const mapa = new Map<string, Grupo>()
        for (const v of visitas ?? []) {
            const chave = v.viewer_id ? `u:${v.viewer_id}` : `a:${v.anonymous_id ?? 'x'}`
            const g = mapa.get(chave) ?? { chave, visitas: [], ultima: v.created_at, gente: v.viewer_id ? gente[v.viewer_id] ?? null : null }
            g.visitas.push(v)
            if (v.created_at > g.ultima) g.ultima = v.created_at
            mapa.set(chave, g)
        }
        return Array.from(mapa.values()).sort((a, b) => (a.ultima < b.ultima ? 1 : -1))
    }, [visitas, gente])

    // a visita do aviso: a pessoa certa é destacada e a página rola até ela
    const alvoChave = quem ? `u:${quem}` : null
    useEffect(() => {
        if (!destaque.current) return
        const t = setTimeout(() => destaque.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250)
        return () => clearTimeout(t)
    }, [grupos, alvoChave])

    const nomeDe = (g: Grupo) => {
        if (g.gente) return g.gente.name || (g.gente.profileSlug ? `@${g.gente.profileSlug}` : 'Pessoa')
        return 'Visitante sem conta'
    }

    return (
        <FrameV4>
            <div className="pb-8">
                <div className="flex items-center gap-2 mb-3">
                    <button onClick={() => router.back()} aria-label="Voltar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                        <ArrowLeft size={16} />
                    </button>
                    <h1 className="text-[22px] font-black flex-1" style={{ color: colors.textPrimary }}>Quem visitou</h1>
                </div>

                {loading || visitas === null ? (
                    <div className="flex flex-col gap-2"><Esqueleto className="h-[64px] w-full rounded-2xl" /><Esqueleto className="h-[64px] w-full rounded-2xl" /><Esqueleto className="h-[64px] w-full rounded-2xl" /></div>
                ) : (
                    <>
                        <div className="rounded-2xl p-3.5 mb-3 flex items-center gap-3" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                            <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: '#f9731626', color: '#f97316' }}><Eye size={18} /></span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[14px] font-black" style={{ color: colors.textPrimary }}>{totais ? `${totais.total} visitas no total` : 'Visitas'}</span>
                                <span className="block text-[12px]" style={{ color: colors.textSecondary }}>{totais ? `${totais.unique} pessoas diferentes` : 'Quem passou pelo seu perfil e quando'}</span>
                            </span>
                        </div>

                        {/* produtos, flash e sacola do que é seu (o painel do perfil junta tudo) */}
                        <p className="text-[12px] font-black uppercase tracking-wider mt-5 mb-2" style={{ color: colors.textSecondary }}>Produtos, flash e sacola</p>
                        <div className="mb-4">
                            <QuemVisitouV4 semPerfil texto={colors.textPrimary} sub={colors.textSecondary} cartao={{ background: colors.surface, border: `1px solid ${colors.border}` }} />
                        </div>

                        {grupos.length === 0 && (
                            <div className="rounded-2xl p-6 text-center" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                                <p className="text-[14px] font-black" style={{ color: colors.textPrimary }}>Ninguém visitou seu perfil ainda</p>
                                <p className="text-[12px] mt-1" style={{ color: colors.textSecondary }}>Divulgue seu link: quem abrir seu perfil aparece aqui.</p>
                            </div>
                        )}

                        <div className="flex flex-col gap-2">
                            {grupos.map((g) => {
                                const destacado = alvoChave === g.chave
                                const podeAbrir = !!g.gente?.profileSlug
                                const abre = () => { if (g.gente?.profileSlug) router.push(`/homepage/perfil/${g.gente.profileSlug}`) }
                                return (
                                    <div key={g.chave} ref={destacado ? destaque : undefined} className="rounded-2xl p-3" style={{ background: colors.surface, border: `1px solid ${destacado ? '#f97316' : colors.border}`, boxShadow: destacado ? '0 0 0 3px #f9731633' : 'none' }}>
                                        <button onClick={abre} disabled={!podeAbrir} className="w-full flex items-center gap-3 text-left disabled:cursor-default">
                                            <span className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 font-black text-white" style={{ background: avatarPublico(g.gente?.avatar_url) ? colors.border : 'linear-gradient(135deg,#f97316,#dc2626)' }}>
                                                {avatarPublico(g.gente?.avatar_url) ? <img src={avatarPublico(g.gente?.avatar_url)!} alt="" className="w-full h-full object-cover" /> : g.gente ? (g.gente.name || '?').charAt(0).toUpperCase() : <UserRound size={18} />}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[14px] font-black truncate" style={{ color: colors.textPrimary }}>{nomeDe(g)}</span>
                                                {g.gente?.profileSlug && <span className="block text-[11.5px] truncate" style={{ color: colors.textSecondary }}>@{g.gente.profileSlug}</span>}
                                                <span className="block text-[11.5px] mt-0.5" style={{ color: colors.textSecondary }}>
                                                    {g.visitas.length === 1 ? '1 visita' : `${g.visitas.length} visitas`} · última {quando(g.ultima)}
                                                </span>
                                            </span>
                                        </button>
                                        {/* as visitas dessa pessoa, da mais nova para a mais antiga */}
                                        <div className="mt-2.5 flex flex-col gap-1 pl-14">
                                            {g.visitas.slice(0, 5).map((v, i) => {
                                                const marcada = destacado && !!quando0 && Math.abs(new Date(v.created_at).getTime() - new Date(quando0).getTime()) < 60_000
                                                return (
                                                    <span key={i} className="flex items-center gap-2 text-[11.5px]" style={{ color: marcada ? '#f97316' : colors.textSecondary, fontWeight: marcada ? 900 : 600 }}>
                                                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: marcada ? '#f97316' : colors.border }} />
                                                        {new Date(v.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                                                        {marcada && <span>· visita do aviso</span>}
                                                    </span>
                                                )
                                            })}
                                            {g.visitas.length > 5 && <span className="text-[11px]" style={{ color: colors.textSecondary }}>e mais {g.visitas.length - 5}</span>}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </>
                )}
            </div>
        </FrameV4>
    )
}
