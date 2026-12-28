'use client'
// Tarifas (Administrador, v4): a Tarifa iUser por tipo de veículo, pisos da corrida e as regras da espera.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { callAdminApi } from '@/lib/callAdminApi'
import { PLATFORM_TARIFF_COLUMNS, loadPlatformTariffs, type PlatformTariffRow } from '@/lib/platformTariffs'
import { computeHourlyEarnings, explainSuggestedPrice, type DriverPricing } from '@/lib/driverPricing'
import type { VehicleKind } from '@/lib/rideVehicle'
import { capProblem, getMinRideFare, loadMinRideFare, forgetDefaultMinHourly, forgetRideMinimum, loadDefaultMinHourly, loadRideMinimum, loadRideMinimumCap, minPerMinuteProblem } from '@/modules/negotiation'
import { centsToBrl, exampleWaitCents, loadWaitSettings, waitSettingsProblem, type WaitSettings } from '@/modules/ridewait'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'

type Form = Record<Exclude<keyof PlatformTariffRow, 'vehicle_kind'>, string>
const VEICULOS: { kind: VehicleKind; rotulo: string }[] = [{ kind: 'carro', rotulo: 'Carro' }, { kind: 'moto', rotulo: 'Moto' }, { kind: 'bicicleta', rotulo: 'Bicicleta' }]
const PRINCIPAIS: { key: keyof Form; rotulo: string; dica: string }[] = [
    { key: 'base_fee', rotulo: 'Valor base (R$)', dica: 'cobrado até a distância base' },
    { key: 'base_distance_km', rotulo: 'Distância base (km)', dica: 'km incluídos no valor base' },
    { key: 'price_per_km', rotulo: 'Extra por km (R$)', dica: 'por km acima da distância base' },
]
const TIPOS: { key: keyof Form; rotulo: string }[] = [{ key: 'extra_fee_pessoa', rotulo: 'Pessoa' }, { key: 'extra_fee_animal', rotulo: 'Animal' }, { key: 'extra_fee_objeto', rotulo: 'Objeto' }]
const CONDICOES: { key: keyof Form; rotulo: string }[] = [
    { key: 'fee_condominio', rotulo: 'Condomínio' }, { key: 'fee_compras', rotulo: 'Compras no mercado' }, { key: 'fee_necessidade_especial', rotulo: 'Pessoa com deficiência' },
    { key: 'fee_pet_sem_caixa', rotulo: 'Pet sem caixa' }, { key: 'fee_entrega_interna', rotulo: 'Entrega em área interna' }, { key: 'fee_ar_condicionado', rotulo: 'Ar condicionado' },
]
const paraForm = (row: PlatformTariffRow): Form => {
    const { vehicle_kind: _k, ...resto } = row
    return Object.fromEntries(Object.entries(resto).map(([k, v]) => [k, String(v)])) as Form
}
const num = (v: string) => Number(String(v).replace(',', '.')) || 0
const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
const limpa = (v: string, max: number) => v.replace(/[^\d.,]/g, '').slice(0, max)

