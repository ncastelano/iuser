'use client'
// Níveis da gamificação, com dados reais (função gamification_status do banco) ou simulados.
// Os dois usam a mesma tela. Em modo "real" nada é creditado aqui: só se lê o que o banco já tem.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, RotateCcw } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { CAMINHO } from '@/components/credit/MissoesMarcos'
import { BUDGET_CENTS, LEVELS, applyMission, brl, currentLevel, newSim, type SimState } from '@/modules/gamification/simulation'

type MissaoView = { code: string; label: string; kind: 'plan' | 'money' | 'xp'; value: number; xp: number; times: number; done: boolean; waiting: boolean }
type NivelView = { level: number; multiplier: number; money: number; reserve: number; xp: number; missions: MissaoView[] }
type View = { current: number; levels: NivelView[]; xpTotal: number; cashable: number; pendingCashout: boolean }

type StatusBanco = { current_level?: number; xp_total?: number; cashable_cents?: number; pending_cashout?: boolean; levels?: Array<Record<string, unknown>> }

// Tradução do JSON do banco (gamification_status) para a tela
function fromStatus(d: StatusBanco): View {
    const levels: NivelView[] = (d.levels ?? []).map((l) => {
        const reserve = Number(l.reserve_cents ?? 0)
        const missions = ((l.missions as Array<Record<string, unknown>>) ?? []).map((m) => {
            const kind = m.kind as MissaoView['kind']
            const value = Number(m.value_cents ?? 0)
            const done = Boolean(m.done) && kind !== 'plan'
            return {
                code: String(m.code), label: String(m.label), kind, value, xp: Number(m.xp ?? 0),
                times: Number(m.times ?? 0), done,
                waiting: kind !== 'plan' && !done && value > 0 && reserve < value,
            }
        })
        return { level: Number(l.level), multiplier: Number(l.multiplier), money: Number(l.money_cents ?? 0), reserve, xp: Number(l.xp ?? 0), missions }
    })
    return { current: Number(d.current_level ?? 1), levels, xpTotal: Number(d.xp_total ?? 0), cashable: Number(d.cashable_cents ?? 0), pendingCashout: Boolean(d.pending_cashout) }
}

// Tradução da simulação para a mesma forma
function fromSim(sim: SimState): View {
    const levels: NivelView[] = LEVELS.map((def, i) => {
        const st = sim.levels[i]
        return {
            level: def.level, multiplier: def.multiplier, money: st.money, reserve: st.reserve, xp: st.xp,
            missions: def.missions.map((m) => {
                const times = m.kind === 'plan' ? (st.done[m.code] ?? 0) : 0
                const done = m.kind !== 'plan' && Boolean(st.done[m.code])
                return {
                    code: m.code, label: m.label, kind: m.kind, value: m.value, xp: m.xp, times, done,
                    waiting: m.kind !== 'plan' && !done && m.value > 0 && st.reserve < m.value,
                }
            }),
        }
    })
    return { current: currentLevel(sim), levels, xpTotal: levels.reduce((a, l) => a + l.xp, 0), cashable: 0, pendingCashout: false }
}

