'use client'
// Navbar da v4: colada embaixo da tela (sólida). A aba selecionada fica em pílula; as outras, apagadas.
// As cores seguem o tema das configurações: Escuro v4 (preto) ou Claro v4 (branco).
// Procurar sempre volta à /homepage.
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { Search, MessageCircle, Package, User, Zap } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import type { ReactNode } from 'react'
import { IconeCorridaV4 } from './IconeCorridaV4'
import { VooCorridaV4 } from './VooCorridaV4'
import { useEstadoPedidosV4, faseDoPedido, pedirRevelarPedido } from './pedidosVivosV4'

// Ordem da barra: Procurar, Conversas, Flash (no meio), Itens e, por último, o AVATAR (abre o menu de modos, como o "Eu" da v3).
const ITENS = [
    { key: 'procurar', label: 'Procurar', href: '/homepage', icon: Search },
    { key: 'conversas', label: 'Conversas', href: '/homepage/conversas', icon: MessageCircle },
    { key: 'flash', label: 'Flash', href: '/homepage/flash', icon: Zap },
    { key: 'itens', label: 'Itens', href: '/homepage/itens', icon: Package },
] as const

// Cores da barra em cada tema
const PALETA = {
    escuro: { fundo: '#0b0d10', borda: '#1f242c', inativo: '#6b7266', pilula: '#f4f6f0', ativoTexto: '#ffffff', ativoIcone: '#0b0d10', avatarFundo: '#1f242c', avatarBorda: '#f4f6f0', avatarIcone: '#f4f6f0' },
    claro: { fundo: '#ffffff', borda: '#e4e4e7', inativo: '#71717a', pilula: '#f97316', ativoTexto: '#0b0d10', ativoIcone: '#ffffff', avatarFundo: '#f4f5f7', avatarBorda: '#0b0d10', avatarIcone: '#0b0d10' },
} as const

