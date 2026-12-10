'use client'
// src/components/ProfileDashboard/CreditPanelCard.tsx — PRÉVIA do card "Meu crédito" no painel do perfil (desenho, 08/12/2026).
// Modelo LIGADO: NÍVEL (1 a 100, o jogo) → GRADUAÇÃO (faixa de níveis) → PERCENTUAL (da graduação).
// Entrada por indicado: R$ 1 esperando no cadastro verificado; +R$ 1 na 1ª compra; liberado só com a compra concluída.
// Loja indicada: comissão por tempo (12 meses), com contagem regressiva. Teto MENSAL de missões repetíveis = R$ 2 por pessoa (08/12/2026).
// Todos os números vêm do banco: saldo, convidados e totais (get_my_credit_dashboard), nível e graduação (get_my_graduation).
// As missões diárias são o sorteio do dia (regra do desenho); o que a pessoa já fez delas ainda não tem registro, por isso nenhuma aparece como feita.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { UserPlus, Store } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { handleShareLink } from '@/lib/share'
import DashboardSection from './DashboardSection'
import { usePlanosIndicacao, PlanoItem } from '@/components/credit/PlanosIndicacao'
import { INFO, missoesDiarias } from '@/components/credit/creditMissions'
import TituloComExclamacao from '@/components/credit/TituloComExclamacao'

const PURPLE = '#7c3aed'
const GREEN = '#16a34a'
const ORANGE = '#f97316'
const AMBER = '#ca8a04'
const DIA_MS = 24 * 60 * 60 * 1000
// Troca das missões à meia-noite de Porto Velho (UTC-4), a cada 24 horas a partir de 07/12/2026.
const ANCORA_TROCA = Date.UTC(2026, 11, 7, 4)
const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

type Dashboard = {
    balance_cents: number; cashout_min_cents: number; can_cashout: boolean; pending_cashout: boolean
    monthly_cap_cents: number | null; invited_total: number; invitees: Invitee[]
    steps: { code: string; done: boolean; paid?: boolean; amount_cents: number | null }[]
}
type Gate = { paid_plans: number; threshold: number; missions_open: boolean }
const MIN_SAQUE_CARTEIRA_CENTS = 10000 // saque da carteira a partir de R$ 100 (decisão 08/12/2026: não é mais R$ 20)
type Missao = { label: string; tipo: 'saldo' | 'bonus' | 'pontos'; nivel?: Nivel; cents?: number; pts?: number; feita: boolean; progresso?: string; href: string }
type Nivel = 'Fácil' | 'Médio' | 'Difícil'

// GRADUAÇÃO, NÍVEL e percentual: vêm de get_my_graduation (network_levels). Nada fixo aqui.
type GradInfo = {
    level: { name: string; commission_prepaid_bp: number } | null
    next_level: { name: string } | null
    progress_percent: number
    standard_prepaid_bp: number | null
}

type Estado = 'cadastrado' | 'esperando' | 'concluindo' | 'liberado'
type Convidado = {
    nome: string; inicial: string; tipo: 'pessoa' | 'loja'
    situacao: string; estado: Estado; valorCents: number
}
type Invitee = {
    name: string; profile_slug: string | null; cadastro: boolean; compra: boolean; missoes: number
    has_store: boolean; driver: boolean; service: boolean; earned_cents: number
}
// Convidado → estado e frase, só com o que o banco informa.
function convidadoDe(i: Invitee): Convidado {
    const nome = i.name || 'Usuário'
    const tipo: 'pessoa' | 'loja' = i.has_store ? 'loja' : 'pessoa'
    const inicial = nome.trim().charAt(0).toUpperCase() || '?'
    if (i.earned_cents > 0) return { nome, inicial, tipo, situacao: 'já gerou crédito pra você', estado: 'liberado', valorCents: i.earned_cents }
    if (i.compra) return { nome, inicial, tipo, situacao: 'comprou · aguardando liberação', estado: 'concluindo', valorCents: 0 }
    if (i.cadastro) return { nome, inicial, tipo, situacao: 'cadastro verificado · falta a 1ª compra', estado: 'esperando', valorCents: 0 }
    return { nome, inicial, tipo, situacao: 'ainda não completou o cadastro', estado: 'cadastrado', valorCents: 0 }
}

