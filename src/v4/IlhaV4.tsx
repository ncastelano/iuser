'use client'
// Faixa da barra da v4: é a representante dos AVISOS (o que antes era o snackbar e a ilha).
// Mostra o que está acontecendo agora (corrida, pedidos, mensagens), com frases humanas e um ícone por tipo.
// Um aviso rápido (lib/toast) tem prioridade e aparece no lugar dos status até sumir; tocar dispensa.
// Usa a MESMA regra da ilha da v3 (useShellLive + contadores), só muda o desenho e o texto.
import { Fragment, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { Bell, BellRing, Car, Check, ChefHat, ClipboardList, MessageCircle, PackageCheck, Send, ShoppingBag, Store, type LucideIcon } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useShellLive } from '@/hooks/useShellLive'
import { useChatUnread } from '@/hooks/useChatUnread'
import { useOrderStatusCounts } from '@/hooks/useOrderStatusCounts'
import { useIslandMessage, toast } from '@/lib/toast'
import { useCoresV4 } from './paletaV4'
import { useLojasNovosV4, useLojaStatusV4 } from './useLojasNovosV4'
import { useAvisosV4, useGravarStatusV4, COR_AVISO, caminhoV4, type AvisoV4 } from './avisosV4'

// os status que a faixa está mostrando agora (texto, cor e destino de cada um)
function statusDaFaixa(live: { title: string; color: string; path?: string; parts?: { key?: string; text: string; color: string; path?: string }[] } | null, lojaStatus: { preparing: number; ready: number; path: string } | null) {
    // os pedidos da pessoa (enviado, em preparo, pronto) já aparecem na faixa de pedidos (PedidosFaixaV4): não repete aqui
    const PEDIDOS_NA_FAIXA = new Set(['pending', 'preparing', 'ready'])
    const base = live ? (live.parts && live.parts.length > 0 ? live.parts.filter((p) => !PEDIDOS_NA_FAIXA.has(p.key ?? '')) : [{ text: live.title, color: live.color, path: live.path }]) : []
    const extra: { text: string; color: string; path: string | null }[] = []
    if (lojaStatus?.preparing) extra.push({ text: lojaStatus.preparing === 1 ? '1 em preparo' : `${lojaStatus.preparing} em preparo`, color: '#eab308', path: lojaStatus.path })
    if (lojaStatus?.ready) extra.push({ text: lojaStatus.ready === 1 ? '1 pedido pronto' : `${lojaStatus.ready} pedidos prontos`, color: '#a855f7', path: lojaStatus.path })
    return [...base.map((p) => ({ text: p.text, color: p.color, path: p.path ?? null })), ...extra]
}
import { goWithFocus } from '@/lib/urlFocus'

// Um ícone por tipo de aviso (a chave vem de useShellLive): cada um diz de relance o que é
const ICONE: Record<string, LucideIcon> = {
    ready: PackageCheck,      // pedido pronto
    preparing: ChefHat,       // em preparo
    pending: Send,            // pedido enviado (aguardando a loja)
    ride: Car,                // corrida (procurando / a caminho)
    called: BellRing,         // pedido privado: um motorista te chamou
    chat: MessageCircle,      // mensagens não lidas
    cart: ShoppingBag,        // sacola
    'store-p': Store,         // pedidos de produto da sua loja
    'store-s': ClipboardList, // pedidos de serviço da sua loja
    'store-m': MessageCircle, // mensagens da sua loja
}

