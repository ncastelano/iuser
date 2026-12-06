// src/components/AdminDashboard/PlatformTariffsSection.tsx
//
// Admin → Tarifas: a Tarifa da plataforma em um lugar só. É o que todo motorista
// sem tarifa própria usa ("Tarifa iUser") e o valor de referência mostrado em
// toda corrida. Por tipo de veículo: valor base, quilometragem, tempo e extras.
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Car, Bike, Motorbike, Route, Save } from 'lucide-react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { callAdminApi } from '@/lib/callAdminApi'
import RideWaitSettingsCard from './RideWaitSettingsCard'
import { Spinner } from '@/components/Spinner'
import type { ThemeColors } from '@/app/contexts/theme'
import { PLATFORM_TARIFF_COLUMNS, loadPlatformTariffs, type PlatformTariffRow } from '@/lib/platformTariffs'
import { computeHourlyEarnings, explainSuggestedPrice, type DriverPricing } from '@/lib/driverPricing'
import type { VehicleKind } from '@/lib/rideVehicle'
import { capProblem, getMinRideFare, loadMinRideFare, forgetDefaultMinHourly, forgetRideMinimum, loadDefaultMinHourly, loadRideMinimum, loadRideMinimumCap, minPerMinuteProblem } from '@/modules/negotiation'

const VEHICLES: { kind: VehicleKind; label: string; icon: typeof Car }[] = [
    { kind: 'carro', label: 'Carro', icon: Car },
    { kind: 'moto', label: 'Moto', icon: Motorbike },
    { kind: 'bicicleta', label: 'Bicicleta', icon: Bike },
]

type Form = Record<Exclude<keyof PlatformTariffRow, 'vehicle_kind'>, string>

const MAIN_FIELDS: { key: keyof Form; label: string; hint: string }[] = [
    { key: 'base_fee', label: 'Valor base (R$)', hint: 'cobrado até a distância base' },
    { key: 'base_distance_km', label: 'Distância base (km)', hint: 'km incluídos no valor base' },
    { key: 'price_per_km', label: 'Quilometragem: extra por km (R$)', hint: 'por km acima da distância base' },
]
const TYPE_FIELDS: { key: keyof Form; label: string }[] = [
    { key: 'extra_fee_pessoa', label: 'Pessoa' },
    { key: 'extra_fee_animal', label: 'Animal' },
    { key: 'extra_fee_objeto', label: 'Objeto' },
]
const CONDITION_FIELDS: { key: keyof Form; label: string }[] = [
    { key: 'fee_condominio', label: 'Condomínio' },
    { key: 'fee_compras', label: 'Compras no mercado' },
    { key: 'fee_necessidade_especial', label: 'Pessoa com deficiência' },
    { key: 'fee_pet_sem_caixa', label: 'Pet sem caixa' },
    { key: 'fee_entrega_interna', label: 'Entrega em área interna' },
    { key: 'fee_ar_condicionado', label: 'Ar condicionado' },
]

