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
interface Overview { tracks: TrackRow[]; ranks: RankRow[]; devices: { enabled: boolean; maxAccounts: number; devices: number; sharedDevices: number } }

const ICONS: Record<string, typeof Star> = { heart: Heart, store: Store, car: Car, briefcase: Briefcase, users: Users, star: Star }
const fmt = (n: number) => n.toLocaleString('pt-BR')

export default function ConquistasSection({ cardStyle, colors }: { cardStyle: React.CSSProperties; colors: ThemeColors }) {
    const [data, setData] = useState<Overview | null>(null)
    const [loading, setLoading] = useState(true)
    const [busy, setBusy] = useState(false)
    const [confirmOff, setConfirmOff] = useState(false)
    const [drafts, setDrafts] = useState<Record<string, string>>({})

    const load = useCallback(async () => {
        try { setData(await callAdminApi<Overview>('/api/admin/conquistas', { action: 'load' })) }
        catch (e) { toast.error(e instanceof Error ? e.message : 'Erro ao carregar') } finally { setLoading(false) }
    }, [])
    useEffect(() => {
        let alive = true
        callAdminApi<Overview>('/api/admin/conquistas', { action: 'load' })
            .then((d) => { if (alive) setData(d) }, (e) => { if (alive) toast.error(e instanceof Error ? e.message : 'Erro ao carregar') })
            .finally(() => { if (alive) setLoading(false) })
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
                                            className="text-xs font-black px-3 py-1.5 rounded-full text-white disabled:opacity-40" style={{ background: '#f97316' }}>Salvar</button>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                ))}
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
        </div>
    )
}