/** `faixa`: uma linha de status (a ilha) colada em cima da barra — faz parte da barra, não é um cartão solto */
export default function NavbarV4({ fixed = true, onModo, claro, faixa }: { fixed?: boolean; onModo?: () => void; claro?: boolean; faixa?: ReactNode }) {
    const router = useRouter()
    const pathname = usePathname()
    const { avatarUrl, userId } = useProfile()
    const tema = useTheme((s) => s.current)
    // a página decide o tema claro (configuração ou ?claro=1): a barra segue a mesma decisão
    const ehClaro = claro ?? tema === 'claro-v4'
    const c = ehClaro ? PALETA.claro : PALETA.escuro
    const ultimoProcurar = useRef(0)
    // duplo toque em "Procurar" (na home): pede à busca para subir até o campo, pulsar e abrir
    const aoClicar = (key: string, href: string) => {
        if (key === 'procurar' && pathname === '/homepage') {
            const agora = Date.now()
            if (agora - ultimoProcurar.current < 360) {
                ultimoProcurar.current = 0
                window.dispatchEvent(new Event('v4-foco-busca'))
                return
            }
            ultimoProcurar.current = agora
        }
        router.push(href)
    }
    // selo de conversas: quantas conversas (da pessoa e das lojas dela) têm mensagem não lida; ao vivo e a cada 20 s
    const [naoLidas, setNaoLidas] = useState(0)
    useEffect(() => {
        if (!userId) { setNaoLidas(0); return }
        let vivo = true
        const contar = (rows: unknown) => ((rows as { unread: number }[] | null) || []).filter((r) => r.unread > 0).length
        const carregar = async () => {
            const [{ data: minhas }, { data: lojas }] = await Promise.all([
                supabase.rpc('get_my_conversations', { p_scope: 'profile' }),
                supabase.from('my_stores').select('id').eq('owner_id', userId),
            ])
            let total = contar(minhas)
            const idsLojas = ((lojas as { id: string }[] | null) || []).map((l) => l.id)
            const porLoja = await Promise.all(idsLojas.map((id) => supabase.rpc('get_my_conversations', { p_scope: 'store', p_store: id })))
            for (const r of porLoja) total += contar(r.data)
            if (vivo) setNaoLidas(total)
        }
        void carregar()
        const canal = supabase.channel(`navbar-conversas-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages' }, () => { void carregar() })
            .subscribe()
        const id = setInterval(() => { if (document.visibilityState === 'visible') void carregar() }, 20000)
        return () => { vivo = false; clearInterval(id); supabase.removeChannel(canal) }
    }, [userId])
    // a corrida pedida vira um ícone lima na barra (primeira coluna) quando o card da home sai da tela
    const { pedido, cardVisivel, voo } = useEstadoPedidosV4()
    const aberto = !!pedido && !cardVisivel
    const fase = pedido ? faseDoPedido(pedido) : null
    const linhaRef = useRef<HTMLDivElement>(null)
    const irAoPedido = () => {
        const el = document.querySelector('[data-pedido-vivo]')
        if (el && pathname === '/homepage') { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
        pedirRevelarPedido()
        router.push('/homepage')
    }
    const linkAtivo = (href: string, key: string) => pathname === href || (key === 'procurar' && pathname === '/homepage')
    const estilo = (ativo: boolean) => ({ color: ativo ? c.ativoTexto : c.inativo, fontWeight: ativo ? 700 : 500 })
    return (
        <nav data-claro-skip data-v4-barra="" className={`${fixed ? 'fixed bottom-[var(--staging-banner-h,0px)] inset-x-0' : 'sticky bottom-[var(--staging-banner-h,0px)]'} z-40 border-t flex flex-col pb-[env(safe-area-inset-bottom)]`} style={{ background: c.fundo, borderColor: c.borda }}>
            {faixa}
            <div ref={linhaRef} className="flex items-stretch justify-around">
            {/* a coluna da corrida: cresce (empurrando os ícones) quando o card sai da tela, e encolhe quando ele volta */}
            {pedido && fase && (
                <div style={{ flexGrow: aberto ? 1 : 0, flexBasis: 0, minWidth: 0, overflow: 'hidden', transition: 'flex-grow 0.26s ease' }}>
                    <button onClick={irAoPedido} aria-label={`Ver a corrida: ${fase.titulo}`} className="w-full h-full flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-bold" style={{ color: '#000000' }}>
                        <span data-slot-corrida className="flex items-center justify-center" style={{ opacity: voo ? 0 : 1 }}>
                            <IconeCorridaV4 progresso={fase.progresso} />
                        </span>
                        <span className="whitespace-nowrap">Corrida</span>
                    </button>
                </div>
            )}
            {ITENS.map((it) => {
                const ativo = linkAtivo(it.href, it.key)
                const Icon = it.icon
                return (
                    <button
                        key={it.key}
                        onClick={() => aoClicar(it.key, it.href)}
                        aria-current={ativo ? 'page' : undefined}
                        className="flex-1 flex flex-col items-center justify-center gap-1 py-2 text-[11px] transition active:scale-95"
                        style={estilo(ativo)}
                    >
                        <span className="relative flex items-center justify-center rounded-full px-4 py-1.5 transition" style={{ background: ativo ? c.pilula : 'transparent', color: ativo ? c.ativoIcone : undefined }}>
                            <Icon size={20} strokeWidth={ativo ? 2.4 : 1.8} />
                            {it.key === 'conversas' && naoLidas > 0 && (
                                <span aria-label={`${naoLidas} conversas não lidas`} className="absolute -top-0.5 right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black flex items-center justify-center text-white" style={{ background: '#16a34a', boxShadow: `0 0 0 2px ${c.fundo}` }}>
                                    {naoLidas > 99 ? '99+' : naoLidas}
                                </span>
                            )}
                        </span>
                        {it.label}
                    </button>
                )
            })}
            <button
                onClick={() => onModo?.()}
                aria-label="Trocar de modo"
                className="flex-1 flex flex-col items-center justify-center gap-1 py-2 text-[11px] transition active:scale-95"
                style={estilo(false)}
            >
                <span className="flex items-center justify-center rounded-full px-4 py-1.5 transition">
                    <span className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center" style={{ background: c.avatarFundo, border: `2px solid ${c.avatarBorda}` }}>
                        {avatarUrl
                            ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                            : <User size={15} color={c.avatarIcone} />}
                    </span>
                </span>
                Eu
            </button>
            </div>
            <VooCorridaV4 linhaRef={linhaRef} />
        </nav>
    )
}