export default function GamificacaoNiveis({ modo }: { modo: 'real' | 'simulacao' }) {
    const { colors } = useTheme()
    const [sim, setSim] = useState<SimState>(() => newSim())
    const [real, setReal] = useState<View | null>(null)
    const [carregando, setCarregando] = useState(modo === 'real')
    const [recarregar, setRecarregar] = useState(0)
    const [pixTipo, setPixTipo] = useState('cpf')
    const [pixChave, setPixChave] = useState('')
    const [enviando, setEnviando] = useState(false)
    const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
    // CPF/CNPJ não é pedido no cadastro: a conta que ainda não tem um informa na hora de sacar
    const [temCpf, setTemCpf] = useState<boolean | null>(null)
    const [cpfSaque, setCpfSaque] = useState('')

    useEffect(() => {
        if (modo !== 'real') return
        let vivo = true
        supabase.from('my_profile').select('cpf_cnpj').maybeSingle().then(({ data }) => {
            if (vivo) setTemCpf(!!(data as { cpf_cnpj?: string | null } | null)?.cpf_cnpj)
        })
        return () => { vivo = false }
    }, [modo])

    useEffect(() => {
        if (modo !== 'real') return
        let vivo = true
        supabase.rpc('gamification_status').then(({ data, error }) => {
            if (!vivo) return
            if (!error && data) setReal(fromStatus(data as StatusBanco))
            setCarregando(false)
        })
        return () => { vivo = false }
    }, [modo, recarregar])

    const pedirSaque = async () => {
        if (!pixChave.trim()) { setAviso({ ok: false, texto: 'Informe a chave Pix' }); return }
        const cpfLimpo = cpfSaque.replace(/\D/g, '')
        if (temCpf === false && cpfLimpo.length !== 11 && cpfLimpo.length !== 14) {
            setAviso({ ok: false, texto: 'Informe o seu CPF (11 números) ou CNPJ (14 números) para sacar' })
            return
        }
        setEnviando(true)
        const { data, error } = await supabase.rpc('gamification_cashout', {
            p_pix_key: pixChave.trim(),
            p_pix_type: pixTipo,
            p_cpf_cnpj: temCpf === false ? cpfLimpo : null,
        })
        setEnviando(false)
        if (error) { setAviso({ ok: false, texto: error.message || 'Não consegui pedir o saque' }); return }
        const d = data as { amount_cents?: number }
        setAviso({ ok: true, texto: `Saque de ${brl(Number(d.amount_cents ?? 0))} pedido. Ele vai para a sua chave Pix depois da conferência.` })
        if (temCpf === false) setTemCpf(true)
        setCpfSaque('')
        setPixChave('')
        setRecarregar((n) => n + 1)
    }

    const view = modo === 'real' ? real : fromSim(sim)
    const card = { background: colors.surface, border: `1px solid ${colors.border}` }
    const muted = { color: colors.textSecondary }

    if (modo === 'real' && carregando) return <p className="text-[13px] py-6 text-center" style={muted}>Carregando seus níveis…</p>
    if (!view) return <p className="text-[13px] py-6 text-center" style={muted}>Não consegui carregar os níveis agora.</p>

    const nivel = view.levels.find((l) => l.level === view.current) ?? view.levels[0]

    return (
        <div className="flex flex-col gap-4">
            <section className="rounded-3xl p-5 flex flex-col gap-3" style={card}>
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <p className="text-[11px] font-black uppercase" style={muted}>{modo === 'real' ? 'Seu nível' : 'Simulação'}</p>
                        <h3 className="font-black text-[17px]" style={{ color: colors.textPrimary }}>Nível {nivel.level} · {nivel.multiplier}x</h3>
                        <p className="text-[12px]" style={muted}>{view.xpTotal} XP no total</p>
                    </div>
                    {modo === 'simulacao' && (
                        <button type="button" onClick={() => setSim(newSim())} className="h-10 px-4 rounded-full flex items-center gap-1.5 text-[13px] font-black text-white" style={{ background: '#dc2626' }}>
                            <RotateCcw size={15} /> Resetar simulação
                        </button>
                    )}
                </div>
                <p className="text-[12px]" style={muted}>
                    A venda de plano conta o valor do nível no orçamento de {brl(BUDGET_CENTS)} e deixa o resto na reserva. As outras missões pagam só com a reserva.
                </p>
            </section>

            <section className="rounded-3xl p-5 flex flex-col gap-3" style={card}>
                <h3 className="font-black text-[15px]" style={{ color: colors.textPrimary }}>Os 7 níveis</h3>
                {view.levels.map((lv) => {
                    const pct = Math.min(100, Math.round((lv.money / BUDGET_CENTS) * 100))
                    const ativo = lv.level === view.current
                    return (
                        <div key={lv.level} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: colors.background, border: `1px solid ${ativo ? '#f97316' : colors.border}` }}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-black text-[13px]" style={{ color: colors.textPrimary }}>Nível {lv.level} · {lv.multiplier}x</span>
                                <span className="text-[11px] font-black" style={muted}>{lv.xp} XP</span>
                            </div>
                            <div className="h-2 rounded-full overflow-hidden" style={{ background: colors.border }}>
                                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct >= 100 ? '#16a34a' : '#f97316' }} />
                            </div>
                            <div className="flex items-center justify-between text-[12px]" style={muted}>
                                <span>{brl(lv.money)} de {brl(BUDGET_CENTS)}</span>
                                <span>reserva {brl(lv.reserve)}</span>
                            </div>
                        </div>
                    )
                })}
            </section>

            <section className="rounded-3xl p-5 flex flex-col gap-3" style={card}>
                <h3 className="font-black text-[15px]" style={{ color: colors.textPrimary }}>Missões do nível {nivel.level}</h3>
                {nivel.missions.map((m) => {
                    const riscada = (m.kind === 'plan' && m.times > 0) || m.done
                    return (
                        <div key={m.code} className="rounded-2xl p-3 flex items-center gap-3" style={{ background: colors.background, border: `1px solid ${colors.border}` }}>
                            <div className="flex-1 min-w-0">
                                <p className="text-[13px] font-black leading-tight" style={{ color: riscada ? colors.textSecondary : colors.textPrimary, textDecoration: riscada ? 'line-through' : 'none' }}>{m.label}</p>
                                <p className="text-[12px] font-black" style={{ color: '#16a34a' }}>{m.kind === 'xp' ? `+${m.xp} XP` : `+${brl(m.value)} · +${m.xp} XP`}</p>
                                {m.waiting && <p className="text-[11px]" style={muted}>Aguarda reserva</p>}
                                {m.done && <p className="text-[11px] flex items-center gap-1" style={{ color: '#16a34a' }}><Check size={12} /> Paga</p>}
                            </div>
                            {m.times > 0 && <span className="text-[11px] font-black px-2.5 py-1 rounded-full" style={{ background: '#7c3aed1f', color: '#7c3aed' }}>×{m.times}</span>}
                            {!m.done && modo === 'real' && (
                                <Link href={CAMINHO[m.code] ?? '/'} className="h-9 px-4 rounded-full flex items-center text-[12px] font-black text-white flex-shrink-0" style={{ background: '#f97316' }}>Fazer</Link>
                            )}
                            {!m.done && modo === 'simulacao' && (
                                <button type="button" onClick={() => setSim((s) => applyMission(s, m.code))} className="h-9 px-4 rounded-full text-[12px] font-black text-white flex-shrink-0" style={{ background: '#f97316' }}>Simular</button>
                            )}
                        </div>
                    )
                })}
            </section>

            {modo === 'real' && (view.cashable > 0 || view.pendingCashout) && (
                <section className="rounded-3xl p-5 flex flex-col gap-3" style={card}>
                    <h3 className="font-black text-[15px]" style={{ color: colors.textPrimary }}>{view.cashable > 0 ? `Sacar ${brl(view.cashable)}` : 'Saque'}</h3>
                    <p className="text-[12px]" style={muted}>Cada nível completo vale R$ 100 e pode ser sacado por Pix.</p>
                    {view.pendingCashout ? (
                        <p className="text-[13px] font-black" style={{ color: '#f97316' }}>Você já tem um saque aguardando pagamento.</p>
                    ) : (
                        <div className="flex flex-col gap-2">
                            <div className="flex gap-2">
                                <select value={pixTipo} onChange={(e) => setPixTipo(e.target.value)} className="rounded-xl border px-2 py-2 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }}>
                                    <option value="cpf">CPF</option>
                                    <option value="cnpj">CNPJ</option>
                                    <option value="email">E-mail</option>
                                    <option value="phone">Celular</option>
                                    <option value="random">Chave aleatória</option>
                                </select>
                                <input value={pixChave} onChange={(e) => setPixChave(e.target.value)} placeholder="Chave Pix" className="flex-1 min-w-0 rounded-xl border px-3 py-2 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                            </div>
                            {temCpf === false && (
                                <input value={cpfSaque} onChange={(e) => setCpfSaque(e.target.value)} inputMode="numeric" placeholder="Seu CPF ou CNPJ (só números)" className="rounded-xl border px-3 py-2 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                            )}
                            <button type="button" onClick={pedirSaque} disabled={enviando} className="h-11 rounded-full text-[13px] font-black text-white disabled:opacity-60" style={{ background: '#16a34a' }}>
                                {enviando ? 'Pedindo…' : `Pedir saque de ${brl(view.cashable)}`}
                            </button>
                        </div>
                    )}
                    {aviso && <p className="text-[12px] font-bold" style={{ color: aviso.ok ? '#16a34a' : '#dc2626' }}>{aviso.texto}</p>}
                </section>
            )}

            {modo === 'simulacao' && (
                <button type="button" onClick={() => setSim(newSim())} className="h-11 rounded-full flex items-center justify-center gap-2 text-[13px] font-black text-white" style={{ background: '#dc2626' }}>
                    <RotateCcw size={15} /> Resetar simulação
                </button>
            )}
        </div>
    )
}
