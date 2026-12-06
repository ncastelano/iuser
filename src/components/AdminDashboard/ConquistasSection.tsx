// src/components/AdminDashboard/ConquistasSection.tsx
//
// Admin → Conquistas (iUser Conquistas; docs/conquistas/ARQUITETURA.md). Por enquanto: as TRILHAS (quantas pessoas têm XP em cada uma,
// o XP somado, ligar/desligar) e a regra de UMA CONTA POR APARELHO (ligada/desligada e o limite). Patentes, missões, conquistas,
// temporadas e recompensas entram aqui nas próximas etapas. Tudo pela rota /api/admin/conquistas (só o administrador geral, auditado).
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Heart, Store, Car, Briefcase, Users, Star, Smartphone } from 'lucide-react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { Spinner } from '@/components/Spinner'
import type { ThemeColors } from '@/app/contexts/theme'

interface TrackRow { code: string; name: string; description: string | null; icon: string; color: string; isActive: boolean; people: number; xp: number }
interface RankRow { track: string; code: string; name: string; minXp: number; order: number }
interface AchRow { code: string; kind: 'medalha' | 'titulo' | 'placa'; name: string; description: string | null; icon: string; color: string; rule_type: string; rule_track: string | null; rule_action: string | null; rule_value: number | null; physical: boolean; isActive: boolean; holders: number; pendingShip: number }
interface AchRecent { code: string; profile: string; source: 'rule' | 'admin'; granted_at: string; shipped_at: string | null }
interface AchOverview { catalog: AchRow[]; recent: AchRecent[]; pendingPlates: { code: string; profile: string; granted_at: string }[] }
interface RewardRow { code: string; kind: 'credito' | 'conquista' | 'fisico'; name: string; value_cents: number; cost_cents: number; stock: number | null; stock_used: number; is_active: boolean; one_per_person: boolean; valid_until: string | null }
interface RewardRedemption { id: string; profile: string; reward_code: string; kind: string; status: 'done' | 'requested' | 'delivered' | 'cancelled'; cost_cents: number; created_at: string }
interface RewardOverview { enabled: boolean; budget_available_cents: number; budget: { period: string; kind: string; amount_cents: number; note: string | null; created_at: string }[]; rewards: RewardRow[]; redemptions: RewardRedemption[] }
interface AuditRow { scope: string; setting: string; old_value: unknown; new_value: unknown; changed_at: string }
interface SeasonOverview { length_days: number; current: { id: string; number: number; starts_at: string; ends_at: string } | null; history: { number: number; closed_at: string | null; starts_at: string; top: { track: string; rank: number; slug: string; total: number }[] }[]; live: { track: string; name: string; players: number }[] }
interface Overview { tracks: TrackRow[]; ranks: RankRow[]; devices: { enabled: boolean; maxAccounts: number; devices: number; sharedDevices: number } }

const ICONS: Record<string, typeof Star> = { heart: Heart, store: Store, car: Car, briefcase: Briefcase, users: Users, star: Star }
const fmt = (n: number) => n.toLocaleString('pt-BR')