// AÇÕES QUE PAGAM: cada uma tem regra no banco (credit_earning_rules) e o valor vem de lá.
// Só entram ações com evento real no banco. Ação sem regra não aparece (ex.: visitar perfil, responder pedido).
type Acao = { regra: string; label: string; href?: string; nota?: string }
const ACOES_DIARIAS: Acao[] = [
    { regra: 'curtir_flash', label: 'Curtir 1 Flash', href: '/flash' },
    { regra: 'comentar_flash', label: 'Comentar em 1 Flash', href: '/flash' },
    { regra: 'seguir_pessoa', label: 'Seguir 1 pessoa ou loja', href: '/social' },
]
const ACOES_EVENTO: Acao[] = [
    { regra: 'avaliar_compra', label: 'Avaliar 1 compra ou corrida', nota: 'uma vez por compra', href: '/atividade?aba=pedidos' },
    { regra: 'corrida_concluida', label: 'Fazer 1 corrida concluída', nota: 'quando acontecer', href: '/pedir-motorista' },
    { regra: 'avaliacao_5_estrelas', label: 'Receber 1 avaliação de 5 estrelas', nota: 'quando acontecer' },
]

// Botão "Fazer" da linha: mesmo visual do botão da Carteira, menor.
function FazerBotao({ href, colors }: { href: string; colors: { textPrimary: string } }) {
    return (
        <Link href={href} className="text-[11px] font-black px-2.5 py-1 rounded-full flex-shrink-0 text-white" style={{ background: PURPLE }}>
            Fazer ›
        </Link>
    )
}

function indiceDoDia(agora: number): number {
    return Math.floor((agora - ANCORA_TROCA) / DIA_MS)
}

// Missões diárias: as ações diárias com regra no banco, com o valor do banco. Os tetos (diário e mensal) valem no banco.
function missoesDoDia(valores: Record<string, number>): Missao[] {
    return ACOES_DIARIAS.filter((a) => valores[a.regra] != null).map((a) => ({
        label: a.label, tipo: 'saldo' as const, cents: valores[a.regra], feita: false, href: a.href ?? '/comissoes',
    }))
}

