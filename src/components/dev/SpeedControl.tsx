'use client'
// Widget da SIMULAÇÃO DE CORRIDA (só ambiente local): aparece sempre que a simulação está ligada, em qualquer tela.
// Horizontal, só 1× 2× 5× 10× 20× e o X. Pode ser arrastado (segurar e mover) para qualquer canto. O X só esconde
// esta vez: quando a simulação for ligada de novo ele volta sozinho.
import { useEffect, useRef, useState } from 'react'
import { Car, X } from 'lucide-react'
import { isLocalDevOnly } from '@/lib/devOnly'

const OPCOES = [1, 2, 5, 10, 20]
const CHAVE_POS = 'iuser_sim_widget_pos'
const CHAVE_FECHADO = 'iuser_sim_widget_fechado'

type Pos = { x: number; y: number }

export default function SpeedControl() {
    const [dev, setDev] = useState(false)
    const [ligada, setLigada] = useState(false)
    const [desde, setDesde] = useState<string | null>(null)
    const [speed, setSpeed] = useState(1)
    const [fechado, setFechado] = useState<string | null>(null)
    const [pos, setPos] = useState<Pos | null>(null)
    const arrasto = useRef<{ dx: number; dy: number; x0: number; y0: number; moveu: boolean } | null>(null)

    useEffect(() => {
        if (!isLocalDevOnly()) return
        setDev(true)
        try {
            const p = localStorage.getItem(CHAVE_POS)
            if (p) setPos(JSON.parse(p))
            setFechado(localStorage.getItem(CHAVE_FECHADO))
        } catch { /* sem armazenamento */ }
        let vivo = true
        const ler = () => fetch('/api/dev/speed', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((d) => {
            if (!vivo || !d) return
            setLigada(!!d.on); setDesde(d.since ?? null)
            if (d.speed) setSpeed(d.speed)
        }).catch(() => {})
        ler()
        const t = setInterval(ler, 4000)
        return () => { vivo = false; clearInterval(t) }
    }, [])

    if (!dev || !ligada) return null
    // esta ligação já foi fechada pelo X? então fica escondido até a próxima ligação
    if (desde && fechado === desde) return null

    const escolher = (v: number) => {
        setSpeed(v)
        void fetch('/api/dev/speed', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ speed: v }) }).catch(() => {})
    }

    const fechar = () => {
        const marca = desde ?? 'on'
        setFechado(marca)
        try { localStorage.setItem(CHAVE_FECHADO, marca) } catch { /* sem armazenamento */ }
    }

    const iniciarArrasto = (e: React.PointerEvent<HTMLDivElement>) => {
        const r = e.currentTarget.getBoundingClientRect()
        arrasto.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moveu: false }
        e.currentTarget.setPointerCapture(e.pointerId)
    }
    const mover = (e: React.PointerEvent<HTMLDivElement>) => {
        const a = arrasto.current
        if (!a) return
        if (!a.moveu && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 6) return
        a.moveu = true
        const w = e.currentTarget.offsetWidth, h = e.currentTarget.offsetHeight
        const x = Math.min(Math.max(4, e.clientX - a.dx), window.innerWidth - w - 4)
        const y = Math.min(Math.max(4, e.clientY - a.dy), window.innerHeight - h - 4)
        setPos({ x, y })
    }
    const soltar = () => {
        const a = arrasto.current
        arrasto.current = null
        if (a?.moveu && pos) { try { localStorage.setItem(CHAVE_POS, JSON.stringify(pos)) } catch { /* sem armazenamento */ } }
    }

    const posStyle = pos ? { left: pos.x, top: pos.y } : { right: 10, top: 72 }

    return (
        <div role="group" aria-label="Simulação de corrida ligada"
            onPointerDown={iniciarArrasto} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
            className="fixed flex items-center gap-1 rounded-full pl-2 pr-1 py-1 shadow-lg select-none touch-none"
            style={{ ...posStyle, zIndex: 90, background: '#f97316', color: '#ffffff', cursor: 'grab' }}>
            <span aria-label="Corrida" title="Simulação de corrida" className="flex items-center pr-1" style={{ color: '#ffffff' }}><Car size={16} strokeWidth={2.4} /></span>
            {OPCOES.map((v) => {
                const ativo = speed === v
                return (
                    <button key={v} type="button" onClick={(e) => { if (arrasto.current?.moveu) { e.preventDefault(); return } escolher(v) }}
                        className="h-7 min-w-[36px] px-1.5 rounded-full text-[12px] font-black transition active:scale-95"
                        style={{ background: ativo ? '#ffffff' : 'rgba(255,255,255,0.18)', color: ativo ? '#f97316' : '#ffffff' }}>
                        {v}×
                    </button>
                )
            })}
            <button type="button" aria-label="Fechar widget da simulação" onClick={(e) => { if (arrasto.current?.moveu) { e.preventDefault(); return } fechar() }}
                className="h-7 w-7 rounded-full flex items-center justify-center active:scale-95" style={{ background: 'rgba(0,0,0,0.18)', color: '#ffffff' }}>
                <X size={14} />
            </button>
        </div>
    )
}
