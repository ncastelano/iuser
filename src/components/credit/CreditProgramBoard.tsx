'use client'
// components/credit/CreditProgramBoard.tsx — "QUANTO DÁ PARA GANHAR" na tela Convidados.
// Lê as regras e o teto do banco (get_credit_program, pública: só configuração). Os VALORES e o teto vêm sempre do banco;
// aqui só se descreve o COMO e se leva a pessoa ao lugar onde ela faz. Cada linha é um atalho para fazer agora.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import PlanosIndicacao from './PlanosIndicacao'
import TituloComExclamacao from './TituloComExclamacao'
import { INFO, GRUPOS, GROUP_TITLE, GROUP_TEXT, type Info, type Grupo } from './creditMissions'

type Rule = { code: string; label: string; amount_cents: number }
type Program = { enabled: boolean; monthly_cap_cents: number; cashout_min_cents: number; rules: Rule[] }

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const PURPLE = '#7c3aed'
const GREEN = '#16a34a'

export default function CreditProgramBoard({ colors, catalogHref, onConvidar }: { colors: { surface: string; border: string; textPrimary: string; textSecondary: string; background: string }; catalogHref?: string; onConvidar?: () => void }) {
    const [program, setProgram] = useState<Program | null>(null)
    const [failed, setFailed] = useState(false)
    // Filtro: 'todas' mostra as seções separadas; um grupo mostra só as missões dele.
    const [filtro, setFiltro] = useState<'todas' | Grupo>('todas')

    useEffect(() => {
        let alive = true
        supabase.rpc('get_credit_program').then(({ data, error }) => {
            if (!alive) return
            if (error || !data) { setFailed(true); return }
            setProgram(data as Program)
        })
        return () => { alive = false }
    }, [])

    // Sem o programa (erro ou ainda carregando) a tela não inventa valores: não mostra a seção.
    if (failed || !program || !program.enabled) return null

    // Dentro de cada grupo: do que mais paga para o que menos paga. A indicação que paga plano fica sempre primeiro.
    const chave = (code: string, cents: number) => (code === 'cliente_trazido' ? Number.MAX_SAFE_INTEGER : cents)
    const todas = program.rules.filter((r) => INFO[r.code]).slice().sort((a, b) => chave(b.code, b.amount_cents) - chave(a.code, a.amount_cents))
    const max = Math.max(...todas.map((r) => r.amount_cents), 1)
    const doGrupo = (g: Grupo) => todas.filter((r) => INFO[r.code].group === g)
    const contagem: Record<Grupo, number> = { convidar: doGrupo('convidar').length, loja: doGrupo('loja').length, cadastro: doGrupo('cadastro').length }
    const visiveis = filtro === 'todas' ? GRUPOS : [filtro]

    const chip = (id: 'todas' | Grupo, texto: string, n: number) => {
        const ativo = filtro === id
        return (
            <button key={id} type="button" onClick={() => setFiltro(id)} aria-pressed={ativo}
                className="h-8 px-3 rounded-full text-[12px] font-black flex items-center gap-1.5 flex-shrink-0"
                style={ativo ? { background: PURPLE, color: '#fff' } : { background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                {texto} <span className="text-[11px] opacity-80">{n}</span>
            </button>
        )
    }

    const cartao = (r: Rule) => {
        const base = INFO[r.code]
        const i = r.code === 'pessoa_indicada' && catalogHref ? { ...base, cta: 'Mandar catálogo da loja', href: catalogHref } : base
        const pct = Math.round((r.amount_cents / max) * 100)
        const isConvite = r.code === 'cliente_trazido'
        return (
            <div key={r.code} id={isConvite ? 'meu-link' : undefined} className="rounded-2xl p-3.5 flex flex-col gap-2" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                {isConvite ? (
                    <PlanosIndicacao colors={colors} />
                ) : (
                    <>
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <TituloComExclamacao titulo={r.label} descricao={i.how} colors={colors} grande />
                            </div>
                            <div className="text-right flex-shrink-0">
                                <p className="text-[20px] font-black leading-none" style={{ color: GREEN }}>{brl(r.amount_cents)}</p>
                                <p className="text-[10px] font-bold uppercase" style={{ color: colors.textSecondary }}>{i.unit}</p>
                            </div>
                        </div>
                        {/* Barra do valor, proporcional à maior ação */}
                        <div className="h-2 rounded-full overflow-hidden" style={{ background: `${colors.border}` }}>
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: GREEN }} />
                        </div>
                    </>
                )}
                {i.missions && (
                    <ul className="flex flex-col gap-1.5 mt-1">
                        {i.missions.map((m) => (
                            <li key={m.text}>
                                <Link href={m.href} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[12.5px] font-bold" style={{ background: colors.background, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                                    <span>{m.text}</span>
                                    <ChevronRight size={16} style={{ color: PURPLE }} />
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
                {isConvite ? (
                    <button onClick={onConvidar} className="self-start mt-1 h-9 px-4 rounded-full flex items-center gap-1.5 text-[12.5px] font-black text-white" style={{ background: PURPLE }}>
                        Convidar <ChevronRight size={15} />
                    </button>
                ) : (
                    <Link href={i.href} className="self-start mt-1 h-9 px-4 rounded-full flex items-center gap-1.5 text-[12.5px] font-black text-white" style={{ background: PURPLE }}>
                        {i.cta} <ChevronRight size={15} />
                    </Link>
                )}
            </div>
        )
    }

    return (
        <section className="mt-6 flex flex-col gap-4">
            <div className="flex items-center gap-2">
                <Sparkles size={16} style={{ color: PURPLE }} />
                <h2 className="text-[15px] font-black" style={{ color: colors.textPrimary }}>Como você ganha</h2>
            </div>

            {/* Filtro: escolhe qual grupo de missões ver */}
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filtrar missões">
                {chip('todas', 'Todas', todas.length)}
                {GRUPOS.map((g) => chip(g, GROUP_TITLE[g], contagem[g]))}
            </div>

            {visiveis.map((g) => {
                const itens = doGrupo(g)
                if (itens.length === 0) return null
                return (
                    <div key={g} className="flex flex-col gap-2.5">
                        <div>
                            <h3 className="text-[15px] font-black" style={{ color: colors.textPrimary }}>{GROUP_TITLE[g]}</h3>
                            <p className="text-[12px]" style={{ color: colors.textSecondary }}>{GROUP_TEXT[g]}</p>
                        </div>
                        {itens.map(cartao)}
                    </div>
                )
            })}
        </section>
    )
}
