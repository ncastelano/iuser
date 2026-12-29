'use client'
// Agenda na v4, parte 1 (só leitura): os compromissos desta agenda, agrupados por dia, no desenho v4.
// Usa o mesmo carregador da v3 (useAppointments). As ações (confirmar, concluir, avaliar, convidar) continuam na tela
// atual até a parte 3 ser feita; o botão "Ações" leva para lá.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Clock, X } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useAppointments, useUpdateAppointmentStatus, type Appointment } from '@/v4/telas/dadosDoCompromisso'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '@/v4/Esqueleto'
import { completeAppointment, getReviewState, submitReview, type ReviewState } from '@/lib/appointmentReviews'
import { toast } from '@/lib/toast'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const ROTULO: Record<string, { texto: string; cor: string }> = {
    pending: { texto: 'Pendente', cor: '#eab308' },
    confirmed: { texto: 'Confirmado', cor: '#16a34a' },
    completed: { texto: 'Feito', cor: '#2563eb' },
    cancelled: { texto: 'Cancelado', cor: '#dc2626' },
}

/** Compromissos desta agenda: da loja (store_slug), do prestador (owner_slug) ou do cliente (customer_slug). */
function daAgenda(a: Appointment, slug: string) {
    return a.store_slug === slug || a.owner_slug === slug || a.customer_slug === slug
}

function diaLegivel(data: string) {
    const d = new Date(`${data}T12:00:00`)
    return d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
}