const toForm = (row: PlatformTariffRow): Form => {
    const { vehicle_kind: _k, ...rest } = row
    return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, String(v)])) as Form
}
const num = (v: string) => Number(String(v).replace(',', '.')) || 0
const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`

export default function PlatformTariffsSection({ cardStyle, colors }: { cardStyle: React.CSSProperties; colors: ThemeColors }) {
    const [loading, setLoading] = useState(true)
    const [vehicle, setVehicle] = useState<VehicleKind>('carro')
    const [forms, setForms] = useState<Partial<Record<VehicleKind, Form>>>({})
    const [saving, setSaving] = useState(false)
    const [missingTable, setMissingTable] = useState(false)
    // Valor mínimo por minuto de trabalho (ir buscar + corrida): o piso de TODA corrida de passageiro
    const [minPerMinute, setMinPerMinute] = useState('')
    const [savedMin, setSavedMin] = useState<number | null>(null)
    const [savingMin, setSavingMin] = useState(false)
    // Teto do mínimo (padrão R$ 1,00 por minuto): só o admin geral eleva
    const [cap, setCap] = useState<number | null>(null)
    const [capInput, setCapInput] = useState('')
    const [savingCap, setSavingCap] = useState(false)
    // Valor mínimo de UMA corrida (R$ 8,00): nenhuma corrida de passageiro fecha por menos
    const [minFare, setMinFare] = useState('')
    const [savedMinFare, setSavedMinFare] = useState<number | null>(null)
    const [savingMinFare, setSavingMinFare] = useState(false)
    useEffect(() => { void loadMinRideFare(true).then((v) => { setSavedMinFare(v); setMinFare(String(v).replace('.', ',')) }) }, [])
    const saveMinFare = async () => {
        const v = num(minFare)
        if (!(v >= 0 && v <= 200)) { toast.error('Use um valor entre R$ 0 e R$ 200'); return }
        setSavingMinFare(true)
        try {
            await callAdminApi('/api/admin/ride-minimum', { fare: v })
            await loadMinRideFare(true)
            setSavedMinFare(getMinRideFare())
            toast.success(`Valor mínimo da corrida: ${brl(v)}`)
        } catch (err: any) {
            toast.error(err.message || 'Erro ao salvar o valor mínimo da corrida')
        } finally { setSavingMinFare(false) }
    }
    // Ganho mínimo por HORA padrão do iUser: vale para o motorista que não definiu o dele (ele pode mudar em Tarifa → Meu ganho mínimo por hora)
    const [defHourly, setDefHourly] = useState('')
    const [savedDefHourly, setSavedDefHourly] = useState<number | null>(null)
    const [savingDefHourly, setSavingDefHourly] = useState(false)
    useEffect(() => { void loadDefaultMinHourly().then((v) => { setSavedDefHourly(v); setDefHourly(String(v).replace('.', ',')) }) }, [])
    const saveDefHourly = async () => {
        const v = num(defHourly)
        if (!(v >= 1 && v <= 1000)) { toast.error('Use um valor entre R$ 1 e R$ 1.000 por hora'); return }
        setSavingDefHourly(true)
        try {
            await callAdminApi('/api/admin/ride-minimum', { hourly: v })
            forgetDefaultMinHourly()
            setSavedDefHourly(v)
            toast.success(`Ganho mínimo padrão: R$ ${v.toLocaleString('pt-BR')} por hora`)
        } catch (err: any) {
            toast.error(err.message || 'Erro ao salvar o ganho mínimo padrão')
        } finally { setSavingDefHourly(false) }
    }
    useEffect(() => {
        // editado em R$ POR HORA (o banco guarda por minuto, com 4 casas)
        void loadRideMinimum().then((v) => { setSavedMin(v); setMinPerMinute(String(Math.round(v * 60 * 100) / 100).replace('.', ',')) })
        void loadRideMinimumCap().then((v) => { setCap(v); setCapInput(String(v).replace('.', ',')) })
    }, [])
    const saveMin = async () => {
        const v = Math.round((num(minPerMinute) / 60) * 10000) / 10000   // R$ por hora → por minuto
        const problem = minPerMinuteProblem(v, cap ?? undefined)
        if (problem) { toast.error(problem); return }
        setSavingMin(true)
        try {
            await callAdminApi('/api/admin/ride-minimum', { value: v })
            forgetRideMinimum()
            setSavedMin(v)
            toast.success(v > 0 ? `Mínimo da plataforma: R$ ${num(minPerMinute).toLocaleString('pt-BR')} por hora (${brl(v)} por minuto)` : 'Mínimo desligado')
        } catch (err: any) {
            toast.error(err.message || 'Erro ao salvar o mínimo')
        } finally { setSavingMin(false) }
    }
    const saveCap = async () => {
        const v = num(capInput)
        const problem = capProblem(v, savedMin ?? 0)
        if (problem) { toast.error(problem); return }
        if (v > 1 && !window.confirm(`Liberar o mínimo por minuto até ${brl(v)}? Corridas mais caras para os passageiros, mais ganho para os motoristas.`)) return
        setSavingCap(true)
        try {
            await callAdminApi('/api/admin/ride-minimum', { cap: v })
            setCap(v)
            toast.success(`Teto do mínimo por minuto: ${brl(v)}`)
        } catch (err: any) {
            toast.error(err.message || 'Erro ao salvar o teto')
        } finally { setSavingCap(false) }
    }

    const load = useCallback(async () => {
        setLoading(true)
        const { data, error } = await supabase.from('platform_tariffs').select(PLATFORM_TARIFF_COLUMNS)
        if (error || !data) {
            setMissingTable(true)
        } else {
            setMissingTable(false)
            const next: Partial<Record<VehicleKind, Form>> = {}
            for (const row of data as PlatformTariffRow[]) next[row.vehicle_kind] = toForm(row)
            setForms(next)
        }
        setLoading(false)
    }, [])

    useEffect(() => { load() }, [load])

    const form = forms[vehicle]
    const setField = (key: keyof Form, value: string) => setForms((prev) => ({ ...prev, [vehicle]: { ...(prev[vehicle] as Form), [key]: value } }))

    const save = async () => {
        if (!form) return
        setSaving(true)
        try {
            await callAdminApi('/api/admin/platform-tariffs/update', {
                vehicleKind: vehicle,
                ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, num(v)])),
            })
            await loadPlatformTariffs(supabase, true)
            toast.success(`Tarifa de ${VEHICLES.find((v) => v.kind === vehicle)?.label.toLowerCase()} atualizada!`)
        } catch (err: any) {
            toast.error(err.message || 'Erro ao salvar a tarifa')
        } finally {
            setSaving(false)
        }
    }

    const inputStyle: React.CSSProperties = {
        background: colors.background,
        border: `1px solid ${colors.border}`,
        color: colors.textPrimary,
        borderRadius: 12,
        padding: '8px 12px',
        fontSize: 13,
        width: '100%',
    }

    if (loading) return <div style={cardStyle} className="flex justify-center py-8"><Spinner size={24} color={colors.accent} /></div>

    if (missingTable || !form) {
        return (
            <div style={cardStyle}>
                <p className="text-sm font-bold" style={{ color: colors.textPrimary }}>Tarifas ainda não disponíveis</p>
                <p className="text-xs mt-1" style={{ color: colors.textSecondary }}>
                    A tabela platform_tariffs não foi encontrada. Rode a migration 20261020000000_platform_tariffs.sql (supabase db push) e recarregue.
                </p>
            </div>
        )
    }

    // Exemplo ao vivo com os valores digitados: 10 km e 20 min
    const live: DriverPricing = {
        baseDistanceKm: num(form.base_distance_km),
        baseFee: num(form.base_fee),
        pricePerKmAfterBase: num(form.price_per_km),
        extraFees: { pessoa: 0, animal: 0, objeto: 0 },
        conditionExtraFees: { condominio: 0, compras: 0, necessidade_especial: 0, pet_sem_caixa: 0, entrega_interna: 0, ar_condicionado: 0 },
    }
    const example = explainSuggestedPrice(10, live)
    // Ganho por hora do exemplo: só uma corrida de 10 km (sem deslocamento até o passageiro), a 40 km/h, com folga entre corridas (rideCycle.ts).
    const hourly = computeHourlyEarnings(example.total, 10, 0)

    const field = (key: keyof Form, label: string, hint?: string) => (
        <div key={key} className="flex flex-col gap-0.5">
            <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>{label}</span>
            <input type="text" inputMode="decimal" value={form[key]} onChange={(e) => setField(key, e.target.value)} style={inputStyle} />
            {hint && <span className="text-[9px]" style={{ color: colors.textSecondary }}>{hint}</span>}
        </div>
    )

    return (
        <div className="space-y-4">
            <div style={cardStyle} className="space-y-1">
                <p className="text-xs font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Tarifa da plataforma</p>
                <p className="text-xs" style={{ color: colors.textSecondary }}>
                    Tudo da Tarifa iUser em um lugar só. O preço de uma corrida é: <strong style={{ color: colors.textPrimary }}>valor base + quilometragem acima da distância base + extras</strong>. A mudança vale na hora para todos os motoristas que usam a tarifa da plataforma.
                </p>
            </div>

            <div style={cardStyle} className="space-y-2">
                <p className="text-xs font-black" style={{ color: colors.textPrimary }}>Valor mínimo por hora de trabalho</p>
                <p className="text-[11px]" style={{ color: colors.textSecondary }}>
                    Nenhuma corrida de passageiro fecha por menos que <strong style={{ color: colors.textPrimary }}>o tempo de trabalho × este valor por hora</strong> (tempo de ir buscar + a corrida). Vale para a Tarifa iUser, para a tarifa de cada motorista e para qualquer proposta; entrega de loja (frete fixo) fica de fora. Coloque 0 para desligar. Padrão R$ 40 por hora; o valor não passa do teto abaixo (R$ 1,00 por minuto = R$ 60 por hora, a não ser que você libere mais).
                </p>
                <div className="flex items-end gap-2">
                    <div className="flex-1 flex flex-col gap-0.5">
                        <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>R$ por hora</span>
                        <input type="text" inputMode="decimal" value={minPerMinute} onChange={(e) => setMinPerMinute(e.target.value.replace(/[^\d.,]/g, '').slice(0, 6))} style={inputStyle} />
                    </div>
                    <button onClick={saveMin} disabled={savingMin || savedMin === null || Math.abs(num(minPerMinute) / 60 - savedMin) < 0.00005} className="px-4 py-2.5 rounded-xl text-xs font-black text-white disabled:opacity-50 flex items-center gap-1.5" style={{ background: colors.accent }}>
                        {savingMin ? <Spinner size={14} /> : <Save size={14} />} Salvar
                    </button>
                </div>
                {num(minPerMinute) > 0 && (
                    <p className="text-[11px] font-bold" style={{ color: '#16a34a' }}>
                        = {brl(num(minPerMinute) / 60)} por minuto · uma corrida de 38 min (buscar + corrida) não sai por menos de {brl(Math.ceil((38 * num(minPerMinute) / 60) * 100) / 100)}
                    </p>
                )}
                <div className="flex items-end gap-2 pt-2" style={{ borderTop: `1px solid ${colors.border}` }}>
                    <div className="flex-1 flex flex-col gap-0.5">
                        <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Teto do mínimo (R$ por minuto) — só o admin eleva</span>
                        <input type="text" inputMode="decimal" value={capInput} onChange={(e) => setCapInput(e.target.value.replace(/[^\d.,]/g, '').slice(0, 6))} style={inputStyle} />
                    </div>
                    <button onClick={saveCap} disabled={savingCap || cap === null || num(capInput) === cap} className="px-4 py-2.5 rounded-xl text-xs font-black disabled:opacity-50 flex items-center gap-1.5" style={{ background: 'transparent', color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                        {savingCap ? <Spinner size={14} /> : <Save size={14} />} Salvar teto
                    </button>
                </div>
                <div className="flex items-end gap-2 pt-2" style={{ borderTop: `1px solid ${colors.border}` }}>
                    <div className="flex-1 flex flex-col gap-0.5">
                        <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Valor mínimo de UMA corrida (R$) — nenhuma corrida de passageiro fecha por menos que isto (vale o maior entre isto e os minutos × mínimo por minuto)</span>
                        <input type="text" inputMode="decimal" value={minFare} onChange={(e) => setMinFare(e.target.value.replace(/[^\d.,]/g, '').slice(0, 6))} style={inputStyle} />
                    </div>
                    <button onClick={saveMinFare} disabled={savingMinFare || savedMinFare === null || num(minFare) === savedMinFare} className="px-4 py-2.5 rounded-xl text-xs font-black disabled:opacity-50 flex items-center gap-1.5" style={{ background: 'transparent', color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                        {savingMinFare ? <Spinner size={14} /> : <Save size={14} />} Salvar mínimo
                    </button>
                </div>
                <div className="flex items-end gap-2 pt-2" style={{ borderTop: `1px solid ${colors.border}` }}>
                    <div className="flex-1 flex flex-col gap-0.5">
                        <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>Ganho mínimo por HORA padrão do iUser (R$) — vale para quem não definiu o dele; cada motorista pode mudar</span>
                        <input type="text" inputMode="decimal" value={defHourly} onChange={(e) => setDefHourly(e.target.value.replace(/[^\d.,]/g, '').slice(0, 7))} style={inputStyle} />
                    </div>
                    <button onClick={saveDefHourly} disabled={savingDefHourly || savedDefHourly === null || num(defHourly) === savedDefHourly} className="px-4 py-2.5 rounded-xl text-xs font-black disabled:opacity-50 flex items-center gap-1.5" style={{ background: 'transparent', color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                        {savingDefHourly ? <Spinner size={14} /> : <Save size={14} />} Salvar padrão
                    </button>
                </div>
            </div>

            <RideWaitSettingsCard cardStyle={cardStyle} colors={colors} inputStyle={inputStyle} />

            <div className="flex gap-2">
                {VEHICLES.map(({ kind, label, icon: Icon }) => (
                    <button
                        key={kind}
                        onClick={() => setVehicle(kind)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-full text-xs font-black"
                        style={vehicle === kind
                            ? { background: colors.accent, color: colors.accentText, border: `1px solid ${colors.accent}` }
                            : { background: 'transparent', color: colors.textPrimary, border: `1px solid ${colors.border}` }}
                    >
                        <Icon size={14} />
                        {label}
                    </button>
                ))}
            </div>

            <div style={cardStyle} className="space-y-3">
                <p className="text-xs font-black flex items-center gap-1.5" style={{ color: colors.textPrimary }}>
                    <Route size={13} /> Valor base e quilometragem
                </p>
                <div className="grid grid-cols-2 gap-3">
                    {MAIN_FIELDS.map((f) => field(f.key, f.label, f.hint))}
                </div>
                <div className="rounded-xl p-3 text-[11px] leading-snug" style={{ background: `${colors.accent}12`, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                    <strong>Exemplo (10 km):</strong> {brl(example.base)} base + {brl(example.kmPart)} de quilometragem ({example.extraKm.toFixed(1).replace('.', ',')} km acima da base × {brl(live.pricePerKmAfterBase)}) = <strong>{brl(example.total)}</strong>
                </div>
                {hourly && (
                    <div className="rounded-xl p-3 text-[11px] leading-snug" style={{ background: '#22c55e14', color: colors.textPrimary, border: '1px solid #22c55e40' }}>
                        <strong>Ganho por hora (exemplo):</strong> corrida de 10 km, sempre a 40 km/h = {hourly.totalMin} min cada. Com {hourly.gapMin} min de folga entre uma corrida e outra, {hourly.rides >= 1 ? `cabem ${hourly.rides} ${hourly.rides === 1 ? 'corrida' : 'corridas'} em 60 min` : 'não cabe nem uma corrida em 60 min'}: {hourly.rides >= 1 ? <>{hourly.rides} × {brl(example.total)} = </> : null}<strong>{brl(hourly.perHour)} por hora</strong>
                    </div>
                )}
            </div>

            <div style={cardStyle} className="space-y-3">
                <p className="text-xs font-black" style={{ color: colors.textPrimary }}>Extra por tipo de corrida</p>
                <div className="grid grid-cols-3 gap-3">
                    {TYPE_FIELDS.map((f) => field(f.key, f.label))}
                </div>
            </div>

            <div style={cardStyle} className="space-y-3">
                <p className="text-xs font-black" style={{ color: colors.textPrimary }}>Extra por condição da corrida</p>
                <div className="grid grid-cols-2 gap-3">
                    {CONDITION_FIELDS.map((f) => field(f.key, f.label))}
                </div>
            </div>

            <button
                onClick={save}
                disabled={saving}
                className="w-full py-3 rounded-full text-sm font-black flex items-center justify-center gap-2 disabled:opacity-60"
                style={{ background: colors.accent, color: colors.accentText }}
            >
                {saving ? <Spinner size={16} /> : <Save size={16} />}
                Salvar tarifa de {VEHICLES.find((v) => v.kind === vehicle)?.label.toLowerCase()}
            </button>
        </div>
    )
}
