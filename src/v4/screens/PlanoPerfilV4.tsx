'use client'
// "Meu plano" da v4 (/homepage/painel-perfil/plano): o brinde, os planos ativos da pessoa, o que cada um inclui.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Check, ChevronRight, Crown, Gift, Sparkles, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useTheme } from '@/app/contexts/theme'
import { useFreeTrial, trialDaysLabel } from '@/hooks/useFreeTrial'
import { usePostpaidCap, usePostpaidLimit } from '@/lib/postpaid'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '../Esqueleto'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const brl = (n: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n)
const fmt = (d: Date | string) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

interface PlanoAtivo { name: string; code: string | null; endsAt: string | null; features: string[] }

function diasRestantes(iso: string | null): number | null {
    if (!iso) return null
    return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))
}

// O texto do plano vem do banco; a frase do limite do Pós-pago pode ter o valor antigo. Mostra sempre o limite em vigor.
function textoDoPlano(f: string, limite: number): string {
    if (!/^Limite de saldo pendente/i.test(f)) return f
    return f.replace(/R\$\s?\d+(?:,\d{2})?/, brl(limite))
}

/** Resumo do plano para o card recolhido do painel: o Pós-pago com o acumulado e quanto falta até o limite. */
export function PlanoResumoV4() {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const sub = claro ? '#71717a' : '#9ca3af'
    const texto = claro ? '#0b0d10' : '#ffffff'
    const borda = claro ? '#e4e4e7' : '#1f242c'
    const { userId } = useProfile()
    const LIMITE = usePostpaidLimit()
    const [planos, setPlanos] = useState<{ name: string; code: string | null; endsAt: string | null }[] | null>(null)
    const [divida, setDivida] = useState(0)

    useEffect(() => {
        if (!userId) return
        let vivo = true
        void (async () => {
            const { data } = await supabase.from('subscriptions').select('current_period_end, plans(name, code)').eq('user_id', userId).eq('status', 'active')
            if (!vivo) return
            const lista = ((data || []) as any[]).map((s) => {
                const p = Array.isArray(s.plans) ? s.plans[0] : s.plans
                return { name: p?.name || 'Plano', code: p?.code || null, endsAt: s.current_period_end }
            })
            setPlanos(lista)
            if (lista.some((p) => p.code === 'pos_pago')) {
                const { data: cobr } = await supabase.from('driver_postpaid_charges').select('amount').eq('driver_id', userId)
                if (vivo) setDivida((cobr || []).reduce((soma: number, c: any) => soma + Number(c.amount), 0))
            }
        })()
        return () => { vivo = false }
    }, [userId])

    if (planos === null) return <Esqueleto className="h-14 w-full rounded-xl" />
    if (planos.length === 0) return <span className="block text-[11.5px] font-semibold mt-0.5" style={{ color: sub }}>Você ainda não tem um plano ativo</span>

    return (
        <span className="flex flex-col gap-1.5 mt-1">
            {planos.map((p, i) => {
                if (p.code === 'pos_pago') {
                    const acumulado = Math.max(0, divida)
                    const falta = Math.max(0, LIMITE - acumulado)
                    const bloqueado = acumulado >= LIMITE
                    return (
                        <span key={i} className="flex flex-col gap-1.5">
                            <span className="text-[12px] font-black" style={{ color: texto }}>{p.name}</span>
                            <span className="h-1.5 rounded-full overflow-hidden" style={{ background: borda }}>
                                <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (acumulado / LIMITE) * 100)}%`, background: bloqueado ? '#ef4444' : 'linear-gradient(90deg, #22c55e, #f59e0b)' }} />
                            </span>
                            <span className="text-[11.5px]" style={{ color: sub }}><b style={{ color: texto }}>{brl(acumulado)}</b> acumulados de {brl(LIMITE)}</span>
                            <span className="text-[11.5px] font-bold" style={{ color: bloqueado ? '#dc2626' : '#16a34a' }}>{bloqueado ? 'Limite atingido: quite para continuar' : `Faltam ${brl(falta)}`}</span>
                        </span>
                    )
                }
                const dias = diasRestantes(p.endsAt)
                return (
                    <span key={i} className="text-[11.5px]" style={{ color: sub }}>
                        <b style={{ color: texto }}>{p.name}</b>{dias != null ? ` · ${dias} dia${dias === 1 ? '' : 's'} restante${dias === 1 ? '' : 's'}` : ' · plano ativo'}
                    </span>
                )
            })}
        </span>
    )
}

export default function PlanoPerfilV4({ embutido = false }: { embutido?: boolean } = {}) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId } = useProfile()
    const LIMITE = usePostpaidLimit()
    const TETO = usePostpaidCap()
    const trial = useFreeTrial()
    const [planos, setPlanos] = useState<PlanoAtivo[] | null>(null)
    const [dividaPos, setDividaPos] = useState(0)
    const [confirmar, setConfirmar] = useState(false)
    const [resgatando, setResgatando] = useState(false)
    const [recarga, setRecarga] = useState(0)

    useEffect(() => {
        if (!userId) return
        let vivo = true
        void (async () => {
            const { data } = await supabase
                .from('subscriptions')
                .select('current_period_end, plans(name, code, features)')
                .eq('user_id', userId)
                .eq('status', 'active')
            if (!vivo) return
            const lista: PlanoAtivo[] = ((data || []) as any[]).map((s) => {
                const p = Array.isArray(s.plans) ? s.plans[0] : s.plans
                return { name: p?.name || 'Plano', code: p?.code || null, endsAt: s.current_period_end, features: Array.isArray(p?.features) ? p.features : [] }
            })
            setPlanos(lista)
            if (lista.some((p) => p.code === 'pos_pago')) {
                const { data: cobr } = await supabase.from('driver_postpaid_charges').select('amount').eq('driver_id', userId)
                if (vivo) setDividaPos((cobr || []).reduce((soma: number, c: any) => soma + Number(c.amount), 0))
            }
        })()
        return () => { vivo = false }
    }, [userId, recarga])

    const barra = (pct: number, fundo: string) => (
        <div className="h-2.5 rounded-full overflow-hidden" style={{ background: cor.borda }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${Math.min(100, Math.max(0, pct))}%`, background: fundo, height: '100%', transition: 'width .4s' }} />
        </div>
    )

    const incluso = (p: PlanoAtivo) => p.features.length === 0 ? null : (
        <div className="rounded-2xl px-3.5 py-3 flex flex-col gap-1.5" style={{ background: cor.borda }}>
            <span className="text-[11px] font-black uppercase tracking-wide" style={{ color: cor.sub }}>
                {p.code === 'pos_pago' ? `R$ 0,50 por uso${TETO ? ` · nunca mais que R$ ${TETO.toFixed(0)} no mês` : ''} · o que está incluído` : 'O que está incluído'}
            </span>
            {p.features.map((f) => (
                <span key={f} className="flex items-start gap-1.5 text-[12px] leading-snug" style={{ color: cor.texto }}>
                    <Check size={13} className="mt-0.5 flex-shrink-0" style={{ color: '#16a34a' }} />{textoDoPlano(f, LIMITE)}
                </span>
            ))}
            <button onClick={() => router.push('/planos')} className="self-start mt-1 text-[12px] font-black flex items-center gap-0.5" style={{ color: '#f97316' }}>
                Ver detalhes dos planos <ChevronRight size={14} />
            </button>
        </div>
    )

    const resgatar = async () => {
        setResgatando(true)
        const res = await trial.claimTrial()
        setResgatando(false)
        setConfirmar(false)
        if (res.ok) {
            toast.success(`${trialDaysLabel(trial.settings.durationDays)} grátis do Pré-pago ativados!`)
            setRecarga((k) => k + 1)
        } else if (res.needsCpf) {
            toast.info('Para ativar o brinde, informe seu CPF ou CNPJ em Editar informações.')
            router.push('/homepage/painel-perfil/configurar')
        } else {
            toast.error(res.error || 'Erro ao resgatar')
        }
    }

    const mostrarBrinde = !trial.loading && (trial.settings.enabled || trial.trialActive) && !trial.paidPrepaid && !(trial.trialEnded && trial.claim === null)
    const dias = trial.settings.durationDays
    const restantesBrinde = trial.trialActive && trial.prepaid?.endsAt ? diasRestantes(trial.prepaid.endsAt) : null

    return (
        <div className="flex flex-col gap-3">
            {/* brinde */}
            {mostrarBrinde && (
                <div className="relative pt-2.5">
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 z-10 text-[9px] font-black uppercase tracking-wider px-3 py-1 rounded-full text-white flex items-center gap-1 whitespace-nowrap" style={{ background: '#111827', border: '1px solid #ffffff' }}>
                        <Gift size={10} /> {trial.trialActive ? 'Brinde ativo' : 'Brinde'}
                    </span>
                    {trial.trialActive && trial.prepaid?.endsAt ? (
                        <div className="rounded-full px-5 pt-4 pb-3 text-center text-sm font-black text-white" style={{ background: GRADIENT }}>
                            Ativo até {fmt(trial.prepaid.endsAt)}{restantesBrinde != null && ` — faltam ${restantesBrinde} ${restantesBrinde === 1 ? 'dia' : 'dias'}`}
                        </div>
                    ) : trial.trialEnded && trial.claim ? (
                        <div className="rounded-3xl px-5 pt-4 pb-3 text-center text-xs font-bold text-white" style={{ background: 'rgba(17,24,39,0.8)' }}>
                            Você já resgatou o brinde (de {fmt(trial.claim.claimed_at)} a {fmt(trial.claim.ends_at)}). Para continuar sem taxa por serviço, assine o Pré-pago.
                        </div>
                    ) : (
                        <button onClick={() => (userId ? setConfirmar(true) : router.push('/login'))} disabled={trial.claiming || resgatando}
                            className="w-full flex items-center justify-center gap-2 px-5 pt-4 pb-3 rounded-full text-sm font-black text-white active:scale-95 disabled:opacity-60" style={{ background: GRADIENT }}>
                            <Gift size={16} /> {userId ? `Resgatar ${trialDaysLabel(dias)} de Plano Pré-pago` : `Entrar para resgatar ${trialDaysLabel(dias)} de Plano Pré-pago`}
                        </button>
                    )}
                </div>
            )}

            {confirmar && (
                <div className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza, border: `1px solid ${cor.borda}` }}>
                    <p className="text-[15px] font-black" style={{ color: cor.texto }}>Ativar os {trialDaysLabel(dias)} grátis?</p>
                    <p className="text-[12.5px] leading-snug" style={{ color: cor.sub }}>
                        Durante o brinde você não paga taxa iUser por venda na loja, por corrida, nem por publicar ou se inscrever em serviço. Exceção: as mensagens do bot de WhatsApp além da cota gratuita da Meta (R$ 0,25 por mensagem). O tempo começa hoje e o resgate é único.
                    </p>
                    <div className="flex gap-2">
                        <button onClick={() => setConfirmar(false)} className="flex-1 py-2.5 rounded-full font-black text-sm" style={{ background: cor.borda, color: cor.texto }}>Agora não</button>
                        <button onClick={resgatar} disabled={resgatando} className="flex-1 py-2.5 rounded-full font-black text-sm text-white disabled:opacity-60" style={{ background: GRADIENT }}>{resgatando ? 'Ativando…' : 'Ativar'}</button>
                    </div>
                </div>
            )}

            {/* cabeçalho do plano */}
            <div className={embutido ? 'flex flex-col gap-3' : 'rounded-3xl p-4 flex flex-col gap-3'} style={embutido ? undefined : { background: cor.cinza }}>
                {!embutido && <div className="flex items-center gap-3">
                    <span className="w-11 h-11 rounded-2xl flex items-center justify-center text-white flex-shrink-0" style={{ background: GRADIENT }}><Crown size={20} /></span>
                    <div className="min-w-0">
                        <p className="text-[15px] font-black leading-tight" style={{ color: cor.texto }}>Meu plano</p>
                        <p className="text-[12px]" style={{ color: cor.sub }}>{planos && planos.length > 0 ? 'O que está valendo na sua conta' : 'Você ainda não tem um plano ativo'}</p>
                    </div>
                </div>}

                {planos === null ? (
                    <Esqueleto className="h-20 w-full rounded-2xl" />
                ) : planos.length === 0 ? (
                    <button onClick={() => router.push('/planos')} className="w-full flex items-center justify-center gap-2 py-3 rounded-full font-black text-sm text-white" style={{ background: GRADIENT }}>
                        <Sparkles size={16} /> Conhecer os planos
                    </button>
                ) : null}

                {(planos || []).map((p, i) => {
                    // Dentro do card expandido o resumo de cada plano já está no cabeçalho recolhido: aqui fica só o que inclui.
                    if (embutido) return <div key={i}>{incluso(p)}</div>
                    if (p.code === 'pos_pago') {
                        const acumulado = Math.max(0, dividaPos)
                        const falta = Math.max(0, LIMITE - acumulado)
                        const bloqueado = acumulado >= LIMITE
                        return (
                            <div key={i} className="flex flex-col gap-2">
                                <button onClick={() => router.push('/planos/pos-pago')} className="w-full text-left rounded-2xl p-3.5 flex flex-col gap-2.5" style={{ border: `1px solid ${bloqueado ? '#ef444455' : '#22c55e55'}`, background: bloqueado ? '#ef444410' : '#22c55e0f' }}>
                                    <span className="flex items-center gap-2">
                                        <Wallet size={16} style={{ color: bloqueado ? '#dc2626' : '#16a34a' }} />
                                        <span className="text-sm font-black flex-1" style={{ color: cor.texto }}>{p.name}</span>
                                        <ChevronRight size={16} style={{ color: cor.sub }} />
                                    </span>
                                    {barra((acumulado / LIMITE) * 100, bloqueado ? '#ef4444' : 'linear-gradient(90deg, #22c55e, #f59e0b)')}
                                    <span className="flex items-baseline justify-between gap-2 text-xs">
                                        <span style={{ color: cor.sub }}><b style={{ color: cor.texto }}>{brl(acumulado)}</b> acumulados de {brl(LIMITE)}</span>
                                        <span className="font-bold" style={{ color: bloqueado ? '#dc2626' : '#16a34a' }}>{bloqueado ? 'Limite atingido: quite para continuar' : `Faltam ${brl(falta)}`}</span>
                                    </span>
                                </button>
                                {incluso(p)}
                            </div>
                        )
                    }
                    const pct = diasRestantes(p.endsAt)
                    return (
                        <div key={i} className="flex flex-col gap-2">
                            <button onClick={() => router.push('/planos')} className="w-full text-left rounded-2xl p-3.5 flex flex-col gap-2.5" style={{ border: '1px solid #22c55e55', background: '#22c55e0f' }}>
                                <span className="flex items-center gap-2">
                                    <Sparkles size={16} style={{ color: '#16a34a' }} />
                                    <span className="text-sm font-black flex-1" style={{ color: cor.texto }}>{p.name}</span>
                                    <ChevronRight size={16} style={{ color: cor.sub }} />
                                </span>
                                {pct != null && barra((Math.min(pct, 30) / 30) * 100, 'linear-gradient(90deg, #22c55e, #16a34a)')}
                                <span className="text-xs" style={{ color: cor.sub }}>
                                    {pct != null ? <><b style={{ color: cor.texto }}>{pct} dia{pct === 1 ? '' : 's'}</b> restante{pct === 1 ? '' : 's'}</> : 'Plano ativo'}
                                </span>
                            </button>
                            {incluso(p)}
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
