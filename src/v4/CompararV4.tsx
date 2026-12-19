'use client'
// Comparação lado a lado (só para conferir): a home da v4 no tema escuro e a MESMA home no tema claro,
// cada uma no tamanho de um celular. As duas rolam juntas: quando uma desliza, a outra acompanha.
// Abre com /homepage?comparar=1.
import { useRef } from 'react'

const LARGURA = 390

export default function CompararV4() {
    const quadros = useRef<(HTMLIFrameElement | null)[]>([null, null])
    const travado = useRef(false)

    // liga a rolagem de um quadro ao outro (os dois são da mesma origem, então dá para ler o scroll)
    const ligar = (i: number) => {
        const w = quadros.current[i]?.contentWindow
        if (!w) return
        const aoRolar = () => {
            if (travado.current) return
            const outro = quadros.current[1 - i]?.contentWindow
            if (!outro) return
            travado.current = true
            outro.scrollTo(0, w.scrollY)
            setTimeout(() => { travado.current = false }, 0)
        }
        w.addEventListener('scroll', aoRolar, { passive: true })
    }

    return (
        <main className="min-h-dvh w-full flex flex-col items-center gap-3 p-4" style={{ background: '#1f2937', color: '#f4f6f0' }}>
            <div className="text-[13px] font-bold">Comparação: v4 tema escuro × v4 tema claro (rolam juntas)</div>
            <div className="flex flex-nowrap items-start justify-center gap-4 w-full">
                <Quadro titulo="v4 · tema escuro" src="/homepage" onLoad={(f) => { quadros.current[0] = f; ligar(0) }} />
                <Quadro titulo="v4 · tema claro" src="/homepage?claro=1" onLoad={(f) => { quadros.current[1] = f; ligar(1) }} />
            </div>
        </main>
    )
}

function Quadro({ titulo, src, onLoad }: { titulo: string; src: string; onLoad: (f: HTMLIFrameElement) => void }) {
    return (
        <div className="flex flex-col items-center gap-2">
            <div className="text-[12px] font-bold">{titulo}</div>
            <iframe
                src={src}
                title={titulo}
                onLoad={(e) => onLoad(e.currentTarget)}
                className="rounded-[28px] bg-white"
                style={{ width: `min(${LARGURA}px, 44vw)`, height: 'calc(100dvh - 120px)', maxHeight: 844, border: '6px solid #0b0d10' }}
            />
        </div>
    )
}
