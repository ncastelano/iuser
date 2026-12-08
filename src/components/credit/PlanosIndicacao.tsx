'use client'
// components/credit/PlanosIndicacao.tsx — "Venda um plano": quanto a pessoa ganha quando quem ela indicou PAGA um plano.
// usePlanosIndicacao() carrega os dados (percentuais de network_levels, preços de plans, graduação de get_my_graduation);
// PlanoItem desenha UM plano (pré ou pós) com o "!" que explica o cálculo. Nada de percentual ou preço fixo aqui.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import TituloComExclamacao from './TituloComExclamacao'

type Nivel = { name: string; level_order: number; commission_prepaid_bp: number; commission_postpaid_bp: number }
type Graduacao = { level?: { name?: string }; standard_prepaid_bp?: number; standard_postpaid_bp?: number; postpaid_reference_cents?: number }

export const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const comissao = (baseCents: number, bp: number) => Math.round((baseCents * bp) / 10000)
const pct = (bp: number) => `${Math.round(bp / 100)}%`
const PURPLE = '#7c3aed'
const GREEN = '#16a34a'

export type Cores = { surface: string; border: string; textPrimary: string; textSecondary: string; background: string }

export type DadosPlanos = {
    precoPre: number
    refPos: number
    bpPre: number
    bpPos: number
    valorPre: number
    valorPos: number
    niveis: Nivel[]
    nomeAtual?: string
    entrada: Nivel
    nivelAtual: Nivel
}

// Carrega tudo que os dois planos precisam. Sem a tabela de graduações (null) não há valores para mostrar.
export function usePlanosIndicacao(): DadosPlanos | null {
    const [niveis, setNiveis] = useState<Nivel[] | null>(null)
    const [precos, setPrecos] = useState<Record<string, number>>({})
    const [grad, setGrad] = useState<Graduacao | null>(null)

    useEffect(() => {
        let alive = true
        void supabase.from('network_levels').select('name, level_order, commission_prepaid_bp, commission_postpaid_bp').eq('is_active', true).order('level_order').then(({ data, error }) => {
            if (alive && !error && data) setNiveis(data as Nivel[])
        })
        void supabase.from('plans').select('code, price').in('code', ['pre_pago', 'pos_pago']).then(({ data, error }) => {
            if (!alive || error || !data) return
            const m: Record<string, number> = {}
            for (const p of data as { code: string; price: number }[]) m[p.code] = Math.round(Number(p.price) * 100)
            setPrecos(m)
        })
        void supabase.rpc('get_my_graduation').then(({ data, error }) => {
            if (alive && !error && data) setGrad(data as Graduacao)
        })
        return () => { alive = false }
    }, [])

    if (!niveis || niveis.length === 0) return null
    const entrada = niveis[0]
    const nomeAtual = grad?.level?.name
    const nivelAtual = niveis.find((n) => n.name === nomeAtual) ?? entrada
    const bpPre = grad?.standard_prepaid_bp ?? nivelAtual.commission_prepaid_bp
    const bpPos = grad?.standard_postpaid_bp ?? nivelAtual.commission_postpaid_bp
    const precoPre = precos.pre_pago ?? 0
    const refPos = grad?.postpaid_reference_cents ?? 0
    return {
        precoPre, refPos, bpPre, bpPos,
        valorPre: comissao(precoPre, bpPre),
        valorPos: refPos > 0 ? comissao(refPos, bpPos) : 0,
        niveis, nomeAtual, entrada, nivelAtual,
    }
}

// Um plano (pré ou pós): título com o "!" (a descrição e a explicação abrem nele); valor e unidade; Convidar.
export function PlanoItem({ tipo, dados, colors, onConvidar, compacto }: { tipo: 'pre' | 'pos'; dados: DadosPlanos; colors: Cores; onConvidar?: () => void; compacto?: boolean }) {
    const { precoPre, refPos, bpPre, bpPos, valorPre, valorPos, niveis, nomeAtual, entrada, nivelAtual } = dados
    if (tipo === 'pre' && precoPre <= 0) return null

    const escada = (base: number, bpDe: (n: Nivel) => number) => (
        <div className="flex flex-wrap gap-1.5">
            {niveis.map((n) => {
                const atual = nomeAtual ? nomeAtual === n.name : n === entrada
                return (
                    <span key={n.name} className="text-[11px] font-black px-2 py-1 rounded-full" style={{ background: atual ? PURPLE : `${PURPLE}14`, color: atual ? '#fff' : PURPLE }}>
                        {n.name} {brl(comissao(base, bpDe(n)))} · {pct(bpDe(n))}
                    </span>
                )
            })}
        </div>
    )

    const pre = tipo === 'pre'
    const titulo = pre ? 'Venda um plano pré-pago' : 'Venda um plano pós-pago'
    const valor = pre ? brl(valorPre) : refPos > 0 ? brl(valorPos) : pct(bpPos)
    const unidade = pre ? 'toda vez' : refPos > 0 ? 'por quitação' : 'da quitação'
    const explicacao = pre
        ? <>Ele paga {brl(precoPre)} por mês. Sua comissão é {pct(bpPre)} disso, ou seja {brl(valorPre)} por mês, enquanto a pessoa estiver pagando.</>
        : refPos > 0
            ? <>Você ganha {pct(bpPos)} de cada quitação de referência de {brl(refPos)}, ou seja {brl(valorPos)} por quitação.</>
            : <>Você ganha {pct(bpPos)} de cada quitação. Entre na sua conta para ver o valor exato.</>
    const escadaNode = pre ? escada(precoPre, (n) => n.commission_prepaid_bp) : refPos > 0 ? escada(refPos, (n) => n.commission_postpaid_bp) : null
    const descricao = (
        <div className="flex flex-col gap-2">
            <span>Quando alguém que você indicou pagar um plano.</span>
            <span>{explicacao}</span>
            {escadaNode}
        </div>
    )

    return (
        <div className={`rounded-xl p-3 flex flex-col gap-1.5 ${compacto ? 'h-full' : ''}`} style={{ background: colors.background, border: `1px solid ${colors.border}` }}>
            <TituloComExclamacao titulo={titulo} descricao={descricao} colors={colors} grande={!compacto} />
            <div className="mt-auto pt-1">
                <p className="text-[18px] font-black leading-none" style={{ color: GREEN }}>{valor}</p>
                <p className="text-[10px] font-bold uppercase mt-0.5" style={{ color: colors.textSecondary }}>{unidade}</p>
            </div>
            {onConvidar && (
                <button onClick={onConvidar} className="self-start h-8 px-3 rounded-full flex items-center text-[11px] font-black text-white" style={{ background: PURPLE }}>
                    Convidar
                </button>
            )}
        </div>
    )
}

// Versão de cartão único (usada na lista de missões /comissoes): os dois planos, um embaixo do outro.
export default function PlanosIndicacao({ colors, onConvidar }: { colors: Cores; onConvidar?: () => void }) {
    const dados = usePlanosIndicacao()
    if (!dados) return null
    return (
        <div className="flex flex-col gap-2">
            <PlanoItem tipo="pre" dados={dados} colors={colors} onConvidar={onConvidar} />
            <PlanoItem tipo="pos" dados={dados} colors={colors} onConvidar={onConvidar} />
        </div>
    )
}
