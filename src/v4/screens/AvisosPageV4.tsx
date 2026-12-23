'use client'
// Página de AVISOS da v4 (/homepage/avisos): os avisos da pessoa, para não perder nenhum.
// Cada aviso mostra quem fez a ação (foto e @) e leva a ela: quem entrou pelo convite abre o perfil dela;
// quem visitou abre a lista de visitantes com a visita destacada. Dá para apagar um aviso ou só os lidos.
// Abrir a página marca tudo como lido (o sininho apaga); os avisos continuam listados até você apagar.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, ArrowLeft, CheckCheck, Trash2 } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useCoresV4 } from '../paletaV4'
import { useAvisosV4, COR_AVISO, caminhoV4, destinoDoAviso, type AvisoV4 } from '../avisosV4'
import { goWithFocus } from '@/lib/urlFocus'
import { useShellLive } from '@/hooks/useShellLive'
import { useChatUnread } from '@/hooks/useChatUnread'
import { useOrderStatusCounts } from '@/hooks/useOrderStatusCounts'
import { useLojasNovosV4 } from '../useLojasNovosV4'
import { usePathname } from 'next/navigation'
import { toast } from '@/lib/toast'
import FrameV4 from './FrameV4'

type Filtro = 'todos' | 'nao-lidos' | 'pessoas'
const FILTROS: { id: Filtro; rotulo: string }[] = [
    { id: 'todos', rotulo: 'Todos' },
    { id: 'nao-lidos', rotulo: 'Não lidos' },
    { id: 'pessoas', rotulo: 'Pessoas' },
]