export default function TarifasV4() {
    const cor = useCorAdmin()
    const [carregando, setCarregando] = useState(true)
    const [faltaTabela, setFaltaTabela] = useState(false)
    const [veiculo, setVeiculo] = useState<VehicleKind>('carro')
    const [formas, setFormas] = useState<Partial<Record<VehicleKind, Form>>>({})
    const [salvando, setSalvando] = useState(false)

    const [minHora, setMinHora] = useState(''); const [minHoraSalvo, setMinHoraSalvo] = useState<number | null>(null); const [salvandoMin, setSalvandoMin] = useState(false)
    const [teto, setTeto] = useState<number | null>(null); const [tetoInput, setTetoInput] = useState(''); const [salvandoTeto, setSalvandoTeto] = useState(false)
    const [minCorrida, setMinCorrida] = useState(''); const [minCorridaSalvo, setMinCorridaSalvo] = useState<number | null>(null); const [salvandoCorrida, setSalvandoCorrida] = useState(false)
    const [padraoHora, setPadraoHora] = useState(''); const [padraoHoraSalvo, setPadraoHoraSalvo] = useState<number | null>(null); const [salvandoPadrao, setSalvandoPadrao] = useState(false)

    const [espera, setEspera] = useState<WaitSettings | null>(null)
    const [eBase, setEBase] = useState(''); const [eTaxa, setETaxa] = useState(''); const [eCarencia, setECarencia] = useState(''); const [eMax, setEMax] = useState('')
    const [salvandoEspera, setSalvandoEspera] = useState(false)

    useEffect(() => {
        void loadMinRideFare(true).then((v) => { setMinCorridaSalvo(v); setMinCorrida(String(v).replace('.', ',')) })
        void loadDefaultMinHourly().then((v) => { setPadraoHoraSalvo(v); setPadraoHora(String(v).replace('.', ',')) })
        void loadRideMinimum().then((v) => { setMinHoraSalvo(v); setMinHora(String(Math.round(v * 60 * 100) / 100).replace('.', ',')) })
        void loadRideMinimumCap().then((v) => { setTeto(v); setTetoInput(String(v).replace('.', ',')) })
        void loadWaitSettings().then(preencherEspera)
    }, [])

    const preencherEspera = (s: WaitSettings) => {
        setEspera(s); setEBase(String(s.baseFee).replace('.', ',')); setETaxa(String(s.ratePerMinute).replace('.', ',')); setECarencia(String(s.graceMinutes)); setEMax(String(s.maxMinutes))
    }

    const carregarTarifas = useCallback(async () => {
        setCarregando(true)
        const { data, error } = await supabase.from('platform_tariffs').select(PLATFORM_TARIFF_COLUMNS)
        if (error || !data) setFaltaTabela(true)
        else {
            setFaltaTabela(false)
            const proximo: Partial<Record<VehicleKind, Form>> = {}
            for (const row of data as PlatformTariffRow[]) proximo[row.vehicle_kind] = paraForm(row)
            setFormas(proximo)
        }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregarTarifas() }, [carregarTarifas])

    const salvarMinHora = async () => {
        const v = Math.round((num(minHora) / 60) * 10000) / 10000
        const problema = minPerMinuteProblem(v, teto ?? undefined)
        if (problema) { toast.error(problema); return }
        setSalvandoMin(true)
        try {
            await callAdminApi('/api/admin/ride-minimum', { value: v })
            forgetRideMinimum(); setMinHoraSalvo(v)
            toast.success(v > 0 ? `Mínimo da plataforma: R$ ${num(minHora).toLocaleString('pt-BR')} por hora` : 'Mínimo desligado')
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar o mínimo') }
        setSalvandoMin(false)
    }
    const salvarTeto = async () => {
        const v = num(tetoInput)
        const problema = capProblem(v, minHoraSalvo ?? 0)
        if (problema) { toast.error(problema); return }
        if (v > 1 && !window.confirm(`Liberar o mínimo por minuto até ${brl(v)}? Corridas mais caras para os passageiros, mais ganho para os motoristas.`)) return
        setSalvandoTeto(true)
        try { await callAdminApi('/api/admin/ride-minimum', { cap: v }); setTeto(v); toast.success(`Teto do mínimo por minuto: ${brl(v)}`) }
        catch (e: any) { toast.error(e?.message || 'Erro ao salvar o teto') }
        setSalvandoTeto(false)
    }
    const salvarMinCorrida = async () => {
        const v = num(minCorrida)
        if (!(v >= 0 && v <= 200)) { toast.error('Use um valor entre R$ 0 e R$ 200'); return }
        setSalvandoCorrida(true)
        try { await callAdminApi('/api/admin/ride-minimum', { fare: v }); await loadMinRideFare(true); setMinCorridaSalvo(getMinRideFare()); toast.success(`Valor mínimo da corrida: ${brl(v)}`) }
        catch (e: any) { toast.error(e?.message || 'Erro ao salvar o valor mínimo da corrida') }
        setSalvandoCorrida(false)
    }
    const salvarPadrao = async () => {
        const v = num(padraoHora)
        if (!(v >= 1 && v <= 1000)) { toast.error('Use um valor entre R$ 1 e R$ 1.000 por hora'); return }
        setSalvandoPadrao(true)
        try { await callAdminApi('/api/admin/ride-minimum', { hourly: v }); forgetDefaultMinHourly(); setPadraoHoraSalvo(v); toast.success(`Ganho mínimo padrão: R$ ${v.toLocaleString('pt-BR')} por hora`) }
        catch (e: any) { toast.error(e?.message || 'Erro ao salvar o ganho mínimo padrão') }
        setSalvandoPadrao(false)
    }

    const rascunhoEspera: WaitSettings = { baseFee: num(eBase), ratePerMinute: num(eTaxa), graceMinutes: num(eCarencia), maxMinutes: num(eMax) }
    const problemaEspera = waitSettingsProblem(rascunhoEspera)
    const esperaIgual = espera != null && espera.baseFee === rascunhoEspera.baseFee && espera.ratePerMinute === rascunhoEspera.ratePerMinute && espera.graceMinutes === rascunhoEspera.graceMinutes && espera.maxMinutes === rascunhoEspera.maxMinutes
    const salvarEspera = async () => {
        if (problemaEspera) { toast.error(problemaEspera); return }
        setSalvandoEspera(true)
        try {
            await callAdminApi('/api/admin/ride-wait', { base: rascunhoEspera.baseFee, rate: rascunhoEspera.ratePerMinute, grace: rascunhoEspera.graceMinutes, max: rascunhoEspera.maxMinutes })
            preencherEspera(rascunhoEspera)
            toast.success('Regras da espera salvas. Valem para as próximas esperas aprovadas.')
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar as regras da espera') }
        setSalvandoEspera(false)
    }

    const forma = formas[veiculo]
    const campoForma = (key: keyof Form, valor: string) => setFormas((p) => ({ ...p, [veiculo]: { ...(p[veiculo] as Form), [key]: valor } }))
    const salvarTarifa = async () => {
        if (!forma) return
        setSalvando(true)
        try {
            await callAdminApi('/api/admin/platform-tariffs/update', { vehicleKind: veiculo, ...Object.fromEntries(Object.entries(forma).map(([k, v]) => [k, num(v)])) })
            await loadPlatformTariffs(supabase, true)
            toast.success(`Tarifa de ${VEICULOS.find((v) => v.kind === veiculo)?.rotulo.toLowerCase()} atualizada!`)
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar a tarifa') }
        setSalvando(false)
    }

    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />
    if (faltaTabela || !forma) {
        return (
            <Cartao>
                <Titulo sub="A tabela platform_tariffs não foi encontrada. Rode a migration e recarregue.">Tarifas ainda não disponíveis</Titulo>
            </Cartao>
        )
    }

    const exemplo = explainSuggestedPrice(10, {
        baseDistanceKm: num(forma.base_distance_km), baseFee: num(forma.base_fee), pricePerKmAfterBase: num(forma.price_per_km),
        extraFees: { pessoa: 0, animal: 0, objeto: 0 }, conditionExtraFees: { condominio: 0, compras: 0, necessidade_especial: 0, pet_sem_caixa: 0, entrega_interna: 0, ar_condicionado: 0 },
    } as DriverPricing)
    const hora = computeHourlyEarnings(exemplo.total, 10, 0)
    const campo = (key: keyof Form, rotulo: string, dica?: string) => (
        <Campo key={key} rotulo={rotulo}>
            <Entrada inputMode="decimal" value={forma[key]} onChange={(e) => campoForma(key, e.target.value)} />
            {dica && <span className="text-[10px]" style={{ color: cor.sub }}>{dica}</span>}
        </Campo>
    )

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="O preço de uma corrida é: valor base + quilometragem acima da distância base + extras.">Tarifa da plataforma</Titulo>
            </Cartao>

            <Cartao>
                <Titulo sub="Nenhuma corrida de passageiro fecha por menos que o tempo de trabalho × este valor por hora.">Valor mínimo por hora de trabalho</Titulo>
                <Campo rotulo="R$ por hora"><Entrada inputMode="decimal" value={minHora} onChange={(e) => setMinHora(limpa(e.target.value, 6))} /></Campo>
                {num(minHora) > 0 && <p className="text-[11px] font-bold" style={{ color: cor.verde }}>= {brl(num(minHora) / 60)} por minuto</p>}
                <Botao onClick={salvarMinHora} disabled={salvandoMin || minHoraSalvo === null || Math.abs(num(minHora) / 60 - (minHoraSalvo ?? 0)) < 0.00005}>{salvandoMin ? 'Salvando…' : 'Salvar mínimo'}</Botao>

                <Campo rotulo="Teto do mínimo (R$ por minuto) — só o admin eleva"><Entrada inputMode="decimal" value={tetoInput} onChange={(e) => setTetoInput(limpa(e.target.value, 6))} /></Campo>
                <Botao onClick={salvarTeto} disabled={salvandoTeto || teto === null || num(tetoInput) === teto}>{salvandoTeto ? 'Salvando…' : 'Salvar teto'}</Botao>

                <Campo rotulo="Valor mínimo de UMA corrida (R$)"><Entrada inputMode="decimal" value={minCorrida} onChange={(e) => setMinCorrida(limpa(e.target.value, 6))} /></Campo>
                <Botao onClick={salvarMinCorrida} disabled={salvandoCorrida || minCorridaSalvo === null || num(minCorrida) === minCorridaSalvo}>{salvandoCorrida ? 'Salvando…' : 'Salvar mínimo da corrida'}</Botao>

                <Campo rotulo="Ganho mínimo por hora padrão do iUser (R$)"><Entrada inputMode="decimal" value={padraoHora} onChange={(e) => setPadraoHora(limpa(e.target.value, 7))} /></Campo>
                <Botao onClick={salvarPadrao} disabled={salvandoPadrao || padraoHoraSalvo === null || num(padraoHora) === padraoHoraSalvo}>{salvandoPadrao ? 'Salvando…' : 'Salvar padrão'}</Botao>
            </Cartao>

            <Cartao>
                <Titulo sub="O passageiro pede tempo de espera e o motorista aprova. O valor é sempre este, do iUser.">Espera na corrida</Titulo>
                <div className="grid grid-cols-2 gap-2">
                    <Campo rotulo="Valor inicial (R$)"><Entrada inputMode="decimal" value={eBase} onChange={(e) => setEBase(limpa(e.target.value, 6))} /></Campo>
                    <Campo rotulo="Minutos já cobertos"><Entrada inputMode="decimal" value={eCarencia} onChange={(e) => setECarencia(limpa(e.target.value, 2))} /></Campo>
                    <Campo rotulo="R$ por minuto depois"><Entrada inputMode="decimal" value={eTaxa} onChange={(e) => setETaxa(limpa(e.target.value, 6))} /></Campo>
                    <Campo rotulo="Limite (min)"><Entrada inputMode="decimal" value={eMax} onChange={(e) => setEMax(limpa(e.target.value, 3))} /></Campo>
                </div>
                {espera && !problemaEspera && <p className="text-[11px] font-bold" style={{ color: cor.verde }}>Ex.: ao aprovar = {centsToBrl(exampleWaitCents(0, rascunhoEspera))} · 10 min = {centsToBrl(exampleWaitCents(10, rascunhoEspera))} · 30 min = {centsToBrl(exampleWaitCents(30, rascunhoEspera))}</p>}
                {problemaEspera && <p className="text-[11px] font-bold" style={{ color: '#b45309' }}>{problemaEspera}</p>}
                <Botao onClick={salvarEspera} disabled={salvandoEspera || espera == null || esperaIgual || !!problemaEspera}>{salvandoEspera ? 'Salvando…' : 'Salvar espera'}</Botao>
            </Cartao>

            <div className="flex gap-2">
                {VEICULOS.map((v) => <Chip key={v.kind} ativo={veiculo === v.kind} onClick={() => setVeiculo(v.kind)}>{v.rotulo}</Chip>)}
            </div>

            <Cartao>
                <Titulo>Valor base e quilometragem</Titulo>
                <div className="grid grid-cols-2 gap-2">{PRINCIPAIS.map((f) => campo(f.key, f.rotulo, f.dica))}</div>
                <div className="rounded-2xl p-3 text-[11px] leading-snug" style={{ background: '#f9731614', color: cor.texto }}>
                    <strong>Exemplo (10 km):</strong> {brl(exemplo.base)} base + {brl(exemplo.kmPart)} de quilometragem
                </div>
                {hora && (
                    <div className="rounded-2xl p-3 text-[11px] leading-snug" style={{ background: '#22c55e14', color: cor.texto }}>
                        <strong>Ganho por hora (exemplo):</strong> corrida de 10 km a 40 km/h = {hora.totalMin} min cada, com {hora.gapMin} min de folga entre uma e outra.
                    </div>
                )}
            </Cartao>

            <Cartao>
                <Titulo>Extra por tipo de corrida</Titulo>
                <div className="grid grid-cols-3 gap-2">{TIPOS.map((f) => campo(f.key, f.rotulo))}</div>
            </Cartao>
            <Cartao>
                <Titulo>Extra por condição da corrida</Titulo>
                <div className="grid grid-cols-2 gap-2">{CONDICOES.map((f) => campo(f.key, f.rotulo))}</div>
            </Cartao>

            <Botao onClick={salvarTarifa} disabled={salvando}>{salvando ? 'Salvando…' : `Salvar tarifa de ${VEICULOS.find((v) => v.kind === veiculo)?.rotulo.toLowerCase()}`}</Botao>
        </div>
    )
}
