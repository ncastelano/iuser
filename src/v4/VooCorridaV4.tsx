'use client'
// Voo entre o card da corrida e o ícone da barra, feito por frame (requestAnimationFrame) para acompanhar
// o alvo enquanto a página rola. Três fases:
//  saída:  o card encolhe no lugar até virar bolinha; a bolinha viaja em curva até o ícone da barra.
//  volta:  a bolinha sai do ícone, viaja até o card e se expande até virar o card de novo.
import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useEstadoPedidosV4, concluirVoo, faseDoPedido, corDaFase, textoSobre } from './pedidosVivosV4'
import { IconeCorridaV4 } from './IconeCorridaV4'
import { ALTURA_DO_BOTAO } from './CorridaFlutuanteV4'

const TAM = 40        // tamanho da bolinha (= ícone da barra)
const MARGEM_BOTAO = 12 // margem do botão flutuante até a borda (igual ao CorridaFlutuanteV4)
const MARGEM = 28     // a bolinha não sai da tela enquanto voa
const T_ENCOLHER = 240
const T_VIAGEM = 600
const T_EXPANDIR = 320
const T_SUMIR = 180

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

type Ponto = { x: number; y: number }

function centroDe(el: Element | null): Ponto & { w: number; h: number } | null {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }
}

function naTela(p: Ponto): Ponto {
    return { x: clamp(p.x, MARGEM, window.innerWidth - MARGEM), y: clamp(p.y, MARGEM, window.innerHeight - MARGEM) }
}

// curva suave: sobe um pouco antes de descer até o destino (quadrática com controle acima do meio)
function curva(a: Ponto, b: Ponto, u: number): Ponto {
    const cx = (a.x + b.x) / 2
    const cy = Math.min(a.y, b.y) - 90
    const v = 1 - u
    return { x: v * v * a.x + 2 * v * u * cx + u * u * b.x, y: v * v * a.y + 2 * v * u * cy + u * u * b.y }
}

