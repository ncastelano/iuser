'use client'
import LogoLojaV4 from '@/v4/LogoLojaV4'
// Página de um compromisso compartilhado, na v4 (/homepage/compromisso/<id>). Mesma leitura da v3: a rota /api/appointments/<id>/share
// devolve os dados quando o compromisso é público ou quando a pessoa participa; senão responde privado, login ou não encontrado.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { CalendarDays, ChevronLeft, Clock3, Globe, Lock, Store as StoreIcon, UserRound } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

interface Compartilhado {
    id: string; date: string; time: string; durationMinutes: number | null; title: string
    status: 'confirmed' | 'pending' | 'cancelled' | 'completed'
    isPublic: boolean
    store: { name: string | null; slug: string | null; logoUrl: string | null } | null
    people: { id: string; name: string | null; profileSlug: string | null; avatarUrl: string | null; isViewer: boolean }[]
    viewerIsParticipant: boolean
}
type Estado = { k: 'carregando' } | { k: 'ok'; d: Compartilhado } | { k: 'entrar' } | { k: 'privado' } | { k: 'nao_achado' } | { k: 'erro' }

const STATUS: Record<string, { texto: string; cor: string }> = {
    confirmed: { texto: 'Confirmado', cor: '#16a34a' },
    pending: { texto: 'Pendente', cor: '#eab308' },
    cancelled: { texto: 'Cancelado', cor: '#dc2626' },
    completed: { texto: 'Concluído', cor: '#2563eb' },
}

function diaLongo(date: string) {
    const d = new Date(`${date}T12:00:00`)
    const txt = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
    return txt.charAt(0).toUpperCase() + txt.slice(1)
}

export default function CompromissoV4({ id }: { id: string }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { loading: carregandoPerfil } = useProfile()
    const [estado, setEstado] = useState<Estado>({ k: 'carregando' })

    useEffect(() => {
        if (carregandoPerfil) return
        let vivo = true
        ;(async () => {
            const { data: { session } } = await supabase.auth.getSession()
            const res = await fetch(`/api/appointments/${id}/share`, {
                headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
            })
            if (!vivo) return
            if (res.ok) return setEstado({ k: 'ok', d: await res.json() })
            if (res.status === 401) return setEstado({ k: 'entrar' })
            if (res.status === 403) return setEstado({ k: 'privado' })
            if (res.status === 404) return setEstado({ k: 'nao_achado' })
            setEstado({ k: 'erro' })
        })().catch(() => { if (vivo) setEstado({ k: 'erro' }) })
        return () => { vivo = false }
    }, [id, carregandoPerfil])

    const topo = (
        <div className="flex items-center gap-3 pt-2">
            <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                <ChevronLeft size={20} />
            </button>
            <p className="text-[16px] font-black">Compromisso</p>
        </div>
    )

    const aviso = (icone: React.ReactNode, titulo: string, texto: string, acao?: React.ReactNode) => (
        <div className="rounded-3xl p-6 flex flex-col items-center gap-3 text-center" style={{ background: cor.cinza }}>
            {icone}
            <p className="text-[16px] font-black">{titulo}</p>
            <p className="text-[13px] font-semibold" style={{ color: cor.sub }}>{texto}</p>
            {acao}
        </div>
    )

    return (
        <div className="flex flex-col gap-4 pb-6">
            {topo}

            {estado.k === 'carregando' && <Esqueleto className="h-[260px] w-full rounded-3xl" />}

            {estado.k === 'entrar' && aviso(<Lock size={34} style={{ color: cor.sub }} />, 'Compromisso privado', 'Entre na sua conta para ver. Só quem participa consegue abrir.',
                <button type="button" onClick={() => router.push(`/login?redirect=${encodeURIComponent(`/homepage/compromisso/${id}`)}`)} className="h-11 px-6 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Entrar</button>)}
            {estado.k === 'privado' && aviso(<Lock size={34} style={{ color: cor.sub }} />, 'Compromisso privado', 'Só quem participa dele pode ver.')}
            {estado.k === 'nao_achado' && aviso(<CalendarDays size={34} style={{ color: cor.sub }} />, 'Compromisso não encontrado', 'O link pode estar errado ou o compromisso foi excluído.')}
            {estado.k === 'erro' && aviso(<CalendarDays size={34} style={{ color: cor.sub }} />, 'Não foi possível abrir', 'Tente de novo em instantes.')}

            {estado.k === 'ok' && (() => {
                const a = estado.d
                const st = STATUS[a.status] || STATUS.pending
                return (
                    <>
                        <section className="rounded-3xl p-5 flex flex-col gap-3" style={{ background: cor.cinza, borderLeft: `4px solid ${st.cor}` }}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-[12px] font-bold" style={{ color: cor.sub }}>
                                    {a.isPublic ? <><Globe size={13} /> Público</> : <><Lock size={13} /> Privado · só quem participa vê</>}
                                </span>
                                <span className="text-[12px] font-black" style={{ color: st.cor }}>{st.texto}</span>
                            </div>
                            <p className="text-[20px] font-black leading-tight" style={{ color: cor.texto }}>{a.title}</p>
                            <div className="flex flex-col gap-2 text-[13.5px] font-semibold" style={{ color: cor.sub }}>
                                <span className="flex items-center gap-2"><CalendarDays size={15} /> {diaLongo(a.date)}</span>
                                <span className="flex items-center gap-2"><Clock3 size={15} /> {a.time.slice(0, 5)}{a.durationMinutes ? ` · ${a.durationMinutes} min` : ''}</span>
                                {a.store && (
                                    <button type="button" onClick={() => a.store?.slug && router.push(`/homepage/${a.store.slug}`)} className="flex items-center gap-2 text-left" style={{ color: cor.texto }}>
                                        <LogoLojaV4 src={a.store.logoUrl} nome={a.store.name} className="w-5 h-5 rounded-full" />
                                        <span className="font-black">{a.store.name}</span>
                                    </button>
                                )}
                            </div>
                        </section>

                        {a.people.length > 0 && (
                            <section className="flex flex-col gap-2">
                                <p className="text-[13px] font-black px-1" style={{ color: cor.texto }}>Quem participa</p>
                                {a.people.map((p) => (
                                    <button key={p.id} type="button" disabled={!p.profileSlug} onClick={() => p.profileSlug && router.push(`/homepage/${p.profileSlug}`)} className="rounded-2xl p-3 flex items-center gap-3 text-left" style={{ background: cor.cinza }}>
                                        <span className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                                            {p.avatarUrl ? <img src={p.avatarUrl} alt="" className="w-full h-full object-cover" /> : <UserRound size={17} style={{ color: cor.sub }} />}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[14px] font-black truncate" style={{ color: cor.texto }}>{p.name || p.profileSlug}{p.isViewer ? ' (você)' : ''}</span>
                                            {p.profileSlug && <span className="block text-[12px] font-semibold truncate" style={{ color: cor.sub }}>@{p.profileSlug}</span>}
                                        </span>
                                    </button>
                                ))}
                            </section>
                        )}
                    </>
                )
            })()}
        </div>
    )
}
