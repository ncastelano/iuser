'use client'
// A corrida que "vira" o ícone do aviso da navbar, e volta.
// IDA: o card encolhe (a cópia dele diminui e some), o fundo vira uma bolinha e o ícone do card aparece dentro dela;
// essa bolinha segue uma curva suave até o ícone do aviso e se funde nele.
// VOLTA: o caminho é o mesmo, percorrido ao contrário: o ícone do aviso sai, cresce e se transforma no card.
// Não é um botão: nada fica na tela enquanto a corrida está no aviso.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { usePathname } from 'next/navigation'
import { IconeCorridaV4 } from './IconeCorridaV4'
import { useEstadoPedidosV4, faseDoPedido, corDaFase, ultimoRetanguloDoCard, setCorridaNoAvisoVisivel, cardJaFoiVisto } from './pedidosVivosV4'
import { useAcaoTempoReal } from './AvisoBarraV4'

const ICONE = 40                 // o ícone do aviso e o do card têm 40 px
const DURACAO = 1300             // ms, da ida ou da volta (mais rápido)
const EVENTO_PULSO = 'iuser-corrida-no-aviso'

type Ret = { left: number; top: number; width: number; height: number }
type Fantasma = { g: HTMLDivElement; clone: HTMLElement | null; ic: HTMLDivElement; root: Root; W0: number; H0: number }

const centro = (r: Ret) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
const medir = (el: Element): Ret => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height } }
const suave = (x: number) => -(Math.cos(Math.PI * Math.min(Math.max(x, 0), 1)) - 1) / 2
const passo = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t) }
const misturar = (a: number, b: number, t: number) => a + (b - a) * t

/** o caminho do ícone, do centro do card até o centro do aviso: um arco bem leve, para não parecer reta dura. k=0 é o início, k=1 o fim. */
function arco(A: { x: number; y: number }, B: { x: number; y: number }, k: number) {
    const ctrl = { x: (A.x + B.x) / 2 - 0.08 * (B.y - A.y), y: (A.y + B.y) / 2 }
    return {
        x: (1 - k) * (1 - k) * A.x + 2 * (1 - k) * k * ctrl.x + k * k * B.x,
        y: (1 - k) * (1 - k) * A.y + 2 * (1 - k) * k * ctrl.y + k * k * B.y,
    }
}

/** cria a bolinha que representa a corrida no voo: o fundo da cor do status, a cópia do card (que encolhe) e o ícone. */
function criarFantasma(cor: string, cartao: HTMLElement | null, de: Ret, titulo: string, progresso: number): Fantasma {
    const g = document.createElement('div')
    Object.assign(g.style, {
        position: 'fixed', left: `${de.left}px`, top: `${de.top}px`, width: `${de.width}px`, height: `${de.height}px`,
        zIndex: '75', pointerEvents: 'none', overflow: 'hidden', boxSizing: 'border-box',
        background: cor, border: '2px solid #000000', borderRadius: '16px',
    } as Partial<CSSStyleDeclaration>)
    document.body.appendChild(g)

    let clone: HTMLElement | null = null
    if (cartao) {
        // a cópia do próprio card: é ela que "encolhe" até virar a bolinha
        clone = cartao.cloneNode(true) as HTMLElement
        clone.removeAttribute('data-pedido-vivo')
        clone.removeAttribute('data-aviso-corrida')
        Object.assign(clone.style, {
            position: 'absolute', left: '50%', top: '50%', width: `${de.width}px`, height: `${de.height}px`,
            margin: '0', transformOrigin: 'center', pointerEvents: 'none', opacity: '1', transform: 'translate(-50%, -50%)',
        } as Partial<CSSStyleDeclaration>)
        g.appendChild(clone)
    } else {
        // sem o card na tela: só o título, para a bolinha ter de onde sair
        const t = document.createElement('div')
        t.textContent = titulo
        Object.assign(t.style, { position: 'absolute', left: '14px', right: '14px', top: '50%', transform: 'translateY(-50%)', fontWeight: '900', fontSize: '14px', color: '#000000' } as Partial<CSSStyleDeclaration>)
        g.appendChild(t)
    }

    // o ícone: o MESMO desenho do aviso e do botão
    const ic = document.createElement('div')
    Object.assign(ic.style, {
        position: 'absolute', left: '50%', top: '50%', width: `${ICONE}px`, height: `${ICONE}px`,
        marginLeft: `-${ICONE / 2}px`, marginTop: `-${ICONE / 2}px`, opacity: '0',
    } as Partial<CSSStyleDeclaration>)
    g.appendChild(ic)
    const root = createRoot(ic)
    root.render(<IconeCorridaV4 progresso={progresso} cor={cor} />)
    return { g, clone, ic, root, W0: de.width, H0: de.height }
}

