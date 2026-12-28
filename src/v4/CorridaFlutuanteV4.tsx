'use client'
// A corrida em andamento como um BOTÃO FLUTUANTE, por cima das telas da v4 (como o indicador de desenvolvimento do Next).
// Pode ser arrastado para qualquer lugar; ao soltar ele encaixa no canto mais próximo e lembra onde ficou (neste aparelho).
// Nasce logo acima da barra de baixo (inclusive da faixa de avisos) e nunca sai da tela. Um toque leva à corrida.
// Cor = a do status da corrida (a mesma do card da home e do acompanhamento).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { IconeCorridaV4 } from './IconeCorridaV4'
import { useEstadoPedidosV4, faseDoPedido, corDaFase, iniciarVooSaida, ultimoRetanguloDoCard } from './pedidosVivosV4'
import { useAcaoTempoReal } from './AvisoBarraV4'

type Canto = 'tl' | 'tr' | 'bl' | 'br'
const CHAVE = 'iuser_corrida_canto'
const TAMANHO = 40 // o mesmo tamanho do ícone da corrida, sem fundo
const MARGEM = 12
/** altura fixa do botão, medida da borda de baixo: é a mesma em todas as abas e na home (não depende da barra nem da faixa de avisos) */
export const ALTURA_DO_BOTAO = 130
const LIMIAR_ARRASTO = 6 // movimento menor que isso é toque, não arrasto

const ler = (): Canto => {
    if (typeof window === 'undefined') return 'br'
    const v = window.localStorage.getItem(CHAVE)
    return v === 'tl' || v === 'tr' || v === 'bl' || v === 'br' ? v : 'br'
}

/** posição do botão parado: presa ao canto pelo CSS, então usa a altura real da barra medida pela moldura */
function ancoras(canto: Canto): React.CSSProperties {
    const lateral = canto.endsWith('l') ? { left: MARGEM } : { right: MARGEM }
    const vertical = canto.startsWith('t')
        ? { top: MARGEM }
        : { bottom: `calc(var(--staging-banner-h, 0px) + ${ALTURA_DO_BOTAO}px)` }
    return { ...lateral, ...vertical }
}

