'use client'
// Barra da música na v4: aparece em cima da barra de baixo quando há uma faixa tocando ou pausada.
// O áudio mora no GlobalPlayerHost (providers), então a música continua ao trocar de página.
// Tocar no título abre a página da faixa (o endereço é traduzido para a v4 pelo caminhoV4).
import { Pause, Play, X } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { usePlayerStore } from '@/store/usePlayerStore'
import { isInternalHref, miniHidden } from '@/modules/player'
import { useRouter } from './useRouterV4'
import { caminhoV4 } from './avisosV4'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
export default function MiniPlayerV4({ claro }: { claro?: boolean }) {
    const router = useRouter()
    const item = usePlayerStore((s) => s.item)
    const playing = usePlayerStore((s) => s.playing)
    const toggle = usePlayerStore((s) => s.toggle)
    const close = usePlayerStore((s) => s.close)
    const pathname = usePathname() || '/'
    // a faixa some onde ela seria repetição (o flash no próprio feed do Flash), como na casca 3.0
    if (!item || miniHidden(item, pathname)) return null

    const musica = item.kind === 'musica'
    const cor = claro
        ? { fundo: '#f4f5f7', texto: '#0b0d10', sub: '#71717a' }
        : { fundo: '#161a20', texto: '#ffffff', sub: '#9ca3af' }

    const abrir = () => {
        const destino = caminhoV4(item.href) ?? item.href
        if (isInternalHref(destino)) router.push(destino)
    }

    return (
        <div className="flex items-center gap-2.5 px-3 h-14 border-b" style={{ background: cor.fundo, color: cor.texto, borderColor: claro ? '#e4e4e7' : '#1f242c' }}>
            <button type="button" onClick={abrir} className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
                <span className="w-9 h-9 rounded-lg overflow-hidden flex-shrink-0" style={{ background: '#f97316' }}>
                    {item.cover && <img src={item.cover} alt="" className="w-full h-full object-cover" />}
                </span>
                <span className="min-w-0">
                    <span className="block text-[13px] font-black truncate">{item.title}</span>
                    <span className="block text-[11px] font-semibold truncate" style={{ color: cor.sub }}>{item.sub}</span>
                </span>
            </button>
            {musica && (
                <button type="button" aria-label={playing ? 'Pausar' : 'Tocar'} onClick={toggle} className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                    {playing ? <Pause size={16} /> : <Play size={16} />}
                </button>
            )}
            <button type="button" aria-label="Fechar o player" onClick={close} className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ color: cor.sub }}>
                <X size={16} />
            </button>
        </div>
    )
}