const T_ENCOLHE = 0.3   // primeiro tempo: o card encolhe no mesmo lugar até virar o ícone
const T_VIAGEM = 0.92   // segundo tempo: o ícone desce até o aviso e chega aqui (o fim do voo = aviso reage)

/** um quadro do voo, u de 0 a 1. A IDA vai do card ao aviso; a VOLTA é a mesma sequência ao contrário (t = 1 - u). */
function quadro(f: Fantasma, A: Ret, B: Ret, u: number, volta: boolean) {
    const t = volta ? 1 - u : u
    const cardC = centro(A)
    const iconC = centro(B)
    let x: number, y: number, w: number, h: number, r: number, cloneOp: number, iconOp: number
    if (t < T_ENCOLHE) {
        // 1) no mesmo lugar: o card diminui e vira o ícone
        const k = suave(t / T_ENCOLHE)
        x = cardC.x; y = cardC.y
        w = misturar(f.W0, ICONE, k); h = misturar(f.H0, ICONE, k); r = misturar(16, ICONE / 2, k)
        cloneOp = 1 - k
        iconOp = passo(0.55, 1, k)
    } else {
        // 2) já é o ícone: desce até o aviso
        const k = suave((t - T_ENCOLHE) / (T_VIAGEM - T_ENCOLHE))
        const p = arco(cardC, iconC, k)
        x = p.x; y = p.y; w = ICONE; h = ICONE; r = ICONE / 2
        cloneOp = 0
        iconOp = 1
    }
    f.g.style.left = `${x - w / 2}px`
    f.g.style.top = `${y - h / 2}px`
    f.g.style.width = `${w}px`
    f.g.style.height = `${h}px`
    f.g.style.borderRadius = `${r}px`
    // a bolinha some ao chegar no aviso (revelando o ícone de verdade) e, na volta, aparece já no aviso
    f.g.style.opacity = volta
        ? `${Math.min(passo(0, 0.08, u), 1 - passo(0.94, 1, u))}`
        : `${1 - passo(0.9, 0.97, u)}`
    if (f.clone) {
        f.clone.style.transform = `translate(-50%, -50%) scale(${w / f.W0})`
        f.clone.style.opacity = `${cloneOp}`
    }
    f.ic.style.opacity = `${iconOp}`
    f.ic.style.transform = `scale(${0.6 + 0.4 * iconOp})`
}

function limpar(f: Fantasma) {
    try { f.root.unmount() } catch { /* já desmontado */ }
    f.g.remove()
}

/** roda o voo por DURACAO ms: aoQuadro recebe o tempo de 0 a 1. */
function animar(aoQuadro: (u: number) => void, aoFim: () => void): () => void {
    let quadro = 0
    const t0 = performance.now()
    const tick = (agora: number) => {
        const u = Math.min((agora - t0) / DURACAO, 1)
        aoQuadro(u)
        if (u < 1) quadro = requestAnimationFrame(tick)
        else aoFim()
    }
    quadro = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(quadro)
}

