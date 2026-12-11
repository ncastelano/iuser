'use client'
// components/credit/MissoesMarcos.tsx — MISSÕES POR NÍVEL do Saldo iUser.
// Os dados vêm de gamification_status (só leitura). Cada nível mostra o estado (completo ou em andamento)
// e as missões do nível atual, 3 por vez, trocando sozinhas (ListaMissoesRotativa). Venda de plano não é tarefa: fica fora da lista.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { ListaMissoesRotativa } from '@/components/credit/ListaMissoesRotativa'
import { gamificationTotals, missoesPendentes, missoesFeitas, progressoNivel, type GamificationStatus } from '@/modules/gamification/status'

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

export default function MissoesMarcos({ colors }: { colors: { surface: string; border: string; textPrimary: string; textSecondary: string; background: string } }) {
    const [st, setSt] = useState<GamificationStatus | null>(null)
    // Missão vinda do saldo (?missao=<código>): rola até ela e pulsa por alguns segundos
    const [destaque, setDestaque] = useState<string | null>(null)

    useEffect(() => {
        let alive = true
        supabase.rpc('gamification_status').then(({ data, error }) => {
            if (alive && !error && data) setSt(data as GamificationStatus)
        })
        return () => { alive = false }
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
                        {atual && pendentes.length > 0 && <ListaMissoesRotativa missoes={pendentes.map((m) => ({ code: m.code, amount_cents: m.amount_cents, done: false, label: m.daily_limit != null && m.times > 0 ? `${m.label} · feita ${m.times}× (limite ${m.daily_limit} por dia)` : m.label }))} destaque={destaque} />}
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