// Frases mais humanas para o que está acontecendo (o texto técnico vem de useShellLive)
const HUMANO: [RegExp, string][] = [
    [/^1 em preparo$/, '1 pedido sendo preparado'],
    [/^(\d+) em preparo$/, '$1 pedidos sendo preparados'],
    [/^1 pedido pronto$/, '1 pedido pronto'],
    [/^(\d+) pedidos prontos$/, '$1 pedidos prontos'],
    [/^1 enviado$/, '1 pedido enviado, aguardando a loja'],
    [/^(\d+) enviados$/, '$1 pedidos enviados, aguardando a loja'],
    [/^Procurando motorista$/, 'Buscando um motorista pra você'],
    [/^Em viagem$/, 'Você está em viagem'],
    [/^Motorista a caminho$/, 'Seu motorista está chegando'],
    [/^Motorista escolhido$/, 'Motorista escolhido, chegando em breve'],
    [/^Motorista chegou$/, 'Seu motorista chegou'],
    [/^1 pedido privado/, 'Um motorista te chamou'],
    [/^(\d+) pedidos privados/, '$1 motoristas te chamaram'],
    [/^1 mensagem$/, '1 mensagem nova'],
    [/^(\d+) mensagens$/, '$1 mensagens novas'],
    [/^Sacola (\d+) (itens?)/, 'Sacola com $1 $2'],
]
const humano = (t: string) => {
    for (const [re, to] of HUMANO) if (re.test(t)) return t.replace(re, to)
    return t
}

function IlhaConteudoV4() {
    const router = useRouter()
    const { userId } = useProfile()
    const { colors } = useCoresV4()
    const unread = useChatUnread(userId)
    const orders = useOrderStatusCounts(userId)
    const pathname = usePathname()
    const lojaNova = useLojasNovosV4(userId, pathname)
    const lojaStatus = useLojaStatusV4(userId, pathname)
    const live = useShellLive(userId, orders, unread, '/conversas', lojaNova, null)
    const { msg } = useIslandMessage()

    // aviso rápido: uma barra QUADRADA igual à navbar, com divisor embaixo; tocar dispensa
    if (msg) {
        const cor = msg.kind === 'error' ? '#dc2626' : msg.kind === 'success' ? '#16a34a' : '#f97316'
        return (
            <button onClick={() => { msg.action?.onClick?.(); toast.dismiss(msg.id) }} className="flex items-center gap-2.5 w-full min-w-0 py-2.5 px-3 text-left border-b" aria-label={msg.text}
                style={{ background: colors.background, borderColor: colors.border, borderRadius: 0, boxShadow: 'none' }}>
                <span className="w-1 self-stretch flex-shrink-0 rounded-none" style={{ background: cor }} />
                <span className="w-6 h-6 flex items-center justify-center flex-shrink-0" style={{ color: cor }}>
                    <BellRing size={15} strokeWidth={2.4} />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-black truncate" style={{ color: colors.textPrimary }}>{msg.text}</span>
                    {msg.description && <span className="block text-[11px] truncate" style={{ color: colors.textSecondary }}>{msg.description}</span>}
                </span>
                {msg.action && <span className="text-[11.5px] font-black flex-shrink-0" style={{ color: cor }}>{msg.action.label}</span>}
            </button>
        )
    }

    // no painel da loja: os pedidos em preparo e prontos também aparecem (com a cor de cada etapa)
    const extras: { key: string; text: string; color: string; path: string }[] = []
    if (lojaStatus?.preparing) extras.push({ key: 'preparing', text: lojaStatus.preparing === 1 ? '1 em preparo' : `${lojaStatus.preparing} em preparo`, color: '#eab308', path: lojaStatus.path })
    if (lojaStatus?.ready) extras.push({ key: 'ready', text: lojaStatus.ready === 1 ? '1 pedido pronto' : `${lojaStatus.ready} pedidos prontos`, color: '#a855f7', path: lojaStatus.path })
    if (!live && extras.length === 0) return null
    // os pedidos da pessoa (enviado, em preparo, pronto) já aparecem na faixa de pedidos (PedidosFaixaV4): não repete aqui
    const PEDIDOS_NA_FAIXA = new Set(['pending', 'preparing', 'ready'])
    const base = live ? (live.parts && live.parts.length > 0 ? live.parts.filter((p) => !PEDIDOS_NA_FAIXA.has(p.key ?? '')) : [{ key: 'unico', text: live.title, color: live.color, path: live.path, hot: live.hot }]) : []
    const partes = [...base, ...extras]
    // Duas colunas iguais, encostadas no meio: o "em preparo" fica à esquerda, os outros à direita, com um traço entre eles.
    // Sozinho, o "em preparo" fica no lado esquerdo e os outros no meio.
    const emPreparo = partes.find((p) => p.key === 'preparing')
    const resto = partes.filter((p) => p !== emPreparo)
    const sozinho = partes.length === 1
    const linhas: typeof partes[] = []
    if (partes.length === 2 && emPreparo && resto.length === 1) linhas.push([emPreparo, resto[0]])
    else for (let i = 0; i < partes.length; i += 2) linhas.push(partes.slice(i, i + 2))

    return (
        <div className="flex flex-col py-1.5 px-3">
            {linhas.map((linha, li) => (
                <div key={li} className="grid items-center w-full" style={{ gridTemplateColumns: '1fr auto 1fr' }}>
                    {[0, 1].map((col) => {
                        const p = linha[col]
                        if (!p) return <span key={col} />
                        const divisor = col === 1 ? <span key="div" className="w-4 h-px mx-2" style={{ background: colors.border }} /> : null
                        const Icon = (p.key && ICONE[p.key]) || BellRing
                        const lado = sozinho && p.key !== 'preparing' ? 'col-span-3 justify-self-center' : col === 0 ? 'justify-self-end pr-2' : 'justify-self-start pl-2'
                        return (
                            <Fragment key={(p.key ?? '') + col}>
                                {divisor}
                                <button
                                    onClick={() => router.push(p.path ?? live?.path ?? '/homepage')}
                                    className={`flex items-center gap-1.5 min-w-0 h-7 text-[11.5px] font-bold transition active:opacity-70 ${lado}`}
                                    style={{ color: colors.textPrimary }}
                                    aria-label={humano(p.text)}
                                >
                                    <span className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `${p.color}26` }}>
                                        <Icon size={12} strokeWidth={2.4} style={{ color: p.color }} />
                                    </span>
                                    <span className="whitespace-nowrap truncate">{humano(p.text)}</span>
                                </button>
                            </Fragment>
                        )
                    })}
                </div>
            ))}
        </div>
    )
}

