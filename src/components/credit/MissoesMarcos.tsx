'use client'
// components/credit/MissoesMarcos.tsx — MISSÕES POR NÍVEL do Saldo iUser.
// Os dados vêm de gamification_status (só leitura). Cada nível mostra o estado (completo ou em andamento)
// e as missões do nível atual, 3 por vez, trocando sozinhas (ListaMissoesRotativa). Venda de plano não é tarefa: fica fora da lista.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import Link from 'next/link'
import { ListaMissoesRotativa } from '@/components/credit/ListaMissoesRotativa'
import { gamificationTotals, missoesPendentes, missoesFeitas, progressoNivel, type GamificationStatus } from '@/modules/gamification/status'
import { missionsFromRow, splitMissions } from '@/modules/missions/domain'
import { handleShareLink } from '@/lib/share'
import { useProfile } from '@/app/contexts/ProfileContext'

type Prospect = { name: string | null; avatar_url: string | null; profileSlug: string | null }

// Veículo pela metade: o que ainda falta (mesma regra do Canal do Motorista).
function faltaVeiculo(v: { car_model: string | null; car_plate: string | null; vehicle_kind: string | null; car_photo_url: string | null; driver_photo_url: string | null }): string[] {
    const falta: string[] = []
    if (!v.car_model?.trim()) falta.push('modelo')
    if (v.vehicle_kind !== 'bicicleta' && !v.car_plate?.trim()) falta.push('placa')
    if (!v.car_photo_url) falta.push('foto do veículo')
    if (!v.driver_photo_url) falta.push('sua foto')
    return falta
}

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const PURPLE = '#7c3aed'
const GREEN = '#16a34a'

// Para onde cada ação leva a pessoa (a regra e o valor vêm do banco; o caminho é da tela)
export const CAMINHO: Record<string, string> = {
    cadastro_veiculo: '/painel-motorista?aba=veiculo',
    cadastro_loja: '/criar-loja',
    primeira_compra: '/comprar',
    seguir_loja: '/lojas',
    curtida: '/flash',
    comentario: '/flash',
    compartilhar_publicacao: '/social',
    flash: '/flash?novo=1',
    avaliar_loja_servico: '/itens?aba=historico',
    avaliar_corrida: '/itens?aba=historico',
    pedir_motorista: '/pedir-motorista',
    publicar_conteudo: '/painel-perfil',
    convidar_loja_aprovada: '/',
    indicar_usuario_ativo: '/',
}

