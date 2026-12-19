// src/components/IslandToastFallback.tsx — onde NÃO existe a ilha (2.0 e páginas fora da casca) os avisos de `lib/toast` aparecem como uma pílula EMBAIXO, do mesmo jeito (cor + ícone do tipo).
// Embaixo (desde 11/11/2026) e não no topo: no topo ela cobria o botão VOLTAR e o título das páginas. Sobe do fundo da tela, acima da faixa "AMBIENTE DE TESTE".
// Os avisos com CARTÃO (`toast.custom`, ex.: "Nova corrida disponível!" com as tarifas e os botões) NÃO ficam em cima: abrem como uma FOLHA EMBAIXO, colada ao fundo da tela (acima da faixa
// "AMBIENTE DE TESTE" quando existe), que se expande de baixo para cima; o app ganha espaço embaixo enquanto ela está aberta (`body` com padding e a variável `--toast-sheet-h`).
'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast, useHasIsland, useIslandMessage } from '@/lib/toast'
import { toastStyle } from '@/lib/toastStyle'
import { X } from 'lucide-react'
import { usePathname } from 'next/navigation'

function BottomSheet({ children }: { children: ReactNode }) {
    const [open, setOpen] = useState(false)
    const content = useRef<HTMLDivElement>(null)
    // monta fechada e abre no quadro seguinte: é isso que faz a folha CRESCER de baixo para cima
    useEffect(() => {
        const r = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)))
        return () => cancelAnimationFrame(r)
    }, [])
    // o app "sobe": reserva embaixo a altura da folha (suave, junto com a animação) e avisa por variável CSS para quem tem layout fixo
    useEffect(() => {
        const el = content.current
        if (!el) return
        const body = document.body
        const prevPad = body.style.paddingBottom
        const prevTr = body.style.transition
        body.style.transition = 'padding-bottom 480ms cubic-bezier(0.2, 0.8, 0.2, 1)'
        const apply = () => {
            const h = open ? Math.round(el.getBoundingClientRect().height) : 0
            body.style.paddingBottom = h ? `${h + 12}px` : prevPad
            document.documentElement.style.setProperty('--toast-sheet-h', `${h}px`)
        }
        const ro = new ResizeObserver(apply)
        ro.observe(el)
        apply()
        return () => {
            ro.disconnect()
            body.style.paddingBottom = prevPad
            body.style.transition = prevTr
            document.documentElement.style.removeProperty('--toast-sheet-h')
        }
    }, [open])
    return (
        <div
            className="fixed left-0 right-0 z-[200] flex justify-center px-3 pointer-events-none"
            style={{ bottom: 'calc(var(--staging-banner-h, 0px) + env(safe-area-inset-bottom, 0px))' }}
        >
            <div
                className="w-full max-w-md grid"
                style={{ gridTemplateRows: open ? '1fr' : '0fr', transition: 'grid-template-rows 480ms cubic-bezier(0.2, 0.8, 0.2, 1)' }}
            >
                <div className="min-h-0 overflow-hidden">
                    <div ref={content} className="pointer-events-auto pb-2 pt-1">{children}</div>
                </div>
            </div>
        </div>
    )
}

/** Onde a pílula de avisos aparece quando NÃO há a barra de baixo: embaixo (padrão) ou em cima (ex.: a navegação do motorista, o mapa). */
export function setToastPlacement(p: 'top' | 'bottom') {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('iuser-toast-placement', { detail: p }))
}

/** Uma tela (ex.: pedir motorista) pode pôr o aviso na própria linha do botão de voltar: avisa com este evento. */
export function setTopToastSlot(on: boolean) {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('iuser-toast-top', { detail: on }))
}

/** O aviso na faixa de cima (cartões com botões ficam embaixo, como antes). */
export function TopToast({ className = '' }: { className?: string }) {
    const { msg } = useIslandMessage()
    if (!msg || msg.custom) return null
    const st = toastStyle(msg.kind)
    return (
        <button onClick={() => toast.dismiss(msg.id)} aria-label="Dispensar aviso" className={`z-30 h-11 flex items-center gap-2.5 pl-2 pr-3 rounded-full shadow-xl text-left min-w-0 ${className}`}
            style={{ background: '#fff', color: '#0f172a', border: `1.5px solid ${st.color}` }}>
            <span className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-black flex-shrink-0" style={{ background: st.color }}>{msg.icon || st.glyph}</span>
            <span className="min-w-0 flex-1 truncate text-[12.5px] font-black">{msg.text}</span>
        </button>
    )
}