// Um item do card: aviso não lido ou status ao vivo. Texto é o aviso (sem título).
type ItemFaixa = { key: string; texto: string; cor: string; onAbrir: () => void; onX: () => void }

// Card ao lado do sininho: gira a cada 5 s entre os avisos não lidos e os status ao vivo (preparo, pronto, viagem, mensagens).
// Deslizar para a ESQUERDA ou o X = marca como lido / dispensa. Deslizar para a DIREITA ou tocar = abre o assunto.
function AvisoGirandoV4({ itens }: { itens: ItemFaixa[] }) {
    const { colors } = useCoresV4()
    const [idx, setIdx] = useState(0)
    const [arrasto, setArrasto] = useState(0)
    const inicio = useRef<{ x: number; id: number } | null>(null)
    const n = itens.length
    const i = n ? idx % n : 0
    const a = itens[i]

    useEffect(() => {
        if (n <= 1) return
        const t = setInterval(() => setIdx((v) => (v + 1) % n), 5000)
        return () => clearInterval(t)
    }, [n])

    if (!a) return null
    const fim = (dx: number) => {
        setArrasto(0)
        inicio.current = null
        if (dx < -70) a.onX()
        else if (dx > 70 || Math.abs(dx) < 8) a.onAbrir()
    }
    return (
        <div className="relative overflow-hidden border-b min-w-0" style={{ background: colors.background, borderColor: colors.border, touchAction: 'pan-y' }}>
            <div
                key={a.key}
                onPointerDown={(e) => { inicio.current = { x: e.clientX, id: e.pointerId }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) }}
                onPointerMove={(e) => { if (inicio.current) setArrasto(e.clientX - inicio.current.x) }}
                onPointerUp={(e) => { if (inicio.current) fim(e.clientX - inicio.current.x) }}
                onPointerCancel={() => { setArrasto(0); inicio.current = null }}
                className="flex items-center gap-2.5 w-full min-w-0 py-2.5 px-3 text-left select-none"
                style={{ transform: `translateX(${arrasto}px)`, transition: inicio.current ? 'none' : 'transform 220ms ease', opacity: arrasto < -40 ? 0.6 : 1 }}
                role="button" aria-label={a.texto}
            >
                <span className="w-1 self-stretch flex-shrink-0" style={{ background: a.cor }} />
                <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-black truncate" style={{ color: colors.textPrimary }}>{a.texto}</span>
                </span>
                <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); a.onX() }}
                    aria-label="Marcar como lido"
                    className="w-[15px] h-[15px] flex-shrink-0 flex items-center justify-center rounded-full opacity-60 hover:opacity-100 transition"
                    style={{ color: colors.textSecondary }}
                >
                    <Check size={12} strokeWidth={2.6} />
                </button>
            </div>
        </div>
    )
}

