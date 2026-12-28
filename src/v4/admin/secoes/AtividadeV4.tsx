'use client'
// Atividade (Administrador, v4): quem está no iUser agora e por onde passou — cadastrados e anônimos, últimos 30 dias.
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { X, Search, Eye, Calendar, TrendingUp, Users, UserCheck, UserX, BarChart3 } from 'lucide-react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, GRADIENTE, quandoAcon } from '../paletaAdmin'
import { Cartao, Titulo, Vazio, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'

interface Visitante {
    key: string
    userId: string | null
    anonymousId: string
    profile: { name: string | null; profileSlug: string | null; avatarUrl: string | null; createdAt: string | null; invitedBy: { name: string | null; profileSlug: string | null } | null } | null
    visits: number
    lastSeen: string
    firstSeen: string
    online: boolean
    referrer: string | null
    steps: { path: string; count: number; at: string }[]
}
interface Resumo {
    onlineNow: number; last24hUnique: number; last7dUnique: number; last30dUnique: number
    registeredUnique: number; anonymousUnique: number; totalVisits30d: number
    topPaths: { path: string; count: number }[]
    daily: { date: string; count: number }[]
    visitors: Visitante[]; visitorsTotal: number
}
type Janela = 'online' | '24h' | '7d' | '30d'
const TITULO_JANELA: Record<Janela, string> = { online: 'Online agora', '24h': 'Últimas 24 horas', '7d': 'Últimos 7 dias', '30d': 'Últimos 30 dias' }

const ROTULOS: Record<string, string> = {
    '': 'Abriu a home', inicio: 'Abriu a home', carrinho: 'Abriu o carrinho', compromissos: 'Abriu a agenda', compromisso: 'Viu um compromisso',
    planos: 'Viu os planos', radar: 'Abriu o radar', social: 'Abriu o social', publicacoes: 'Viu as publicações', comunidade: 'Abriu a comunidade',
    convite: 'Abriu um convite', cadastrar: 'Abriu o cadastro', login: 'Abriu o login', 'criar-loja': 'Estava criando uma loja',
    'criar-loja-com-cadastro': 'Estava criando uma loja e a conta', 'pedir-motorista': 'Pediu um motorista', 'aceitar-corridas': 'Viu corridas pra aceitar',
    'minhas-corridas': 'Viu as suas corridas', 'acompanhar-corrida': 'Acompanhou uma corrida', 'painel-motorista': 'Abriu o painel do motorista',
    'painel-prestador': 'Abriu o painel do prestador', 'solicitar-servico': 'Pediu um serviço', 'procurar-servico': 'Procurou um serviço',
    pedidos: 'Viu os pedidos', 'lojas-em-destaque': 'Viu as lojas em destaque', lojas: 'Viu as lojas', administrador: 'Abriu a administração',
}
function descreverRota(caminho: string): { rotulo: string; detalhe: string | null } {
    const limpo = caminho.split('?')[0].replace(/\/+$/, '')
    const partes = limpo.split('/').filter(Boolean)
    const primeiro = partes[0] || ''
    if (ROTULOS[primeiro] !== undefined && (partes.length <= 1 || ['compromissos', 'planos', 'lojas', 'publicacoes', 'comunidade', 'acompanhar-corrida', 'compromisso'].includes(primeiro))) {
        return { rotulo: ROTULOS[primeiro], detalhe: partes.length > 1 ? `/${partes.slice(1).join('/')}` : null }
    }
    if (partes.length === 1) return { rotulo: 'Viu um perfil ou loja', detalhe: `/${primeiro}` }
    if (partes.length >= 2) return { rotulo: 'Viu um produto, serviço ou publicação', detalhe: limpo }
    return { rotulo: limpo || 'Abriu a home', detalhe: null }
}
function deOndeVeio(ref: string | null): string | null {
    if (!ref) return null
    try {
        const u = new URL(ref)
        const host = u.hostname.replace(/^www\./, '')
        const convite = u.searchParams.get('ref')
        if (host.includes('iuser.com.br') || host === 'localhost') {
            if (convite) return `pelo link de convite de @${convite.replace(/^@/, '')}`
            return u.pathname === '/' ? 'de dentro do iUser (home)' : `de dentro do iUser (${u.pathname})`
        }
        const conhecidos: [string, string][] = [['google.', 'do Google'], ['instagram.', 'do Instagram'], ['facebook.', 'do Facebook'], ['wa.me', 'do WhatsApp'], ['whatsapp.', 'do WhatsApp'], ['tiktok.', 'do TikTok']]
        const achou = conhecidos.find(([k]) => host.includes(k))
        return achou ? achou[1] : `de ${host}`
    } catch { return ref }
}

export default function AtividadeV4() {
    const router = useRouter()
    const cor = useCorAdmin()
    const [resumo, setResumo] = useState<Resumo | null>(null)
    const [expandidos, setExpandidos] = useState<Set<string>>(new Set())
    const [janela, setJanela] = useState<Janela | null>(null)

    const carregar = useCallback(async () => {
        try { setResumo(await callAdminApi<Resumo>('/api/admin/activity/summary')) }
        catch (e: any) { toast.error(e?.message || 'Erro ao carregar atividade') }
    }, [])
    useEffect(() => {
        void carregar()
        const t = setInterval(() => { void carregar() }, 30000)
        return () => clearInterval(t)
    }, [carregar])

    if (!resumo) return <Esqueleto className="h-60 w-full rounded-3xl" />

    const pctCad = resumo.registeredUnique + resumo.anonymousUnique > 0 ? Math.round((resumo.registeredUnique / (resumo.registeredUnique + resumo.anonymousUnique)) * 100) : 0
    const maxDia = Math.max(...resumo.daily.map((d) => d.count), 1)
    const maxCaminho = Math.max(...resumo.topPaths.map((p) => p.count), 1)

    const numero = (icone: React.ReactNode, rotulo: string, valor: number, j: Janela) => (
        <button onClick={() => setJanela(j)} className="rounded-2xl p-3 text-left active:scale-95" style={{ background: cor.borda }}>
            <span className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: cor.sub }}>{icone}{rotulo}</span>
            <span className="block text-[22px] font-black mt-0.5" style={{ color: cor.texto }}>{valor}</span>
        </button>
    )

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <div className="flex items-center gap-3">
                    <span className="w-11 h-11 rounded-2xl flex items-center justify-center text-white" style={{ background: GRADIENTE }}><BarChart3 size={22} /></span>
                    <Titulo sub="Todo mundo que entra no site, cadastrado ou não — últimos 30 dias">Atividade no iUser</Titulo>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    {numero(<Eye size={12} />, 'Online', resumo.onlineNow, 'online')}
                    {numero(<Calendar size={12} />, 'Últimas 24h', resumo.last24hUnique, '24h')}
                    {numero(<TrendingUp size={12} />, '7 dias', resumo.last7dUnique, '7d')}
                    {numero(<Users size={12} />, '30 dias', resumo.last30dUnique, '30d')}
                </div>
                <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10.5px] font-black uppercase tracking-wider" style={{ color: cor.sub }}><span>Cadastrados x anônimos (30 dias)</span><span>{pctCad}% cadastrados</span></div>
                    <div className="h-2.5 rounded-full overflow-hidden" style={{ background: cor.borda }}><div style={{ width: `${pctCad}%`, background: GRADIENTE, height: '100%' }} /></div>
                    <div className="flex gap-4 text-[11.5px]" style={{ color: cor.sub }}>
                        <span className="flex items-center gap-1"><UserCheck size={13} color={cor.verde} /> {resumo.registeredUnique} cadastrados</span>
                        <span className="flex items-center gap-1"><UserX size={13} color={cor.vermelho} /> {resumo.anonymousUnique} anônimos</span>
                    </div>
                </div>
                <div>
                    <p className="text-[12px] font-black mb-2" style={{ color: cor.texto }}>Visitas por dia</p>
                    <div className="flex items-end gap-1 h-20">
                        {resumo.daily.map((d) => (
                            <div key={d.date} className="flex-1 flex flex-col items-center">
                                <div className="w-full rounded-t" style={{ height: `${Math.max((d.count / maxDia) * 100, 2)}%`, background: d.count > 0 ? GRADIENTE : '#f9731630', minHeight: 4 }} />
                                <span className="text-[8px] mt-0.5" style={{ color: cor.sub }}>{d.date.slice(5).split('-').reverse().join('/')}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </Cartao>

            <Cartao>
                <Titulo>Páginas mais visitadas</Titulo>
                {resumo.topPaths.length === 0 ? <Vazio texto="Sem dados ainda." /> : resumo.topPaths.map((p) => (
                    <div key={p.path} className="flex flex-col gap-1">
                        <div className="flex justify-between text-[11.5px]"><span className="truncate font-bold" style={{ color: cor.texto }}>{p.path}</span><span style={{ color: cor.sub }}>{p.count}</span></div>
                        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: cor.borda }}><div style={{ width: `${(p.count / maxCaminho) * 100}%`, background: GRADIENTE, height: '100%' }} /></div>
                    </div>
                ))}
            </Cartao>

            <p className="text-[11px] font-black uppercase tracking-wider px-1" style={{ color: cor.sub }}>Visitantes recentes ({resumo.visitors.length}{resumo.visitorsTotal > resumo.visitors.length ? ` de ${resumo.visitorsTotal}` : ''})</p>
            {resumo.visitors.length === 0 ? <Cartao><Vazio texto="Nenhuma visita registrada ainda." /></Cartao> : resumo.visitors.map((v) => {
                const anonimo = !v.userId
                const nome = anonimo ? `Visitante anônimo #${v.anonymousId.slice(0, 5)}` : v.profile?.name || (v.profile?.profileSlug ? `@${v.profile.profileSlug}` : 'Usuário')
                const aberto = expandidos.has(v.key)
                const itens: { at: string; criada?: boolean; rotulo?: string; detalhe?: string | null; qtd?: number }[] = v.steps.map((s) => {
                    const d = descreverRota(s.path)
                    return { at: s.at, rotulo: d.rotulo, detalhe: d.detalhe, qtd: s.count }
                })
                if (v.profile?.createdAt) itens.push({ at: v.profile.createdAt, criada: true })
                itens.sort((a, b) => b.at.localeCompare(a.at))
                const mostrados = aberto ? itens : itens.slice(0, 4)
                const convidadoPor = v.profile?.invitedBy
                return (
                    <Cartao key={v.key}>
                        <div className="flex items-center gap-3">
                            {v.profile?.avatarUrl ? <img src={v.profile.avatarUrl} alt="" className="w-11 h-11 rounded-full object-cover flex-shrink-0" /> : (
                                <span className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-black text-white flex-shrink-0" style={{ background: GRADIENTE }}>{anonimo ? '?' : nome.replace('@', '').charAt(0).toUpperCase()}</span>
                            )}
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{nome}</span>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold" style={{ background: anonimo ? '#ef444420' : '#10b98120', color: anonimo ? cor.vermelho : cor.verde }}>{anonimo ? 'Anônimo' : 'Cadastrado'}</span>
                                    {!anonimo && v.profile && (convidadoPor
                                        ? <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold" style={{ background: '#f9731620', color: '#f97316' }}>Convidado por @{convidadoPor.profileSlug || convidadoPor.name}</span>
                                        : <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold" style={{ background: cor.borda, color: cor.sub }}>Sem convite</span>)}
                                    {v.online && <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold" style={{ background: '#22c55e20', color: cor.verde }}>● Online</span>}
                                </div>
                                <p className="text-[11px]" style={{ color: cor.sub }}>{v.visits} {v.visits === 1 ? 'visita' : 'visitas'} · última {quandoAcon(v.lastSeen)}</p>
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5 pl-2" style={{ borderLeft: `2px solid ${cor.borda}` }}>
                            {mostrados.map((it, i) => it.criada ? (
                                <div key={`c${i}`} className="pl-3">
                                    <div className="flex justify-between gap-2"><span className="text-[12px] font-black" style={{ color: cor.verde }}>Criou a conta</span><span className="text-[10px]" style={{ color: cor.sub }}>{quandoAcon(it.at)}</span></div>
                                    <p className="text-[11px]" style={{ color: cor.sub }}>{convidadoPor ? <>Entrou pelo convite de <b>{convidadoPor.name || `@${convidadoPor.profileSlug}`}</b></> : 'Entrou sem convite de ninguém.'}</p>
                                </div>
                            ) : (
                                <div key={`${it.at}${i}`} className="flex justify-between gap-2 pl-3">
                                    <div className="min-w-0">
                                        <span className="text-[12px] font-bold" style={{ color: cor.texto }}>{it.rotulo}</span>
                                        {(it.qtd || 1) > 1 && <span className="text-[10px] font-black ml-1" style={{ color: '#f97316' }}>{it.qtd}×</span>}
                                        {it.detalhe && <span className="block text-[10px] font-mono truncate" style={{ color: cor.sub }}>{it.detalhe}</span>}
                                    </div>
                                    <span className="text-[10px] flex-shrink-0" style={{ color: cor.sub }}>{quandoAcon(it.at)}</span>
                                </div>
                            ))}
                            {itens.length > 4 && (
                                <button onClick={() => setExpandidos((p) => { const n = new Set(p); if (n.has(v.key)) n.delete(v.key); else n.add(v.key); return n })} className="pl-3 text-left text-[11px] font-black" style={{ color: '#f97316' }}>
                                    {aberto ? 'Mostrar menos' : `+ ${itens.length - 4} ações anteriores`}
                                </button>
                            )}
                        </div>
                        <p className="text-[10px]" style={{ color: cor.sub }}>{deOndeVeio(v.referrer) ? `Chegou ${deOndeVeio(v.referrer)} · ` : ''}primeira visita {quandoAcon(v.firstSeen)}</p>
                    </Cartao>
                )
            })}

            {janela && <JanelaVisitantes janela={janela} onFechar={() => setJanela(null)} onAbrirPerfil={(slug) => router.push(`/${slug}`)} />}
        </div>
    )
}

function JanelaVisitantes({ janela, onFechar, onAbrirPerfil }: { janela: Janela; onFechar: () => void; onAbrirPerfil: (slug: string) => void }) {
    const cor = useCorAdmin()
    const [lista, setLista] = useState<{ key: string; userId: string | null; anonymousId: string; profile: { name: string | null; profileSlug: string | null; avatarUrl: string | null } | null; visits: number; lastSeen: string }[] | null>(null)
    const [busca, setBusca] = useState('')
    const [filtro, setFiltro] = useState<'todos' | 'cadastrados' | 'anonimos'>('todos')
    const [limite, setLimite] = useState(80)

    useEffect(() => {
        let vivo = true
        callAdminApi<{ visitors: any[] }>('/api/admin/activity/visitors', { window: janela })
            .then((r) => { if (vivo) setLista(r.visitors) })
            .catch((e) => { toast.error(e?.message || 'Erro ao carregar visitantes'); if (vivo) setLista([]) })
        return () => { vivo = false }
    }, [janela])

    const nomeDe = (v: { userId: string | null; anonymousId: string; profile: { name: string | null; profileSlug: string | null } | null }) => v.userId
        ? v.profile?.name?.trim() || (v.profile?.profileSlug ? `@${v.profile.profileSlug}` : 'Usuário')
        : `Visitante anônimo #${v.anonymousId.slice(0, 5)}`

    const todos = lista || []
    const cadastrados = todos.filter((v) => v.userId)
    const anonimos = todos.filter((v) => !v.userId)
    const q = busca.trim().toLowerCase().replace(/^@/, '')
    const base = filtro === 'cadastrados' ? cadastrados : filtro === 'anonimos' ? anonimos : [...cadastrados, ...anonimos]
    const filtrados = q ? base.filter((v) => `${nomeDe(v)} ${v.profile?.profileSlug || ''}`.toLowerCase().includes(q)) : base
    const mostrados = filtrados.slice(0, limite)

    return (
        <div className="fixed inset-0 z-[96] flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onFechar}>
            <div className="w-full max-w-md rounded-t-3xl p-5 flex flex-col gap-3 max-h-[88vh]" style={{ background: cor.fundo, color: cor.texto }} onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-[16px] font-black">{TITULO_JANELA[janela]}</p>
                        <p className="text-[11.5px]" style={{ color: cor.sub }}>{lista === null ? 'Carregando…' : `${todos.length} pessoas · ${cadastrados.length} cadastradas · ${anonimos.length} anônimas`}</p>
                    </div>
                    <button onClick={onFechar} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.cinza }}><X size={16} /></button>
                </div>
                <div className="flex items-center gap-2 rounded-full px-4 py-2.5" style={{ background: cor.cinza }}>
                    <Search size={15} style={{ color: cor.sub }} />
                    <input value={busca} onChange={(e) => { setBusca(e.target.value); setLimite(80) }} placeholder="Buscar por nome ou @" className="flex-1 bg-transparent outline-none text-[13px]" style={{ color: cor.texto }} />
                </div>
                <div className="flex gap-2 flex-wrap">
                    <Chip ativo={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todos {todos.length}</Chip>
                    <Chip ativo={filtro === 'cadastrados'} onClick={() => setFiltro('cadastrados')}>Cadastrados {cadastrados.length}</Chip>
                    <Chip ativo={filtro === 'anonimos'} onClick={() => setFiltro('anonimos')}>Anônimos {anonimos.length}</Chip>
                </div>
                <div className="overflow-y-auto flex flex-col gap-1">
                    {lista === null ? <Esqueleto className="h-16 w-full rounded-2xl" /> : mostrados.length === 0 ? <Vazio texto={todos.length === 0 ? 'Ninguém nessa janela.' : 'Ninguém encontrado com essa busca.'} /> : mostrados.map((v) => (
                        <button key={v.key} disabled={!v.profile?.profileSlug} onClick={() => v.profile?.profileSlug && onAbrirPerfil(v.profile.profileSlug)}
                            className="flex items-center gap-3 p-2.5 rounded-2xl text-left disabled:opacity-80" style={{ background: cor.cinza }}>
                            <span className="w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-black text-white flex-shrink-0" style={{ background: GRADIENTE }}>{v.userId ? nomeDe(v).replace('@', '').charAt(0).toUpperCase() : '?'}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-black truncate">{nomeDe(v)}</span>
                                <span className="block text-[11px] truncate" style={{ color: cor.sub }}>{v.visits} {v.visits === 1 ? 'visita' : 'visitas'} · {quandoAcon(v.lastSeen)}</span>
                            </span>
                            {v.profile?.profileSlug && <span className="text-[11px] font-black" style={{ color: '#f97316' }}>Ver perfil</span>}
                        </button>
                    ))}
                    {filtrados.length > mostrados.length && (
                        <button onClick={() => setLimite((n) => n + 80)} className="mt-1 py-2.5 rounded-full text-[12px] font-black" style={{ background: cor.borda, color: cor.texto }}>Mostrar mais ({filtrados.length - mostrados.length})</button>
                    )}
                </div>
            </div>
        </div>
    )
}
