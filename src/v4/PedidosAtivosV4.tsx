'use client'
// Pedidos em andamento na home v4, logo abaixo da busca. Cada pessoa vê o que é dela:
// - CLIENTE com corrida pedida: o status em cor (laranja buscando, verde escolher, azul a caminho, lima em viagem), os
//   MOTORISTAS que se candidataram com carro, nota e valor, e o botão para escolher. Resumido, sem título repetido.
// - MOTORISTA que aceitou a corrida: o card com valor, R$/km, R$/hora, trajeto, distância e pagamento.
// Pedidos de SERVIÇO ficam na página /homepage/solicitar-servico (não na home).
import { PontoVivoV4 } from './PontoVivoV4'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, MapPin } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { RIDE_CHANGED_EVENT } from '@/lib/rideEvents'
import { useEstadoPedidosV4, marcarCardVisivel, cardSaiu, guardarRetangulo, consumirRevelarPedido, corDaFase, textoSobre, type Corrida } from './pedidosVivosV4'
import { useCoresV4 } from './paletaV4'

const reais = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
const curto = (t: string | null) => (t ? t.split(',')[0].trim() : '—')
const PAGAMENTO: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', card: 'Cartão' }
// cor do card pelo status do pedido
const COR_STATUS = { buscando: '#f97316', escolher: '#16a34a', caminho: '#2563eb', chegou: '#16a34a', viagem: '#84cc16' }