export default function ConquistasSection({ cardStyle, colors }: { cardStyle: React.CSSProperties; colors: ThemeColors }) {
    const [data, setData] = useState<Overview | null>(null)
    const [loading, setLoading] = useState(true)
    const [busy, setBusy] = useState(false)
    const [confirmOff, setConfirmOff] = useState(false)
    const [drafts, setDrafts] = useState<Record<string, string>>({})
    const [ach, setAch] = useState<AchOverview | null>(null)
    const [grantSlug, setGrantSlug] = useState('')
    const [grantCode, setGrantCode] = useState('')
    const [grantRevoke, setGrantRevoke] = useState(false)
    const [season, setSeason] = useState<SeasonOverview | null>(null)
    const [lengthDraft, setLengthDraft] = useState('')
    const [rw, setRw] = useState<RewardOverview | null>(null)
    const [budgetPeriod, setBudgetPeriod] = useState(() => new Date().toISOString().slice(0, 7))
    const [budgetAmount, setBudgetAmount] = useState('')
    const [budgetNote, setBudgetNote] = useState('')
    const [audit, setAudit] = useState<AuditRow[] | null>(null)

    const [panelError, setPanelError] = useState<string | null>(null)
    const load = useCallback(async () => {
        try {
            setData(await callAdminApi<Overview>('/api/admin/conquistas', { action: 'load' }))
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Erro ao carregar')
        }
        try {
            const p = await callAdminApi<{ achievements: AchOverview; seasons: SeasonOverview; rewards: RewardOverview; audit: AuditRow[] }>('/api/admin/conquistas', { action: 'panel' })
            setAch(p.achievements); setSeason(p.seasons); setRw(p.rewards); setAudit(p.audit)
            setPanelError(null)
        } catch (e) {
            setPanelError(e instanceof Error ? e.message : 'Não consegui carregar as conquistas agora.')
        } finally { setLoading(false) }
    }, [])
    useEffect(() => {
        let alive = true
        const run = async () => {
            try {
                const d = await callAdminApi<Overview>('/api/admin/conquistas', { action: 'load' })
                if (alive) setData(d)
            } catch (e) {
                if (alive) toast.error(e instanceof Error ? e.message : 'Erro ao carregar')
            }
            try {
                const p = await callAdminApi<{ achievements: AchOverview; seasons: SeasonOverview; rewards: RewardOverview; audit: AuditRow[] }>('/api/admin/conquistas', { action: 'panel' })
                if (alive) { setAch(p.achievements); setSeason(p.seasons); setRw(p.rewards); setAudit(p.audit); setPanelError(null) }
            } catch (e) {
                if (alive) setPanelError(e instanceof Error ? e.message : 'Não consegui carregar as conquistas agora.')
            } finally {
                if (alive) setLoading(false)
            }
        }
        void run()
        return () => { alive = false }
    }, [])

    const run = async (body: Record<string, unknown>, ok: string) => {
        setBusy(true)
        try { await callAdminApi('/api/admin/conquistas', body); toast.success(ok); setConfirmOff(false); await load() }
        catch (e) { toast.error(e instanceof Error ? e.message : 'Não deu certo.') } finally { setBusy(false) }
    }

    if (loading) return <div className="p-8 flex justify-center"><Spinner size={22} /></div>
    if (!data) return <p className="p-6 text-sm text-center" style={{ color: colors.textSecondary }}>Não foi possível carregar o Conquistas.</p>
    const soft = `${colors.border}40`
    const d = data.devices

    return (
        <div className="flex flex-col gap-4">
            <div className="rounded-2xl p-4 flex flex-col gap-3" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Resumo do Conquistas</p>
                <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl p-3" style={{ background: soft }}>
                        <p className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Pessoas com XP</p>
                        <p className="text-lg font-black" style={{ color: colors.textPrimary }}>{fmt(data.tracks.reduce((s, t) => s + t.people, 0))}</p>
                    </div>
                    <div className="rounded-xl p-3" style={{ background: soft }}>
                        <p className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Trilhas ligadas</p>
                        <p className="text-lg font-black" style={{ color: colors.textPrimary }}>{data.tracks.filter((t) => t.isActive).length} de {data.tracks.length}</p>
                    </div>
                    <div className="rounded-xl p-3" style={{ background: soft }}>
                        <p className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Conquistas dadas</p>
                        <p className="text-lg font-black" style={{ color: colors.textPrimary }}>{ach ? fmt(ach.catalog.reduce((s, a) => s + a.holders, 0)) : '—'}</p>
                    </div>
                    <div className="rounded-xl p-3" style={{ background: soft }}>
                        <p className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Placas a enviar</p>
                        <p className="text-lg font-black" style={{ color: colors.textPrimary }}>{ach ? ach.pendingPlates.length : '—'}</p>
                    </div>
                    <div className="rounded-xl p-3" style={{ background: soft }}>
                        <p className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Orçamento disponível</p>
                        <p className="text-lg font-black" style={{ color: colors.textPrimary }}>{rw ? (rw.budget_available_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'}</p>
                    </div>
                    <div className="rounded-xl p-3" style={{ background: soft }}>
                        <p className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Temporada</p>
                        <p className="text-lg font-black" style={{ color: colors.textPrimary }}>{season?.current ? `nº ${season.current.number}` : '—'}</p>
                    </div>
                </div>
            </div>

            <div className="rounded-2xl p-4" style={cardStyle}>
                <h2 className="text-lg font-black" style={{ color: colors.textPrimary }}>Conquistas</h2>
                <p className="text-xs mt-1" style={{ color: colors.textSecondary }}>
                    Trilhas de XP e regras contra contas falsas. O XP só conta atividade real e sai quando ela é cancelada ou estornada.
                </p>
            </div>

            <div className="rounded-2xl p-4 flex flex-col gap-2" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Trilhas</p>
                {data.tracks.map((t) => {
                    const Icon = ICONS[t.icon] || Star
                    return (
                        <div key={t.code} className="flex items-center gap-3 rounded-xl p-3" style={{ background: soft, opacity: t.isActive ? 1 : 0.55 }}>
                            <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 text-white" style={{ background: t.color }} data-keep-color><Icon size={16} /></span>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>{t.name}{t.isActive ? '' : ' · desligada'}</p>
                                <p className="text-[11px]" style={{ color: colors.textSecondary }}>{fmt(t.people)} {t.people === 1 ? 'pessoa' : 'pessoas'} · {fmt(t.xp)} XP</p>
                            </div>
                            <button disabled={busy} onClick={() => run({ action: 'track', code: t.code, isActive: !t.isActive }, t.isActive ? 'Trilha desligada.' : 'Trilha ligada.')}
                                className="text-xs font-black px-3 py-1.5 rounded-full disabled:opacity-40" style={{ background: colors.surface, color: t.isActive ? '#ef4444' : '#16a34a' }}>
                                {t.isActive ? 'Desligar' : 'Ligar'}
                            </button>
                        </div>
                    )
                })}
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>Trilha desligada não recebe XP novo; o XP que já existe fica guardado.</p>
            </div>

            <div className="rounded-2xl p-4 flex flex-col gap-3" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Patentes por trilha</p>
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                    XP mínimo de cada patente. Cada uma precisa ser maior que a anterior e menor que a próxima. A trilha Recrutador não usa XP: a patente dela é a graduação.
                </p>
                {data.tracks.filter((t) => data.ranks.some((r) => r.track === t.code)).map((t) => (
                    <div key={t.code} className="flex flex-col gap-1.5">
                        <p className="text-[12px] font-black" style={{ color: t.color }} data-keep-color>{t.name}</p>
                        {data.ranks.filter((r) => r.track === t.code).map((r) => {
                            const key = `${r.track}:${r.code}`
                            const value = drafts[key] ?? String(r.minXp)
                            const changed = drafts[key] !== undefined && Number(drafts[key]) !== r.minXp
                            return (
                                <div key={key} className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: soft }}>
                                    <span className="text-sm font-black flex-1" style={{ color: colors.textPrimary }}>{r.name}</span>
                                    <input type="number" min={0} inputMode="numeric" value={value}
                                        onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                                        className="w-28 rounded-xl px-3 py-1.5 text-sm text-right" style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
                                    <span className="text-[11px]" style={{ color: colors.textSecondary }}>XP</span>
                                    {changed && (
                                        <button disabled={busy} onClick={() => run({ action: 'rank', track: r.track, code: r.code, minXp: Number(drafts[key]) }, `${r.name} em ${t.name}: XP atualizado.`).then(() => setDrafts((d) => { const n = { ...d }; delete n[key]; return n }))}
                                            className="text-xs font-black px-3 py-1.5 rounded-full text-white disabled:opacity-40" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>Salvar</button>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                ))}
            </div>

            <div className="rounded-2xl p-4 flex flex-col gap-3" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Medalhas, títulos e placas</p>
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                    As regras concedem sozinhas (XP de trilha ou atividades). Conquistas são permanentes: estorno de pontos não tira. O Embaixador é concedido por você. Placas físicas: você entrega e marca como enviada.
                </p>
                {ach ? (
                    <>
                        {ach.catalog.map((a) => (
                            <div key={a.code} className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: soft, opacity: a.isActive ? 1 : 0.55 }}>
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-black truncate" style={{ color: colors.textPrimary }}>{a.name} <span className="text-[10px] font-bold opacity-70">· {a.kind}{a.physical ? ' · física' : ''}</span></p>
                                    <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                                        {a.rule_type === 'manual' ? 'concessão manual' : a.rule_type === 'track_xp' ? `${a.rule_value?.toLocaleString('pt-BR')} XP em ${a.rule_track}` : `${a.rule_value}× ${a.rule_action}`}
                                        {' · '}{a.holders} {a.holders === 1 ? 'pessoa' : 'pessoas'}{a.physical && a.pendingShip > 0 ? ` · ${a.pendingShip} a enviar` : ''}
                                    </p>
                                </div>
                                <button disabled={busy} onClick={() => run({ action: 'achievement_active', code: a.code, active: !a.isActive }, a.isActive ? 'Conquista desligada.' : 'Conquista ligada.')}
                                    className="text-xs font-black px-3 py-1.5 rounded-full disabled:opacity-40" style={{ background: colors.surface, color: a.isActive ? '#ef4444' : '#16a34a' }}>
                                    {a.isActive ? 'Desligar' : 'Ligar'}
                                </button>
                            </div>
                        ))}

                        <div className="rounded-xl p-3 flex flex-col gap-2" style={{ background: soft }}>
                            <p className="text-xs font-black" style={{ color: colors.textPrimary }}>Conceder ou tirar</p>
                            <div className="grid grid-cols-2 gap-2">
                                <input value={grantSlug} onChange={(e) => setGrantSlug(e.target.value)} placeholder="@ da pessoa" className="rounded-xl px-3 py-2 text-sm" style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
                                <select value={grantCode} onChange={(e) => setGrantCode(e.target.value)} className="rounded-xl px-3 py-2 text-sm" style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                                    <option value="">Escolha a conquista</option>
                                    {ach.catalog.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
                                </select>
                            </div>
                            <label className="flex items-center gap-2 text-[11px]" style={{ color: colors.textSecondary }}>
                                <input type="checkbox" checked={grantRevoke} onChange={(e) => setGrantRevoke(e.target.checked)} /> Tirar em vez de conceder
                            </label>
                            <button disabled={busy || !grantSlug.trim() || !grantCode} onClick={() => run({ action: grantRevoke ? 'revoke' : 'grant', code: grantCode, profileSlug: grantSlug }, grantRevoke ? 'Conquista tirada.' : 'Conquista concedida.').then(() => setGrantSlug(''))}
                                className="rounded-full py-2 text-sm font-black text-white disabled:opacity-40" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>{grantRevoke ? 'Tirar' : 'Conceder'}</button>
                        </div>

                        {ach.catalog.filter((a) => a.physical).length > 0 && (
                            <div className="flex flex-col gap-1.5">
                                <p className="text-xs font-black" style={{ color: colors.textPrimary }}>Placas a enviar</p>
                                {ach.pendingPlates.length === 0 && (
                                    <p className="text-[11px]" style={{ color: colors.textSecondary }}>Nenhuma placa pendente de envio.</p>
                                )}
                                {ach.pendingPlates.map((r) => (
                                    <div key={`${r.code}:${r.profile}`} className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: soft }}>
                                        <span className="flex-1 text-xs" style={{ color: colors.textPrimary }}>@{r.profile} · {ach.catalog.find((a) => a.code === r.code)?.name}</span>
                                        <button disabled={busy} onClick={() => run({ action: 'ship', code: r.code, profileSlug: r.profile }, 'Marcada como enviada.')}
                                            className="text-xs font-black px-3 py-1.5 rounded-full text-white disabled:opacity-40" style={{ background: '#16a34a' }}>Marcar enviada</button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                ) : (
                    <p className="text-[11px]" style={{ color: colors.textSecondary }}>{panelError || 'Carregando as conquistas…'} <button onClick={() => load()} className="font-black underline">Tentar de novo</button></p>
                )}
            </div>

            <div className="rounded-2xl p-4 flex flex-col gap-3" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Temporadas e rankings</p>
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                    O ranking de cada trilha zera a cada temporada. O XP, as patentes, a graduação e as conquistas são permanentes e não mudam.
                </p>
                {season ? (
                    <>
                        {season.current ? (
                            <div className="rounded-xl p-3" style={{ background: soft }}>
                                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Temporada {season.current.number}</p>
                                <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                                    Começou em {new Date(season.current.starts_at).toLocaleDateString('pt-BR')} · termina em {new Date(season.current.ends_at).toLocaleDateString('pt-BR')}
                                </p>
                                <div className="flex flex-wrap gap-2 mt-2">
                                    {season.live.map((l) => <span key={l.track} className="text-[11px] font-bold px-2 py-1 rounded-full" style={{ background: colors.surface, color: colors.textPrimary }}>{l.name}: {l.players}</span>)}
                                </div>
                            </div>
                        ) : <p className="text-[11px]" style={{ color: colors.textSecondary }}>Não há temporada ativa.</p>}
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-bold" style={{ color: colors.textPrimary }}>Duração (dias)</span>
                            <input type="number" min={7} max={120} value={lengthDraft === '' ? season.length_days : lengthDraft} onChange={(e) => setLengthDraft(e.target.value)}
                                className="w-20 rounded-xl px-3 py-1.5 text-sm" style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
                            <button disabled={busy || lengthDraft === '' || Number(lengthDraft) === season.length_days}
                                onClick={() => run({ action: 'season_length', days: Number(lengthDraft) }, 'Duração salva. Vale a partir da próxima temporada.').then(() => setLengthDraft(''))}
                                className="text-xs font-black px-3 py-1.5 rounded-full text-white disabled:opacity-40" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>Salvar</button>
                        </div>
                        <button disabled={busy || !season.current} onClick={() => { if (window.confirm('Fechar a temporada agora? O ranking atual é guardado e uma nova começa. O XP continua o mesmo.')) run({ action: 'season_restart' }, 'Temporada fechada. Nova temporada começou.') }}
                            className="rounded-full py-2 text-sm font-black disabled:opacity-40" style={{ background: soft, color: '#ef4444' }}>Fechar a temporada agora</button>
                        {season.history.length > 0 && (
                            <div className="flex flex-col gap-1.5">
                                <p className="text-xs font-black" style={{ color: colors.textPrimary }}>Últimas temporadas (top 3 por trilha)</p>
                                {season.history.map((h) => (
                                    <div key={h.number} className="rounded-xl p-2 text-[11px]" style={{ background: soft, color: colors.textPrimary }}>
                                        <b>Temporada {h.number}</b>
                                        {h.top.length === 0 ? <span style={{ color: colors.textSecondary }}> · sem pontos</span> : h.top.map((t) => <span key={`${t.track}${t.rank}`}> · {t.track} #{t.rank} @{t.slug}</span>)}
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                ) : <p className="text-[11px]" style={{ color: colors.textSecondary }}>{panelError || 'Carregando as temporadas…'} <button onClick={() => load()} className="font-black underline">Tentar de novo</button></p>}
            </div>

            <div className="rounded-2xl p-4 flex flex-col gap-3" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Recompensas e orçamento</p>
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                    O orçamento é seu: cada resgate com custo debita dele. Crédito promocional não é dinheiro e não sai. Recompensa física: você entrega e marca como entregue (ou cancela, e o custo volta).
                </p>
                {rw ? (
                    <>
                        <div className="rounded-xl p-3 flex items-center justify-between" style={{ background: soft }}>
                            <span className="text-sm font-black" style={{ color: colors.textPrimary }}>Disponível agora</span>
                            <span className="text-sm font-black" style={{ color: rw.budget_available_cents < 0 ? '#ef4444' : '#16a34a' }}>{(rw.budget_available_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                        </div>
                        <div className="rounded-xl p-3 flex flex-col gap-2" style={{ background: soft }}>
                            <p className="text-xs font-black" style={{ color: colors.textPrimary }}>Pôr orçamento</p>
                            <div className="grid grid-cols-2 gap-2">
                                <input value={budgetPeriod} onChange={(e) => setBudgetPeriod(e.target.value)} placeholder="AAAA-MM" className="rounded-xl px-3 py-2 text-sm" style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
                                <input value={budgetAmount} onChange={(e) => setBudgetAmount(e.target.value.replace(/[^0-9,]/g, ''))} placeholder="Valor (R$)" inputMode="decimal" className="rounded-xl px-3 py-2 text-sm" style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
                            </div>
                            <input value={budgetNote} onChange={(e) => setBudgetNote(e.target.value)} placeholder="Observação (opcional)" className="rounded-xl px-3 py-2 text-sm" style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
                            <button disabled={busy || !budgetAmount} onClick={() => run({ action: 'budget_add', period: budgetPeriod, amountCents: Math.round(Number(budgetAmount.replace(',', '.')) * 100), note: budgetNote }, 'Orçamento lançado.').then(() => { setBudgetAmount(''); setBudgetNote('') })}
                                className="rounded-full py-2 text-sm font-black text-white disabled:opacity-40" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>Lançar orçamento</button>
                        </div>
                        {rw.rewards.map((r) => (
                            <div key={r.code} className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: soft, opacity: r.is_active ? 1 : 0.55 }}>
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-black truncate" style={{ color: colors.textPrimary }}>{r.name} <span className="text-[10px] font-bold opacity-70">· {r.kind}</span></p>
                                    <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                                        custo {(r.cost_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} · {r.stock === null ? 'sem estoque' : `estoque ${r.stock_used}/${r.stock}`}
                                    </p>
                                </div>
                                <button disabled={busy} onClick={() => run({ action: 'reward_update', code: r.code, isActive: !r.is_active }, r.is_active ? 'Recompensa pausada.' : 'Recompensa ligada.')}
                                    className="text-xs font-black px-3 py-1.5 rounded-full disabled:opacity-40" style={{ background: colors.surface, color: r.is_active ? '#ef4444' : '#16a34a' }}>
                                    {r.is_active ? 'Pausar' : 'Ligar'}
                                </button>
                            </div>
                        ))}
                        <p className="text-xs font-black" style={{ color: colors.textPrimary }}>Pedidos físicos a entregar</p>
                        {rw.redemptions.filter((x) => x.status === 'requested').length === 0 && <p className="text-[11px]" style={{ color: colors.textSecondary }}>Nenhum pedido pendente.</p>}
                        {rw.redemptions.filter((x) => x.status === 'requested').map((x) => (
                            <div key={x.id} className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: soft }}>
                                <span className="flex-1 text-xs" style={{ color: colors.textPrimary }}>@{x.profile} · {rw.rewards.find((r) => r.code === x.reward_code)?.name || x.reward_code}</span>
                                <button disabled={busy} onClick={() => run({ action: 'redemption', id: x.id, status: 'delivered' }, 'Marcado como entregue.')} className="text-xs font-black px-3 py-1.5 rounded-full text-white disabled:opacity-40" style={{ background: '#16a34a' }}>Entregue</button>
                                <button disabled={busy} onClick={() => run({ action: 'redemption', id: x.id, status: 'cancelled' }, 'Cancelado; o custo voltou ao orçamento.')} className="text-xs font-black px-3 py-1.5 rounded-full disabled:opacity-40" style={{ background: colors.surface, color: '#ef4444' }}>Cancelar</button>
                            </div>
                        ))}
                    </>
                ) : <p className="text-[11px]" style={{ color: colors.textSecondary }}>{panelError || 'Carregando as recompensas…'} <button onClick={() => load()} className="font-black underline">Tentar de novo</button></p>}
            </div>

            <div className="rounded-2xl p-4 flex flex-col gap-3" style={cardStyle}>
                <div className="flex items-center gap-2">
                    <Smartphone size={16} style={{ color: '#f97316' }} />
                    <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Uma conta por aparelho</p>
                    <span className="ml-auto text-[11px] font-black px-2 py-0.5 rounded-full text-white" style={{ background: d.enabled ? '#16a34a' : '#9ca3af' }} data-keep-color>{d.enabled ? 'Ligada' : 'Desligada'}</span>
                </div>
                <p className="text-[11px] leading-snug" style={{ color: colors.textSecondary }}>
                    Cada aparelho cria até {d.maxAccounts} {d.maxAccounts === 1 ? 'conta' : 'contas'}. Aparelhos seus e de Administradores não têm limite.
                    {' '}{fmt(d.devices)} {d.devices === 1 ? 'aparelho registrado' : 'aparelhos registrados'} · {fmt(d.sharedDevices)} com mais de uma conta (convites entre elas não pontuam).
                </p>
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold" style={{ color: colors.textPrimary }}>Contas por aparelho</span>
                    <select disabled={busy} value={d.maxAccounts} onChange={(e) => run({ action: 'device', maxAccounts: Number(e.target.value) }, 'Limite atualizado.')}
                        className="rounded-xl px-3 py-1.5 text-sm" style={{ background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                </div>
                {d.enabled ? (
                    confirmOff ? (
                        <div className="flex gap-2">
                            <button disabled={busy} onClick={() => run({ action: 'device', enabled: false }, 'Regra desligada.')} className="flex-1 rounded-full py-2 text-sm font-black text-white" style={{ background: '#ef4444' }}>Desligar mesmo</button>
                            <button disabled={busy} onClick={() => setConfirmOff(false)} className="flex-1 rounded-full py-2 text-sm font-black" style={{ background: soft, color: colors.textPrimary }}>Cancelar</button>
                        </div>
                    ) : (
                        <button disabled={busy} onClick={() => setConfirmOff(true)} className="rounded-full py-2 text-sm font-black" style={{ background: soft, color: '#ef4444' }}>
                            Desligar a regra (abre espaço para contas falsas)
                        </button>
                    )
                ) : (
                    <button disabled={busy} onClick={() => run({ action: 'device', enabled: true }, 'Regra ligada.')} className="rounded-full py-2 text-sm font-black text-white" style={{ background: '#16a34a' }}>Ligar a regra</button>
                )}
            </div>
            <div className="rounded-2xl p-4 flex flex-col gap-2" style={cardStyle}>
                <p className="text-sm font-black" style={{ color: colors.textPrimary }}>Auditoria</p>
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>Últimas mudanças de Conquistas e Graduação (quem mudou fica registrado no banco).</p>
                {audit === null ? <p className="text-[11px]" style={{ color: colors.textSecondary }}>{panelError || 'Carregando a auditoria…'}</p> : audit.length === 0 ? <p className="text-[11px]" style={{ color: colors.textSecondary }}>Nenhuma mudança registrada ainda.</p> : (
                    <div className="flex flex-col gap-1 max-h-72 overflow-y-auto">
                        {audit.map((a, i) => (
                            <div key={`${a.changed_at}:${i}`} className="rounded-lg px-2.5 py-1.5 text-[11px]" style={{ background: soft, color: colors.textPrimary }}>
                                <b>{new Date(a.changed_at).toLocaleString('pt-BR')}</b> · {a.scope} · {a.setting}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
