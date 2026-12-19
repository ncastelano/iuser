'use client'
// Página de AVISOS da v4 (/homepage/avisos): todos os avisos recentes da pessoa, para não perder nenhum.
// Abrir a página marca tudo como lido (o sininho apaga); os avisos continuam listados.
import { useEffect } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, ArrowLeft, CheckCheck } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useCoresV4 } from '../paletaV4'
import { useAvisosV4, COR_AVISO, caminhoV4 } from '../avisosV4'
import { goWithFocus } from '@/lib/urlFocus'
import { useShellLive } from '@/hooks/useShellLive'
import { useChatUnread } from '@/hooks/useChatUnread'
import { useOrderStatusCounts } from '@/hooks/useOrderStatusCounts'
import { useLojasNovosV4 } from '../useLojasNovosV4'
import { usePathname } from 'next/navigation'
import FrameV4 from './FrameV4'

function quando(iso: string) {
    const d = new Date(iso)
    const min = Math.round((Date.now() - d.getTime()) / 60000)
    if (min < 1) return 'agora'
    if (min < 60) return `há ${min} min`
    const hoje = new Date().toDateString() === d.toDateString()
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    return hoje ? `hoje, ${hora}` : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${hora}`
}

export default function AvisosPageV4() {
    const router = useRouter()
    const { colors } = useCoresV4()
    const { userId } = useProfile()
    const { itens, naoLidos, marcarLidos } = useAvisosV4(userId)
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

                {itens.length === 0 && (
                    <div className="rounded-2xl p-6 text-center" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                        <p className="text-[14px] font-black" style={{ color: colors.textPrimary }}>Nenhum aviso por enquanto</p>
                        <p className="text-[12px] mt-1" style={{ color: colors.textSecondary }}>Pedidos, corridas, mensagens e convites aparecem aqui.</p>
                    </div>
                )}

                {agora.length > 0 && (
                    <div className="mb-3">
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

                <div className="flex flex-col gap-2">
                    {itens.map((a) => {
                        const cor = COR_AVISO[a.nivel]
                        const Icone = a.icone
                        const abre = () => { const dest = caminhoV4(a.path); if (dest) goWithFocus(router, dest) }
                        return (
                            <button key={a.id} onClick={abre} disabled={!a.path}
                                className="w-full text-left rounded-2xl p-3 flex items-start gap-3 transition active:scale-[0.99] disabled:cursor-default"
                                style={{ background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: a.lido ? 'none' : `inset 3px 0 0 ${cor}` }}>
                                <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${cor}1f`, color: cor }}><Icone size={17} strokeWidth={2} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-center gap-2">
                                        <span className="text-[13.5px] font-black flex-1" style={{ color: colors.textPrimary }}>{a.texto}</span>
                                        {!a.lido && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: cor }} />}
                                    </span>
                                    <span className="flex items-center justify-between gap-2 mt-1.5">
                                        <span className="text-[11px]" style={{ color: colors.textSecondary }}>{quando(a.criadoEm)}</span>
                                        {a.path && <span className="flex items-center gap-0.5 text-[11.5px] font-black" style={{ color: cor }}>{a.acao || 'Ver'}<ChevronRight size={13} /></span>}
                                    </span>
                                </span>
                            </button>
                        )
                    })}
                </div>
            </div>
        </FrameV4>
    )
}