// onPedidoAberto: avisa a home se eu tenho uma corrida pedida em andamento (aí o botão "Pedir motorista" some da grade)
export default function PedidosAtivosV4({ onPedidoAberto }: { onPedidoAberto?: (aberto: boolean) => void } = {}) {
    const router = useRouter()
    const { colors } = useCoresV4()
    const { pedido, aceita, cardVisivel, voo } = useEstadoPedidosV4()
    const cardRef = useRef<HTMLDivElement>(null)
    const [ocupado, setOcupado] = useState<string | null>(null)

    useEffect(() => { onPedidoAberto?.(!!pedido) }, [pedido, onPedidoAberto])

    // o card avisa a barra se está visível: quando sai da tela, a barra mostra o ícone da corrida
    // enquanto a página rola, guarda onde o card está: se a pessoa sair da home, o voo parte dali
    useEffect(() => {
        const el = cardRef.current
        if (!pedido || !el) return
        const medir = () => { const r = el.getBoundingClientRect(); guardarRetangulo({ left: r.left, top: r.top, width: r.width, height: r.height }) }
        medir()
        window.addEventListener('scroll', medir, { passive: true, capture: true })
        window.addEventListener('resize', medir)
        return () => { window.removeEventListener('scroll', medir, true); window.removeEventListener('resize', medir) }
    }, [!!pedido])

    useEffect(() => {
        const el = cardRef.current
        if (!pedido || !el) { cardSaiu(); return }
        const io = new IntersectionObserver(([e]) => {
            const r = e.boundingClientRect
            marcarCardVisivel(e.isIntersecting, { left: r.left, top: r.top, width: r.width, height: r.height })
        }, { threshold: 0.95 })
        io.observe(el)
        // veio da barra: leva o card para a tela
        if (consumirRevelarPedido()) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        return () => { io.disconnect(); cardSaiu() }
    }, [!!pedido])

    // escolher um motorista para a corrida (o passageiro escolhe, pelo valor que ele quer)
    async function escolherMotorista(rideId: string, appId: string, preco: number) {
        setOcupado(appId)
        const { error } = await supabase.rpc('select_ride_driver', { p_ride: rideId, p_application: appId, p_price: preco })
        setOcupado(null)
        if (!error) window.dispatchEvent(new Event(RIDE_CHANGED_EVENT))
    }

    if (!pedido && !aceita) return null

    return (
        <div className="flex flex-col gap-2.5">
            {/* Motorista: a corrida que aceitou, com os detalhes que ele precisa */}
            {aceita && (() => {
                const minutos = aceita.minutos ?? (aceita.km ? (aceita.km / 40) * 60 : null)
                const porKm = aceita.preco != null && aceita.km ? aceita.preco / aceita.km : null
                const porHora = aceita.preco != null && minutos ? aceita.preco / (minutos / 60) : null
                const pagamento = aceita.pagamento ? PAGAMENTO[aceita.pagamento.toLowerCase()] ?? aceita.pagamento : null
                const corAceita = corDaFase(aceita)
                const tpAceita = textoSobre(corAceita)
                const estado = aceita.started ? 'Corrida em andamento' : aceita.arrived ? 'Você chegou na partida' : aceita.enRoute ? 'Indo buscar o passageiro' : 'Corrida aceita, vá até a partida'
                return (
                    <div className="w-full rounded-2xl p-3.5"
                        style={{ background: corAceita, color: tpAceita }}>
                        <span className="flex items-center justify-between gap-3">
                            <span className="text-[13.5px] font-black">{estado}</span>
                            <button type="button" onClick={() => router.push('/aceitar-corridas/mapa')} className="h-8 px-3 rounded-full text-[12px] font-black flex items-center gap-1" style={{ background: 'rgba(0,0,0,0.12)', color: tpAceita }}>Abrir o mapa<ChevronRight size={14} /></button>
                        </span>
                        <span className="flex items-end justify-between gap-3 mt-2">
                            <span className="text-[22px] font-black leading-none" style={{ color: tpAceita }}>{aceita.preco != null ? reais(aceita.preco) : 'A combinar'}</span>
                            <span className="flex items-center gap-1 flex-wrap justify-end">
                                {porKm != null && <span className="px-2 h-6 inline-flex items-center rounded-full text-[11px] font-black" style={{ background: 'rgba(0,0,0,0.12)', color: tpAceita }}>{reais(porKm)}/km</span>}
                                {porHora != null && <span className="px-2 h-6 inline-flex items-center rounded-full text-[11px] font-black" style={{ background: 'rgba(0,0,0,0.12)', color: tpAceita }}>{reais(porHora)}/h</span>}
                            </span>
                        </span>
                        <span className="flex items-center gap-1.5 mt-2 min-w-0 text-[12px] font-bold" style={{ color: colors.textPrimary }}>
                            <MapPin size={13} className="flex-shrink-0" style={{ color: '#16a34a' }} /><span className="truncate">{curto(aceita.origem)}</span>
                            <span style={{ color: colors.textSecondary }}>→</span>
                            <MapPin size={13} className="flex-shrink-0" style={{ color: '#dc2626' }} /><span className="truncate">{curto(aceita.destino)}</span>
                        </span>
                        <span className="block mt-1.5 text-[11px] font-bold" style={{ color: colors.textSecondary }}>
                            {aceita.km != null ? `${aceita.km.toFixed(1).replace('.', ',')} km` : ''}{aceita.km != null && pagamento ? ' · ' : ''}{pagamento ?? ''}
                        </span>
                    </div>
                )
            })()}

            {/* Cliente: a corrida que pedi, com quem se candidatou */}
            {pedido && (() => {
                const titulo = pedido.status === 'pending'
                    ? (pedido.candidatos.length > 0 ? 'Escolha um motorista' : 'Buscando motorista')
                    : pedido.started ? 'Em viagem' : pedido.arrived ? 'Motorista chegou' : pedido.enRoute ? 'Motorista a caminho' : 'Motorista aceito'
                const cor = corDaFase(pedido)
                const tp = textoSobre(cor)
                const ts = tp
                // o card inteiro abre a tela de pedir motorista (os botões de dentro não disparam essa abertura)
                return (
                    <div ref={cardRef} data-pedido-vivo="" className="w-full rounded-2xl p-3.5" style={{ background: cor, border: '2px solid #000000', opacity: cardVisivel && !voo ? 1 : 0 }}>
                        <div className="w-full flex items-center justify-between gap-3 text-left">
                            <span className="flex items-center gap-2 min-w-0">
                                <PontoVivoV4 cor="#000000" />
                                <span className="text-[13.5px] font-black truncate" style={{ color: tp }}>{titulo}</span>
                            </span>
                            <span className="text-[13px] font-black flex-shrink-0" style={{ color: tp }}>{pedido.preco != null ? reais(pedido.preco) : ''}</span>
                        </div>
                        <span className="block mt-1 text-[11.5px] font-bold truncate" style={{ color: ts }}>
                            {curto(pedido.origem)} → {curto(pedido.destino)}{pedido.km != null ? ` · ${pedido.km.toFixed(1).replace('.', ',')} km` : ''}
                        </span>
                        {/* o card é o acompanhamento em tempo real (não abre outra tela sozinho): o mapa fica num atalho */}
                        {pedido.candidatos.length > 0 && (
                            <div className="mt-2.5 flex flex-col gap-1.5">
                                {pedido.candidatos.map((c) => (
                                    <div key={c.appId} className="flex items-center gap-2 rounded-xl px-2.5 py-2" style={{ background: 'rgba(0,0,0,0.1)' }}>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[12.5px] font-black truncate" style={{ color: tp }}>{c.nome}{c.nota != null ? ` · ★ ${c.nota.toFixed(1).replace('.', ',')}` : ''}</span>
                                            <span className="block text-[11px] font-bold truncate" style={{ color: ts }}>{c.carro ?? 'Veículo não informado'}</span>
                                        </span>
                                        {c.precos.length === 0 && <span className="text-[11px] font-black" style={{ color: ts }}>sem valor</span>}
                                        {c.precos.map((v) => (
                                            <button key={v} disabled={ocupado === c.appId} onClick={(e) => { e.stopPropagation(); escolherMotorista(pedido.id, c.appId, v) }}
                                                className="h-8 px-2.5 rounded-full text-[12px] font-black disabled:opacity-50" style={{ background: '#84cc16', color: '#000000' }}>
                                                {reais(v)}
                                            </button>
                                        ))}
                                    </div>
                                ))}
                            </div>
                        )}
                        <button type="button" onClick={() => router.push('/homepage/pedir-motorista')} className="mt-2.5 h-8 px-3 rounded-full text-[12px] font-black flex items-center gap-1" style={{ background: 'rgba(0,0,0,0.12)', color: tp }}>
                            Abrir o mapa <ChevronRight size={14} />
                        </button>
                    </div>
                )
            })()}

        </div>
    )
}