export default function MissoesMarcos({ colors, onVerConvidados }: { colors: { surface: string; border: string; textPrimary: string; textSecondary: string; background: string }; onVerConvidados?: () => void }) {
    const [st, setSt] = useState<GamificationStatus | null>(null)
    // Missão vinda do saldo (?missao=<código>): rola até ela e pulsa por alguns segundos
    const [destaque, setDestaque] = useState<string | null>(null)
    const { profileSlug } = useProfile()

    useEffect(() => {
        let alive = true
        supabase.rpc('gamification_status').then(({ data, error }) => {
            if (alive && !error && data) setSt(data as GamificationStatus)
        })
        return () => { alive = false }
    }, [])

    const [prospects, setProspects] = useState<{ total: number; pessoas: Prospect[] }>({ total: 0, pessoas: [] })
    const [statusCad, setStatusCad] = useState<Record<string, string>>({})

    // Possíveis compradores do plano pós e status das missões de cadastro (veículo e loja)
    useEffect(() => {
        let vivo = true
        supabase.rpc('get_plan_prospects').then(({ data, error }) => {
            if (vivo && !error && data) setProspects(data as { total: number; pessoas: Prospect[] })
        })
        ;(async () => {
            const { data: auth } = await supabase.auth.getUser()
            const uid = auth.user?.id
            if (!uid) return
            const status: Record<string, string> = {}
            const { data: veiculos } = await supabase.from('driver_vehicles')
                .select('car_model,car_plate,vehicle_kind,car_photo_url,driver_photo_url').eq('driver_id', uid)
            const incompletos = (veiculos ?? []).map((v) => faltaVeiculo(v)).filter((f) => f.length > 0)
            if (incompletos.length > 0 && (veiculos ?? []).length > 0) {
                status.cadastro_veiculo = `pela metade · falta: ${incompletos[0].join(', ')}`
            }
            const { data: lojas } = await supabase.from('stores').select('id').eq('owner_id', uid)
            for (const l of lojas ?? []) {
                const { data: linha } = await supabase.rpc('get_store_missions', { p_store: l.id })
                const m = missionsFromRow(linha)
                if (!m) continue
                const pend = splitMissions(m).cadastroPendente
                if (pend.length > 0) {
                    status.cadastro_loja = `pela metade · faltam ${pend.length}: ${pend.map((x) => x.title).join(', ')}`
                    break
                }
            }
            if (vivo) setStatusCad(status)
        })()
        return () => { vivo = false }
    }, [])

    useEffect(() => {
        const alvo = new URLSearchParams(window.location.search).get('missao')
        if (!alvo) return
        setDestaque(alvo)
        const t = setTimeout(() => setDestaque(null), 4000)
        return () => clearTimeout(t)
    }, [st])

    // Roda de novo quando a lista chega: antes disso a missão ainda não existe na tela
    useEffect(() => {
        if (!destaque) return
        const el = document.querySelector(`[data-missao="${destaque}"]`)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, [destaque, st])

    const pendentesPre = (st: GamificationStatus | null) => {
        const m = st ? missoesPendentes(st).find((x) => x.code === 'plan_pre_pago') : undefined
        return m ? brl(m.amount_cents) : ''
    }
    const blocoCompradores = (nome: string) => (
        prospects.total > 0 && (
            <div className="flex items-center gap-3">
                <div className="flex -space-x-2 flex-shrink-0">
                    {prospects.pessoas.map((p, i) => (
        <span key={i} className="w-9 h-9 rounded-full overflow-hidden border-2 flex items-center justify-center text-[12px] font-black" style={{ borderColor: colors.surface, background: '#e5e7eb', color: '#374151' }}>
            {p.avatar_url ? <img src={p.avatar_url} alt="" className="w-full h-full object-cover" /> : (p.name?.[0] ?? '?').toUpperCase()}
        </span>
                    ))}
                    {prospects.total > prospects.pessoas.length && (
        <span className="w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-black border-2" style={{ borderColor: colors.surface, background: '#f97316', color: '#fff' }}>+{prospects.total - prospects.pessoas.length}</span>
                    )}
                </div>
                <div className="min-w-0">
                    <p className="text-[13px] font-black" style={{ color: colors.textPrimary }}>{'Possíveis compradores do plano ' + nome}</p>
                    <p className="text-[12px] font-bold" style={{ color: colors.textSecondary }}>{prospects.total} {prospects.total === 1 ? 'pessoa trazida ainda sem plano' : 'pessoas trazidas ainda sem plano'}</p>
                </div>
                <button type="button" onClick={(e) => { e.stopPropagation(); onVerConvidados?.() }} className="h-9 px-4 rounded-full flex items-center text-[12px] font-black text-white flex-shrink-0 ml-auto" style={{ background: '#f97316' }}>Ver convidados</button>
            </div>
        )
    )

    // Banner do plano pré-pago: o botão abre o diálogo de compartilhar o link para a pessoa que a conta trouxe
    const valorPre = pendentesPre(st)
    const bannerPlanoPre = (
        <div className="rounded-2xl p-4 flex items-center gap-3" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff', boxShadow: '0 8px 20px -8px rgba(220,38,38,0.55)' }}>
            <div className="flex-1 min-w-0">
                <p className="text-[11px] font-black uppercase tracking-wide opacity-90">Venda de plano pré-pago{valorPre ? ` · + ${valorPre}` : ''} por venda</p>
                <p className="text-[15px] font-black leading-tight mt-0.5">Mande o link para quem você trouxe comprar o plano pré-pago</p>
            </div>
            <button type="button" onClick={() => {
                const origin = typeof window !== 'undefined' ? window.location.origin : ''
                void handleShareLink({ title: 'Plano pré-pago iUser', text: 'Conheça o plano pré-pago do iUser', url: `${origin}/convite?ref=${profileSlug ?? ''}&plano=pre` })
            }} className="h-9 px-4 rounded-full flex items-center text-[12px] font-black flex-shrink-0" style={{ background: '#fff', color: '#dc2626' }}>Mandar o link</button>
        </div>
    )

    if (!st) return null
    const t = gamificationTotals(st)
    const pendentes = missoesPendentes(st)
    const feitas = missoesFeitas(st)
    const progresso = progressoNivel(st)

    return (
        <section className="flex flex-col gap-4">
            <div>
                <h2 className="text-[15px] font-black" style={{ color: colors.textPrimary }}>Missões por nível</h2>
                <p className="text-[12px]" style={{ color: colors.textSecondary }}>Cada nível completo vale {brl(t.levelBudget)} e pode ser sacado por Pix.</p>
            </div>

            {st.levels.filter((nivel) => nivel.level <= t.current).map((nivel) => {
                const atual = nivel.level === t.current
                const cor = nivel.complete ? GREEN : PURPLE
                const status = nivel.complete ? 'Completo' : 'Em andamento'
                return (
                    <div key={nivel.level} className="rounded-3xl p-5 flex flex-col gap-4" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                        <div className="flex items-center justify-between gap-3">
                            <span className="font-black text-[15px]" style={{ color: colors.textPrimary }}>Missões do nível {nivel.level}</span>
                            <span className="text-[11px] font-black px-2.5 py-1 rounded-full" style={{ background: `${cor}1f`, color: cor }}>{status}</span>
                        </div>
                        <p className="text-[12px] font-bold" style={{ color: colors.textSecondary }}>
                            {brl(nivel.money_cents)} de {brl(nivel.budget_cents)} · {nivel.multiplier}x
                            {atual && progresso.total > 0 ? ` · ${progresso.feitas} de ${progresso.total} feitas` : ''}
                        </p>
                        {atual && feitas.length > 0 && (
                            <div className="flex flex-col gap-2">
                                {feitas.map((m) => (
                                    <div key={m.code} className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2" style={{ background: `${GREEN}14`, border: `1px solid ${GREEN}40` }}>
                                        <span className="text-[13px] font-bold line-through" style={{ color: colors.textSecondary }}>{m.label}</span>
                                        <span className="text-[12px] font-black" style={{ color: GREEN }}>✓ feita · {brl(m.amount_cents)}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                        {atual && pendentes.length > 0 && <ListaMissoesRotativa missoes={pendentes.map((m) => ({ code: m.code, amount_cents: m.amount_cents, done: false, label: (m.daily_limit != null && m.times > 0 ? `${m.label} · feita ${m.times}× (limite ${m.daily_limit} por dia)` : m.label) + (statusCad[m.code] ? ` · ${statusCad[m.code]}` : '') }))} destaque={destaque} todas extras={{ plan_pos_pago: blocoCompradores('pós-pago') }} semFazer={['plan_pos_pago']} substituicoes={{ plan_pre_pago: bannerPlanoPre }} />}
                        {atual && pendentes.length === 0 && (
                            <p className="text-[12px]" style={{ color: colors.textSecondary }}>Você fez todas as missões pagas deste nível.</p>
                        )}
                        {nivel.complete && (
                            <p className="text-[12px]" style={{ color: colors.textSecondary }}>Nível completo. O saque deste nível já está disponível.</p>
                        )}
                    </div>
                )
            })}
        </section>
    )
}