export default function CorridaFlutuanteV4() {
    const router = useRouter()
    const pathname = usePathname()
    const { pedido, voo, cardVisivel } = useEstadoPedidosV4()
    const fase = pedido ? faseDoPedido(pedido) : null
    const cor = pedido ? corDaFase(pedido) : '#f97316'
    const [canto, setCanto] = useState<Canto>('br')
    const [tela, setTela] = useState({ w: 390, h: 844 })
    const [arrastando, setArrastando] = useState(false)
    const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
    const inicio = useRef<{ px: number; py: number; x: number; y: number; moveu: boolean } | null>(null)
    // quando a pessoa sai da home (ou da pedir motorista) para outra aba, o botão NASCE de novo (remonta com a animação),
    // mesmo que ele já estivesse no canto; entre as outras abas não nasce de novo. Marcado já no render: sem piscar.
    const [marca, setMarca] = useState({ path: pathname, ciclo: 0 })
    if (marca.path !== pathname) {
        const saiDeOndeOBotaoSome = marca.path === '/homepage' || marca.path.startsWith('/homepage/pedir-motorista')
        const foiParaAba = !(pathname === '/homepage' || pathname.startsWith('/homepage/pedir-motorista'))
        setMarca({ path: pathname, ciclo: saiDeOndeOBotaoSome && foiParaAba ? marca.ciclo + 1 : marca.ciclo })
    }

    // ao SAIR da home ou da pedir motorista para outra aba, o voo leva a página (o card, ou a tela toda) até o botão:
    // é o contrário da volta. Vale para qualquer troca de rota (menu, links da página), não só pelo menu.
    // layout effect: o voo começa antes de a nova página aparecer.
    const pathAnterior = useRef(pathname)
    useLayoutEffect(() => {
        const antes = pathAnterior.current
        pathAnterior.current = pathname
        if (antes === pathname || !pedido) return
        const indoPraAba = !(pathname === '/homepage' || pathname.startsWith('/homepage/pedir-motorista'))
        if (!indoPraAba) return
        if (antes.startsWith('/homepage/pedir-motorista')) iniciarVooSaida({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight })
        else if (antes === '/homepage') { const r = ultimoRetanguloDoCard(); if (r) iniciarVooSaida(r) }
    }, [pathname])

    // lê o canto salvo e acompanha a tela (girar o aparelho, trocar de página)
    useEffect(() => {
        setCanto(ler())
        const medir = () => setTela({ w: window.innerWidth, h: window.innerHeight })
        medir()
        window.addEventListener('resize', medir)
        return () => window.removeEventListener('resize', medir)
    }, [pathname])

    function aoPressionar(e: React.PointerEvent<HTMLButtonElement>) {
        // a origem do arrasto é a posição real do botão na tela
        const r = e.currentTarget.getBoundingClientRect()
        inicio.current = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, moveu: false }
        e.currentTarget.setPointerCapture(e.pointerId)
    }

    function aoMover(e: React.PointerEvent<HTMLButtonElement>) {
        const i = inicio.current
        if (!i) return
        const dx = e.clientX - i.px
        const dy = e.clientY - i.py
        if (!i.moveu && Math.hypot(dx, dy) < LIMIAR_ARRASTO) return
        i.moveu = true
        setArrastando(true)
        // segue o dedo, sem sair da tela
        const x = Math.min(Math.max(i.x + dx, 0), tela.w - TAMANHO)
        const y = Math.min(Math.max(i.y + dy, 0), tela.h - TAMANHO)
        setPos({ x, y })
    }

    function aoSoltar() {
        const i = inicio.current
        inicio.current = null
        if (!i) return
        if (!i.moveu) {
            // toque: leva à tela de pedir motorista, onde a corrida aparece e tem o voltar para a home
            if (!pathname.startsWith('/homepage/pedir-motorista')) router.push('/homepage/pedir-motorista')
            return
        }
        // arrastou: encaixa no canto mais próximo do centro do botão
        const cx = (pos?.x ?? i.x) + TAMANHO / 2
        const cy = (pos?.y ?? i.y) + TAMANHO / 2
        const proximo: Canto = `${cy < tela.h / 2 ? 't' : 'b'}${cx < tela.w / 2 ? 'l' : 'r'}` as Canto
        setCanto(proximo)
        window.localStorage.setItem(CHAVE, proximo)
        setArrastando(false)
        setPos(null)
    }

    // só existe enquanto há corrida, nas telas da v4; não aparece na própria pedir-motorista
    // nem na home com o card da corrida à vista (o card já é o botão)
    const naHome = pathname === '/homepage'
    const naPedir = pathname.startsWith('/homepage/pedir-motorista')
    const visivel = !!pedido && !!fase && pathname.startsWith('/homepage') && !naPedir && !(naHome && cardVisivel)

    // o botão VOA para o aviso da navbar (o card "Buscando um motorista") e some nele, como se tivesse se transformado
    const acaoAviso = useAcaoTempoReal({ semCorrida: naPedir })
    const avisoCorrida = acaoAviso?.destino === '/pedir-motorista'
    const botaoRef = useRef<HTMLButtonElement>(null)
    const voandoRef = useRef(false)
    const [noAviso, setNoAviso] = useState(false)
    // layout effect: o voo começa antes da primeira pintura do botão, então ele não aparece no canto por um instante
    useLayoutEffect(() => {
        if (!avisoCorrida) { setNoAviso(false); voandoRef.current = false; return }
        if (!visivel || noAviso || voandoRef.current) return
        const botao = botaoRef.current
        // o alvo é o ÍCONE do card de aviso: o botão pousa nele e vira o card
        const alvo = document.querySelector<HTMLElement>('[data-aviso-corrida-icone]') ?? document.querySelector<HTMLElement>('[data-aviso-corrida]')
        if (!botao || !alvo || typeof botao.animate !== 'function') return
        // o voo começa JÁ, no mesmo quadro em que o botão nasce (sem passar pelo canto): sai do centro do card
        const a = botao.getBoundingClientRect()
        const aC = { x: a.left + a.width / 2, y: a.top + a.height / 2 }
        const b = alvo.getBoundingClientRect()
        const bC = { x: b.left + b.width / 2, y: b.top + b.height / 2 }
        const cartao = ultimoRetanguloDoCard()
        const sC = cartao ? { x: cartao.left + cartao.width / 2, y: cartao.top + cartao.height / 2 } : aC
        const S = { x: sC.x - aC.x, y: sC.y - aC.y }
        const E = { x: bC.x - aC.x, y: bC.y - aC.y }
        // controle quase na reta, com um leve arco para a esquerda (nunca para o lado de fora da tela)
        const ctrl = { x: (S.x + E.x) / 2 - 0.1 * (E.y - S.y), y: (S.y + E.y) / 2 }
        const DUR = 2600
        const VOO = 0.9 // o voo ocupa 90% do tempo; o resto é o encaixe no aviso
        const quadros: Keyframe[] = []
        const N = 72
        for (let i = 0; i <= N; i++) {
            const u = i / N
            const v = Math.min(u / VOO, 1)
            const e = -(Math.cos(Math.PI * v) - 1) / 2 // ritmo suave: devagar, acelera, pousa devagar
            const x = (1 - e) * (1 - e) * S.x + 2 * (1 - e) * e * ctrl.x + e * e * E.x
            const y = (1 - e) * (1 - e) * S.y + 2 * (1 - e) * e * ctrl.y + e * e * E.y
            const nasce = Math.min(u / 0.06, 1)           // aparece do card, crescendo
            const sumiu = u < VOO ? 1 : Math.max(0, 1 - (u - VOO) / (1 - VOO)) // no aviso, some ao encaixar
            // cresce do card e, ao chegar, fica do tamanho do ícone do aviso (≈ 0,7 do botão)
            // o ícone do aviso tem o mesmo tamanho do botão: ao pousar, ele não encolhe
            const sc = 0.4 + 0.6 * nasce
            quadros.push({ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${sc.toFixed(3)})`, opacity: (nasce * sumiu).toFixed(3), offset: u })
        }
        voandoRef.current = true
        const anim = botao.animate(quadros, { duration: DUR, easing: 'linear', fill: 'forwards' })
        // o aviso reage quando o botão chega nele
        const reage = setTimeout(() => window.dispatchEvent(new Event('iuser-corrida-no-aviso')), DUR * VOO)
        anim.onfinish = () => { voandoRef.current = false; setNoAviso(true) }
        return () => { clearTimeout(reage); anim.cancel(); voandoRef.current = false }
    }, [avisoCorrida, visivel, noAviso])

    // VOLTA: quando a home mostra o card de novo, o botão sai do ícone do aviso e vai para o card (onde se funde)
    const [voltando, setVoltando] = useState(false)
    useEffect(() => {
        if (naHome && cardVisivel && avisoCorrida && noAviso && !voltando) { setNoAviso(false); setVoltando(true) }
    }, [naHome, cardVisivel, avisoCorrida, noAviso, voltando])
    useLayoutEffect(() => {
        if (!voltando) return
        const botao = botaoRef.current
        const icone = document.querySelector<HTMLElement>('[data-aviso-corrida-icone]')
        if (!botao || !icone || typeof botao.animate !== 'function') { setVoltando(false); setNoAviso(true); return }
        const a = botao.getBoundingClientRect()
        const aC = { x: a.left + a.width / 2, y: a.top + a.height / 2 }
        const i = icone.getBoundingClientRect()
        const iC = { x: i.left + i.width / 2, y: i.top + i.height / 2 }
        const cartao = ultimoRetanguloDoCard()
        const fC = cartao ? { x: cartao.left + cartao.width / 2, y: cartao.top + cartao.height / 2 } : iC
        const S = { x: iC.x - aC.x, y: iC.y - aC.y }
        const E = { x: fC.x - aC.x, y: fC.y - aC.y }
        const ctrl = { x: (S.x + E.x) / 2 + 0.1 * (E.y - S.y), y: (S.y + E.y) / 2 }
        const N = 72
        const quadros: Keyframe[] = []
        for (let k = 0; k <= N; k++) {
            const u = k / N
            const v = Math.min(u / 0.9, 1)
            const e = -(Math.cos(Math.PI * v) - 1) / 2
            const x = (1 - e) * (1 - e) * S.x + 2 * (1 - e) * e * ctrl.x + e * e * E.x
            const y = (1 - e) * (1 - e) * S.y + 2 * (1 - e) * e * ctrl.y + e * e * E.y
            const surge = Math.min(u / 0.08, 1)                           // sai do ícone
            const some = u < 0.8 ? 1 : Math.max(0, 1 - (u - 0.8) / 0.2)  // funde-se no card
            quadros.push({ transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(1 - 0.75 * e).toFixed(3)})`, opacity: (surge * some).toFixed(3), offset: u })
        }
        const anim = botao.animate(quadros, { duration: 2200, easing: 'linear', fill: 'forwards' })
        anim.onfinish = () => { setVoltando(false); setNoAviso(true) }
        return () => anim.cancel()
    }, [voltando])

    if (!fase || (!visivel && !voltando) || (noAviso && !voltando)) return null

    return (
        <>
            <style>{`
                @keyframes iuCorridaAnel { 0% { transform: scale(1); opacity: .55 } 100% { transform: scale(1.7); opacity: 0 } }
                @keyframes iuCorridaEntra { from { transform: scale(.3); opacity: 0 } to { transform: scale(1); opacity: 1 } }
                @media (prefers-reduced-motion: reduce) { .iu-corrida-anel { animation: none !important } }
            `}</style>
            <button
                key={marca.ciclo}
                ref={botaoRef}
                type="button"
                onPointerDown={aoPressionar}
                onPointerMove={aoMover}
                onPointerUp={aoSoltar}
                onPointerCancel={() => { inicio.current = null; setArrastando(false); setPos(null) }}
                aria-label={`Ver a corrida: ${fase.titulo}. Arraste para mudar de lugar`}
                title={fase.titulo}
                className="fixed z-[45] flex items-center justify-center rounded-full touch-none select-none"
                style={{
                    ...(arrastando && pos ? { left: pos.x, top: pos.y } : ancoras(canto)),
                    width: TAMANHO,
                    height: TAMANHO,
                    // nasce com efeito sempre que aparece (na home, ou ao sair dela/da pedir motorista); durante o voo ele não nasce, o voo pousa nele
                    animation: avisoCorrida || voo ? 'none' : 'iuCorridaEntra .5s cubic-bezier(.2,.8,.2,1) both',
                                        transition: arrastando ? 'none' : 'left .38s cubic-bezier(.2,.8,.2,1), right .38s cubic-bezier(.2,.8,.2,1), top .38s cubic-bezier(.2,.8,.2,1), bottom .38s cubic-bezier(.2,.8,.2,1), transform .2s ease',
                    transform: arrastando ? 'scale(1.08)' : 'scale(1)',
                    background: 'transparent',
                    cursor: arrastando ? 'grabbing' : 'pointer',
                }}
            >
                {/* anel que pulsa na cor do status: diz que a corrida está viva */}
                <span aria-hidden className="iu-corrida-anel absolute inset-0 rounded-full pointer-events-none" style={{ border: `2px solid ${cor}`, animation: voo ? 'none' : 'iuCorridaAnel 1.8s ease-out infinite' }} />
                <span data-slot-corrida className="relative flex items-center justify-center" style={{ opacity: voo ? 0 : 1 }}>
                    <IconeCorridaV4 progresso={fase.progresso} cor={cor} />
                </span>
            </button>
        </>
    )
}
