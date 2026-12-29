'use client'
// Horário de atendimento e agenda na v4, para a PESSOA (profiles.working_hours) ou para a LOJA (stores.opening_hours).
// Mesmo formato da v3 (HorarioEDisponibilidade): agenda ligada, intervalo base, dia a dia (abre, fecha, almoço) e datas bloqueadas.
// Pessoa grava por saveOwnProfile; loja grava direto em stores (o dono, pela RLS de sempre).
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Plus, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { saveOwnProfile } from '@/lib/saveOwnProfile'
import { useTheme } from '@/app/contexts/theme'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
type Dia = { isOpen: boolean; start: string; end: string; lunchStart: string; lunchEnd: string }
type Config = { is_active: boolean; slot_interval: number; weekly: Record<string, Dia>; blocked_dates: string[] }
const DIAS: { id: string; nome: string }[] = [
    { id: '1', nome: 'Segunda-feira' }, { id: '2', nome: 'Terça-feira' }, { id: '3', nome: 'Quarta-feira' },
    { id: '4', nome: 'Quinta-feira' }, { id: '5', nome: 'Sexta-feira' }, { id: '6', nome: 'Sábado' }, { id: '0', nome: 'Domingo' },
]
const PADRAO: Config = {
    is_active: true, slot_interval: 60, blocked_dates: [],
    weekly: Object.fromEntries(DIAS.map((d) => [d.id, d.id === '6' || d.id === '0'
        ? { isOpen: false, start: '09:00', end: '13:00', lunchStart: '', lunchEnd: '' }
        : { isOpen: true, start: '08:00', end: '18:00', lunchStart: '12:00', lunchEnd: '13:00' }])),
}

export type AlvoAgenda = { tipo: 'pessoa'; userId: string } | { tipo: 'loja'; storeId: string; storeSlug: string }