function quando(iso: string) {
    const d = new Date(iso)
    const min = Math.round((Date.now() - d.getTime()) / 60000)
    if (min < 1) return 'agora'
    if (min < 60) return `há ${min} min`
    const hoje = new Date().toDateString() === d.toDateString()
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    return hoje ? `hoje, ${hora}` : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${hora}`
}

// cabeçalho de grupo: Hoje, Ontem ou a data
function diaDe(iso: string) {
    const d = new Date(iso)
    const hoje = new Date()
    const ontem = new Date(); ontem.setDate(hoje.getDate() - 1)
    if (d.toDateString() === hoje.toDateString()) return 'Hoje'
    if (d.toDateString() === ontem.toDateString()) return 'Ontem'
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })
}

export default function AvisosPageV4() {
    const router = useRouter()
    const { colors } = useCoresV4()
    const { userId } = useProfile()
    const { itens, pessoas, naoLidos, marcarLidos, apagar } = useAvisosV4(userId)
    const [filtro, setFiltro] = useState<Filtro>('todos')
    const [apagando, setApagando] = useState(false)
    // status ao vivo: os mesmos da faixa da navbar (pedidos, viagem, mensagens), para ficarem registrados aqui também
    const pathname = usePathname()
    const unread = useChatUnread(userId)
    const orders = useOrderStatusCounts(userId)
    const lojaNova = useLojasNovosV4(userId, pathname)
    const live = useShellLive(userId, orders, unread, '/conversas', lojaNova, null)
    const agora = live ? (live.parts && live.parts.length > 0 ? live.parts : [{ key: 'unico', text: live.title, color: live.color, path: live.path }]) : []

    // abrir a página marca como lido (o sininho some); a lista fica
    useEffect(() => {
        if (!userId || naoLidos === 0) return
        const t = setTimeout(() => { marcarLidos() }, 800)
        return () => clearTimeout(t)
    }, [userId, naoLidos, marcarLidos])

    const visiveis = useMemo(() => {
        if (filtro === 'nao-lidos') return itens.filter((a) => !a.lido)
        if (filtro === 'pessoas') return itens.filter((a) => a.pessoaId)
        return itens
    }, [itens, filtro])

    // agrupa por dia, mantendo a ordem (mais novo primeiro)
    const grupos = useMemo(() => {
        const mapa = new Map<string, AvisoV4[]>()
        for (const a of visiveis) {
            const k = diaDe(a.criadoEm)
            mapa.set(k, [...(mapa.get(k) ?? []), a])
        }
        return Array.from(mapa.entries())
    }, [visiveis])

    const lidos = itens.filter((a) => a.lido).map((a) => a.id)

    async function apagarUm(id: string) {
        const n = await apagar([id])
        if (n < 0) toast.error('Não foi possível apagar o aviso. Tente de novo.')
    }
    async function apagarLidos() {
        if (!lidos.length || apagando) return
        setApagando(true)
        const n = await apagar(lidos)
        setApagando(false)
        if (n < 0) toast.error('Não foi possível apagar os avisos lidos.')
        else toast.success(n === 1 ? '1 aviso apagado' : `${n} avisos apagados`)
    }

    function abre(a: AvisoV4) {
        const dest = destinoDoAviso(a, a.pessoaId ? pessoas[a.pessoaId] ?? null : null, a.criadoEm)
        if (!dest) return
        // caminhos antigos (v3) passam pelo mapeamento da v4; os da v4 já vêm prontos
        if (dest.startsWith('/homepage')) router.push(dest)
        else { const v4 = caminhoV4(dest); if (v4) goWithFocus(router, v4) }
    }

    return (
        <FrameV4>
            <div className="pb-8">
                <div className="flex items-center gap-2 mb-3">
                    <button onClick={() => router.back()} aria-label="Voltar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                        <ArrowLeft size={16} />
                    </button>
                    <h1 className="text-[22px] font-black flex-1" style={{ color: colors.textPrimary }}>Avisos</h1>
                    {naoLidos > 0 && (
                        <button onClick={() => marcarLidos()} className="flex items-center gap-1 text-[12px] font-black px-2.5 h-8 rounded-full" style={{ color: '#f97316', border: `1px solid ${colors.border}` }}>
                            <CheckCheck size={14} /> Marcar lidos
                        </button>
                    )}
                </div>

                {/* filtros: o que está novo, e só as ações de pessoas */}
                <div className="flex gap-2 mb-3 overflow-x-auto no-scrollbar">
                    {FILTROS.map((f) => {
                        const ativo = filtro === f.id
                        return (
                            <button key={f.id} onClick={() => setFiltro(f.id)} className="flex-shrink-0 h-8 px-3 rounded-full text-[12px] font-black transition active:scale-[0.98]"
                                style={{ background: ativo ? '#f97316' : colors.surface, color: ativo ? '#ffffff' : colors.textPrimary, border: `1px solid ${ativo ? '#f97316' : colors.border}` }}>
                                {f.rotulo}{f.id === 'nao-lidos' && naoLidos > 0 ? ` · ${naoLidos}` : ''}
                            </button>
                        )
                    })}
                </div>

                {itens.length === 0 && (
                    <div className="rounded-2xl p-6 text-center" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                        <p className="text-[14px] font-black" style={{ color: colors.textPrimary }}>Nenhum aviso por enquanto</p>
                        <p className="text-[12px] mt-1" style={{ color: colors.textSecondary }}>Pedidos, corridas, mensagens e convites aparecem aqui.</p>
                    </div>
                )}

                {itens.length > 0 && visiveis.length === 0 && (
                    <div className="rounded-2xl p-5 text-center" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                        <p className="text-[13px] font-black" style={{ color: colors.textPrimary }}>
                            {filtro === 'nao-lidos' ? 'Você está em dia: nenhum aviso novo.' : 'Nenhum aviso de pessoas por enquanto.'}
                        </p>
                    </div>
                )}

                {agora.length > 0 && filtro === 'todos' && (
                    <div className="mb-4">
                        <p className="text-[11px] font-black uppercase tracking-wide mb-1.5" style={{ color: colors.textSecondary }}>Agora</p>
                        <div className="flex flex-col gap-1.5">
                            {agora.map((p) => (
                                <button key={p.key} onClick={() => { const dest = caminhoV4(p.path); if (dest) router.push(dest) }} className="w-full text-left rounded-xl px-3 py-2.5 flex items-center gap-2.5 active:scale-[0.99]"
                                    style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: p.color }} />
                                    <span className="text-[13px] font-black flex-1 min-w-0 truncate" style={{ color: colors.textPrimary }}>{p.text}</span>
                                    <ChevronRight size={14} style={{ color: p.color }} />
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="flex flex-col gap-4">
                    {grupos.map(([dia, lista]) => (
                        <section key={dia}>
                            <p className="text-[11px] font-black uppercase tracking-wide mb-1.5 px-1" style={{ color: colors.textSecondary }}>{dia}</p>
                            <div className="flex flex-col gap-2">
                                {lista.map((a) => {
                                    const cor = COR_AVISO[a.nivel]
                                    const Icone = a.icone
                                    const pessoa = a.pessoaId ? pessoas[a.pessoaId] ?? null : null
                                    const temDestino = !!destinoDoAviso(a, pessoa, a.criadoEm)
                                    return (
                                        <div key={a.id} className="rounded-2xl flex items-stretch overflow-hidden" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                                            <button onClick={() => abre(a)} disabled={!temDestino} className="flex-1 min-w-0 text-left p-3 flex items-start gap-3 transition active:scale-[0.995] disabled:cursor-default"
                                                style={{ boxShadow: a.lido ? 'none' : `inset 3px 0 0 ${cor}` }}>
                                                {pessoa ? (
                                                    <span className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 font-black text-white text-[13px]" style={{ background: pessoa.avatar ? colors.border : 'linear-gradient(135deg,#f97316,#dc2626)' }}>
                                                        {pessoa.avatar ? <img src={pessoa.avatar} alt="" className="w-full h-full object-cover" /> : (pessoa.name || pessoa.slug || '?').charAt(0).toUpperCase()}
                                                    </span>
                                                ) : (
                                                    <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${cor}1f`, color: cor }}><Icone size={17} strokeWidth={2} /></span>
                                                )}
                                                <span className="min-w-0 flex-1">
                                                    <span className="flex items-center gap-2">
                                                        <span className="text-[13.5px] font-black flex-1 min-w-0" style={{ color: colors.textPrimary }}>{a.texto}</span>
                                                        {!a.lido && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: cor }} />}
                                                    </span>
                                                    {pessoa?.slug && <span className="block text-[11.5px] truncate mt-0.5" style={{ color: colors.textSecondary }}>@{pessoa.slug}</span>}
                                                    <span className="flex items-center justify-between gap-2 mt-1.5">
                                                        <span className="text-[11px]" style={{ color: colors.textSecondary }}>{quando(a.criadoEm)}</span>
                                                        {temDestino && <span className="flex items-center gap-0.5 text-[11.5px] font-black" style={{ color: cor }}>{a.acao || 'Ver'}<ChevronRight size={13} /></span>}
                                                    </span>
                                                </span>
                                            </button>
                                            <button onClick={() => apagarUm(a.id)} aria-label="Apagar aviso" className="w-11 flex-shrink-0 flex items-center justify-center border-l transition active:scale-95"
                                                style={{ borderColor: colors.border, color: colors.textSecondary }}>
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    )
                                })}
                            </div>
                        </section>
                    ))}
                </div>

                {lidos.length > 0 && (
                    <div className="mt-5 flex justify-center">
                        <button onClick={apagarLidos} disabled={apagando} className="h-10 px-4 rounded-full text-[12.5px] font-black transition active:scale-[0.98] disabled:opacity-60"
                            style={{ color: colors.textPrimary, border: `1px solid ${colors.border}`, background: colors.surface }}>
                            {apagando ? 'Apagando…' : `Apagar os ${lidos.length} lidos`}
                        </button>
                    </div>
                )}
            </div>
        </FrameV4>
    )
}
