'use client'
// src/components/ProfileDashboard/CreditPanelCard.tsx — PRÉVIA do card "Meu crédito" no painel do perfil (desenho, 08/12/2026).
// Modelo LIGADO: NÍVEL (1 a 100, o jogo) → GRADUAÇÃO (faixa de níveis) → PERCENTUAL (da graduação).
// Entrada por indicado: R$ 1 esperando no cadastro verificado; +R$ 1 na 1ª compra; liberado só com a compra concluída.
// Loja indicada: comissão por tempo (12 meses), com contagem regressiva. Teto MENSAL de missões repetíveis = R$ 2 por pessoa (08/12/2026).
// Tudo é EXEMPLO, exceto o saldo, que vem de get_my_credit_dashboard.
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
const TETO_MISSOES_DIA_CENTS = 3 // missões do dia pagam no máximo R$ 0,03 por dia (R$ 0,90 por mês, dentro do teto de R$ 2)
const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

type Dashboard = { balance_cents: number; cashout_min_cents: number; can_cashout: boolean; pending_cashout: boolean }
type Gate = { paid_plans: number; threshold: number; missions_open: boolean }
const MIN_SAQUE_CARTEIRA_CENTS = 10000 // saque da carteira a partir de R$ 100 (decisão 08/12/2026: não é mais R$ 20)
type Missao = { label: string; tipo: 'saldo' | 'bonus' | 'pontos'; nivel?: Nivel; cents?: number; pts?: number; feita: boolean; progresso?: string; href: string }
type Nivel = 'Fácil' | 'Médio' | 'Difícil'

// GRADUAÇÃO: faixas de NÍVEL (1 a 100) com o percentual de comissão. Uma só fonte para tudo.
const GRADUACOES = [
    { nome: 'Bronze', de: 1, ate: 25, percentual: 25 },
    { nome: 'Prata', de: 26, ate: 50, percentual: 30 },
    { nome: 'Ouro', de: 51, ate: 70, percentual: 35 },
    { nome: 'Platina', de: 71, ate: 85, percentual: 40 },
    { nome: 'Diamante', de: 86, ate: 100, percentual: 45 },
]

// EXEMPLOS (até o banco existir).
const EXEMPLO_NIVEL = 34
const TETO_MENSAL_MISSOES_CENTS = 200 // teto mensal de missões repetíveis por pessoa (credit_settings.monthly_cap_cents)
const EXEMPLO_ESPERANDO_CENTS = 300 // R$ 1 (Rafa) + R$ 2 (Ana, compra concluindo)
const EXEMPLO_TOTAL_CONVIDADOS = 3

type Estado = 'cadastrado' | 'esperando' | 'concluindo' | 'liberado'
type Convidado = {
    nome: string; inicial: string; tipo: 'pessoa' | 'loja'
    situacao: string; estado: Estado; valorCents: number
    validade?: { ate: string; faltaMeses: number }
}
const EXEMPLO_CONVIDADOS: Convidado[] = [
    { nome: 'Ana Silva', inicial: 'A', tipo: 'pessoa', situacao: 'comprou · compra em conclusão', estado: 'concluindo', valorCents: 200 },
    { nome: 'Rafa Lima', inicial: 'R', tipo: 'pessoa', situacao: 'cadastro verificado · falta a 1ª compra', estado: 'esperando', valorCents: 100 },
    { nome: 'Lia Costa', inicial: 'L', tipo: 'pessoa', situacao: 'fez 1 corrida', estado: 'liberado', valorCents: 200 },
    { nome: 'Loja da Ana', inicial: 'L', tipo: 'loja', situacao: 'loja indicada · vendas em andamento', estado: 'liberado', valorCents: 340, validade: { ate: '12/12/2027', faltaMeses: 11 } },
]