export default function AgendaHorarioV4({ alvo }: { alvo: AlvoAgenda }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [cfg, setCfg] = useState<Config | null>(null)
    const [salvando, setSalvando] = useState(false)
    const [novaData, setNovaData] = useState('')

    useEffect(() => {
        let vivo = true
        const q = alvo.tipo === 'pessoa'
            ? supabase.from('profiles').select('working_hours').eq('id', alvo.userId).maybeSingle()
            : supabase.from('stores').select('opening_hours').eq('id', alvo.storeId).maybeSingle()
        q.then(({ data }) => {
            if (!vivo) return
            const raw = (alvo.tipo === 'pessoa' ? (data as any)?.working_hours : (data as any)?.opening_hours) as Partial<Config> | null
            setCfg(raw ? { ...PADRAO, ...raw, weekly: { ...PADRAO.weekly, ...(raw.weekly || {}) }, blocked_dates: raw.blocked_dates || [] } : PADRAO)
        })
        return () => { vivo = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [alvo.tipo, alvo.tipo === 'pessoa' ? alvo.userId : alvo.storeId])

    if (!cfg) return <Esqueleto className="h-[300px] w-full rounded-3xl" />

    const mudaDia = (id: string, campo: keyof Dia, valor: any) => setCfg({ ...cfg, weekly: { ...cfg.weekly, [id]: { ...cfg.weekly[id], [campo]: valor } } })

    const salvar = async () => {
        setSalvando(true)
        const { error } = alvo.tipo === 'pessoa'
            ? await saveOwnProfile(supabase, alvo.userId, { working_hours: cfg })
            : await supabase.from('stores').update({ opening_hours: cfg }).eq('id', alvo.storeId)
        setSalvando(false)
        if (error) { toast.error('Não deu para salvar os horários', { description: error.message }); return }
        toast.success('Horários salvos')
    }

    const addData = () => {
        if (!novaData || cfg.blocked_dates.includes(novaData)) return
        setCfg({ ...cfg, blocked_dates: [...cfg.blocked_dates, novaData].sort() })
        setNovaData('')
    }

    const campo = { background: cor.borda, color: cor.texto }
    const voltar = () => (window.history.length > 1 ? router.back() : router.push(alvo.tipo === 'pessoa' ? '/homepage/painel-perfil' : `/homepage/painel-loja/${alvo.tipo === 'loja' ? alvo.storeSlug : ''}`))

    return (
        <div className="flex flex-col gap-3 mt-2">
            <div className="flex items-center gap-3 pr-14">
                <button type="button" onClick={voltar} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                <p className="text-[16px] font-black">Horário de atendimento</p>
            </div>

            <section className="rounded-3xl p-4 flex items-center gap-3" style={{ background: cor.cinza }}>
                <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-black">Agenda ligada</span>
                    <span className="block text-[11.5px] font-semibold" style={{ color: cor.sub }}>Ativar ou desativar a agenda para reservas</span>
                </span>
                <button type="button" role="switch" aria-checked={cfg.is_active} aria-label="Agenda ligada" onClick={() => setCfg({ ...cfg, is_active: !cfg.is_active })}
                    className="relative inline-flex flex-shrink-0 rounded-full transition-colors" style={{ width: 44, height: 24, background: cfg.is_active ? LARANJA : cor.borda }}>
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${cfg.is_active ? 'translate-x-5' : ''}`} />
                </button>
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Intervalo base entre horários</p>
                <div className="flex items-center gap-2">
                    <input type="number" min={5} step={5} value={cfg.slot_interval} onChange={(e) => setCfg({ ...cfg, slot_interval: Math.max(5, Number(e.target.value) || 60) })} className="h-10 w-24 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
                    <span className="text-[12px] font-semibold" style={{ color: cor.sub }}>minutos</span>
                </div>
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Dias de funcionamento</p>
                {DIAS.map((d) => {
                    const dia = cfg.weekly[d.id]
                    return (
                        <div key={d.id} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[13px] font-black">{d.nome}</span>
                                <button type="button" role="switch" aria-checked={dia.isOpen} aria-label={`${d.nome} aberto`} onClick={() => mudaDia(d.id, 'isOpen', !dia.isOpen)}
                                    className="relative inline-flex flex-shrink-0 rounded-full" style={{ width: 40, height: 22, background: dia.isOpen ? LARANJA : cor.cinza }}>
                                    <span className={`absolute top-0.5 left-0.5 w-[18px] h-[18px] bg-white rounded-full shadow transition-transform ${dia.isOpen ? 'translate-x-[18px]' : ''}`} />
                                </button>
                            </div>
                            {dia.isOpen ? (
                                <div className="grid grid-cols-2 gap-2 text-[11.5px] font-bold">
                                    <label className="flex flex-col gap-1">Abre<input type="time" value={dia.start} onChange={(e) => mudaDia(d.id, 'start', e.target.value)} className="h-9 rounded-lg px-2 outline-none" style={{ background: cor.cinza, color: cor.texto }} /></label>
                                    <label className="flex flex-col gap-1">Fecha<input type="time" value={dia.end} onChange={(e) => mudaDia(d.id, 'end', e.target.value)} className="h-9 rounded-lg px-2 outline-none" style={{ background: cor.cinza, color: cor.texto }} /></label>
                                    <label className="flex flex-col gap-1">Almoço começa<input type="time" value={dia.lunchStart} onChange={(e) => mudaDia(d.id, 'lunchStart', e.target.value)} className="h-9 rounded-lg px-2 outline-none" style={{ background: cor.cinza, color: cor.texto }} /></label>
                                    <label className="flex flex-col gap-1">Almoço termina<input type="time" value={dia.lunchEnd} onChange={(e) => mudaDia(d.id, 'lunchEnd', e.target.value)} className="h-9 rounded-lg px-2 outline-none" style={{ background: cor.cinza, color: cor.texto }} /></label>
                                </div>
                            ) : <p className="text-[11.5px] font-semibold" style={{ color: cor.sub }}>Fechado</p>}
                        </div>
                    )
                })}
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Datas fechadas ou bloqueadas</p>
                <div className="flex items-center gap-2">
                    <input type="date" value={novaData} onChange={(e) => setNovaData(e.target.value)} className="h-10 min-w-0 flex-1 rounded-xl px-3 text-[13px] outline-none" style={campo} />
                    <button type="button" onClick={addData} disabled={!novaData} className="h-10 px-3 rounded-xl text-[12.5px] font-black text-white flex items-center gap-1 disabled:opacity-40" style={{ background: DEGRADE_LARANJA_VERMELHO }}><Plus size={14} /> Bloquear</button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {cfg.blocked_dates.length === 0 && <p className="text-[11.5px] font-semibold" style={{ color: cor.sub }}>Nenhuma data bloqueada.</p>}
                    {cfg.blocked_dates.map((dt) => (
                        <span key={dt} className="h-8 pl-3 pr-1.5 rounded-full text-[12px] font-bold flex items-center gap-1" style={campo}>
                            {new Date(dt + 'T12:00:00').toLocaleDateString('pt-BR')}
                            <button type="button" aria-label="Remover data" onClick={() => setCfg({ ...cfg, blocked_dates: cfg.blocked_dates.filter((x) => x !== dt) })} className="w-6 h-6 rounded-full flex items-center justify-center"><X size={12} /></button>
                        </span>
                    ))}
                </div>
            </section>

            <button type="button" onClick={salvar} disabled={salvando} className="h-12 rounded-full text-[14px] font-black text-white disabled:opacity-50" style={{ background: `linear-gradient(135deg, ${LARANJA}, #dc2626)` }}>
                {salvando ? 'Salvando…' : 'Salvar horários'}
            </button>
        </div>
    )
}