export default function AgendaV4({ slug }: { slug: string }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { appointments, loading, error, refetch } = useAppointments()
    const [aberto, setAberto] = useState<Appointment | null>(null)
    const [recusando, setRecusando] = useState(false)
    const { updateStatus, loading: salvando } = useUpdateAppointmentStatus()

    // ação: só para o compromisso que espera a SUA resposta (entrada paga ou sem entrada). Com entrada pendente, a confirmação é
    // pela tela atual (ela confirma a entrada junto), para não pular a regra do banco.
    const podeResponder = (a: Appointment) => a.status === 'pending' && a.direction !== 'outgoing' && (!a.deposit_status || a.deposit_status === 'none' || a.deposit_status === 'paid')
    const fechar = () => { setAberto(null); setRecusando(false) }
    const [concluindo, setConcluindo] = useState(false)
    // convidar: procura o perfil pelo @ e cria um compromisso igual ao da v3 (mesmo serviço, dia e hora)
    const { userId } = useProfile()
    const [convSlug, setConvSlug] = useState('')
    const [convPerfil, setConvPerfil] = useState<{ id: string; name: string | null; profileSlug: string; avatar_url: string | null } | null>(null)
    const [convBuscando, setConvBuscando] = useState(false)
    const [convEnviando, setConvEnviando] = useState(false)
    const buscarConvidado = async () => {
        const s = convSlug.trim().replace(/^@/, '')
        if (!s) return
        setConvBuscando(true); setConvPerfil(null)
        const { data, error } = await supabase.from('profiles').select('id, name, profileSlug, avatar_url').eq('profileSlug', s).maybeSingle()
        setConvBuscando(false)
        if (error || !data) toast.error('Perfil não encontrado.')
        else setConvPerfil(data as any)
    }
    const convidar = async (a: Appointment) => {
        if (!convPerfil || !userId) return
        setConvEnviando(true)
        try {
            const { error } = await supabase.from('appointments').insert({
                store_id: a.store_id, store_slug: a.store_slug, store_name: a.store_name, store_logo_url: a.store_logo_url,
                customer_id: convPerfil.id, customer_slug: convPerfil.profileSlug, customer_avatar_url: convPerfil.avatar_url || '',
                owner_id: userId, owner_slug: a.owner_slug, provider_profile_id: a.provider_profile_id ?? null,
                date: a.date, time: a.time, service_name: a.service_name, service_type: 'service', people_count: 1, status: 'pending', direction: 'incoming',
            })
            if (error) throw error
            toast.success(`Convite enviado para ${convPerfil.name || convPerfil.profileSlug}`)
            setConvPerfil(null); setConvSlug('')
            await refetch()
        } catch (e: any) {
            toast.error(`Erro ao convidar: ${e?.message || 'tente de novo'}`)
        } finally {
            setConvEnviando(false)
        }
    }
    // avaliação: o banco decide quem pode avaliar (can_review) e quem já avaliou (my_review)
    const [estado, setEstado] = useState<ReviewState | null>(null)
    const [nota, setNota] = useState(0)
    const [comentario, setComentario] = useState('')
    const [avaliando, setAvaliando] = useState(false)
    useEffect(() => {
        setEstado(null); setNota(0); setComentario('')
        if (!aberto || aberto.status !== 'completed') return
        let vivo = true
        getReviewState(aberto.id).then((s) => { if (vivo) setEstado(s) }).catch(() => {})
        return () => { vivo = false }
    }, [aberto])
    const avaliar = async (a: Appointment) => {
        if (nota < 1) { toast.error('Escolha de 1 a 5 estrelas'); return }
        setAvaliando(true)
        try {
            await submitReview(a.id, nota, comentario.trim())
            toast.success('Avaliação enviada')
            setEstado(await getReviewState(a.id))
        } catch (e: any) {
            toast.error(e?.message || 'Não foi possível avaliar')
        } finally {
            setAvaliando(false)
        }
    }
    // 'Serviço feito': só o prestador (dono da agenda, direção de entrada), confirmado e na data ou depois dela
    const podeConcluir = (a: Appointment) => a.status === 'confirmed' && a.direction !== 'outgoing' && a.date <= new Date().toISOString().slice(0, 10)
    const concluir = async (a: Appointment) => {
        setConcluindo(true)
        try {
            await completeAppointment(a.id)
            toast.success('Serviço marcado como feito')
            fechar(); await refetch()
        } catch (e: any) {
            toast.error(e?.message || 'Não foi possível marcar como feito')
        } finally {
            setConcluindo(false)
        }
    }
    const responder = async (a: Appointment, novo: 'confirmed' | 'cancelled') => {
        const ok = await updateStatus(a.id, novo)
        if (ok) { fechar(); await refetch() }
    }

    const dias = useMemo(() => {
        const hoje = new Date().toISOString().slice(0, 10)
        const lista = appointments.filter((a) => daAgenda(a, slug) && a.date >= hoje && a.status !== 'cancelled')
        const grupos = new Map<string, Appointment[]>()
        for (const a of lista) grupos.set(a.date, [...(grupos.get(a.date) || []), a])
        return [...grupos.entries()].sort((x, y) => x[0].localeCompare(y[0]))
    }, [appointments, slug])

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-black">Agenda</p>
                    <p className="text-[12px] font-semibold truncate" style={{ color: cor.sub }}>@{slug}</p>
                </div>
            </div>

            {loading && <Esqueleto className="h-[160px] w-full rounded-3xl" />}

            {error && (
                <div className="rounded-3xl p-5 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[13.5px] font-black">Não foi possível carregar a agenda.</p>
                </div>
            )}

            {!loading && !error && dias.length === 0 && (
                <div className="rounded-3xl p-5 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[13.5px] font-black">Nenhum compromisso marcado</p>
                    <p className="text-[12px] font-semibold mt-1" style={{ color: cor.sub }}>Os próximos horários aparecem aqui.</p>
                </div>
            )}

            {dias.map(([data, itens]) => (
                <section key={data} className="flex flex-col gap-2">
                    <p className="text-[13px] font-black capitalize px-1" style={{ color: cor.texto }}>{diaLegivel(data)}</p>
                    {[...itens].sort((a, b) => a.time.localeCompare(b.time)).map((a) => {
                        const st = ROTULO[a.status] || { texto: a.status, cor: cor.sub }
                        return (
                            <button type="button" key={a.id} onClick={() => setAberto(a)} className="rounded-2xl p-3 flex items-center gap-3 text-left w-full" style={{ background: cor.cinza, borderLeft: `4px solid ${st.cor}` }}>
                                <span className="flex flex-col items-center justify-center w-14 flex-shrink-0">
                                    <span className="text-[15px] font-black" style={{ color: LARANJA }}>{a.time.slice(0, 5)}</span>
                                    <span className="flex items-center gap-0.5 text-[10px] font-bold" style={{ color: cor.sub }}><Clock size={10} />{a.duration_minutes ? `${a.duration_minutes} min` : ''}</span>
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[14px] font-black truncate" style={{ color: cor.texto }}>{a.service_name}</span>
                                    <span className="block text-[12px] font-semibold truncate" style={{ color: cor.sub }}>
                                        {a.direction === 'outgoing' ? `Com ${a.store_name || a.owner_slug}` : `De @${a.customer_slug}`}
                                    </span>
                                </span>
                                <span className="text-[11px] font-black flex-shrink-0" style={{ color: st.cor }}>{st.texto}</span>
                            </button>
                        )
                    })}
                </section>
            ))}

            {aberto && (
                <div className="fixed inset-0 z-[80] flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={fechar}>
                    <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-3xl p-5 flex flex-col gap-3" style={{ background: cor.cinza, paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
                        <div className="flex items-center justify-between">
                            <p className="text-[16px] font-black">{aberto.service_name}</p>
                            <button type="button" onClick={fechar} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.borda }}><X size={16} /></button>
                        </div>
                        <Linha titulo="Quando" valor={`${diaLegivel(aberto.date)} · ${aberto.time.slice(0, 5)}${aberto.duration_minutes ? ` · ${aberto.duration_minutes} min` : ''}`} cor={cor} />
                        <Linha titulo={aberto.direction === 'outgoing' ? 'Com' : 'Cliente'} valor={aberto.direction === 'outgoing' ? (aberto.store_name || aberto.owner_slug) : `@${aberto.customer_slug}`} cor={cor} />
                        <Linha titulo="Situação" valor={(ROTULO[aberto.status] || { texto: aberto.status }).texto} cor={cor} />
                        {aberto.people_count > 1 && <Linha titulo="Pessoas" valor={String(aberto.people_count)} cor={cor} />}
                        {podeResponder(aberto) && (
                            <div className="grid grid-cols-2 gap-2 mt-1">
                                <button type="button" disabled={salvando} onClick={() => responder(aberto, 'confirmed')} className="h-11 rounded-full text-[13px] font-black text-white disabled:opacity-50" style={{ background: '#16a34a' }}>Confirmar</button>
                                {recusando
                                    ? <button type="button" disabled={salvando} onClick={() => responder(aberto, 'cancelled')} className="h-11 rounded-full text-[13px] font-black text-white disabled:opacity-50" style={{ background: '#dc2626' }}>Confirmar recusa</button>
                                    : <button type="button" onClick={() => setRecusando(true)} className="h-11 rounded-full text-[13px] font-black" style={{ background: cor.borda, color: cor.texto }}>Recusar</button>}
                            </div>
                        )}
                        {aberto.status === 'completed' && estado?.my_review && (
                            <p className="text-[13px] font-black" style={{ color: cor.texto }}>Você avaliou: {estado.my_review.rating} de 5 estrelas</p>
                        )}
                        {aberto.status === 'completed' && estado?.can_review && !estado.my_review && (
                            <div className="flex flex-col gap-2">
                                <p className="text-[12px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Avaliar o serviço</p>
                                <div className="flex gap-1">
                                    {[1, 2, 3, 4, 5].map((n) => (
                                        <button key={n} type="button" aria-label={`${n} estrelas`} onClick={() => setNota(n)} className="text-[26px] leading-none" style={{ color: n <= nota ? '#eab308' : cor.sub }}>★</button>
                                    ))}
                                </div>
                                <textarea value={comentario} onChange={(e) => setComentario(e.target.value.slice(0, 500))} rows={2} placeholder="Comentário (opcional)" className="rounded-xl px-3 py-2 text-[13px] font-semibold outline-none resize-none" style={{ background: cor.borda, color: cor.texto }} />
                                <button type="button" disabled={avaliando || nota < 1} onClick={() => avaliar(aberto)} className="h-11 rounded-full text-[13px] font-black text-white disabled:opacity-50" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Enviar avaliação</button>
                            </div>
                        )}
                        {aberto.status !== 'cancelled' && aberto.status !== 'completed' && (
                            <div className="flex flex-col gap-2">
                                <p className="text-[12px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>Convidar outra pessoa</p>
                                <div className="flex gap-2">
                                    <input value={convSlug} onChange={(e) => setConvSlug(e.target.value)} placeholder="@ da pessoa" className="flex-1 h-10 rounded-xl px-3 text-[13px] font-semibold outline-none" style={{ background: cor.borda, color: cor.texto }} />
                                    <button type="button" disabled={convBuscando || !convSlug.trim()} onClick={buscarConvidado} className="h-10 px-4 rounded-xl text-[13px] font-black disabled:opacity-50" style={{ background: cor.borda, color: cor.texto }}>Buscar</button>
                                </div>
                                {convPerfil && (
                                    <div className="flex items-center justify-between gap-2 rounded-xl p-2" style={{ background: cor.borda }}>
                                        <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{convPerfil.name || convPerfil.profileSlug} · @{convPerfil.profileSlug}</span>
                                        <button type="button" disabled={convEnviando} onClick={() => convidar(aberto)} className="h-9 px-3 rounded-full text-[12px] font-black text-white disabled:opacity-50" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Convidar</button>
                                    </div>
                                )}
                            </div>
                        )}
                        {podeConcluir(aberto) && (
                            <button type="button" disabled={concluindo} onClick={() => concluir(aberto)} className="h-11 rounded-full text-[13px] font-black text-white disabled:opacity-50" style={{ background: '#2563eb' }}>Marcar serviço como feito</button>
                        )}
                        {aberto.status === 'pending' && aberto.direction !== 'outgoing' && !podeResponder(aberto) && (
                            <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>A entrada ainda não foi confirmada. Confirme pela tela atual da agenda.</p>
                        )}
                        <button type="button" onClick={() => router.push(`/homepage/compromisso/${aberto.id}`)} className="h-11 rounded-full text-[13px] font-black text-white mt-1" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Abrir o compromisso</button>
                    </div>
                </div>
            )}

            <button type="button" onClick={() => router.push(`/compromissos/${slug}`)} className="h-11 rounded-full text-[13px] font-black" style={{ background: cor.cinza, color: cor.texto }}>
                Ações da agenda (tela atual)
            </button>
        </div>
    )
}

function Linha({ titulo, valor, cor }: { titulo: string; valor: string; cor: { texto: string; sub: string } }) {
    return (
        <div className="flex flex-col">
            <span className="text-[11px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>{titulo}</span>
            <span className="text-[14px] font-bold" style={{ color: cor.texto }}>{valor}</span>
        </div>
    )
}