// Sininho antes da barra: aparece quando há aviso não lido OU status ao vivo; a cor é a do item que está no card.
export default function IlhaV4() {
    const router = useRouter()
    const { userId } = useProfile()
    const { colors } = useCoresV4()
    const { naoLidosLista, marcarLido } = useAvisosV4(userId)
    const { msg } = useIslandMessage()
    const unread = useChatUnread(userId)
    const orders = useOrderStatusCounts(userId)
    const pathname = usePathname()
    const lojaNova = useLojasNovosV4(userId, pathname)
    const lojaStatus = useLojaStatusV4(userId, pathname)
    const live = useShellLive(userId, orders, unread, '/conversas', lojaNova, null)
    const [descartados, setDescartados] = useState<Set<string>>(new Set())
    const todos = statusDaFaixa(live, lojaStatus)
    // os status ficam guardados como avisos (página de Avisos); o card mostra os que não foram dispensados nesta sessão
    useGravarStatusV4(userId, todos)
    const status = todos.filter((st) => !descartados.has(st.text))

    const itens: ItemFaixa[] = [
        ...naoLidosLista.map((a: AvisoV4) => ({
            key: 'n' + a.id, texto: a.texto, cor: COR_AVISO[a.nivel],
            onAbrir: () => { marcarLido(a.id); const dest = caminhoV4(a.path); if (dest) goWithFocus(router, dest); else router.push('/homepage/avisos') },
            onX: () => { marcarLido(a.id) },
        })),
        ...status.map((st) => ({
            key: 's' + st.text, texto: st.text, cor: st.color,
            onAbrir: () => { const dest = caminhoV4(st.path); if (dest) router.push(dest) },
            onX: () => setDescartados((prev) => new Set(prev).add(st.text)),
        })),
    ]
    const total = itens.length
    if (!total && !msg) return null
    // um aviso rápido (toast) passa na frente; sem ele, o card girando
    const lado = msg ? <IlhaConteudoV4 /> : <AvisoGirandoV4 itens={itens} />
    return (
        <div className="flex items-stretch w-full min-w-0">
            <button onClick={() => router.push('/homepage/avisos')} aria-label={`${total} ${total === 1 ? 'aviso' : 'avisos'}`}
                className="relative flex items-center justify-center px-3 flex-shrink-0 border-r transition active:opacity-70" style={{ borderColor: colors.border }}>
                <span className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: `${itens[0]?.cor ?? '#f97316'}26`, color: itens[0]?.cor ?? '#f97316' }}>
                    <Bell size={16} strokeWidth={2.4} />
                </span>
                {total > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-black text-white flex items-center justify-center" style={{ background: itens[0].cor }}>
                        {total > 9 ? '9+' : total}
                    </span>
                )}
            </button>
            <div className="flex-1 min-w-0">{lado}</div>
        </div>
    )
}