export default function CreditPanelCard({ userId }: { userId: string }) {
    const { colors } = useTheme()
    const [d, setD] = useState<Dashboard | null>(null)
    const [failed, setFailed] = useState(false)
    const [agora, setAgora] = useState<number | null>(null)
    const [regraAberta, setRegraAberta] = useState(false)
    const [gate, setGate] = useState<Gate | null>(null)
    const [carteiraCents, setCarteiraCents] = useState<number | null>(null)
    const [carteiraAberta, setCarteiraAberta] = useState(false)
    const [regras, setRegras] = useState<{ code: string; label: string; amount_cents: number }[]>([])
    const [tetoDiarioCents, setTetoDiarioCents] = useState<number | null>(null)
    const [tetoMensalIndicacaoCents, setTetoMensalIndicacaoCents] = useState<number | null>(null)
    const [grad, setGrad] = useState<GradInfo | null>(null)
    // Valor de cada ação que paga (regras do banco). Sem a linha no banco, a ação não aparece.
    const [valores, setValores] = useState<Record<string, number>>({})
    const dados = usePlanosIndicacao()
    const { profileSlug } = useProfile()

    useEffect(() => {
        let alive = true
        void supabase.rpc('get_my_credit_dashboard').then(({ data, error }) => {
            if (!alive) return
            if (error || !data) { setFailed(true); return }
            setD(data as Dashboard)
        })
        void supabase.from('credit_earning_rules').select('code, amount_cents').eq('is_active', true).then(({ data }) => {
            if (!alive || !data) return
            setValores(Object.fromEntries(data.map((r: { code: string; amount_cents: number }) => [r.code, r.amount_cents])))
        })
        void supabase.rpc('get_my_graduation').then(({ data }) => {
            if (!alive || !data) return
            const g = data as { level: GradInfo['level']; next_level: GradInfo['next_level']; progress_percent: number; standard_prepaid_bp: number | null }
            setGrad({ level: g.level, next_level: g.next_level, progress_percent: Number(g.progress_percent ?? 0), standard_prepaid_bp: g.standard_prepaid_bp })
        })
        void supabase.rpc('get_credit_gate').then(({ data }) => {
            if (alive && data) setGate(data as Gate)
        })
        void supabase.rpc('get_credit_program').then(({ data }) => {
            if (!alive || !data) return
            const prog = data as { rules?: { code: string; label: string; amount_cents: number }[]; daily_cap_cents?: number; referral_monthly_cap_cents?: number }
            setRegras(prog.rules ?? [])
            setTetoDiarioCents(typeof prog.daily_cap_cents === 'number' ? prog.daily_cap_cents : null)
            setTetoMensalIndicacaoCents(typeof prog.referral_monthly_cap_cents === 'number' ? prog.referral_monthly_cap_cents : null)
        })
        void supabase.from('my_profile').select('available_balance').maybeSingle().then(({ data }) => {
            if (!alive || !data) return
            const v = Number((data as { available_balance: number | string | null }).available_balance ?? 0)
            setCarteiraCents(Math.round(v * 100))
        })
        return () => { alive = false }
    }, [userId])

    // Relógio: atualiza a cada segundo (começa depois de montar, para não divergir do servidor)
    useEffect(() => {
        const tick = () => setAgora(Date.now())
        const primeiro = setTimeout(tick, 0)
        const t = setInterval(tick, 1000)
        return () => { clearTimeout(primeiro); clearInterval(t) }
    }, [])

    if (failed) return null

    const muted = { color: colors.textSecondary }
    const box = { background: colors.background, border: `1px solid ${colors.border}` }
    const saldo = d?.balance_cents ?? 0
    const minimo = d?.cashout_min_cents ?? 10000
    const faltam = Math.max(0, minimo - saldo)
    const pctSaldo = Math.min(100, Math.round((saldo / minimo) * 100))

    // Nível (progresso 0 a 100), graduação e percentual: tudo do banco (get_my_graduation)
    const progresso = Math.max(0, Math.min(100, Math.round(grad?.progress_percent ?? 0)))
    const graduacaoNome = grad?.level?.name ?? '—'
    const percentualGrad = grad?.standard_prepaid_bp != null ? grad.standard_prepaid_bp / 100 : null
    const proxNome = grad?.next_level?.name ?? null

    const missoes = missoesDoDia(valores)
    // Quando acontecer: só as ações com regra no banco, com o valor de lá
    const eventos = ACOES_EVENTO.filter((a) => valores[a.regra] != null).map((a) => ({ label: a.label, cents: valores[a.regra], nota: a.nota ?? '', href: a.href }))
    // Convidados: lista e totais vindos de get_my_credit_dashboard
    const convidados = (d?.invitees ?? []).map(convidadoDe)
    const totalConvidados = d?.invited_total ?? 0
    // Esperando = o que ainda pode vir de cada convidado que não liberou (valor da regra de pessoa indicada)
    const valorPessoa = regras.find((r) => r.code === 'pessoa_indicada')?.amount_cents ?? 0
    const esperandoCents = convidados.filter((c) => c.estado !== 'liberado').length * valorPessoa
    // Conquistas únicas: marcadas pelo que o banco diz que a pessoa já fez
    const passo = (code: string) => d?.steps.find((s) => s.code === code)?.done ?? false
    const valorPasso = (code: string) => d?.steps.find((s) => s.code === code)?.amount_cents ?? 0
    // pago = o crédito já foi lançado; feito sem pago = requisito cumprido, valor entra quando o programa abrir
    const pagoPasso = (code: string) => d?.steps.find((s) => s.code === code)?.paid ?? false
    const conquistas = [
        { label: 'Completar o cadastro do veículo (selfie, foto e Pix)', cents: valorPasso('cadastro_motorista'), feita: passo('cadastro_motorista'), pago: pagoPasso('cadastro_motorista'), href: '/painel-motorista?aba=veiculo' },
        { label: 'Completar o cadastro da loja', cents: valorPasso('cadastro_loja'), feita: passo('cadastro_loja'), pago: pagoPasso('cadastro_loja'), href: '/criar-loja' },
    ]
    // Missões diárias: os dois planos sempre + 3 sorteadas por dia; a ordem também troca por dia.
    const ordemDiaria = missoesDiarias(regras.map((r) => r.code), indiceDoDia(agora ?? ANCORA_TROCA))
    const convidar = () => {
        if (!profileSlug || typeof window === 'undefined') return
        void handleShareLink({ url: `${window.location.origin}/convite?ref=${profileSlug}`, title: 'Convidar para o iUser', text: 'Entra no iUser pelo meu link: compre, venda, peça motorista e ofereça serviços na sua cidade.' })
    }
    const convidarLoja = () => {
        if (!profileSlug || typeof window === 'undefined') return
        void handleShareLink({ title: 'Cadastre sua loja no iUser', text: `@${profileSlug} te convida para cadastrar sua loja no iUser. Você cria a loja e o seu perfil juntos e já entra na rede dele:`, url: `${window.location.origin}/criar-loja-com-cadastro?ref=${profileSlug}` })
    }
    // Botões de convidar: os dois roxos, iguais aos da lista de missões. Ficam à vista com o cartão fechado.
    const convitesNode = (
        <div className="grid grid-cols-2 gap-2">
            <button onClick={convidar} className="h-10 rounded-full flex items-center justify-center gap-1.5 text-[13px] font-black text-white" style={{ background: PURPLE }}><UserPlus size={15} />Convidar Pessoa</button>
            <button onClick={convidarLoja} className="h-10 rounded-full flex items-center justify-center gap-1.5 text-[13px] font-black text-white" style={{ background: PURPLE }}><Store size={15} />Convidar Loja</button>
        </div>
    )
    const faltaCarteira = carteiraCents === null ? MIN_SAQUE_CARTEIRA_CENTS : Math.max(0, MIN_SAQUE_CARTEIRA_CENTS - carteiraCents)
    const pctCarteira = carteiraCents === null ? 0 : Math.min(100, Math.round((carteiraCents / MIN_SAQUE_CARTEIRA_CENTS) * 100))

    return (
        <DashboardSection
            storageKey={`comissoes-${userId}`}
            title="Comissões"
            subtitle="Carteira, convidados e missões de crédito"
            collapsedContent={
                <div className="flex flex-col gap-3">
                    <div className="rounded-xl p-4 flex flex-col gap-2" style={{ background: 'linear-gradient(140deg, #16a34a, #7c3aed)', boxShadow: '0 12px 30px -12px #16a34a88', color: '#fff' }}>
                        <span className="text-[11px] font-black uppercase opacity-90">Carteira</span>
                        <span className="text-[30px] font-black leading-none">{carteiraCents === null ? '—' : brl(carteiraCents)}</span>
                    </div>
                    {convitesNode}
                </div>
            }
        >
            {/* 1. SALDO RESGATÁVEL (só aparece quando há saldo) com o "!" (nível, indicações e regras ficam lá dentro) */}
            {saldo > 0 && (
            <div className="rounded-xl p-4 flex flex-col gap-2" style={{ background: `linear-gradient(140deg, ${GREEN}, #15803d)`, color: '#fff' }}>
                <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-black uppercase opacity-90">Saldo resgatável</span>
                    <InfoButton ativo={regraAberta} onClick={() => setRegraAberta((v) => !v)} />
                </div>
                <span className="text-[30px] font-black leading-none">{d ? brl(saldo) : '—'}</span>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.3)' }}>
                    <div className="h-full rounded-full" style={{ width: `${pctSaldo}%`, background: '#fff' }} />
                </div>
                <div className="flex items-center justify-between gap-2 text-[12px] opacity-95">
                    <span>{d?.pending_cashout ? 'Saque em análise' : d?.can_cashout ? 'Pode sacar por Pix' : `Faltam ${brl(faltam)} para sacar por Pix`}</span>
                    <span>Esperando: <b>{brl(esperandoCents)}</b></span>
                </div>
            </div>
            )}

            {/* 2. CARTEIRA (sempre aparece): saldo, barra até o saque e o "!" com quando libera */}
            <div className="rounded-xl p-4 flex flex-col gap-3" style={{ background: 'linear-gradient(140deg, #16a34a, #7c3aed)', boxShadow: '0 12px 30px -12px #16a34a88', color: '#fff' }}>
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase opacity-90">Carteira</span>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full" style={{ background: 'rgba(255,255,255,0.22)', color: '#fff' }}>Meu crédito</span>
                </div>
                <span className="text-[30px] font-black leading-none">{carteiraCents === null ? '—' : brl(carteiraCents)}</span>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.3)' }}>
                    <div className="h-full rounded-full" style={{ width: `${pctCarteira}%`, background: '#fff' }} />
                </div>
                <div className="flex items-center gap-2 text-[12px] opacity-95">
                    <span className="flex-1">{faltaCarteira > 0 ? `O saque libera a partir de ${brl(MIN_SAQUE_CARTEIRA_CENTS)}.` : 'Você já pode sacar por Pix.'}</span>
                    <button
                        type="button"
                        onClick={() => setCarteiraAberta((v) => !v)}
                        aria-expanded={carteiraAberta}
                        aria-label="Quando a carteira libera o saque"
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black flex-shrink-0"
                        style={{ background: carteiraAberta ? '#fff' : 'rgba(255,255,255,0.25)', color: carteiraAberta ? '#16a34a' : '#fff' }}
                    >!</button>
                </div>
                {carteiraAberta && (
                    <div className="rounded-xl p-3 text-[12px] leading-snug" style={{ background: 'rgba(255,255,255,0.16)' }}>
                        {faltaCarteira > 0
                            ? <>Faltam <b>{brl(faltaCarteira)}</b> para o saque por Pix. A carteira junta as comissões de quem você indicou e as recompensas das missões. Ao chegar a {brl(MIN_SAQUE_CARTEIRA_CENTS)}, o saque libera.</>
                            : <>Sua carteira já passou de {brl(MIN_SAQUE_CARTEIRA_CENTS)}. Você pode pedir o saque por Pix.</>}
                    </div>
                )}
            </div>

            {regraAberta && (
                <div className="rounded-xl p-3 text-[12px] leading-snug flex flex-col gap-4" style={box}>
                    {/* NÍVEL: fica dentro do "!" */}
                    <div className="flex flex-col gap-2">
                        <div className="flex items-baseline justify-between gap-2">
                            <span className="font-black uppercase text-[10px]" style={muted}>Seu nível</span>
                            <span className="text-[13px] font-black" style={{ color: PURPLE }}>Nível {progresso} de 100</span>
                        </div>
                        <div className="relative h-2 rounded-full overflow-hidden" style={{ background: colors.border }}>
                            <div className="h-full rounded-full" style={{ width: `${progresso}%`, background: PURPLE }} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-black" style={{ color: colors.textPrimary }}>{graduacaoNome}{percentualGrad !== null ? ` · ${percentualGrad}% de comissão` : ''}</span>
                            <span style={muted}>
                                {proxNome ? `${100 - progresso}% para ${proxNome}` : 'graduação máxima'}
                            </span>
                        </div>
                    </div>

                    {/* INDICAÇÕES: o destaque. O teto diário vem do banco (credit_settings.daily_cap_cents) */}
                    <div className="flex flex-col gap-2 pt-3" style={{ borderTop: `1px solid ${colors.border}` }}>
                        <span className="font-black text-[14px]" style={{ color: colors.textPrimary }}>Ganhe indicando</span>
                        <span style={{ color: colors.textPrimary }}>
                            Não há limite de quantas pessoas você pode indicar. Com as indicações que atenderem aos critérios, o limite é de{tetoDiarioCents !== null && <> <b>{brl(tetoDiarioCents)} por dia</b></>}{tetoDiarioCents !== null && tetoMensalIndicacaoCents !== null && ' e '}{tetoMensalIndicacaoCents !== null && <><b>{brl(tetoMensalIndicacaoCents)} por mês</b></>}. O limite existe para proteger a plataforma contra golpes.
                        </span>
                        <div className="flex flex-col gap-1.5 pt-1">
                            <div className="flex items-start justify-between gap-2 rounded-lg px-2.5 py-2" style={{ background: colors.background }}>
                                <span style={{ color: colors.textPrimary }}><b>Pessoa indicada</b><br />{valorPessoa > 0 ? `${brl(valorPessoa)} quando a pessoa completa o cadastro, faz a 1ª compra e cumpre 2 missões.` : 'Valor definido pelo iUser.'}</span>
                            </div>
                            <div className="flex items-start justify-between gap-2 rounded-lg px-2.5 py-2" style={{ background: colors.background }}>
                                <span style={{ color: colors.textPrimary }}><b>Loja indicada</b><br />Comissão sobre a taxa do iUser nas vendas dela, por 12 meses.</span>
                            </div>
                        </div>
                        {percentualGrad !== null && <span style={muted}>O percentual da sua graduação ({percentualGrad}%) vale sobre a comissão de cada indicado.</span>}
                    </div>

                    {/* MISSÕES: dito uma vez só */}
                    <div className="flex flex-col gap-1.5 pt-3" style={{ borderTop: `1px solid ${colors.border}` }}>
                        <span className="font-black text-[14px]" style={{ color: colors.textPrimary }}>Missões</span>
                        {d?.monthly_cap_cents != null && <span style={muted}>As missões que se repetem somam até {brl(d.monthly_cap_cents)} por mês.</span>}
                    </div>

                    {/* SAQUE */}
                    <div className="flex flex-col gap-1.5 pt-3" style={{ borderTop: `1px solid ${colors.border}` }}>
                        <span className="font-black text-[14px]" style={{ color: colors.textPrimary }}>Saque</span>
                        <span style={muted}>Pix a partir de {brl(minimo)}. O valor pendente vira saldo depois de 7 dias sem estorno.</span>
                    </div>
                </div>
            )}

            {/* 3. CONVITES: os dois botões de convidar (também aparecem com o cartão fechado) */}
            {convitesNode}

            {/* 4. CONVIDADOS iUSER: fileira na horizontal; "ver a rede" abre a página completa */}
            <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Convidados iUser</span>
                    <Link href="/comissoes" className="text-[11px] font-black underline" style={{ color: PURPLE }}>
                        {totalConvidados} {totalConvidados === 1 ? 'pessoa' : 'pessoas'} · ver a rede
                    </Link>
                </div>
                {convidados.length === 0 && (
                    <span className="text-[12px]" style={muted}>Você ainda não convidou ninguém. Use os botões acima para convidar.</span>
                )}
                <div className="flex gap-2 overflow-x-auto pb-1 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {convidados.map((c) => (
                        <div key={c.nome} className="snap-start shrink-0 w-[168px] rounded-xl p-3 flex flex-col gap-1.5" style={box}>
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center text-[11px] font-black" style={{ background: colors.border, color: colors.textPrimary }}>{c.inicial}</span>
                                <span className="min-w-0 text-[12px] font-black truncate" style={{ color: colors.textPrimary }}>{c.nome}{c.tipo === 'loja' ? ' · loja' : ''}</span>
                            </div>
                            <span className="text-[11px] leading-tight" style={muted}>{c.situacao}</span>
                            <span className="mt-auto self-start"><EstadoTag estado={c.estado} valor={c.valorCents} /></span>
                        </div>
                    ))}
                </div>
            </div>

            {/* 5. CONQUISTAS ÚNICAS: grade, pagam uma vez, fora do sorteio */}
            <div className="flex flex-col gap-2">
                <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Conquistas únicas</span>
                <div className="grid grid-cols-2 gap-2">
                    {conquistas.map((c) => (
                        <div key={c.label} className="rounded-xl p-3 flex flex-col gap-2" style={box}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center text-[11px] font-black text-white" style={{ background: c.feita ? GREEN : colors.border }}>{c.feita ? '✓' : ''}</span>
                                {c.feita && !c.pago
                                    ? <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: `${PURPLE}1f`, color: PURPLE }}>Cumprido</span>
                                    : <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: `${GREEN}1f`, color: GREEN }}>+ {brl(c.cents)}</span>}
                            </div>
                            <span className="text-[12px] font-bold leading-tight" style={{ color: c.feita ? colors.textSecondary : colors.textPrimary, textDecoration: c.feita && c.pago ? 'line-through' : 'none' }}>{c.label}</span>
                            {c.feita && !c.pago && <span className="text-[10px]" style={muted}>Cumprido. O valor entra quando o programa de crédito abrir.</span>}
                            {!c.feita && <span className="mt-auto self-start"><FazerBotao href={c.href} colors={colors} /></span>}
                        </div>
                    ))}
                </div>
            </div>

            {/* 6. MISSÕES DIÁRIAS: grade; os dois planos sempre + 3 sorteadas por dia; a ordem troca por dia */}
            <div className="flex flex-col gap-2">
                <div>
                    <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Missões diárias</span>
                    <p className="text-[11px]" style={muted}>Troca todo dia. Os dois planos aparecem sempre.</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    {ordemDiaria.map((code) => {
                        if (code === 'pre' || code === 'pos') {
                            return dados ? (
                                <PlanoItem key={code} tipo={code} dados={dados} colors={colors} compacto onConvidar={convidar} />
                            ) : null
                        }
                        const rule = regras.find((r) => r.code === code)
                        const info = INFO[code]
                        if (!rule || !info) return null
                        const href = info.href.startsWith('#') ? '/comissoes' : info.href
                        return (
                            <div key={code} className="rounded-xl p-3 flex flex-col gap-1.5 h-full" style={box}>
                                <TituloComExclamacao titulo={rule.label} descricao={info.how} colors={colors} />
                                <div className="mt-auto pt-1">
                                    <p className="text-[18px] font-black leading-none" style={{ color: GREEN }}>{brl(rule.amount_cents)}</p>
                                    <p className="text-[10px] font-bold uppercase mt-0.5" style={muted}>{info.unit}</p>
                                </div>
                                <Link href={href} className="self-start h-8 px-3 rounded-full flex items-center text-[11px] font-black text-white" style={{ background: PURPLE }}>{info.cta}</Link>
                            </div>
                        )
                    })}
                </div>
                <Link href="/comissoes" className="h-10 rounded-full flex items-center justify-center text-[13px] font-black text-white" style={{ background: PURPLE }}>Lista de missões</Link>
            </div>

            {/* 7. MISSÕES DE CRÉDITO: só aparecem quando a plataforma chega ao número de planos pagos e o saldo da Asaas cobre */}
            {gate?.missions_open && (
            <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Missões diárias</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    {missoes.map((m) => (
                        <div key={m.label} className="rounded-xl p-3 flex flex-col gap-1.5" style={box}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center text-[11px] font-black text-white" style={{ background: m.feita ? GREEN : colors.border }}>{m.feita ? '✓' : ''}</span>
                                <MissaoTag m={m} />
                            </div>
                            <span className="text-[12px] font-bold leading-tight" style={{ color: m.feita ? colors.textSecondary : colors.textPrimary, textDecoration: m.feita ? 'line-through' : 'none' }}>
                                {m.label}
                                {m.progresso && !m.feita && <span className="block text-[10px] font-bold" style={muted}>{m.progresso}</span>}
                            </span>
                            {!m.feita && <span className="mt-auto self-start"><FazerBotao href={m.href} colors={colors} /></span>}
                        </div>
                    ))}
                </div>
                <div className="flex flex-col gap-1.5 pt-1">
                    <span className="text-[12px] font-black" style={{ color: colors.textPrimary }}>Quando acontecer</span>
                    <span className="text-[11px]" style={muted}>Pagam quando você fizer a ação. Entram no teto mensal de missões que se repetem.</span>
                    <div className="grid grid-cols-2 gap-1.5">
                        {eventos.map((e) => (
                            <div key={e.label} className="rounded-lg px-3 py-2 flex flex-col gap-1" style={box}>
                                <span className="text-[11px] font-bold leading-tight" style={{ color: colors.textPrimary }}>{e.label}</span>
                                <span className="text-[10px]" style={muted}>{e.nota}</span>
                                <div className="mt-auto flex items-center justify-between gap-1">
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full" style={{ background: `${GREEN}1f`, color: GREEN }}>+ {brl(e.cents)}</span>
                                    {e.href && <FazerBotao href={e.href} colors={colors} />}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                <p className="text-[11px]" style={muted}>
                    Missões com R$ vão para o saldo resgatável. Missões só com pontos aparecem no Outdoor e não viram dinheiro.
                </p>
            </div>
            )}
        </DashboardSection>
    )
}

function EstadoTag({ estado, valor }: { estado: Estado; valor: number }) {
    const cfg: Record<Estado, { cor: string; texto: string }> = {
        cadastrado: { cor: '#71717a', texto: 'aguarda compra' },
        esperando: { cor: AMBER, texto: `${brl(valor)} esperando` },
        concluindo: { cor: AMBER, texto: `${brl(valor)} concluindo` },
        liberado: { cor: GREEN, texto: `${brl(valor)} liberado ✓` },
    }
    const c = cfg[estado]
    return <span className="text-[11px] font-black px-2 py-0.5 rounded-full flex-shrink-0 text-right" style={{ background: `${c.cor}1f`, color: c.cor }}>{c.texto}</span>
}

function InfoButton({ ativo, onClick }: { ativo: boolean; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label="Teto e regras do saldo"
            aria-expanded={ativo}
            className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center text-[12px] font-black"
            style={{ background: ativo ? '#fff' : 'transparent', color: ativo ? GREEN : '#fff', border: '1.5px solid #fff' }}
        >
            !
        </button>
    )
}

function MissaoTag({ m }: { m: Missao }) {
    if (m.tipo === 'saldo') {
        return <span className="text-[11px] font-black px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: `${GREEN}1f`, color: GREEN }}>{m.nivel ? `${m.nivel} · ` : ''}+ {brl(m.cents ?? 0)}</span>
    }
    if (m.tipo === 'bonus') {
        return <span className="text-[11px] font-black px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: `${PURPLE}1f`, color: PURPLE }}>bônus{m.pts ? ` · +${m.pts} pts` : ''}</span>
    }
    return <span className="text-[11px] font-black px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: `${ORANGE}1f`, color: ORANGE }}>+{m.pts} pts</span>
}
