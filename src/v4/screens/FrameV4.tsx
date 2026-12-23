'use client'
// Moldura das páginas da v4 (/homepage/<rota>): fundo do tema v4 (claro ou escuro), a NavbarV4 colada embaixo e o menu de modos (ModoV4).
// Fica FORA da casca da v3 (SHELL_EXCLUDED: /homepage). Tamanhos arbitrários vão em `style` (src/v4 não entra no scan do Tailwind).
import { useCarregarPedidosVivos } from '../pedidosVivosV4'
import { useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { useTheme } from '@/app/contexts/theme'
import { useFontStore } from '@/store/useFontStore'
import NavbarV4 from '@/v4/NavbarV4'
import IlhaV4 from '@/v4/IlhaV4'
import ModoV4, { MODO_DESTINO_KEY } from '@/v4/ModoV4'
import { caminhoV4 } from '@/v4/avisosV4'

type Modo = 'pessoa' | 'loja' | 'motorista'
// ordem dos modos: andar para a direita (avançar) desliza do lado direito; voltar desliza do esquerdo
const ORDEM: Record<Modo, number> = { pessoa: 0, loja: 1, motorista: 2 }
const modoDaRota = (path: string): Modo => (path.includes('/painel-loja/') || path.includes('/painel-loja-completo/') ? 'loja' : path.includes('/canal-do-motorista') ? 'motorista' : 'pessoa')

export default function FrameV4({ children }: { children: ReactNode }) {
    // as corridas vivas (cliente e motorista) são carregadas aqui, uma vez, para a barra mostrar a corrida em qualquer página
    useCarregarPedidosVivos()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    // tamanho das letras (Personalizar): as telas v4 usam tamanhos em pixels, então a moldura aplica um zoom proporcional
    const zoom = ({ normal: 1, large: 1.125, 'extra-large': 1.25 } as Record<string, number>)[useFontStore((s) => s.fontSize)] ?? 1
    const [modoAberto, setModoAberto] = useState(false)
    const caminho = usePathname() || ''
    // o pedir motorista é uma tela de mapa cheio com a própria folha e o voltar: a barra de baixo (e a faixa de avisos) sai dela
    const semBarra = caminho.startsWith('/homepage/pedir-motorista')
    const router = useRouter()
    // direção do deslocamento: 1 = entra pela direita, -1 = entra pela esquerda; null = sem animação
    const [dir, setDir] = useState<number | null>(null)
    // altura real da barra de baixo (com a faixa de avisos): a página reserva esse espaço, para o último cartão nunca ficar escondido atrás dela
    const [barraH, setBarraH] = useState(88)
    useEffect(() => {
        const barra = document.querySelector<HTMLElement>('[data-v4-barra]')
        if (!barra) return
        const medir = () => {
            const h = Math.ceil(barra.getBoundingClientRect().height)
            setBarraH(h)
            // as telas de mapa cheio (pedir motorista) descontam essa altura para caber acima da barra
            document.documentElement.style.setProperty('--v4-barra-h', `${h}px`)
        }
        medir()
        const ro = new ResizeObserver(medir)
        ro.observe(barra)
        return () => ro.disconnect()
    }, [caminho])

    useEffect(() => {
        // o clique no menu de modos guardou o modo de destino e de onde a pessoa veio
        let info: { para?: string; de?: string } | null = null
        try { info = JSON.parse(sessionStorage.getItem(MODO_DESTINO_KEY) || 'null'); sessionStorage.removeItem(MODO_DESTINO_KEY) } catch { /* sem sessionStorage */ }
        const para = info?.para as Modo | undefined
        if (!info || !info.de || !para || !(para in ORDEM)) return
        const de = modoDaRota(info.de)
        if (para === de) return
        setDir(ORDEM[para] > ORDEM[de] ? 1 : -1)
    }, [caminho])
    return (
        <div
            className="min-h-dvh w-full"
            style={{
                background: claro ? '#ffffff' : '#0b0d10',
                color: claro ? '#0b0d10' : '#ffffff',
                // espaço para a navbar (ela tem ~78 px de altura, medida no navegador) e a área segura de baixo;
                // o rodapé nunca fica escondido atrás dela
                paddingBottom: semBarra ? 'env(safe-area-inset-bottom)' : `calc(${barraH + 16}px + env(safe-area-inset-bottom) + var(--staging-banner-h, 0px))`,
            }}
        >
            {/* links que ainda apontam para uma tela da v3 (dentro das telas) abrem a versão v4 dela */}
            <main
                key={caminho}
                onClickCapture={(e) => {
                    const a = (e.target as HTMLElement).closest('a')
                    const href = a?.getAttribute('href')
                    if (!a || !href || !href.startsWith('/') || href.startsWith('//') || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey) return
                    const dest = caminhoV4(href)
                    if (!dest || dest === href) return
                    e.preventDefault()
                    router.push(dest)
                }}
                className={`mx-auto w-full px-4 pt-4 ${dir !== null && !semBarra ? 'v4-desloca' : ''}`} style={{ maxWidth: 720, zoom, ['--v4-dir' as string]: dir ?? 1 }}>
                {children}
            </main>
            {/* deslocamento entre modos: a página entra deslizando e aparecendo (some com "reduzir movimento") */}
            <style>{`
                @keyframes v4-desloca { from { transform: translateX(calc(var(--v4-dir) * 56px)); opacity: 0 } to { transform: none; opacity: 1 } }
                .v4-desloca { animation: v4-desloca 380ms cubic-bezier(0.2, 0.8, 0.2, 1) both }
                @media (prefers-reduced-motion: reduce) { .v4-desloca { animation: none } }
            `}</style>
            {/* a barra aparece em todas as telas da v4, inclusive no pedir motorista (que é tela cheia, mas não esconde a barra) */}
            <NavbarV4 claro={claro} onModo={() => setModoAberto(true)} faixa={<IlhaV4 />} />
            <ModoV4 aberto={modoAberto} onFechar={() => setModoAberto(false)} />
        </div>
    )
}