/** a cor de fundo da tela da v4 (a mesma das páginas), para a tela "virar" a bolinha com a cor certa */
function fundoDaTela(): string {
    for (const el of [document.querySelector('main'), document.body, document.documentElement]) {
        if (!el) continue
        const c = getComputedStyle(el).backgroundColor
        if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? '#0b0d10' : '#ffffff'
}

/**
 * SAIR DA PEDIR MOTORISTA: a tela inteira encolhe para o centro e vira a bolinha (na cor do status);
 * o ícone que está no centro então desce até o ícone do aviso e se funde nele.
 */
function voarTelaParaAviso(cor: string, progresso: number, icone: Ret, aoPulsar: () => void, aoFim: () => void): () => void {
    const W = window.innerWidth
    const H = window.innerHeight
    const fundo = fundoDaTela()
    const g = document.createElement('div')
    Object.assign(g.style, {
        position: 'fixed', left: '0px', top: '0px', width: `${W}px`, height: `${H}px`,
        zIndex: '80', pointerEvents: 'none', overflow: 'hidden', boxSizing: 'border-box',
        background: fundo, borderRadius: '0px',
    } as Partial<CSSStyleDeclaration>)
    document.body.appendChild(g)
    const ic = document.createElement('div')
    Object.assign(ic.style, {
        position: 'absolute', left: '50%', top: '50%', width: `${ICONE}px`, height: `${ICONE}px`,
        marginLeft: `-${ICONE / 2}px`, marginTop: `-${ICONE / 2}px`, opacity: '0',
    } as Partial<CSSStyleDeclaration>)
    g.appendChild(ic)
    const root = createRoot(ic)
    root.render(<IconeCorridaV4 progresso={progresso} cor={cor} />)

    const A = { x: W / 2, y: H / 2 }
    const B = centro(icone)
    const T1 = 0.42 // a tela encolhe no centro até virar a bolinha
    let pulsou = false
    const quadro = (u: number) => {
        let x: number, y: number, w: number, h: number, r: number
        if (u < T1) {
            const k = suave(u / T1)
            x = A.x; y = A.y
            w = misturar(W, ICONE, k); h = misturar(H, ICONE, k); r = misturar(0, ICONE / 2, k)
            g.style.background = `color-mix(in srgb, ${cor} ${Math.round(k * 100)}%, ${fundo})`
            g.style.borderColor = k > 0.5 ? '#000000' : 'transparent'
            g.style.borderWidth = '2px'
            g.style.borderStyle = 'solid'
            ic.style.opacity = `${passo(0.55, 1, k)}`
        } else {
            // a bolinha, com o ícone no centro, desce até o aviso
            const k = suave((u - T1) / (1 - T1 - 0.06))
            const p = arco(A, B, k)
            x = p.x; y = p.y; w = ICONE; h = ICONE; r = ICONE / 2
            g.style.background = cor
            g.style.borderColor = '#000000'
            ic.style.opacity = '1'
        }
        g.style.left = `${x - w / 2}px`
        g.style.top = `${y - h / 2}px`
        g.style.width = `${w}px`
        g.style.height = `${h}px`
        g.style.borderRadius = `${r}px`
        g.style.opacity = `${1 - passo(0.9, 0.97, u)}`
        ic.style.transform = `scale(${0.6 + 0.4 * passo(0.3, 0.6, u)})`
        if (!pulsou && u >= 0.97) { pulsou = true; aoPulsar() }
    }
    const parar = animar(quadro, () => { try { root.unmount() } catch { /* já desmontado */ } g.remove(); aoFim() })
    return () => { parar(); try { root.unmount() } catch { /* já desmontado */ }; g.remove() }
}

export default function MorfoCorridaV4() {
    const pathname = usePathname()
    const { pedido, cardVisivel } = useEstadoPedidosV4()
    const acao = useAcaoTempoReal({ semCorrida: pathname.startsWith('/homepage/pedir-motorista') })
    const avisoCorrida = acao?.destino === '/pedir-motorista' && !acao?.concluida
    const naHome = pathname === '/homepage'
    const naPedir = pathname.startsWith('/homepage/pedir-motorista')
    // a corrida deve estar no aviso quando ela existe, o aviso aparece e o card não está à vista na home
    const deveEstarNoAviso = !!pedido && avisoCorrida && !naPedir && !(naHome && cardVisivel)
    const voo = useRef<{ no: boolean; parar: (() => void) | null; limpar: (() => void) | null }>({ no: false, parar: null, limpar: null })
    const info = useRef({ cor: '#bef264', progresso: 0.2, titulo: 'Buscando motorista' })
    if (pedido) {
        const f = faseDoPedido(pedido)
        info.current = { cor: corDaFase(pedido), progresso: f.progresso, titulo: f.titulo }
    }

    // a ida e a volta acontecem quando a situação muda; o voo em andamento termina antes de começar outro
    // o card já esteve na tela nesta sessão? Só assim a saída dele (rolar para baixo) voa; ao abrir a página não voa à toa
    const vistoRef = useRef(false)
    // ao fim de um voo, a situação é conferida de novo (o voo pode ter escondido uma mudança de card/página)
    const [acertar, setAcertar] = useState(0)
    const caminhoAnterior = useRef(pathname)
    useLayoutEffect(() => {
        const v = voo.current
        // saiu da tela de pedir motorista para outra página: a tela inteira vira a bolinha e ela vai para o aviso
        const saiuDaPedir = caminhoAnterior.current.startsWith('/homepage/pedir-motorista') && !naPedir
        caminhoAnterior.current = pathname
        if (saiuDaPedir && pedido && avisoCorrida && !v.parar) {
            const aviso = document.querySelector<HTMLElement>('[data-aviso-corrida-icone]')
            if (aviso) {
                const { cor, progresso } = info.current
                v.parar = voarTelaParaAviso(cor, progresso, medir(aviso),
                    () => { setCorridaNoAvisoVisivel(true); window.dispatchEvent(new Event(EVENTO_PULSO)) },
                    () => { v.parar = null; v.limpar = null; v.no = true; setAcertar((n) => n + 1) })
                v.limpar = null
                return
            }
        }
        if (!pedido) { // a corrida acabou: some sem voo
            v.parar?.(); v.limpar?.(); v.parar = null; v.limpar = null; v.no = false
            setCorridaNoAvisoVisivel(false)
            return
        }
        if (cardVisivel) vistoRef.current = true
        // a página acabou de abrir e o card ainda não informou onde está: o aviso fica como está, sem voo
        if (!cardJaFoiVisto()) { const h = naHome ? false : deveEstarNoAviso; v.no = h; setCorridaNoAvisoVisivel(h); return }
        if (!vistoRef.current) { v.no = deveEstarNoAviso; setCorridaNoAvisoVisivel(deveEstarNoAviso); return }
        if (v.parar) return
        if (deveEstarNoAviso === v.no) { setCorridaNoAvisoVisivel(deveEstarNoAviso); return }
        const aviso = document.querySelector<HTMLElement>('[data-aviso-corrida-icone]')
        const cartaoEl = document.querySelector<HTMLElement>('[data-pedido-vivo]')
        const cartao0: Ret | null = cartaoEl ? medir(cartaoEl) : ultimoRetanguloDoCard()
        // se o card saiu da tela (rolou para cima ou para baixo), o encolhimento acontece na borda visível, para a pessoa ver
        const cartao: Ret | null = cartao0 && { ...cartao0, top: Math.min(Math.max(cartao0.top, 96), window.innerHeight - 140) }
        if (!aviso || !cartao) { v.no = deveEstarNoAviso; setCorridaNoAvisoVisivel(deveEstarNoAviso); return } // sem onde voar: só marca a situação
        const icone = medir(aviso)
        const { cor, progresso, titulo } = info.current

        if (deveEstarNoAviso) {
            // IDA: o card vira a bolinha e voa para o ícone do aviso
            setCorridaNoAvisoVisivel(false)
            const f = criarFantasma(cor, cartaoEl, cartao, titulo, progresso)
            // o card real some enquanto a bolinha voa: só a bolinha aparece, sem dois cards na tela
            if (cartaoEl) cartaoEl.style.opacity = '0'
            let pulsou = false
            const parar = animar(
                (u) => {
                    quadro(f, cartao, icone, u, false)
                    if (!pulsou && u >= 0.97) { pulsou = true; setCorridaNoAvisoVisivel(true); window.dispatchEvent(new Event(EVENTO_PULSO)) }
                },
                () => { limpar(f); v.parar = null; v.limpar = null; v.no = true; setAcertar((n) => n + 1) },
            )
            v.parar = () => parar()
            v.limpar = () => limpar(f)
        } else if (naHome && cardVisivel) {
            // VOLTA: o ícone do aviso sai e vira o card de novo (o mesmo caminho, ao contrário)
            setCorridaNoAvisoVisivel(false)
            const f = criarFantasma(cor, cartaoEl, cartao, titulo, progresso)
            if (cartaoEl) cartaoEl.style.opacity = '0'
            quadro(f, cartao, icone, 0, true) // começa exatamente no ícone do aviso
            const parar = animar(
                (u) => quadro(f, cartao, icone, u, true),
                () => { limpar(f); if (cartaoEl) cartaoEl.style.opacity = ''; v.parar = null; v.limpar = null; v.no = false; setAcertar((n) => n + 1) },
            )
            v.parar = () => parar()
            v.limpar = () => limpar(f)
        } else {
            v.no = false // saiu da home ou foi para a pedir motorista: a bolinha não volta sozinha
            setCorridaNoAvisoVisivel(false)
        }
    }, [pedido, deveEstarNoAviso, avisoCorrida, naHome, cardVisivel, pathname, naPedir, acertar])

    // se o componente sair da tela no meio de um voo, limpa a bolinha
    useEffect(() => () => { voo.current.parar?.(); voo.current.limpar?.() }, [])

    return null
}
