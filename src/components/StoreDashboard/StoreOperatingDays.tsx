// app/(main)/StoreOperatingDays.tsx
'use client'

import { fillOf } from '@/components/AdminDashboard/adminFill'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useThemeV4 } from '@/lib/useThemeV4'
import { toast } from '@/lib/toast'
import { X, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react'
import { usePersistedExpanded } from '@/hooks/usePersistedExpanded'
import { isStoreOpenNow, getStoreStatusWithLunch, getNextOpeningInfo } from '@/lib/storeHours'
import { hexToRgb } from '@/lib/color'

interface StoreOperatingDaysProps {
    storeId: string
    onSaved?: (config: { weekly: any; blocked_dates: string[] }) => void
}

const WEEKDAYS = [
    { id: '1', name: 'Segunda-feira' },
    { id: '2', name: 'Terça-feira' },
    { id: '3', name: 'Quarta-feira' },
    { id: '4', name: 'Quinta-feira' },
    { id: '5', name: 'Sexta-feira' },
    { id: '6', name: 'Sábado' },
    { id: '0', name: 'Domingo' },
]

// Loja nova NÃO vem com horário: todos os dias começam fechados e o dono liga
// os que quiser. Os horários abaixo são só sugestão que já aparece preenchida
// quando ele liga o dia, e nada vale até ele salvar.
const DEFAULT_WEEKLY = {
    '1': { isOpen: false, start: '08:00', end: '18:00', lunchStart: '', lunchEnd: '' },
    '2': { isOpen: false, start: '08:00', end: '18:00', lunchStart: '', lunchEnd: '' },
    '3': { isOpen: false, start: '08:00', end: '18:00', lunchStart: '', lunchEnd: '' },
    '4': { isOpen: false, start: '08:00', end: '18:00', lunchStart: '', lunchEnd: '' },
    '5': { isOpen: false, start: '08:00', end: '18:00', lunchStart: '', lunchEnd: '' },
    '6': { isOpen: false, start: '09:00', end: '13:00', lunchStart: '', lunchEnd: '' },
    '0': { isOpen: false, start: '09:00', end: '13:00', lunchStart: '', lunchEnd: '' },
}

// ===== fillOf(colors)E FIXO LARANJA-VERMELHO =====

// ===== STYLE PARA BOTÕES PILL =====
const pillButtonStyle = {
    padding: '0.75rem 1.25rem',
    borderRadius: '9999px',
    fontWeight: 700,
    fontSize: '0.875rem',
    transition: 'all 0.2s ease',
    cursor: 'pointer',
    border: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
}

// ===== DIAS DA SEMANA PARA EXIBIÇÃO =====
const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

export default function StoreOperatingDays({ storeId, onSaved }: StoreOperatingDaysProps) {
    const { colors } = useThemeV4()
    const surfaceRgb = hexToRgb(colors.surface)
    // 3.0: cada dia mostra só o resumo do horário; toque no dia pra editar (um por vez)
    const [editingDay, setEditingDay] = useState<string | null>(null)

    const [weekly, setWeekly] = useState<any>(DEFAULT_WEEKLY)
    const [blockedDates, setBlockedDates] = useState<string[]>([])
    const [blockedDateInput, setBlockedDateInput] = useState('')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [isExpanded, setIsExpanded] = usePersistedExpanded('storeOperatingDays', true)
    // dia que acabou de ser ajustado (tocou em Pronto): os outros dias podem copiar o mesmo horário
    const [copyFrom, setCopyFrom] = useState<string | null>(null)

    // ===== ESTADO PARA STATUS ATUAL =====
    const [isOpen, setIsOpen] = useState(false)
    const [statusText, setStatusText] = useState('')
    const [nextOpening, setNextOpening] = useState<{ day: string; time: string } | null>(null)
    const [todaySchedule, setTodaySchedule] = useState<{ start: string; end: string; hasLunch: boolean; lunchStart: string; lunchEnd: string } | null>(null)

    // ===== CORES BASEADAS NO STATUS =====
    const statusColor = useMemo(() => {
        if (isOpen) {
            return {
                primary: '#22c55e',
                glow: '0 0 20px rgba(34, 197, 94, 0.3), 0 0 40px rgba(34, 197, 94, 0.15)',
                border: '2px solid #22c55e',
                bg: 'rgba(34, 197, 94, 0.05)',
                text: '#22c55e'
            }
        } else {
            return {
                primary: '#ef4444',
                glow: '0 0 20px rgba(239, 68, 68, 0.3), 0 0 40px rgba(239, 68, 68, 0.15)',
                border: '2px solid #ef4444',
                bg: 'rgba(239, 68, 68, 0.05)',
                text: '#ef4444'
            }
        }
    }, [isOpen])

    const loadConfig = useCallback(async () => {
        if (!storeId) return
        const { data } = await supabase
            .from('stores')
            .select('business_hours')
            .eq('id', storeId)
            .single()

        if (data?.business_hours) {
            const oh = data.business_hours
            setWeekly(oh.weekly ?? DEFAULT_WEEKLY)
            setBlockedDates(oh.blocked_dates ?? [])

            // Atualiza status atual
            updateCurrentStatus(oh.weekly ?? DEFAULT_WEEKLY, oh.blocked_dates ?? [])
        } else {
            setWeekly(DEFAULT_WEEKLY)
            setBlockedDates([])
            updateCurrentStatus(DEFAULT_WEEKLY, [])
        }
        setLoading(false)
    }, [storeId])

    // ===== FUNÇÃO PARA ATUALIZAR STATUS ATUAL =====
    const updateCurrentStatus = (weeklyData: any, blocked: string[]) => {
        const now = new Date()
        const todayKey = String(now.getDay())
        const todayStr = now.toISOString().split('T')[0]

        // Verifica se hoje está bloqueado
        const isBlocked = blocked.includes(todayStr)

        // Pega a configuração de hoje
        const todayConfig = weeklyData[todayKey]

        // Verifica se está aberto agora
        const isOpenNow = isStoreOpenNow({ weekly: weeklyData, blocked_dates: blocked })

        // Pega o status com almoço
        const status = getStoreStatusWithLunch({ weekly: weeklyData, blocked_dates: blocked })

        // Pega a próxima abertura
        const next = getNextOpeningInfo({ weekly: weeklyData, blocked_dates: blocked })

        setIsOpen(isOpenNow)
        setStatusText(status.text)
        setNextOpening(next ? { day: next.dayLabel, time: next.time } : null)

        // Pega o horário de hoje
        if (todayConfig?.isOpen && !isBlocked) {
            setTodaySchedule({
                start: todayConfig.start || '08:00',
                end: todayConfig.end || '18:00',
                hasLunch: !!(todayConfig.lunchStart && todayConfig.lunchEnd),
                lunchStart: todayConfig.lunchStart || '',
                lunchEnd: todayConfig.lunchEnd || '',
            })
        } else {
            setTodaySchedule(null)
        }
    }

    useEffect(() => {
        loadConfig()
    }, [loadConfig])

    const updateDaySetting = (dayId: string, field: string, value: any) => {
        setWeekly((prev: any) => {
            const newWeekly = {
                ...prev,
                [dayId]: { ...prev[dayId], [field]: value },
            }
            // Atualiza o status em tempo real
            updateCurrentStatus(newWeekly, blockedDates)
            return newWeekly
        })
    }

    // copia o horário de um dia para outros e já os deixa abertos (uma atualização só)
    const copyDayTo = (fromId: string, toIds: string[]) => {
        setWeekly((prev: any) => {
            const src = prev[fromId]
            if (!src) return prev
            const next = { ...prev }
            toIds.forEach((id) => {
                next[id] = { ...(prev[id] || {}), isOpen: true, start: src.start, end: src.end, lunchStart: src.lunchStart || '', lunchEnd: src.lunchEnd || '' }
            })
            updateCurrentStatus(next, blockedDates)
            return next
        })
    }

    const addBlockedDate = () => {
        if (!blockedDateInput) return
        if (blockedDates.includes(blockedDateInput)) return
        const newBlocked = [...blockedDates, blockedDateInput].sort()
        setBlockedDates(newBlocked)
        updateCurrentStatus(weekly, newBlocked)
        setBlockedDateInput('')
    }

    const removeBlockedDate = (dateStr: string) => {
        const newBlocked = blockedDates.filter((d) => d !== dateStr)
        setBlockedDates(newBlocked)
        updateCurrentStatus(weekly, newBlocked)
    }

    const saveConfig = async () => {
        if (!storeId) return
        setSaving(true)

        const config = {
            weekly,
            blocked_dates: blockedDates,
        }

        const { error } = await supabase
            .from('stores')
            .update({ business_hours: config })
            .eq('id', storeId)

        if (error) {
            toast.error('Erro ao salvar configurações: ' + error.message)
        } else {
            toast.success('Horários salvos!')
            onSaved?.(config)
            // Atualiza o status após salvar
            updateCurrentStatus(weekly, blockedDates)
        }
        setSaving(false)
    }

    const cancelEditing = () => {
        loadConfig()
    }

    const textPrimary = colors.textPrimary
    const textSecondary = colors.textSecondary

    // Contar dias abertos
    const openDaysCount = Object.values(weekly).filter((day: any) => day.isOpen).length

    // ===== OBTEM O DIA ATUAL =====
    const today = new Date()
    const todayName = DAY_NAMES[today.getDay()]

    if (loading) {
        return (
            <div
                className="rounded-2xl p-6 animate-pulse"
                style={{
                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
                    backdropFilter: 'blur(12px)',
                    WebkitBackdropFilter: 'blur(12px)',
                    border: `1px solid ${colors.border}`,
                    boxShadow: colors.shadow,
                }}
            >
                <div className="flex items-center gap-3 mb-4">
                    <div className="w-12 h-12 rounded-full bg-gray-200" />
                    <div className="h-6 w-32 bg-gray-200 rounded" />
                </div>
                <div className="space-y-4">
                    {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                        <div key={i} className="h-20 bg-gray-200 rounded-xl" />
                    ))}
                </div>
            </div>
        )
    }

    return (
        <div
            className={'rounded-3xl relative flex flex-col p-4 gap-4'}
            style={{
                // 3.0: cartão limpo; o estado (aberto/fechado) aparece no selo, sem brilho nem borda animada
                background: colors.surface,
                border: `1px solid ${colors.border}`,
            }}
        >
            {statusColor.primary !== 'transparent' && false && (
                <>
                    <style>{`
                        @keyframes borderPulse {
                            0%, 100% { 
                                box-shadow: ${statusColor.glow};
                                border-color: ${statusColor.primary};
                            }
                            50% { 
                                box-shadow: 0 0 30px ${statusColor.primary}60, 0 0 60px ${statusColor.primary}30;
                                border-color: ${statusColor.primary}dd;
                            }
                        }
                        @keyframes shimmer {
                            0% { transform: translateX(-100%) rotate(0deg); }
                            100% { transform: translateX(100%) rotate(0deg); }
                        }
                        .shimmer-border {
                            position: absolute;
                            top: -2px;
                            left: -2px;
                            right: -2px;
                            bottom: -2px;
                            border-radius: 1rem;
                            overflow: hidden;
                            pointer-events: none;
                        }
                        .shimmer-border::before {
                            content: '';
                            position: absolute;
                            top: 0;
                            left: 0;
                            right: 0;
                            bottom: 0;
                            background: linear-gradient(
                                90deg,
                                transparent 0%,
                                ${statusColor.primary}33 25%,
                                ${statusColor.primary}66 50%,
                                ${statusColor.primary}33 75%,
                                transparent 100%
                            );
                            animation: shimmer 3s ease-in-out infinite;
                            transform: translateX(-100%);
                        }
                        @keyframes spin-smooth {
                            0% { transform: rotate(0deg); }
                            100% { transform: rotate(360deg); }
                        }
                        .animate-spin-smooth {
                            animation: spin-smooth 0.8s linear infinite;
                        }
                    `}</style>
                    <div className="shimmer-border" />
                </>
            )}

            {/* Cabeçalho com toggle */}
            <div
                className="w-full flex items-center justify-between text-left relative z-10"
                style={{
                    padding: isExpanded ? '0.5rem 0.75rem' : 0,
                    borderRadius: '9999px',
                }}
            >
                <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="flex-1 flex items-center justify-between text-left"
                    style={{
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                    }}
                >
                    <div className="flex items-center gap-3 min-w-0">
                            <div className="min-w-0">
                                <h3 className="text-base font-black leading-tight" style={{ color: textPrimary }}>Dias de funcionamento</h3>
                                <p className="flex items-center gap-1.5 text-[11px] font-black mt-0.5 min-w-0" style={{ color: statusColor.text }}>
                                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: statusColor.text }} />
                                    <span className="truncate">{isOpen ? 'Aberta agora' : 'Fechada agora'}{statusText ? ` · ${statusText}` : ''}</span>
                                </p>
                                <p className="text-[11px]" style={{ color: textSecondary }}>
                                    {openDaysCount} {openDaysCount === 1 ? 'dia aberto' : 'dias abertos'}{blockedDates.length > 0 ? ` · ${blockedDates.length} ${blockedDates.length === 1 ? 'data bloqueada' : 'datas bloqueadas'}` : ''}
                                </p>
                            </div>
                        </div>
                    <div className="flex items-center gap-2">
                        {isExpanded ? (
                            <ChevronUp size={isExpanded ? 22 : 18} style={{ color: textSecondary }} />
                        ) : (
                            <ChevronDown size={22} style={{ color: textSecondary }} />
                        )}
                    </div>
                </button>

                {/* Botão de refresh (só na 2.0) */}
                
            </div>

            {isExpanded && (
                <>
                    {/* Horário de hoje */}
                    {todaySchedule && (
                        <div
                            className="p-3 rounded-2xl flex items-center gap-3 relative z-10"
                            style={{
                                background: `${statusColor.text}15`,
                                border: `1px solid ${statusColor.text}30`,
                            }}
                        >
                            
                            <div className="flex flex-col">
                                <span className="text-xs font-bold" style={{ color: statusColor.text }}>
                                    {todayName} • {todaySchedule.start.slice(0, 5)} - {todaySchedule.end.slice(0, 5)}
                                </span>
                                {todaySchedule.hasLunch && (
                                    <span className="text-[10px]" style={{ color: textSecondary }}>
                                        Almoço {todaySchedule.lunchStart.slice(0, 5)} - {todaySchedule.lunchEnd.slice(0, 5)}
                                    </span>
                                )}
                            </div>
                        </div>
                    )}
                    {!todaySchedule && nextOpening && (
                        <div
                            className="p-3 rounded-2xl flex items-center gap-3 relative z-10"
                            style={{
                                background: '#ef444415',
                                border: '1px solid #ef444430',
                            }}
                        >
                            
                            <div className="flex flex-col">
                                <span className="text-xs font-bold" style={{ color: '#ef4444' }}>
                                    Fechado hoje
                                </span>
                                <span className="text-[10px] font-bold" style={{ color: '#f97316' }}>
                                    Abre {nextOpening.day} às {nextOpening.time}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Copiar o horário que acabou de ser ajustado para os outros dias (sem digitar de novo) */}
                    {copyFrom && weekly[copyFrom] && (() => {
                        const src = weekly[copyFrom]
                        const nome = WEEKDAYS.find((d) => d.id === copyFrom)?.name || ''
                        const outros = WEEKDAYS.filter((d) => d.id !== copyFrom)
                        const lunch = src.lunchStart && src.lunchEnd ? ` · almoço ${src.lunchStart.slice(0, 5)}–${src.lunchEnd.slice(0, 5)}` : ''
                        return (
                            <div className="rounded-2xl p-3 relative z-10" style={{ background: '#f9731614', border: '1px solid #f9731655' }}>
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-[12.5px] font-black" style={{ color: textPrimary }}>Usar o mesmo horário nos outros dias?</p>
                                        <p className="text-[11px] mt-0.5" style={{ color: textSecondary }}>{nome}: {src.start.slice(0, 5)} – {src.end.slice(0, 5)}{lunch}</p>
                                    </div>
                                    <button onClick={() => setCopyFrom(null)} className="text-[11px] font-black px-2.5 h-7 rounded-full flex-shrink-0" style={{ background: `${colors.border}50`, color: textPrimary }}>Fechar</button>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mt-2.5">
                                    {outros.map((d) => (
                                        <button key={d.id} onClick={() => copyDayTo(copyFrom, [d.id])} className="text-[11.5px] font-black px-3 h-8 rounded-full active:scale-95" style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: textPrimary }}>
                                            + {d.name}
                                        </button>
                                    ))}
                                    <button onClick={() => copyDayTo(copyFrom, outros.map((d) => d.id))} className="text-[11.5px] font-black px-3 h-8 rounded-full text-white active:scale-95" style={{ background: fillOf(colors) }}>
                                        Todos os dias
                                    </button>
                                </div>
                            </div>
                        )
                    })()}

                    {/* Dias da semana */}
                    <div className={`${'space-y-2'} relative z-10`}>
                        {WEEKDAYS.map((day) => {
                            const dayConfig = weekly[day.id] || {
                                isOpen: false,
                                start: '08:00',
                                end: '18:00',
                                lunchStart: '',
                                lunchEnd: '',
                            }
                            const hasLunch = !!(dayConfig.lunchStart && dayConfig.lunchEnd)
                            const isToday = day.id === String(new Date().getDay())

                            // ===== 3.0: linha compacta (resumo do horário); toque pra editar =====
                            const editing = editingDay === day.id && dayConfig.isOpen
                                const timeInput = (value: string, field: string) => (
                                    <input
                                        type="time"
                                        value={value}
                                        onChange={(e) => updateDaySetting(day.id, field, e.target.value)}
                                        className="w-full h-10 px-3 rounded-full border text-sm"
                                        style={{ borderColor: colors.border, background: colors.surface, color: textPrimary }}
                                    />
                                )
                                return (
                                    <div
                                        key={day.id}
                                        className="rounded-2xl"
                                        style={{
                                            border: isToday ? `1.5px solid ${statusColor.text}` : `1px solid ${colors.border}`,
                                            background: isToday ? `${statusColor.text}10` : 'transparent',
                                        }}
                                    >
                                        <div className="flex items-center gap-3 px-3 py-2.5">
                                            <button
                                                onClick={() => dayConfig.isOpen && setEditingDay(editing ? null : day.id)}
                                                className="flex-1 min-w-0 text-left"
                                                aria-expanded={editing}
                                            >
                                                <span className="flex items-center gap-1.5 text-sm font-black" style={{ color: dayConfig.isOpen ? textPrimary : textSecondary }}>
                                                    {day.name}
                                                    {isToday && <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full text-white" style={{ background: statusColor.text }}>hoje</span>}
                                                </span>
                                                <span className="block text-[11px] leading-snug" style={{ color: dayConfig.isOpen ? textSecondary : '#ef4444' }}>
                                                    {dayConfig.isOpen
                                                        ? `${dayConfig.start.slice(0, 5)} – ${dayConfig.end.slice(0, 5)}${hasLunch ? ` · almoço ${dayConfig.lunchStart.slice(0, 5)}–${dayConfig.lunchEnd.slice(0, 5)}` : ''}`
                                                        : 'Fechado'}
                                                </span>
                                            </button>
                                            {dayConfig.isOpen && (
                                                <button
                                                    onClick={() => { if (editing) setCopyFrom(day.id); setEditingDay(editing ? null : day.id) }}
                                                    className="text-[11px] font-black px-3 h-8 rounded-full flex-shrink-0"
                                                    style={{ background: editing ? fillOf(colors) : `${colors.border}50`, color: editing ? '#fff' : textPrimary }}
                                                >
                                                    {editing ? 'Pronto' : 'Editar'}
                                                </button>
                                            )}
                                            <label className="relative inline-flex cursor-pointer flex-shrink-0" style={{ width: 40, height: 22 }}>
                                                <input
                                                    type="checkbox"
                                                    className="sr-only peer"
                                                    checked={dayConfig.isOpen}
                                                    onChange={(e) => {
                                                        updateDaySetting(day.id, 'isOpen', e.target.checked)
                                                        if (e.target.checked) setEditingDay(day.id)
                                                        else if (editingDay === day.id) setEditingDay(null)
                                                    }}
                                                />
                                                <span className="absolute inset-0 rounded-full transition-colors duration-200" style={{ background: dayConfig.isOpen ? '#f97316' : colors.border }} />
                                                <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${dayConfig.isOpen ? 'translate-x-[18px]' : 'translate-x-0'}`} />
                                            </label>
                                        </div>

                                        {editing && (
                                            <div className="px-3 pb-3 flex flex-col gap-2.5" style={{ borderTop: `1px solid ${colors.border}` }}>
                                                <div className="grid grid-cols-2 gap-2 pt-2.5">
                                                    <label className="block">
                                                        <span className="text-[10px] font-bold" style={{ color: textSecondary }}>Entrada</span>
                                                        {timeInput(dayConfig.start, 'start')}
                                                    </label>
                                                    <label className="block">
                                                        <span className="text-[10px] font-bold" style={{ color: textSecondary }}>Saída</span>
                                                        {timeInput(dayConfig.end, 'end')}
                                                    </label>
                                                </div>
                                                <button
                                                    onClick={() => {
                                                        if (hasLunch) { updateDaySetting(day.id, 'lunchStart', ''); updateDaySetting(day.id, 'lunchEnd', '') }
                                                        else { updateDaySetting(day.id, 'lunchStart', '12:00'); updateDaySetting(day.id, 'lunchEnd', '13:00') }
                                                    }}
                                                    className="self-start text-[11px] font-black px-3 h-8 rounded-full"
                                                    style={hasLunch ? { background: '#f9731620', color: '#ea580c' } : { background: `${colors.border}50`, color: textSecondary }}
                                                >
                                                    {hasLunch ? '✓ Intervalo de almoço' : '+ Intervalo de almoço'}
                                                </button>
                                                {hasLunch && (
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <label className="block">
                                                            <span className="text-[10px] font-bold" style={{ color: textSecondary }}>Início do almoço</span>
                                                            {timeInput(dayConfig.lunchStart, 'lunchStart')}
                                                        </label>
                                                        <label className="block">
                                                            <span className="text-[10px] font-bold" style={{ color: textSecondary }}>Fim do almoço</span>
                                                            {timeInput(dayConfig.lunchEnd, 'lunchEnd')}
                                                        </label>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )
                        })}
                    </div>

                    {/* Datas bloqueadas */}
                    <div className="relative z-10">
                        <label className="font-bold text-sm block mb-2" style={{ color: textPrimary }}>
                            Datas Fechadas / Bloqueadas
                        </label>
                        <div className="flex gap-2 mb-3">
                            <input
                                type="date"
                                value={blockedDateInput}
                                onChange={(e) => setBlockedDateInput(e.target.value)}
                                className="flex-1 p-3 rounded-xl border text-sm"
                                style={{
                                    borderColor: colors.border,
                                    background: colors.surface,
                                    color: textPrimary,
                                    borderRadius: '9999px',
                                }}
                            />
                            <button
                                onClick={addBlockedDate}
                                style={{
                                    ...pillButtonStyle,
                                    background: fillOf(colors),
                                    color: '#ffffff',
                                }}
                                className="hover:opacity-80 transition-opacity"
                            >
                                Bloquear
                            </button>
                        </div>
                        {blockedDates.length > 0 && (
                            <div
                                className="flex flex-wrap gap-2 p-3 rounded-2xl max-h-32 overflow-y-auto"
                                style={{
                                    border: `1px solid ${colors.border}`,
                                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.2)`,
                                }}
                            >
                                {blockedDates.map((d) => {
                                    const [year, month, day] = d.split('-')
                                    const formatted = `${day}/${month}/${year}`
                                    const isBlockedToday = d === new Date().toISOString().split('T')[0]
                                    return (
                                        <span
                                            key={d}
                                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
                                            style={{
                                                background: isBlockedToday ? '#ef444440' : '#ef444420',
                                                color: isBlockedToday ? '#ef4444' : '#ef4444',
                                                border: isBlockedToday ? `1px solid #ef4444` : 'none',
                                            }}
                                        >
                                            {isBlockedToday && <AlertCircle size={10} />}
                                            {formatted}
                                            <button
                                                onClick={() => removeBlockedDate(d)}
                                                className="hover:text-red-700 transition-colors"
                                            >
                                                <X size={12} />
                                            </button>
                                        </span>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    {/* Botões de ação - PILL */}
                    <div className="flex gap-3 mt-2 relative z-10">
                        <button
                            onClick={cancelEditing}
                            style={{
                                ...pillButtonStyle,
                                flex: 1,
                                background: 'transparent',
                                border: `2px solid ${colors.border}`,
                                color: textSecondary,
                            }}
                            className="hover:opacity-70 transition-opacity"
                        >
                            Cancelar
                        </button>
                        <button
                            onClick={saveConfig}
                            disabled={saving}
                            style={{
                                ...pillButtonStyle,
                                flex: 1,
                                background: fillOf(colors),
                                color: '#ffffff',
                                opacity: saving ? 0.7 : 1,
                            }}
                            className="hover:opacity-80 transition-opacity"
                        >
                            {saving ? 'Salvando...' : 'Salvar'}
                        </button>
                    </div>
                </>
            )}
        </div>
    )
}