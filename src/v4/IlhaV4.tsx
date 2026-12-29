'use client'
// Faixa da barra da v4: o botão de AVISOS (sininho, com o número de avisos não lidos) e, ao lado, a AÇÃO em tempo real
// (corrida, pedido da loja: um por vez, da cor do que está acontecendo). Aviso rápido do sistema (lib/toast) passa na frente
// até sumir. Os avisos em si ficam na página de Avisos; aqui não passam mais avisos.
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useIslandMessage, toast } from '@/lib/toast'
import { useCoresV4 } from './paletaV4'
import { useAcaoTempoReal } from './AvisoBarraV4'
import { IconeCorridaV4 } from './IconeCorridaV4'
import { useCorridaNoAvisoVisivel, degradeDaCor } from './pedidosVivosV4'
import { caminhoV4 } from './avisosV4'
import { goWithFocus } from '@/lib/urlFocus'

export default function IlhaV4() {
    const router = useRouter()
    const { userId } = useProfile()
    const { colors } = useCoresV4()
    const { msg } = useIslandMessage()
    // na tela de pedir motorista a corrida já está na tela: a faixa não repete (pedidos da loja continuam)
    const naTelaDaCorrida = (usePathname() || '').startsWith('/homepage/pedir-motorista')
    const acao = useAcaoTempoReal({ semCorrida: naTelaDaCorrida })
    // o botão da corrida pousou no card: o card "pulsa" uma vez, como quem recebe a corrida de volta
    const [pousou, setPousou] = useState(0)
    // a corrida só aparece no aviso depois de pousar (e some enquanto o card está na home)
    const corridaNoAviso = useCorridaNoAvisoVisivel()
    // a corrida VIVA (a voar e a pousar); a concluída é só um aviso de avaliar
    const corridaViva = acao?.destino === '/pedir-motorista' && !acao?.concluida
    useEffect(() => {
        const onPousou = () => setPousou((n) => n + 1)
        window.addEventListener('iuser-corrida-no-aviso', onPousou)
        return () => window.removeEventListener('iuser-corrida-no-aviso', onPousou)
    }, [])

    if (!msg && !acao) return null

    const corSino = msg ? (msg.kind === 'error' ? '#dc2626' : msg.kind === 'success' ? '#16a34a' : '#f97316') : (acao?.cor ?? '#f97316')

    let conteudo: React.ReactNode = null
    if (msg) {
        const cor = corSino
        conteudo = (
            <button onClick={() => { msg.action?.onClick?.(); toast.dismiss(msg.id) }} className="flex items-center gap-2.5 w-full min-w-0 py-2.5 px-3 text-left" aria-label={msg.text}>
                <span className="w-1 self-stretch flex-shrink-0" style={{ background: cor }} />
                <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-black truncate" style={{ color: colors.textPrimary }}>{msg.text}</span>
                    {msg.description && <span className="block text-[11px] truncate" style={{ color: colors.textSecondary }}>{msg.description}</span>}
                </span>
                {msg.action && <span className="text-[11.5px] font-black flex-shrink-0" style={{ color: cor }}>{msg.action.label}</span>}
            </button>
        )
    } else if (acao) {
        const Icone = acao.Icone
        // a cor do status é o fundo do card (como o card da home) e o texto segue o contraste dela: branco, ou preto no lima
        conteudo = (
            <button type="button" onClick={() => { const dest = caminhoV4(acao.destino) ?? acao.destino; goWithFocus(router, dest) }}
                data-aviso-corrida={corridaViva ? '' : undefined}
                key={corridaViva ? `corrida-${pousou}` : undefined}
                aria-label={`${acao.titulo}: ${acao.texto}`} className="relative flex items-center gap-2.5 w-full min-w-0 py-2.5 px-3 text-left"
                style={{ background: degradeDaCor(acao.cor), color: acao.corTexto, transition: 'opacity .25s ease', opacity: corridaViva && !corridaNoAviso ? 0 : 1, pointerEvents: corridaViva && !corridaNoAviso ? 'none' : undefined, animation: corridaViva && pousou ? 'iuAvisoPousa .6s cubic-bezier(.2,.8,.2,1)' : undefined }}>
                {corridaViva ? (
                    <span data-aviso-corrida-icone="" className="flex-shrink-0 flex items-center justify-center">
                        <IconeCorridaV4 progresso={acao.progresso ?? 0.2} cor={acao.cor} />
                    </span>
                ) : (
                    <span className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `${acao.corTexto}26` }}>
                        <Icone size={15} strokeWidth={2.4} />
                    </span>
                )}
                <span className="min-w-0 flex-1">
                    <span className="block text-[10.5px] leading-snug truncate opacity-80">{acao.titulo}</span>
                    <span className="block text-[12.5px] font-black truncate">{acao.texto}</span>
                    {acao.detalhe && <span className="block text-[11px] font-bold truncate opacity-90">{acao.detalhe}</span>}
                </span>
                {acao.passo ? <span aria-hidden className="absolute left-0 bottom-0 h-[3px]" style={{ width: `${Math.min(100, (acao.passo / 4) * 100)}%`, background: acao.corTexto, opacity: 0.6 }} /> : null}
            </button>
        )
    }

    // a corrida ainda voando não tem barra: a faixa fica transparente (sem linha nem fundo) até o ícone pousar
    const aguardandoPouso = acao?.destino === '/pedir-motorista' && !corridaNoAviso
    return (
        <div className="flex items-stretch w-full min-w-0" style={aguardandoPouso ? undefined : { background: colors.background }}>
            <style>{`
                @keyframes iuAvisoPousa { 0% { transform: scale(.94); filter: brightness(1.25) } 55% { transform: scale(1.03); filter: brightness(1.1) } 100% { transform: scale(1); filter: none } }
                @media (prefers-reduced-motion: reduce) { .iu-aviso-pousa { animation: none !important } }
            `}</style>
            <div className="flex-1 min-w-0 relative">{conteudo}</div>
        </div>
    )
}
