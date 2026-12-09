'use client'
// Admin → Crédito promocional: orçamento disponível, regras de ganho, mínimo do saque e saques por Pix.
// Toda ação passa pela rota /api/admin/credit-promo (que confere o admin no servidor e o banco).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { simulateMonth, type SimPlan, type SimRule } from '@/modules/credit-sim/domain'
import { fundMonth } from '@/modules/credit-sim/fund'
import { Send } from 'lucide-react'
import { callAdminApi } from '@/lib/callAdminApi'
import { toast } from '@/lib/toast'
import type { ThemeColors } from '@/app/contexts/theme'

type Rule = { code: string; label: string; amount_cents: number; once_per_profile: boolean; is_active: boolean; sort_order: number; daily_limit: number | null; monthly_limit: number | null; minutes_estimate: number | null; recurring: boolean }
type FundOverview = {
    period: string; gross_cents: number; commission_cents: number; net_cents: number; fund_cents: number
    spent_cents: number; fund_gap_cents: number; budget_available_cents: number; payers: number; active_people: number
    fund_percent_bp: number; mission_cap_cents: number; commission_avg_bp: number | null
}
type Cashout = { id: string; amount_cents: number; pix_key: string; pix_key_type: string; requested_at: string; profiles: { name: string | null; profileSlug: string | null } | null }
type Loaded = {
    settings: { enabled: boolean; cashout_min_cents: number; monthly_cap_cents: number; daily_cap_cents: number; referral_monthly_cap_cents: number; fund_percent_bp: number }
    rules: Rule[]
    pending: Cashout[]
    budgetAvailableCents: number
    fund: FundOverview | null
}

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function CreditPromoSection({ cardStyle, colors }: { cardStyle: React.CSSProperties; colors: ThemeColors }) {
    const [data, setData] = useState<Loaded | null>(null)
    const [enabled, setEnabled] = useState(true)
    const [minReais, setMinReais] = useState('100')
    const [capReais, setCapReais] = useState('300')
    const [dailyReais, setDailyReais] = useState('50')
    const [referralReais, setReferralReais] = useState('300')
    const [fundPct, setFundPct] = useState('20')
    // Simulador de caixa do programa (só conta, não grava)
    const [simPeople, setSimPeople] = useState('100')
    const [simPaying, setSimPaying] = useState('10')
    const [simPrice, setSimPrice] = useState('100')
    const [simCommission, setSimCommission] = useState('25')
    const [simAdherence, setSimAdherence] = useState('60')
    const [plans, setPlans] = useState<Record<string, string>>({})
    const [rules, setRules] = useState<Rule[]>([])
    const [busy, setBusy] = useState<string | null>(null)

    const apply = useCallback((r: Loaded) => {
        setData(r)
        setEnabled(r.settings.enabled)
        setMinReais(String(r.settings.cashout_min_cents / 100))
        setCapReais(String(r.settings.monthly_cap_cents / 100))
        setDailyReais(String(r.settings.daily_cap_cents / 100))
        setReferralReais(String(r.settings.referral_monthly_cap_cents / 100))
        setFundPct(String(r.settings.fund_percent_bp / 100))
        setRules(r.rules)
    }, [])

    useEffect(() => {
        let alive = true
        callAdminApi<Loaded>('/api/admin/credit-promo', { action: 'load' })
            .then((r) => { if (alive) apply(r) })
            .catch((e: unknown) => { if (alive) toast.error(e instanceof Error ? e.message : 'Não consegui carregar o crédito promocional') })
        return () => { alive = false }
    }, [apply])

    const save = async () => {
        const min = Math.round(Number(minReais.replace(',', '.')) * 100)
        if (!Number.isFinite(min) || min < 1000) { toast.error('O saque mínimo é de pelo menos R$ 10'); return }
        const cap = Math.round(Number(capReais.replace(',', '.')) * 100)
        if (!Number.isFinite(cap) || cap < 100) { toast.error('O teto mensal é de pelo menos R$ 1'); return }
        const fundBp = Math.round(Number(fundPct.replace(',', '.')) * 100)
        if (!Number.isFinite(fundBp) || fundBp < 0 || fundBp > 10000) { toast.error('O fundo precisa ficar entre 0% e 100%'); return }
        setBusy('save')
        try {
            const r = await callAdminApi<Loaded & { ok: boolean }>('/api/admin/credit-promo', {
                action: 'save', enabled, cashoutMinCents: min, monthlyCapCents: cap, fundBp,
                dailyCapCents: Math.round(Number(dailyReais.replace(',', '.')) * 100),
                referralCapCents: Math.round(Number(referralReais.replace(',', '.')) * 100),
                rules: rules.map((x) => ({
                    code: x.code, amount_cents: x.amount_cents, is_active: x.is_active,
                    daily_limit: x.daily_limit, monthly_limit: x.monthly_limit, minutes_estimate: x.minutes_estimate,
                })),
            })
            apply(r)
            toast.success('Regras salvas')
        } catch (e: unknown) { toast.error(e instanceof Error ? e.message : 'Não salvei') }
        finally { setBusy(null) }
    }

    const setLimit = (code: string, patch: Partial<Rule>) => setRules((prev) => prev.map((x) => (x.code === code ? { ...x, ...patch } : x)))

    // Simulador: usa os valores que estão na tela (mesmo antes de salvar)
    const sim = useMemo(() => {
        const simRules: SimRule[] = rules.map((r) => ({
            code: r.code, label: r.label, amountCents: r.amount_cents,
            monthlyLimit: r.monthly_limit, minutes: r.minutes_estimate,
        }))
        const simPlans: SimPlan[] = Object.entries(plans)
            .map(([code, v]) => ({ code, timesPerMonth: Number(v.replace(',', '.')) || 0 }))
        const monthlyCapCents = Math.round(Number(capReais.replace(',', '.')) * 100) || 0
        const dailyCapCents = Math.round(Number(dailyReais.replace(',', '.')) * 100) || 0
        return simulateMonth(simRules.filter((r) => rules.find((x) => x.code === r.code)?.is_active), simPlans, { monthlyCapCents, dailyCapCents })
    }, [rules, plans, capReais, dailyReais])

    // Caixa do programa com os números da tela (mesmo antes de salvar)
    const caixa = useMemo(() => fundMonth({
        activePeople: Number(simPeople) || 0,
        payingPercent: Number(simPaying.replace(',', '.')) || 0,
        planPriceCents: Math.round((Number(simPrice.replace(',', '.')) || 0) * 100),
        avgCommissionBp: Math.round((Number(simCommission.replace(',', '.')) || 0) * 100),
        fundBp: Math.round((Number(fundPct.replace(',', '.')) || 0) * 100),
        missionCapCents: Math.round((Number(capReais.replace(',', '.')) || 0) * 100),
        adherence: (Number(simAdherence.replace(',', '.')) || 0) / 100,
    }), [simPeople, simPaying, simPrice, simCommission, fundPct, capReais, simAdherence])

    const decide = async (c: Cashout, action: 'pay' | 'reject') => {
        const who = c.profiles?.name || c.profiles?.profileSlug || 'esta pessoa'
        const msg = action === 'pay'
            ? `Pagar ${brl(c.amount_cents)} por Pix para ${who}? A transferência sai da conta do iUser.`
            : `Recusar o saque de ${who}? O saldo volta para a pessoa.`
        if (!window.confirm(msg)) return
        setBusy(c.id)
        try {
            apply(await callAdminApi<Loaded>('/api/admin/credit-promo', { action, id: c.id }))
            toast.success(action === 'pay' ? 'Pix enviado' : 'Saque recusado')
        } catch (e: unknown) { toast.error(e instanceof Error ? e.message : 'Não consegui') }
        finally { setBusy(null) }
    }

    const setRule = (code: string, patch: Partial<Rule>) => setRules((rs) => rs.map((x) => (x.code === code ? { ...x, ...patch } : x)))

    return (
        <div className="flex flex-col gap-4">
            <div style={cardStyle} className="p-4">
                <div className="flex items-center gap-2 mb-1"><Send size={16} /><h3 className="font-black text-[15px]">Crédito promocional</h3></div>
                <p className="text-[12px]" style={{ color: colors.textSecondary }}>
                    Orçamento disponível para novos ganhos: <b>{data ? brl(data.budgetAvailableCents) : '…'}</b>. Cada ganho reserva o valor no orçamento; sem saldo, ninguém recebe.
                </p>
            </div>

            <div style={cardStyle} className="p-4 flex flex-col gap-3">
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                    Ganhos e saques ligados
                </label>
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    Saque mínimo (R$)
                    <input value={minReais} onChange={(e) => setMinReais(e.target.value)} className="w-24 rounded-lg border px-2 py-1 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                </label>
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    Teto mensal de missões repetíveis por pessoa (R$)
                    <input value={capReais} onChange={(e) => setCapReais(e.target.value)} className="w-24 rounded-lg border px-2 py-1 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                </label>
                <p className="text-[12px]" style={{ color: colors.textSecondary }}>
                    Só as ações marcadas como repetíveis entram nesse teto (hoje: cliente trazido). Cadastros e marcos ficam de fora.
                </p>
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    Fundo de missões (% da receita líquida dos planos)
                    <input value={fundPct} onChange={(e) => setFundPct(e.target.value)} className="w-24 rounded-lg border px-2 py-1 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                </label>
                <p className="text-[12px]" style={{ color: colors.textSecondary }}>
                    Líquida = pagamento dos planos menos a comissão de indicação. Quando o fundo acaba, os ganhos param até o mês seguinte.
                </p>
                <div className="flex flex-col gap-2">
                    {rules.map((r) => (
                        <div key={r.code} className="flex items-center justify-between gap-2 text-[13px]">
                            <label className="flex items-center gap-2 min-w-0">
                                <input type="checkbox" checked={r.is_active} onChange={(e) => setRule(r.code, { is_active: e.target.checked })} />
                                <span className="truncate">{r.label}</span>
                            </label>
                            <span className="flex items-center gap-1 flex-shrink-0">
                                R$
                                <input
                                    value={(r.amount_cents / 100).toString()}
                                    onChange={(e) => setRule(r.code, { amount_cents: Math.round(Number(e.target.value.replace(',', '.')) * 100) || 0 })}
                                    className="w-20 rounded-lg border px-2 py-1 text-[13px]"
                                    style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }}
                                />
                            </span>
                        </div>
                    ))}
                </div>
                <p className="text-[12px]" style={{ color: colors.textSecondary }}>
                    Limites por pessoa: <b>por dia</b> e <b>por mês</b> (vazio = sem limite) e <b>minutos</b> de uma vez (para o simulador; vazio = não entra no tempo).
                </p>
                <div className="flex flex-col gap-2">
                    {rules.map((r) => (
                        <div key={`lim-${r.code}`} className="flex flex-wrap items-center gap-2 text-[12px]">
                            <span className="min-w-0 flex-1 truncate" style={{ color: colors.textPrimary }}>{r.label}</span>
                            <label className="flex items-center gap-1">por dia
                                <input value={r.daily_limit ?? ''} onChange={(e) => setLimit(r.code, { daily_limit: e.target.value === '' ? null : Number(e.target.value) })} className="w-14 rounded-lg border px-2 py-1" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                            </label>
                            <label className="flex items-center gap-1">por mês
                                <input value={r.monthly_limit ?? ''} onChange={(e) => setLimit(r.code, { monthly_limit: e.target.value === '' ? null : Number(e.target.value) })} className="w-14 rounded-lg border px-2 py-1" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                            </label>
                            <label className="flex items-center gap-1">min
                                <input value={r.minutes_estimate ?? ''} onChange={(e) => setLimit(r.code, { minutes_estimate: e.target.value === '' ? null : Number(e.target.value) })} className="w-14 rounded-lg border px-2 py-1" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                            </label>
                        </div>
                    ))}
                </div>
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    Teto diário por pessoa (R$)
                    <input value={dailyReais} onChange={(e) => setDailyReais(e.target.value)} className="w-24 rounded-lg border px-2 py-1 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                </label>
                <label className="flex items-center gap-2 text-[13px] font-bold">
                    Teto mensal de indicação por pessoa (R$)
                    <input value={referralReais} onChange={(e) => setReferralReais(e.target.value)} className="w-24 rounded-lg border px-2 py-1 text-[13px]" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                </label>
                <div className="flex flex-col gap-1 rounded-xl p-3" style={{ border: `1px solid ${colors.border}` }}>
                    <p className="text-[13px] font-black">Caixa do mês {data?.fund ? `(${data.fund.period})` : ''}</p>
                    {data?.fund ? (
                        <>
                            <span className="text-[12px]"><b>Receita dos planos:</b> {brl(data.fund.gross_cents)} · {data.fund.payers} pagante(s) de {data.fund.active_people} ativas</span>
                            <span className="text-[12px]"><b>Comissões pagas:</b> {brl(data.fund.commission_cents)}{data.fund.commission_avg_bp !== null ? ` (média ${(data.fund.commission_avg_bp / 100).toFixed(1)}%)` : ''}</span>
                            <span className="text-[12px]"><b>Líquida:</b> {brl(data.fund.net_cents)} · <b>fundo ({(data.fund.fund_percent_bp / 100).toFixed(0)}%):</b> {brl(data.fund.fund_cents)}</span>
                            <span className="text-[12px]"><b>Gasto do fundo no mês:</b> {brl(data.fund.spent_cents)}</span>
                            {data.fund.fund_gap_cents < 0
                                ? <span className="text-[12px] font-black" style={{ color: '#dc2626' }}>Furo de caixa: o mês gastou {brl(-data.fund.fund_gap_cents)} a mais do que o fundo. O banco já para os ganhos quando o fundo acaba.</span>
                                : <span className="text-[12px]" style={{ color: '#16a34a' }}>Sobra no fundo: {brl(data.fund.fund_gap_cents)}</span>}
                        </>
                    ) : <span className="text-[12px]" style={{ color: colors.textSecondary }}>Carregando…</span>}
                </div>
                <div className="flex flex-col gap-2 rounded-xl p-3" style={{ border: `1px dashed ${colors.border}` }}>
                    <p className="text-[13px] font-black">Simulador de caixa</p>
                    <p className="text-[12px]" style={{ color: colors.textSecondary }}>Quantas pessoas ativas, quantas pagam, quanto custa o plano, a comissão média e quantas chegam ao teto. Não grava nada.</p>
                    <div className="grid grid-cols-2 gap-2 text-[12px]">
                        <label className="flex items-center justify-between gap-2">Pessoas ativas<input value={simPeople} onChange={(e) => setSimPeople(e.target.value)} className="w-20 rounded-lg border px-2 py-1 text-right" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} /></label>
                        <label className="flex items-center justify-between gap-2">% pagantes<input value={simPaying} onChange={(e) => setSimPaying(e.target.value)} className="w-20 rounded-lg border px-2 py-1 text-right" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} /></label>
                        <label className="flex items-center justify-between gap-2">Plano (R$)<input value={simPrice} onChange={(e) => setSimPrice(e.target.value)} className="w-20 rounded-lg border px-2 py-1 text-right" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} /></label>
                        <label className="flex items-center justify-between gap-2">Comissão média (%)<input value={simCommission} onChange={(e) => setSimCommission(e.target.value)} className="w-20 rounded-lg border px-2 py-1 text-right" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} /></label>
                        <label className="flex items-center justify-between gap-2">Chegam ao teto (%)<input value={simAdherence} onChange={(e) => setSimAdherence(e.target.value)} className="w-20 rounded-lg border px-2 py-1 text-right" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} /></label>
                    </div>
                    <div className="flex flex-col gap-1 text-[13px]">
                        <span><b>Receita:</b> {brl(caixa.grossCents)} · <b>líquida:</b> {brl(caixa.netCents)} · <b>fundo:</b> {brl(caixa.fundCents)}</span>
                        <span><b>Missões custariam:</b> {brl(caixa.missionCostCents)} · <b>o fundo paga:</b> {brl(caixa.paidMissionsCents)}</span>
                        <span><b>Sobra para operação:</b> {brl(caixa.operatingCents)}</span>
                        <span className={caixa.missionsCovered ? '' : 'font-black'} style={{ color: caixa.missionsCovered ? '#16a34a' : '#dc2626' }}>
                            {caixa.missionsCovered ? 'O fundo cobre todas as missões.' : `Não cobre: precisa de ${caixa.payersNeeded === Infinity ? 'mais pagantes' : `${caixa.payersNeeded} pagantes`} para cobrir o teto. O resto para quando o fundo acaba.`}
                        </span>
                    </div>
                </div>
                <button onClick={save} disabled={busy === 'save'} className="self-start px-4 py-2 rounded-xl text-[13px] font-black text-white disabled:opacity-60" style={{ background: '#f97316' }}>
                    {busy === 'save' ? 'Salvando…' : 'Salvar regras'}
                </button>

                {/* Simulador de meta: quantas vezes por mês cada ação acontece → quanto ganha, em quantos dias e quanto tempo */}
                <div className="flex flex-col gap-2 rounded-xl p-3" style={{ border: `1px dashed ${colors.border}` }}>
                    <p className="text-[13px] font-black">Simulador da meta</p>
                    <p className="text-[12px]" style={{ color: colors.textSecondary }}>Escreva quantas vezes por mês a pessoa faz cada ação. Não grava nada: é só conta.</p>
                    <div className="flex flex-col gap-1.5">
                        {rules.filter((r) => r.is_active).map((r) => (
                            <label key={`sim-${r.code}`} className="flex items-center justify-between gap-2 text-[12px]">
                                <span className="min-w-0 truncate">{r.label}</span>
                                <input value={plans[r.code] ?? ''} placeholder="0" onChange={(e) => setPlans((p) => ({ ...p, [r.code]: e.target.value }))} className="w-16 rounded-lg border px-2 py-1 text-right" style={{ borderColor: colors.border, background: colors.background, color: colors.textPrimary }} />
                            </label>
                        ))}
                    </div>
                    <div className="flex flex-col gap-1 text-[13px]">
                        <span><b>Ganho no mês:</b> {brl(sim.monthlyCents)} de {brl(sim.goalCents)} {sim.reachesGoal ? '· meta atingida' : ''}{sim.cappedByMonth ? ' (passou do teto)' : ''}</span>
                        <span><b>Dias de trabalho:</b> {sim.daysNeeded > 0 ? `${sim.daysNeeded} dia(s) no teto diário` : '—'}</span>
                        <span><b>Tempo:</b> {sim.minutesTotal > 0 ? `${sim.minutesTotal} min no mês · ~${sim.minutesPerDay} min por dia de trabalho` : 'sem ações com tempo'}</span>
                        {sim.untimedCount > 0 && <span style={{ color: colors.textSecondary }}>{sim.untimedCount} ação(ões) sem tempo: preencha o campo min da regra para entrar no tempo (o cadastro de veículo fica sem tempo de propósito, é uma vez só)</span>}
                        {sim.lines.filter((l) => l.limited).map((l) => (
                            <span key={`lim-${l.code}`} style={{ color: '#f97316' }}>{l.label}: só {l.allowed} de {l.asked} entram pelo limite mensal</span>
                        ))}
                    </div>
                </div>
            </div>

            <div style={cardStyle} className="p-4 flex flex-col gap-3">
                <h4 className="font-black text-[14px]">Saques aguardando Pix ({data?.pending.length ?? 0})</h4>
                {data && data.pending.length === 0 && <p className="text-[12px]" style={{ color: colors.textSecondary }}>Nenhum saque pendente.</p>}
                {data?.pending.map((c) => (
                    <div key={c.id} className="flex flex-col gap-2 rounded-xl border p-3" style={{ borderColor: colors.border }}>
                        <div className="text-[13px]">
                            <b>{c.profiles?.name || c.profiles?.profileSlug || 'Pessoa'}</b> · {brl(c.amount_cents)}
                            <div className="text-[12px]" style={{ color: colors.textSecondary }}>
                                Chave ({c.pix_key_type}): {c.pix_key} · pedido em {new Date(c.requested_at).toLocaleDateString('pt-BR')}
                            </div>
                        </div>
                        <div className="flex gap-2">
                            <button onClick={() => decide(c, 'pay')} disabled={busy === c.id} className="px-3 py-1.5 rounded-lg text-[12px] font-black text-white disabled:opacity-60" style={{ background: '#16a34a' }}>Pagar por Pix</button>
                            <button onClick={() => decide(c, 'reject')} disabled={busy === c.id} className="px-3 py-1.5 rounded-lg text-[12px] font-black disabled:opacity-60" style={{ color: '#dc2626', border: '1px solid #dc2626' }}>Recusar</button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}
