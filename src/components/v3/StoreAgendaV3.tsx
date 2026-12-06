// src/components/v3/StoreAgendaV3.tsx
//
// "Agenda" da página de uma loja de atendimento (3.0): os dias com vaga e os horários disponíveis, direto na página. Tocar em um horário
// livre abre o agendador já com o dia e a hora escolhidos. Quem quiser pode ligar "Mostrar ocupados" para ver também os horários já
// tomados (sem dizer por quem). Só leitura: vagas = configuração da loja (stores.opening_hours) menos get_store_busy_slots.
'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Calendar, CalendarDays, Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { lockBodyScroll } from '@/lib/bodyScrollLock'
import { DEFAULT_OPENING, daySlots, dateKey, freeCount, mineSentence, type BusySlot, type MineBusy, type OpeningConfig } from '@/lib/storeSlots'

const ORANGE = '#f97316'
const DAYS = 14

const weekdayShort = (d: Date) => d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
const longDay = (d: Date) => {
    const t = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
    return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Horários tomados (da loja ou da pessoa) e os meus compromissos, entre duas datas */
async function fetchAgendaBusy(storeId: string | undefined, profileId: string | undefined, from: Date, to: Date): Promise<{ busy: BusySlot[]; mine: MineBusy[] }> {
    const f = dateKey(from), t = dateKey(to)
    const [b, m] = await Promise.all([
        profileId
            ? supabase.rpc('get_profile_busy_slots', { p_profile_id: profileId, p_from: f, p_to: t })
            : supabase.rpc('get_store_busy_slots', { p_store_id: storeId, p_from: f, p_to: t }),
        supabase.rpc('get_my_busy_slots', { p_from: f, p_to: t }),
    ])
    const busy = b.error || !b.data ? [] : (b.data as { slot_date: string; slot_time: string; duration_minutes: number }[]).map((r) => ({ date: r.slot_date, time: r.slot_time, duration: r.duration_minutes }))
    const mine = m.data ? (m.data as { slot_date: string; slot_time: string; duration_minutes: number; title: string; place: string }[]).map((r) => ({ date: r.slot_date, time: r.slot_time, duration: r.duration_minutes, title: r.title, place: r.place })) : []
    return { busy, mine }
}

export default function StoreAgendaV3({ storeId, profileId, colors, durationMin, onPick, onSchedule, scheduleLabel, title }: {
    /** a agenda de uma LOJA (stores.opening_hours) ou de uma PESSOA (profiles.working_hours, o mesmo formato) */
    storeId?: string
    profileId?: string
    /** o texto do botão de baixo (padrão "Agendar serviço") e o título (padrão "Horários") */
    scheduleLabel?: string
    title?: string
    colors: any
    /** duração usada para ver o que cabe: a do serviço mais curto da loja */
    durationMin: number
    onPick: (date: Date, time: string) => void
    /** "Agendar um serviço": abre o agendador sem horário escolhido (o antigo botão Agendar do cabeçalho mora aqui) */
    onSchedule?: () => void
}) {
    const soft = `${colors.border}30`
    const [cfg, setCfg] = useState<OpeningConfig | null | undefined>(undefined)
    const [busy, setBusy] = useState<BusySlot[] | null>(null)
    const [mine, setMine] = useState<MineBusy[]>([])   // meus compromissos (de qualquer lugar) nesses dias
    const [mineOpen, setMineOpen] = useState<string | null>(null)
    // "Ver ocupados" começa LIGADO: a faixa mostra todos os dias (lotados e com vaga). Desligado, só os dias com vaga
    const [showBusy, setShowBusy] = useState(true)
    const [picked, setPicked] = useState<string | null>(null) // dateKey do dia aberto
    // primeiro dia da faixa de 14 dias: hoje por padrão; ao escolher um dia no calendário ela passa a começar nele
    const [start, setStart] = useState(() => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()) })
    const [calOpen, setCalOpen] = useState(false)
    const [calMonth, setCalMonth] = useState(() => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), 1) })
    const [calData, setCalData] = useState<{ busy: BusySlot[]; mine: MineBusy[] } | null>(null)

    useEffect(() => {
        let cancelled = false
        const cfgQ = profileId
            ? supabase.from('profiles').select('working_hours').eq('id', profileId).maybeSingle()
            : supabase.from('stores').select('opening_hours').eq('id', storeId!).maybeSingle()
        cfgQ.then(({ data }) => {
            const row = data as { opening_hours?: OpeningConfig | null; working_hours?: OpeningConfig | null } | null
            if (!cancelled) setCfg((profileId ? row?.working_hours : row?.opening_hours) || null)
        })
        return () => { cancelled = true }
    }, [storeId, profileId])

    useEffect(() => {
        let cancelled = false
        fetchAgendaBusy(storeId, profileId, start, new Date(start.getFullYear(), start.getMonth(), start.getDate() + DAYS)).then((r) => {
            if (cancelled) return
            setBusy(r.busy)
            setMine(r.mine)
        })
        return () => { cancelled = true }
    }, [storeId, profileId, start])

    // calendário: os horários do mês que está aberto (só quando a janela está aberta)
    useEffect(() => {
        if (!calOpen) return
        let cancelled = false
        setCalData(null)
        fetchAgendaBusy(storeId, profileId, calMonth, new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 0)).then((r) => {
            if (!cancelled) setCalData(r)
        })
        return () => { cancelled = true }
    }, [calOpen, calMonth, storeId, profileId])

    useEffect(() => {
        if (!calOpen) return
        return lockBodyScroll()
    }, [calOpen])

    const days = useMemo(() => {
        if (cfg === undefined || busy === null) return null
        const now = new Date()
        return Array.from({ length: DAYS }, (_, i) => {
            const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
            const slots = daySlots(cfg || DEFAULT_OPENING, date, durationMin, busy, now, mine)
            return { date, key: dateKey(date), slots, free: freeCount(slots) }
        })
    }, [cfg, busy, mine, durationMin, start])

    // dias do mês do calendário, com o mesmo estado dos cards (vaga, lotado, fechado) e o que já passou
    const calDays = useMemo(() => {
        if (!calData || cfg === undefined) return null
        const now = new Date()
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
        const n = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 0).getDate()
        return Array.from({ length: n }, (_, i) => {
            const date = new Date(calMonth.getFullYear(), calMonth.getMonth(), i + 1)
            const slots = daySlots(cfg || DEFAULT_OPENING, date, durationMin, calData.busy, now, calData.mine)
            return { date, key: dateKey(date), slots, free: freeCount(slots), past: date < todayStart }
        })
    }, [calData, cfg, calMonth, durationMin])
    const thisMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    const canPrev = calMonth > thisMonth

    // 23/11/2026 (decisão do dono): os horários só aparecem DEPOIS de a pessoa escolher o dia (nada aberto de início); tocar de novo fecha

    if (!days) {
        return (
            <section className="mt-6" aria-hidden>
                <div className="h-5 w-48 rounded animate-pulse" style={{ background: colors.border }} />
                <div className="mt-3 flex gap-2 overflow-hidden">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="w-[58px] h-[78px] rounded-2xl flex-shrink-0 animate-pulse" style={{ background: colors.border }} />)}</div>
            </section>
        )
    }
    const noAgenda = (cfg || DEFAULT_OPENING).is_active === false
    if (noAgenda) return null
    const current = days.find((d) => d.key === picked)
    const anyFree = days.some((d) => d.free > 0)

    return (
        <section className="mt-6">
            <div className="flex items-center justify-between gap-3">
                <button onClick={() => setCalOpen(true)} className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12px] font-black transition active:scale-95" style={{ background: soft, color: colors.textPrimary }}>
                    <CalendarDays size={15} style={{ color: ORANGE }} /> Ver calendário completo
                </button>
                <button onClick={() => setShowBusy((v) => !v)} role="switch" aria-checked={showBusy} className="flex items-center gap-2 text-[11px] font-bold" style={{ color: colors.textSecondary }}>
                    Ver ocupados
                    <span className="relative w-9 h-5 rounded-full transition-colors" style={{ background: showBusy ? ORANGE : 'rgba(120,120,120,0.35)' }}>
                        <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all" style={{ left: showBusy ? 18 : 2 }} />
                    </span>
                </button>
            </div>

            {!anyFree ? (
                <p className="mt-3 text-sm rounded-2xl p-4" style={{ background: soft, color: colors.textSecondary }}>Sem horários livres nos próximos {DAYS} dias. {profileId ? 'Mande uma mensagem para combinar.' : 'Fale com a loja.'}</p>
            ) : (
                <>
                    <div className="mt-4 -mb-2 pt-2 pb-2 flex gap-2 overflow-x-auto -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
                        {days.filter((d) => showBusy || (d.slots.length > 0 && d.free > 0)).map((d) => {
                            const on = picked === d.key
                            // três jeitos de ser: dia que a loja não atende (apagado), dia lotado (vermelho), dia com vaga (verde). O escolhido fica laranja e um pouco maior
                            const off = d.slots.length === 0
                            const full = !off && d.free === 0
                            const tone = on
                                ? { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }
                                : off
                                    ? { background: soft, color: colors.textSecondary, opacity: 0.5 }
                                    : full
                                        ? { background: '#dc2626', color: '#fff' }
                                        : { background: '#0d9488', color: '#fff' }
                            return (
                                <button
                                    key={d.key}
                                    onClick={() => !(off || full) && setPicked(picked === d.key ? null : d.key)}
                                    disabled={off || full}
                                    className="flex-shrink-0 w-[58px] py-2.5 rounded-2xl flex flex-col items-center gap-0.5 transition-all active:scale-95 disabled:cursor-not-allowed"
                                    style={{ ...tone, transform: on ? 'scale(1.1)' : undefined }}
                                >
                                    <span className="text-[11px] font-bold capitalize">{weekdayShort(d.date)}</span>
                                    <span className="text-lg font-black leading-none">{d.date.getDate()}</span>
                                    <span className="text-[10px] font-bold" style={{ color: on ? 'rgba(255,255,255,0.9)' : tone.color }}>{off ? '—' : `${d.free} ${d.free === 1 ? 'vaga' : 'vagas'}`}</span>
                                </button>
                            )
                        })}
                    </div>

                    {current && (
                        <>
                            <p className="mt-3.5 text-[11px] font-black" style={{ color: colors.textSecondary }}>{longDay(current.date)}</p>
                            <div className="mt-1.5 grid grid-cols-4 gap-2">
                                {current.slots.filter((s) => showBusy || s.status !== 'occupied').map((s) => {
                                    const free = s.status === 'free'
                                    if (s.status === 'mine') {
                                        // já tenho compromisso nesse horário: um tile calmo, com um ponto laranja; tocar conta qual é
                                        const open = mineOpen === s.time
                                        return (
                                            <button
                                                key={s.time}
                                                onClick={() => setMineOpen(open ? null : s.time)}
                                                aria-label={`${s.time}, você já tem um compromisso`}
                                                className="h-11 rounded-full text-[13px] font-black transition active:scale-95 flex items-center justify-center gap-1.5"
                                                style={{ background: open ? '#fff1e0' : 'transparent', color: colors.textSecondary, border: `1px solid ${open ? '#fdba74' : colors.border}` }}
                                            >
                                                {s.time}
                                                <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }} />
                                            </button>
                                        )
                                    }
                                    return (
                                        <button
                                            key={s.time}
                                            onClick={() => free && onPick(current.date, s.time)}
                                            disabled={!free}
                                            className="h-11 rounded-full text-[13px] font-black transition active:scale-95 disabled:cursor-not-allowed"
                                            style={free ? { background: soft, color: colors.textPrimary } : { background: 'transparent', color: colors.textSecondary, opacity: 0.5, textDecoration: 'line-through' }}
                                        >
                                            {s.time}
                                        </button>
                                    )
                                })}
                            </div>
                            {(() => {
                                const open = current.slots.find((x) => x.time === mineOpen)?.mine
                                if (!open) return null
                                const m = mineSentence(open)
                                return (
                                    <div className="mt-2.5 flex items-start gap-3 rounded-2xl p-3.5" style={{ background: '#fff7ed' }}>
                                        <span className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#ffedd5', color: '#ea580c' }}><Calendar size={15} /></span>
                                        <div className="min-w-0">
                                            <p className="text-[13px] leading-snug" style={{ color: '#7c2d12' }}>{m.lead} <b>{m.what}</b>{m.where ? <> — {m.where}</> : null}.</p>
                                            <p className="text-[11px] mt-0.5" style={{ color: '#9a3412', opacity: 0.8 }}>{m.range} · escolha outro horário para marcar aqui.</p>
                                        </div>
                                    </div>
                                )
                            })()}
                            {current.slots.some((x) => x.status === 'mine') && (
                                <p className="mt-2.5 text-[11px] flex items-center gap-1.5" style={{ color: colors.textSecondary }}>
                                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: ORANGE }} /> Você já tem compromisso nesses horários.
                                </p>
                            )}
                            {showBusy && <p className="mt-2 text-[10px] flex items-center gap-1" style={{ color: colors.textSecondary }}><Check size={11} /> Os riscados já estão reservados.</p>}
                        </>
                    )}
                </>
            )}
            {calOpen && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" onClick={() => setCalOpen(false)} style={{ background: 'rgba(0,0,0,0.45)' }}>
                    <div role="dialog" aria-label="Calendário da agenda" onClick={(e) => e.stopPropagation()} className="w-full max-w-[360px] rounded-3xl p-4 shadow-2xl" style={{ background: colors.background, color: colors.textPrimary }}>
                        <div className="flex items-center justify-between gap-2">
                            <button onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))} disabled={!canPrev} aria-label="Mês anterior" className="w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-30" style={{ background: soft }}><ChevronLeft size={18} /></button>
                            <p className="text-[15px] font-black">{(() => { const t = calMonth.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1) })()}</p>
                            <button onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))} aria-label="Próximo mês" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: soft }}><ChevronRight size={18} /></button>
                        </div>
                        <div className="mt-3 grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold" style={{ color: colors.textSecondary }}>
                            {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((w) => <span key={w}>{w}</span>)}
                        </div>
                        <div className="mt-1.5 grid grid-cols-7 gap-1.5">
                            {Array.from({ length: calMonth.getDay() }).map((_, i) => <span key={`b${i}`} />)}
                            {calDays === null && <p className="col-span-7 py-8 text-center text-[12px]" style={{ color: colors.textSecondary }}>Carregando…</p>}
                            {calDays?.map((d) => {
                                const on = picked === d.key
                                const off = d.past || d.slots.length === 0
                                const full = !off && d.free === 0
                                const tone = on
                                    ? { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }
                                    : off
                                        ? { background: soft, color: colors.textSecondary, opacity: 0.5 }
                                        : full
                                            ? { background: '#dc2626', color: '#fff' }
                                            : { background: '#0d9488', color: '#fff' }
                                return (
                                    <button
                                        key={d.key}
                                        disabled={off || full}
                                        onClick={() => { setStart(d.date); setPicked(d.key); setCalOpen(false) }}
                                        className="h-10 rounded-xl text-[13px] font-black flex items-center justify-center transition-all disabled:cursor-not-allowed"
                                        style={{ ...tone, transform: on ? 'scale(1.08)' : undefined }}
                                    >
                                        {d.date.getDate()}
                                    </button>
                                )
                            })}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-bold" style={{ color: colors.textSecondary }}>
                            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: '#0d9488' }} />Tem vaga</span>
                            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: '#dc2626' }} />Lotado</span>
                            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded" style={{ background: soft }} />Fechado</span>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </section>
    )
}