export function IslandToastFallback() {
    const hasIsland = useHasIsland()
    const pathname = usePathname()
    const v4 = !!pathname?.startsWith('/homepage')
    const { msg } = useIslandMessage()
    const [topOn, setTopOn] = useState(false)
    const [placement, setPlacement] = useState<'top' | 'bottom'>('bottom')
    useEffect(() => {
        const on = (e: Event) => setTopOn(!!(e as CustomEvent).detail)
        const place = (e: Event) => setPlacement((e as CustomEvent).detail === 'top' ? 'top' : 'bottom')
        window.addEventListener('iuser-toast-top', on)
        window.addEventListener('iuser-toast-placement', place)
        return () => { window.removeEventListener('iuser-toast-top', on); window.removeEventListener('iuser-toast-placement', place) }
    }, [])
    useEffect(() => {
        // em CIMA (ex.: a navegação do motorista) o aviso fica até outro chegar ou a pessoa fechar
        if (hasIsland || !msg || placement === 'top') return
        const t = setTimeout(() => toast.dismiss(msg.id), msg.duration)
        return () => clearTimeout(t)
    }, [hasIsland, msg?.id, placement])   // eslint-disable-line react-hooks/exhaustive-deps
    if (hasIsland || !msg) return null
    // páginas v4: o aviso simples aparece na faixa da navbar (IlhaV4), em barra quadrada com divisor
    if (v4 && !msg.custom) return null
    if (topOn && !msg.custom) return null   // a tela mostra este aviso na linha do voltar
    if (msg.custom) return <BottomSheet key={String(msg.id)}>{msg.custom(msg.id)}</BottomSheet>
    return <BottomPill key={String(msg.id)} msg={msg} placement={placement} />
}

function BottomPill({ msg, placement = 'bottom' }: { msg: NonNullable<ReturnType<typeof useIslandMessage>['msg']>; placement?: 'top' | 'bottom' }) {
    const st = toastStyle(msg.kind)
    // monta escondida e sobe no quadro seguinte (de baixo para cima)
    const [shown, setShown] = useState(false)
    useEffect(() => {
        const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
        return () => cancelAnimationFrame(r)
    }, [])
    return (
        <div className="fixed left-0 right-0 z-[200] flex flex-col items-center gap-2 px-3 pointer-events-none"
            style={placement === 'top'
                ? { top: 'calc(env(safe-area-inset-top, 0px) + 10px)', transform: shown ? 'translateY(0)' : 'translateY(-140%)', opacity: shown ? 1 : 0, transition: 'transform 360ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 200ms' }
                : { bottom: 'calc(var(--staging-banner-h, 0px) + env(safe-area-inset-bottom, 0px) + 12px)', transform: shown ? 'translateY(0)' : 'translateY(140%)', opacity: shown ? 1 : 0, transition: 'transform 360ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 200ms' }}>
            <div className="pointer-events-auto max-w-md w-full flex flex-col items-center gap-1.5">
            <div className="w-full flex items-center gap-2.5 rounded-full pl-2 pr-2.5 py-2 text-left shadow-xl" style={{ background: '#fff', color: '#0f172a', border: `1.5px solid ${st.color}` }}>
                <button onClick={() => toast.dismiss(msg.id)} className="flex items-center gap-2.5 min-w-0 flex-1 text-left" aria-label="Dispensar aviso">
                    <span className="w-8 h-8 rounded-full flex items-center justify-center text-white text-sm font-black flex-shrink-0" style={{ background: st.color }}>{msg.icon || st.glyph}</span>
                    <span className="min-w-0"><span className="block text-sm font-black leading-tight">{msg.text}</span>{msg.description && <span className="block text-xs opacity-70 leading-snug">{msg.description}</span>}</span>
                </button>
                {msg.action && <button onClick={() => { msg.action!.onClick(); toast.dismiss(msg.id) }} className="flex-shrink-0 text-[12px] font-black px-3 py-1.5 rounded-full text-white" style={{ background: st.color }}>{msg.action.label}</button>}
            </div>
            {placement === 'top' && (
                <button onClick={() => toast.dismiss(msg.id)} aria-label="Fechar aviso" className="w-8 h-8 rounded-full flex items-center justify-center shadow-lg" style={{ background: '#fff', color: '#0f172a', border: '1.5px solid #e2e8f0' }}>
                    <X size={16} />
                </button>
            )}
            </div>
        </div>
    )
}