export function VooCorridaV4() {
    const { voo, pedido } = useEstadoPedidosV4()
    const boxRef = useRef<HTMLDivElement>(null)
    const textoRef = useRef<HTMLDivElement>(null)
    const bordaRef = useRef<HTMLDivElement>(null)
    const iconeRef = useRef<HTMLDivElement>(null)

    // layout effect: o voo já está na posição de partida antes de a tela ser pintada (sem um quadro no canto)
    useLayoutEffect(() => {
        const box = boxRef.current
        if (!voo || !box) return
        const saida = voo.tipo === 'saida'
        const card = document.querySelector('[data-pedido-vivo]')
        const slot = document.querySelector<HTMLElement>('[data-slot-corrida]')
        const texto = textoRef.current
        const borda = bordaRef.current
        const icone = iconeRef.current
        const larg = voo.de?.width ?? card?.getBoundingClientRect().width ?? 320
        if (texto) texto.style.width = `${larg}px`

        // a saída pode vir de uma área da tela (a página inteira), não só do card da home
        const ini = voo.de
            ? { x: voo.de.left + voo.de.width / 2, y: voo.de.top + voo.de.height / 2, w: voo.de.width, h: voo.de.height }
            : centroDe(card)
        const origemSaida = naTela(ini ? { x: ini.x, y: ini.y } : { x: window.innerWidth / 2, y: window.innerHeight - 60 })
        const cw0 = ini?.w ?? larg
        const ch0 = ini?.h ?? 80

        const desenha = (cx: number, cy: number, w: number, h: number, raio: number) => {
            box.style.width = `${w}px`
            box.style.height = `${h}px`
            box.style.borderRadius = `${raio}px`
            box.style.transform = `translate3d(${cx - w / 2}px, ${cy - h / 2}px, 0)`
        }
        // onde o botão flutuante vai nascer: no botão (se já está na tela) ou no canto salvo, acima da barra
        const alvoSlot = (): Ponto => {
            const c = centroDe(document.querySelector('[data-slot-corrida]'))
            if (c) return { x: c.x, y: c.y }
            const canto = window.localStorage.getItem('iuser_corrida_canto') || 'br'
            const faixa = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--staging-banner-h')) || 0
            const x = canto.endsWith('l') ? MARGEM_BOTAO + TAM / 2 : window.innerWidth - MARGEM_BOTAO - TAM / 2
            const y = canto.startsWith('t') ? MARGEM_BOTAO + TAM / 2 : window.innerHeight - faixa - ALTURA_DO_BOTAO - TAM / 2
            return { x, y }
        }
        const alvoCard = (): Ponto & { w: number; h: number } => {
            const c = centroDe(document.querySelector('[data-pedido-vivo]'))
            return c ? { ...naTela({ x: c.x, y: c.y }), w: c.w, h: c.h } : { x: origemSaida.x, y: origemSaida.y, w: cw0, h: ch0 }
        }
        const setOp = (el: HTMLElement | null, v: number) => { if (el) el.style.opacity = String(clamp(v, 0, 1)) }

        const origemEntrada = alvoSlot()
        const inicio = performance.now()
        let raf = 0
        let cancelado = false
        let slotFeito = false
        let fimVoo = 0
        const total = saida ? T_ENCOLHER + T_VIAGEM : T_VIAGEM + T_EXPANDIR
        const reduz = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

        // estado inicial: bolinha/card no ponto de partida
        if (saida) desenha(origemSaida.x, origemSaida.y, cw0, ch0, 16)
        else desenha(origemEntrada.x, origemEntrada.y, TAM, TAM, TAM / 2)
        setOp(texto, saida ? 1 : 0)
        setOp(borda, saida ? 1 : 0)
        setOp(icone, saida ? 0 : 1)

        const passo = (agora: number) => {
            if (cancelado) return
            const t = agora - inicio

            if (saida) {
                if (t < T_ENCOLHER) {
                    const e = ease(t / T_ENCOLHER)
                    desenha(origemSaida.x, origemSaida.y, lerp(cw0, TAM, e), lerp(ch0, TAM, e), lerp(16, TAM / 2, e))
                    setOp(texto, 1 - t / (T_ENCOLHER * 0.5))
                    setOp(borda, 1 - e)
                    setOp(icone, (e - 0.55) / 0.45)
                } else if (t < total) {
                    const u = ease((t - T_ENCOLHER) / T_VIAGEM)
                    const alvo = alvoSlot()
                    const p = curva(origemSaida, alvo, u)
                    desenha(p.x, p.y, TAM, TAM, TAM / 2)
                    setOp(texto, 0); setOp(borda, 0); setOp(icone, 1)
                } else {
                    if (!slotFeito) {
                        slotFeito = true
                        // quadro final exato: a bolinha termina em cima do ícone (o último quadro calculado para antes)
                        const alvo = alvoSlot()
                        desenha(alvo.x, alvo.y, TAM, TAM, TAM / 2)
                        // a bolinha chegou: a coluna da barra mostra o ícone real por baixo (mesmo desenho)
                        const s = document.querySelector<HTMLElement>('[data-slot-corrida]')
                        if (s) s.style.opacity = '1'
                        fimVoo = agora
                    }
                    setOp(box, 1 - (agora - fimVoo) / T_SUMIR)
                    if (agora - fimVoo >= T_SUMIR) { concluirVoo(); return }
                }
            } else {
                if (t < T_VIAGEM) {
                    const u = ease(t / T_VIAGEM)
                    const alvo = alvoCard()
                    const p = curva(origemEntrada, alvo, u)
                    desenha(p.x, p.y, TAM, TAM, TAM / 2)
                    setOp(icone, 1); setOp(borda, 0); setOp(texto, 0)
                } else if (t < total) {
                    const v = ease((t - T_VIAGEM) / T_EXPANDIR)
                    const alvo = alvoCard()
                    const inicioP = curva(origemEntrada, alvoCard(), 1)
                    const cx = lerp(inicioP.x, alvo.x, v)
                    const cy = lerp(inicioP.y, alvo.y, v)
                    desenha(cx, cy, lerp(TAM, alvo.w, v), lerp(TAM, alvo.h, v), lerp(TAM / 2, 16, v))
                    setOp(icone, 1 - v * 1.6)
                    setOp(borda, v)
                    setOp(texto, (v - 0.4) / 0.6)
                } else {
                    if (!slotFeito) {
                        slotFeito = true
                        fimVoo = agora
                        // quadro final exato: o overlay termina com o tamanho e o lugar reais do card
                        const cf = centroDe(document.querySelector('[data-pedido-vivo]'))
                        if (cf) desenha(cf.x, cf.y, cf.w, cf.h, 16)
                        // o card real aparece junto com o overlay sumindo (cross-fade): sem vazio entre os dois
                        const cardReal = document.querySelector<HTMLElement>('[data-pedido-vivo]')
                        if (cardReal) { cardReal.style.transition = `opacity ${T_SUMIR}ms ease`; cardReal.style.opacity = '1' }
                    }
                    // o texto do overlay sai antes do card real mostrar o dele: nunca os dois textos juntos
                    setOp(texto, 0)
                    setOp(box, 1 - (agora - fimVoo) / T_SUMIR)
                    if (agora - fimVoo >= T_SUMIR) { concluirVoo(); return }
                }
            }
            raf = requestAnimationFrame(passo)
        }

        if (reduz) { concluirVoo(); return }
        raf = requestAnimationFrame(passo)
        return () => { cancelado = true; cancelAnimationFrame(raf) }
    }, [voo])

    if (!voo || !pedido) return null
    const fase = faseDoPedido(pedido)
    const corVoo = corDaFase(pedido)
    const curto = (t: string | null) => (t ? t.split(',')[0].trim() : '—')
    const rota = `${curto(pedido.origem)} → ${curto(pedido.destino)}${pedido.km != null ? ` · ${pedido.km.toFixed(1).replace('.', ',')} km` : ''}`

    return createPortal(
        <div
            ref={boxRef}
            aria-hidden
            style={{
                position: 'fixed', left: 0, top: 0, zIndex: 70, pointerEvents: 'none', overflow: 'hidden',
                background: corVoo, boxSizing: 'border-box', willChange: 'transform, width, height, opacity',
            }}
        >
            <div ref={textoRef} style={{ position: 'absolute', left: 0, top: 0, padding: 14, boxSizing: 'border-box', color: textoSobre(corVoo) }}>
                <div style={{ fontSize: 16, fontWeight: 900, lineHeight: 1.2 }}>{fase.titulo}</div>
                <div style={{ fontSize: 12, fontWeight: 700, marginTop: 6 }}>{rota}</div>
            </div>
            <div ref={bordaRef} style={{ position: 'absolute', inset: 0, border: '2px solid #000000', borderRadius: 'inherit', boxSizing: 'border-box' }} />
            <div ref={iconeRef} style={{ position: 'absolute', left: '50%', top: '50%', width: TAM, height: TAM, marginLeft: -TAM / 2, marginTop: -TAM / 2 }}>
                <IconeCorridaV4 progresso={fase.progresso} cor={corVoo} />
            </div>
        </div>,
        document.body,
    )
}
