'use client'
// Faixa da barra da v4: o botão de AVISOS (sininho, com o número de avisos não lidos) e, ao lado, a AÇÃO em tempo real
// (corrida, pedido da loja: um por vez, da cor do que está acontecendo). Aviso rápido do sistema (lib/toast) passa na frente
// até sumir. Os avisos em si ficam na página de Avisos; aqui não passam mais avisos.
import { Bell, BellRing } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useIslandMessage, toast } from '@/lib/toast'
import { useCoresV4 } from './paletaV4'
import { useAvisosV4 } from './avisosV4'
import { useAcaoTempoReal } from './AvisoBarraV4'
import { caminhoV4 } from './avisosV4'
import { goWithFocus } from '@/lib/urlFocus'

export default function IlhaV4() {
    const router = useRouter()
    const { userId } = useProfile()
    const { colors } = useCoresV4()
    const { naoLidosLista } = useAvisosV4(userId)
    const { msg } = useIslandMessage()
    // na tela de pedir motorista a corrida já está na tela: a faixa não repete (pedidos da loja continuam)
    const naTelaDaCorrida = (usePathname() || '').startsWith('/homepage/pedir-motorista')
    const acao = useAcaoTempoReal({ semCorrida: naTelaDaCorrida })
    const naoLidos = naoLidosLista.length

    if (!msg && !acao && naoLidos === 0) return null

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
                aria-label={`${acao.titulo}: ${acao.texto}`} className="relative flex items-center gap-2.5 w-full min-w-0 py-2.5 px-3 text-left"
                style={{ background: acao.cor, color: acao.corTexto }}>
                <span className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `${acao.corTexto}26` }}>
                    <Icone size={15} strokeWidth={2.4} />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[10.5px] leading-snug truncate opacity-80">{acao.titulo}</span>
                    <span className="block text-[12.5px] font-black truncate">{acao.texto}</span>
                </span>
                {acao.passo ? <span aria-hidden className="absolute left-0 bottom-0 h-[3px]" style={{ width: `${Math.min(100, (acao.passo / 4) * 100)}%`, background: acao.corTexto, opacity: 0.6 }} /> : null}
            </button>
        )
    }

    return (
        <div className="flex items-stretch w-full min-w-0 border-b" style={{ borderColor: colors.border, background: colors.background }}>
            <button onClick={() => router.push('/homepage/avisos')} aria-label={`${naoLidos} ${naoLidos === 1 ? 'aviso não lido' : 'avisos não lidos'}`}
                className="relative flex items-center justify-center px-3 flex-shrink-0 border-r transition active:opacity-70" style={{ borderColor: colors.border }}>
                <span className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: `${corSino}26`, color: corSino }}>
                    {msg ? <BellRing size={16} strokeWidth={2.4} /> : <Bell size={16} strokeWidth={2.4} />}
                </span>
                {naoLidos > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-black text-white flex items-center justify-center" style={{ background: corSino }}>
                        {naoLidos > 9 ? '9+' : naoLidos}
                    </span>
                )}
            </button>
            <div className="flex-1 min-w-0 relative">{conteudo}</div>
        </div>
    )
}