// Missões diárias (decisão 08/12/2026): 9 por dia. Só 3 pagam, 1 centavo cada (R$ 0,03 por dia = R$ 0,90 por mês),
// e as demais dão só pontos/bônus. O sorteio do dia nunca passa de R$ 0,03 (teto por construção, conferido em código).
type Pool = { label: string; tipo: Missao['tipo']; nivel?: Nivel; cents?: number; pts?: number; progresso?: string; href: string }
const TETO_DIA_CHECADO = TETO_MISSOES_DIA_CENTS
// SÓ entram aqui ações que QUALQUER pessoa consegue fazer todo dia (sem depender de produto, venda ou corrida).
const POOL_FACIL: Pool[] = [
    { label: 'Curtir 1 Flash', tipo: 'saldo', nivel: 'Fácil', cents: 1, href: '/flash' },
    { label: 'Seguir 1 pessoa nova', tipo: 'saldo', nivel: 'Fácil', cents: 1, href: '/social' },
    { label: 'Ver 3 perfis do iUser', tipo: 'saldo', nivel: 'Fácil', cents: 1, href: '/social' },
    { label: 'Comentar em 1 Flash', tipo: 'saldo', nivel: 'Fácil', cents: 1, href: '/flash' },
    { label: 'Seguir 3 pessoas', tipo: 'saldo', nivel: 'Fácil', cents: 1, progresso: '1 de 3', href: '/social' },
    { label: 'Ver o Radar de hoje', tipo: 'saldo', nivel: 'Fácil', cents: 1, href: '/radar' },
]
// Médias: só pontos do Outdoor (sem R$), para não estourar o teto mensal de R$ 2.
const POOL_MEDIO: Pool[] = [
    { label: 'Publicar 1 Flash', tipo: 'pontos', nivel: 'Médio', pts: 3, href: '/flash?novo=1' },
    { label: 'Compartilhar 1 loja, produto ou serviço', tipo: 'pontos', nivel: 'Médio', pts: 3, href: '/comprar' },
    { label: 'Salvar 1 item nos favoritos', tipo: 'pontos', nivel: 'Médio', pts: 2, href: '/comprar' },
    { label: 'Visitar 1 loja que você ainda não conhece', tipo: 'pontos', nivel: 'Médio', pts: 2, href: '/lojas' },
]
// Sem R$: contam para o dia certo do bônus e para os pontos do Outdoor.
const POOL_SEM_VALOR: Pool[] = [
    { label: 'Visitar o Social', tipo: 'bonus', pts: 2, href: '/social' },
    { label: 'Abrir o Outdoor e ver seu placar', tipo: 'pontos', pts: 1, href: '/painel-perfil' },
]
// QUANDO ACONTECER: pagam quando a ação acontece (ex.: produto novo, corrida, venda). Ficam fora do sorteio diário.
// Se acontecer, entram no teto mensal de missões que se repetem (R$ 2 por mês).
const EVENTOS: { label: string; cents: number; nota: string; href?: string }[] = [
    { label: 'Adicionar 1 produto', cents: 15, nota: 'paga a taxa de R$ 0,50 do Pós-pago', href: '/criar-loja' },
    { label: 'Publicar 1 produto ou serviço', cents: 15, nota: 'paga a taxa de R$ 0,50 do Pós-pago', href: '/meus-servicos' },
    { label: 'Fazer 1 corrida concluída', cents: 20, nota: 'quando acontecer', href: '/pedir-motorista' },
    { label: 'Receber 1 avaliação de 5 estrelas', cents: 25, nota: 'quando acontecer' },
    { label: 'Avaliar 1 compra ou corrida', cents: 5, nota: 'uma vez por compra', href: '/atividade?aba=pedidos' },
    { label: 'Responder 5 pedidos ou mensagens', cents: 8, nota: 'quando acontecer', href: '/conversas' },
    { label: 'Atender 1 cliente novo', cents: 8, nota: 'quando acontecer', href: '/conversas' },
    { label: 'Convidar 1 pessoa que se cadastra', cents: 10, nota: 'pela indicação verificada', href: '/comissoes' },
    { label: 'Completar a descrição do perfil', cents: 6, nota: 'uma vez', href: '/painel-perfil' },
]
// Conquistas únicas: pagam uma vez na vida, fora do sorteio.
const CONQUISTAS_UNICAS: { label: string; cents: number; feita: boolean; href: string }[] = [
    { label: 'Completar o cadastro do veículo (selfie, foto e Pix)', cents: 1000, feita: true, href: '/painel-motorista?aba=veiculo' },
    { label: 'Completar o cadastro da loja', cents: 1000, feita: false, href: '/criar-loja' },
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

// Sorteio determinístico por dia (mesmo resultado para a mesma pessoa em qualquer aparelho).
function gerador(semente: number): () => number {
    let a = (semente * 2654435761) >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

function sortear<T>(lista: T[], n: number, r: () => number): T[] {
    const copia = [...lista]
    const escolhidos: T[] = []
    while (escolhidos.length < n && copia.length > 0) {
        const i = Math.floor(r() * copia.length)
        escolhidos.push(copia.splice(i, 1)[0])
    }
    return escolhidos
}

// Dia: 3 fáceis (pagam 1 centavo cada) + 4 médias (só pontos) + 2 sem valor = 9 missões.
// Se o sorteio passar de R$ 0,03 (não deve, por causa dos valores), refaz com outra semente.
function missoesDoDia(idx: number): Missao[] {
    for (let tentativa = 0; tentativa < 20; tentativa++) {
        const r = gerador(idx * 31 + tentativa + 1)
        const escolhidas = [
            ...sortear(POOL_FACIL, 3, r),
            ...sortear(POOL_MEDIO, 4, r),
            ...sortear(POOL_SEM_VALOR, 2, r),
        ]
        const soma = escolhidas.reduce((acc, m) => acc + (m.cents ?? 0), 0)
        if (soma <= TETO_DIA_CHECADO) {
            return escolhidas.map((p) => ({ ...p, feita: r() < 0.35 }))
        }
    }
    return []
}

function relogioAte(agora: number): string {
    const proxima = ANCORA_TROCA + (indiceDoDia(agora) + 1) * DIA_MS
    const s = Math.max(0, Math.floor((proxima - agora) / 1000))
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
    return [h, m, sec].map((n) => String(n).padStart(2, '0')).join(':')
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
    const dados = usePlanosIndicacao()
    const { profileSlug } = useProfile()

    useEffect(() => {
        let alive = true
        void supabase.rpc('get_my_credit_dashboard').then(({ data, error }) => {
            if (!alive) return
            if (error || !data) { setFailed(true); return }
            setD(data as Dashboard)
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

    // Nível → graduação → percentual (uma só fonte)
    const graduacao = GRADUACOES.find((g) => EXEMPLO_NIVEL >= g.de && EXEMPLO_NIVEL <= g.ate) ?? GRADUACOES[0]
    const idxGrad = GRADUACOES.indexOf(graduacao)
    const proxGrad = GRADUACOES[idxGrad + 1]
    const pctNivel = Math.round((EXEMPLO_NIVEL / 100) * 100)

    const missoes = missoesDoDia(indiceDoDia(agora ?? ANCORA_TROCA))
    const feitasHoje = missoes.filter((m) => m.feita).length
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
                    <span>Esperando: <b>{brl(EXEMPLO_ESPERANDO_CENTS)}</b></span>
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
                            <span className="text-[13px] font-black" style={{ color: PURPLE }}>Nível {EXEMPLO_NIVEL} de 100</span>
                        </div>
                        <div className="relative h-2 rounded-full overflow-hidden" style={{ background: colors.border }}>
                            <div className="h-full rounded-full" style={{ width: `${pctNivel}%`, background: PURPLE }} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-black" style={{ color: colors.textPrimary }}>{graduacao.nome} · {graduacao.percentual}% de comissão</span>
                            <span style={muted}>
                                {proxGrad ? `faltam ${proxGrad.de - EXEMPLO_NIVEL} níveis para ${proxGrad.nome} (${proxGrad.percentual}%)` : 'graduação máxima'}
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
                                <span style={{ color: colors.textPrimary }}><b>Pessoa indicada</b><br />R$ 1 quando o cadastro é verificado. + R$ 1 na 1ª compra concluída.</span>
                            </div>
                            <div className="flex items-start justify-between gap-2 rounded-lg px-2.5 py-2" style={{ background: colors.background }}>
                                <span style={{ color: colors.textPrimary }}><b>Loja indicada</b><br />Comissão sobre a taxa do iUser nas vendas dela, por 12 meses.</span>
                            </div>
                        </div>
                        <span style={muted}>O percentual da sua graduação ({graduacao.percentual}%) vale sobre a comissão de cada indicado.</span>
                    </div>

                    {/* MISSÕES: dito uma vez só */}
                    <div className="flex flex-col gap-1.5 pt-3" style={{ borderTop: `1px solid ${colors.border}` }}>
                        <span className="font-black text-[14px]" style={{ color: colors.textPrimary }}>Missões</span>
                        <span style={muted}>As missões que se repetem somam até {brl(TETO_MENSAL_MISSOES_CENTS)} por mês.</span>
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
                        {EXEMPLO_TOTAL_CONVIDADOS} pessoas · ver a rede
                    </Link>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {EXEMPLO_CONVIDADOS.map((c) => (
                        <div key={c.nome} className="snap-start shrink-0 w-[168px] rounded-xl p-3 flex flex-col gap-1.5" style={box}>
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center text-[11px] font-black" style={{ background: colors.border, color: colors.textPrimary }}>{c.inicial}</span>
                                <span className="min-w-0 text-[12px] font-black truncate" style={{ color: colors.textPrimary }}>{c.nome}{c.tipo === 'loja' ? ' · loja' : ''}</span>
                            </div>
                            <span className="text-[11px] leading-tight" style={muted}>{c.situacao}</span>
                            {c.validade && (
                                <span className="text-[10px] leading-tight font-bold" style={{ color: PURPLE }}>vale até {c.validade.ate}</span>
                            )}
                            <span className="mt-auto self-start"><EstadoTag estado={c.estado} valor={c.valorCents} /></span>
                        </div>
                    ))}
                </div>
            </div>

            {/* 5. CONQUISTAS ÚNICAS: grade, pagam uma vez, fora do sorteio */}
            <div className="flex flex-col gap-2">
                <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Conquistas únicas</span>
                <div className="grid grid-cols-2 gap-2">
                    {CONQUISTAS_UNICAS.map((c) => (
                        <div key={c.label} className="rounded-xl p-3 flex flex-col gap-2" style={box}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center text-[11px] font-black text-white" style={{ background: c.feita ? GREEN : colors.border }}>{c.feita ? '✓' : ''}</span>
                                <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: `${GREEN}1f`, color: GREEN }}>+ {brl(c.cents)}</span>
                            </div>
                            <span className="text-[12px] font-bold leading-tight" style={{ color: c.feita ? colors.textSecondary : colors.textPrimary, textDecoration: c.feita ? 'line-through' : 'none' }}>{c.label}</span>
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
                    <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Missões de hoje · sorteio</span>
                    <span className="text-[11px] font-black flex items-center gap-1 px-2 py-0.5 rounded-full" style={{ background: `${PURPLE}1a`, color: PURPLE }} title="Tempo até as missões trocarem">
                        ⏱ troca em {agora ? relogioAte(agora) : '--:--:--'}
                    </span>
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
                        {EVENTOS.map((e) => (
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
                    {feitasHoje} de {missoes.length} feitas. Missões com R$ vão para o saldo resgatável. Missões só com pontos aparecem no Outdoor e não viram dinheiro.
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
