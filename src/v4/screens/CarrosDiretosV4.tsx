'use client'
// Escolha de carro com PREÇO FECHADO (v4, pedir motorista). Cada carro perto mostra UM valor: o que o motorista definiu para si.
// O passageiro toca no carro e a corrida vai só para ele, sem candidatura. Os números vêm do servidor (/api/rides/direct-cars).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Car, Bike, Clock, ChevronDown, ChevronLeft, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { lerValor } from '@/modules/direct-ride'

export interface CarOffer {
    driverId: string
    vehicleKind: string
    carBrand: string | null
    carModel: string | null
    carColor: string | null
    carPhotoPath: string | null
    facePhotoPath: string | null
    ratingAvg: number | null
    ratingCount: number
    rides: number
    etaMin: number
    price: number
    modeLabel: string
}

export interface CorV4 { texto: string; sub: string; fundo: string; borda: string }

const LARANJA = '#f97316'
const brl = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`
/** quanto tempo o motorista chamado tem (o MESMO de _direct_call_seconds no banco) */
const TEMPO_CHAMADA = 60
const TIPO: Record<string, string> = { carro: 'Carro', moto: 'Moto', bicicleta: 'Bicicleta' }

/** O nome do carro para o passageiro: "Compass · Branco" (nunca o nome da pessoa). */
export function carLabel(c: Pick<CarOffer, 'carBrand' | 'carModel' | 'carColor' | 'vehicleKind'>): string {
    const modelo = [c.carBrand, c.carModel].filter(Boolean).join(' ')
    return [modelo || TIPO[c.vehicleKind] || 'Veículo', c.carColor].filter(Boolean).join(' · ')
}

/** A foto do carro (bucket driver-car-photos). Sem foto, o ícone do tipo. */
export function carPhotoUrl(path: string | null): string | null {
    if (!path) return null
    return supabase.storage.from('driver-car-photos').getPublicUrl(path).data.publicUrl || null
}

/** A selfie do motorista (só vem quando ele permitiu mostrar o rosto). */
export function facePhotoUrl(path: string | null): string | null {
    if (!path) return null
    return supabase.storage.from('driver-selfie-photos').getPublicUrl(path).data.publicUrl || null
}

const nota = (n: number) => n.toFixed(1).replace('.', ',')

/** As formas de ordenar a lista. A padrão é o mais barato. */
export const ORDENS = [
    { id: 'barato', label: 'Mais barato' },
    { id: 'avaliado', label: 'Melhor avaliado' },
    { id: 'caro', label: 'Mais caro' },
    { id: 'corridas', label: 'Mais corridas' },
    { id: 'menos', label: 'Menos corridas' },
] as const
type Ordem = (typeof ORDENS)[number]['id']

export function ordenarCarros(lista: CarOffer[], ordem: Ordem): CarOffer[] {
    const c = [...lista]
    if (ordem === 'barato') return c.sort((a, b) => a.price - b.price)
    if (ordem === 'caro') return c.sort((a, b) => b.price - a.price)
    if (ordem === 'corridas') return c.sort((a, b) => b.rides - a.rides)
    if (ordem === 'menos') return c.sort((a, b) => a.rides - b.rides)
    // melhor avaliado: a nota maior primeiro; sem nota vai para o fim; empate: mais avaliações
    return c.sort((a, b) => (b.ratingAvg ?? -1) - (a.ratingAvg ?? -1) || b.ratingCount - a.ratingCount)
}

/** Janela que sobe por cima de tudo (portal): confirmar a chamada, confirmar o cancelamento. Tocar fora fecha, menos enquanto espera a resposta */
export function JanelaV4({ cor, label, travada, onFechar, children }: { cor: CorV4; label: string; travada?: boolean; onFechar: () => void; children: ReactNode }) {
    if (typeof document === 'undefined') return null
    return createPortal(
        <div className="fixed inset-0 z-[120] flex items-end justify-center p-3" style={{ background: 'rgba(0,0,0,0.5)' }} role="dialog" aria-modal="true" aria-label={label}
            onClick={(e) => { if (e.target === e.currentTarget && !travada) onFechar() }}>
            <div className="w-full max-w-[420px] rounded-3xl p-5 flex flex-col gap-4" style={{ background: cor.fundo, border: `1px solid ${cor.borda}` }}>{children}</div>
        </div>,
        document.body,
    )
}

const chaveDo = (c: CarOffer) => `${c.driverId}:${c.vehicleKind}`

/** A lista de carros perto da partida. Atualiza sozinha a cada 15 s (a posição deles muda). A distância e o preço são do servidor. */
export function ListaCarros({ cor, origem, destino, tipo, rideId, busy, onEscolher, onVoltar }: {
    cor: CorV4; origem: { lat: number; lng: number }; destino: { lat: number; lng: number }; tipo: string
    /** pedido que já existe (troca de carro): quem já recusou não aparece de novo */
    rideId?: string
    busy?: boolean
    /** chama o carro. Devolve o valor NOVO quando ele mudou desde a lista (nada foi chamado: a pessoa confere e confirma de novo) */
    onEscolher: (c: CarOffer) => Promise<number | void>
    onVoltar: () => void
}) {
    const [cars, setCars] = useState<CarOffer[] | null>(null)
    const [erro, setErro] = useState<string | null>(null)
    const [ordem, setOrdem] = useState<Ordem>('barato')
    const [abrindo, setAbrindo] = useState(false)
    // sem carro do tipo escolhido, a pessoa pode ver todos sem voltar às perguntas
    const [tipoVer, setTipoVer] = useState(tipo)
    useEffect(() => { setTipoVer(tipo) }, [tipo])
    // antes de chamar, o passageiro confirma QUAL carro é e lê o aviso
    const [confirmar, setConfirmar] = useState<CarOffer | null>(null)
    const [mudou, setMudou] = useState(false)
    const temLista = useRef(false)
    const vez = useRef(0)
    const carregar = useCallback(async () => {
        const minha = ++vez.current
        try {
            const res = await fetch('/api/rides/direct-cars', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ origin: { lat: origem.lat, lng: origem.lng }, destination: { lat: destino.lat, lng: destino.lng }, vehicleKind: tipoVer, rideId }),
            })
            const j = await res.json().catch(() => ({}))
            if (minha !== vez.current) return
            if (res.ok) { setErro(null); setCars(j.cars || []); temLista.current = true }
            // uma falha passageira na atualização não apaga a lista que já está na tela
            else if (!temLista.current) setErro(j?.error || 'Não deu para ver os carros agora.')
        } catch { if (minha === vez.current && !temLista.current) setErro('Sem conexão. Confira a internet e tente de novo.') }
    }, [origem.lat, origem.lng, destino.lat, destino.lng, tipoVer, rideId])
    useEffect(() => {
        temLista.current = false; setCars(null); setErro(null)
        void carregar()
        const t = setInterval(() => { if (!document.hidden) void carregar() }, 15000)
        return () => { vez.current++; clearInterval(t) }
    }, [carregar])

    const chamar = async () => {
        if (!confirmar) return
        const novo = await onEscolher(confirmar)
        if (typeof novo === 'number') { setConfirmar({ ...confirmar, price: novo }); setMudou(true) }
        else { setConfirmar(null); setMudou(false) }
        void carregar()
    }

    const janela = confirmar ? (
        <JanelaV4 cor={cor} label="Confirmar a chamada" travada={busy} onFechar={() => { setConfirmar(null); setMudou(false) }}>
            <div className="flex gap-3 items-center">
                <span className="h-16 w-24 flex-shrink-0 rounded-xl overflow-hidden flex items-center justify-center" style={{ background: 'rgba(249,115,22,0.10)' }}>
                    {carPhotoUrl(confirmar.carPhotoPath) ? <img src={carPhotoUrl(confirmar.carPhotoPath) as string} alt="" className="h-full w-full object-cover" /> : (confirmar.vehicleKind === 'carro' ? <Car size={32} color={LARANJA} /> : <Bike size={32} color={LARANJA} />)}
                </span>
                <span className="min-w-0 flex flex-col">
                    <span className="text-[17px] font-black" style={{ color: cor.texto }}>{mudou ? 'O valor mudou. Chamar assim mesmo?' : confirmar.vehicleKind === 'carro' ? 'Chamar este carro?' : `Chamar esta ${(TIPO[confirmar.vehicleKind] || 'opção').toLowerCase()}?`}</span>
                    <span className="text-[14px] font-bold truncate" style={{ color: cor.texto }}>{carLabel(confirmar)}</span>
                    <span className="text-[14px] font-black" style={{ color: LARANJA }}>{brl(confirmar.price)} · chega em {confirmar.etaMin} min</span>
                </span>
            </div>
            <div className="flex flex-col gap-2 text-[12px] font-semibold leading-snug" style={{ color: cor.sub }}>
                <span>Vamos verificar a disponibilidade agora. O motorista tem 1 minuto para aceitar; se ele não puder, você escolhe outro.</span>
                <span>O valor é fechado para este trajeto. Ele só aumenta se você pedir uma espera ou parada durante a corrida, e o valor da espera aparece na tela.</span>
                <span>O pagamento é direto ao motorista. O iUser conecta você a ele. Ao chamar, você concorda com os <a href="/termos" target="_blank" rel="noreferrer" className="underline" style={{ color: cor.texto }}>Termos de Uso</a>.</span>
            </div>
            <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => { setConfirmar(null); setMudou(false) }} className="h-12 px-5 rounded-full text-[14px] font-black disabled:opacity-50" style={{ background: 'transparent', color: cor.texto, border: `2px solid ${cor.borda}` }}>Cancelar</button>
                <button type="button" disabled={busy} onClick={() => { void chamar() }} className="h-12 flex-1 rounded-full text-[15px] font-black disabled:opacity-60" style={{ background: LARANJA, color: '#ffffff' }}>
                    {busy ? 'Chamando…' : 'Sim, chamar'}
                </button>
            </div>
        </JanelaV4>
    ) : null

    const vazio = (texto: string, acoes: ReactNode) => (
        <div className="flex flex-col gap-3 px-1">
            <p className="text-[14px] font-bold" style={{ color: cor.sub }}>{texto}</p>
            {acoes}
        </div>
    )
    const botao = (texto: string, acao: () => void) => (
        <button type="button" onClick={acao} className="h-12 rounded-full text-[15px] font-black" style={{ background: LARANJA, color: '#ffffff' }}>{texto}</button>
    )

    return (
        <div className="flex flex-col gap-3">
            {janela}
            <div className="flex items-center gap-3">
                <button type="button" onClick={onVoltar} aria-label="Voltar"
                    className="h-10 w-10 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: LARANJA }}>
                    <ChevronLeft size={22} color="#ffffff" />
                </button>
                <span className="text-[18px] font-black flex-1 min-w-0 truncate" style={{ color: cor.texto }}>{tipoVer === 'carro' ? 'Escolha o carro' : tipoVer === 'moto' ? 'Escolha a moto' : tipoVer === 'bicicleta' ? 'Escolha a bicicleta' : 'Escolha o veículo'}</span>
            {/* um único botão, do lado do título: a ordem atual; tocando, aparecem as outras formas de ordenar */}
            {!erro && cars && cars.length > 1 && (
            <div className="relative flex-shrink-0">
                <button type="button" onClick={() => setAbrindo((v) => !v)} aria-expanded={abrindo}
                    className="h-10 px-4 rounded-full flex items-center gap-2 text-[13px] font-black" style={{ background: cor.fundo, color: cor.texto, border: `2px solid ${cor.borda}` }}>
                    {ORDENS.find((o) => o.id === ordem)?.label}
                    <ChevronDown size={16} />
                </button>
                {abrindo && (
                    <div className="absolute right-0 top-12 z-10 flex flex-col rounded-2xl overflow-hidden min-w-[200px] shadow-lg" style={{ background: cor.fundo, border: `1px solid ${cor.borda}` }}>
                        {ORDENS.map((o) => (
                            <button key={o.id} type="button" onClick={() => { setOrdem(o.id); setAbrindo(false) }}
                                className="flex items-center justify-between gap-3 px-4 py-3 text-left text-[14px] font-bold" style={{ color: cor.texto, borderTop: `1px solid ${cor.borda}` }}>
                                {o.label}
                                {o.id === ordem && <Check size={16} color={LARANJA} />}
                            </button>
                        ))}
                    </div>
                )}
            </div>
            )}
            </div>
            {erro ? vazio(erro, botao('Tentar de novo', () => { setErro(null); void carregar() }))
                : cars === null ? <p className="text-[14px] font-bold px-1" style={{ color: cor.sub }}>Procurando perto de você…</p>
                : cars.length === 0 ? vazio('Nenhum motorista livre perto da partida agora. A lista atualiza sozinha.', tipoVer !== 'qualquer' ? botao('Ver todos os veículos', () => setTipoVer('qualquer')) : null)
                : null}
            {!erro && ordenarCarros(cars ?? [], ordem).map((c) => {
                const Icone = c.vehicleKind === 'carro' ? Car : Bike
                const foto = carPhotoUrl(c.carPhotoPath)
                return (
                    <button key={chaveDo(c)} type="button" disabled={busy} onClick={() => { setMudou(false); setConfirmar(c) }}
                        className="flex items-stretch gap-3 rounded-2xl p-3 text-left disabled:opacity-50" style={{ background: cor.fundo, border: `2px solid ${cor.borda}` }}>
                        {/* esquerda: a imagem do carro e, embaixo, o valor */}
                        <span className="flex w-[128px] flex-shrink-0 flex-col gap-2">
                            <span className="flex h-[92px] w-full items-center justify-center overflow-hidden rounded-xl" style={{ background: 'rgba(249,115,22,0.10)' }}>
                                {foto ? <img src={foto} alt={carLabel(c)} className="h-full w-full object-cover" /> : <Icone size={44} strokeWidth={1.6} color={LARANJA} />}
                            </span>
                            <span className="flex flex-col">
                                <span className="text-[20px] font-black leading-none" style={{ color: LARANJA }}>{brl(c.price)}</span>
                            </span>
                        </span>
                        {/* direita: o resto (rosto do motorista, carro, chegada e avaliações) */}
                        <span className="min-w-0 flex-1 flex flex-col justify-center gap-1">
                            {/* canto superior direito: o tipo de tarifa que vale para este carro */}
                            <span className="flex items-start justify-between gap-2">
                                <span className="min-w-0 flex-1" />
                                <span className="text-[10px] font-black uppercase tracking-wide flex-shrink-0" style={{ color: cor.sub }}>{c.modeLabel}</span>
                            </span>
                            <span className="flex items-center gap-2">
                                {facePhotoUrl(c.facePhotoPath) && (
                                    <img src={facePhotoUrl(c.facePhotoPath) as string} alt="" className="h-9 w-9 flex-shrink-0 rounded-full object-cover" style={{ border: `2px solid ${cor.borda}` }} />
                                )}
                                <span className="min-w-0 flex flex-col">
                                    <span className="text-[15px] font-black leading-tight truncate" style={{ color: cor.texto }}>{carLabel(c)}</span>
                                    <span className="text-[11px] font-bold" style={{ color: cor.sub }}>{TIPO[c.vehicleKind] || 'Veículo'}</span>
                                </span>
                            </span>
                            <span className="text-[12px] font-bold flex items-center gap-1" style={{ color: cor.sub }}><Clock size={12} /> chega em {c.etaMin} min</span>
                            <span className="text-[12px] font-bold" style={{ color: cor.sub }}>
                                {c.ratingAvg != null && c.ratingCount > 0 ? <>★ {nota(c.ratingAvg)} · {c.ratingCount} {c.ratingCount === 1 ? 'avaliação' : 'avaliações'}</> : 'Sem avaliações ainda'}
                                {' · '}{c.rides} {c.rides === 1 ? 'corrida' : 'corridas'}
                            </span>
                        </span>
                    </button>
                )
            })}
        </div>
    )
}

/** O estado da corrida pedida: chamando (com o tempo), o carro não vem (trocar ou aumentar), aberta aos motoristas, ou um pedido que ainda não chamou ninguém. */
export function ChamadaDireta({ ride, carro, cor, busy, podeTrocar, onAumentar, onOutroCarro }: {
    ride: { direct_state?: string | null; direct_price?: number | null; direct_set_at?: string | null; direct_reason?: string | null }
    carro: string | null; cor: CorV4; busy?: boolean; podeTrocar: boolean; onAumentar: (valor: number) => void; onOutroCarro: () => void
}) {
    const [valor, setValor] = useState('')
    const [agora, setAgora] = useState(() => Date.now())
    const preco = Number(ride.direct_price ?? 0)
    const estado = ride.direct_state ?? 'nenhum'
    useEffect(() => { setValor('') }, [preco, estado])
    useEffect(() => {
        if (estado !== 'called') return
        setAgora(Date.now())
        const t = setInterval(() => setAgora(Date.now()), 1000)
        return () => clearInterval(t)
    }, [estado, ride.direct_set_at])
    const inicio = ride.direct_set_at ? Date.parse(ride.direct_set_at) : agora
    const falta = Math.max(0, Math.min(TEMPO_CHAMADA, TEMPO_CHAMADA - Math.floor((agora - inicio) / 1000)))
    const minimo = Math.round((preco + 0.5) * 100) / 100
    const maximo = Math.round(preco * 3 * 100) / 100
    const aumentar = (n: number | null) => {
        if (n == null) { toast.error('Escreva o novo valor'); return }
        if (n < minimo) { toast.error(`O novo valor precisa ser pelo menos ${brl(minimo)}`); return }
        if (n > maximo) { toast.error(`O valor máximo para esta corrida é ${brl(maximo)}`); return }
        onAumentar(n)
    }

    return (
        <div className="flex flex-col gap-3 rounded-2xl p-4" style={{ background: cor.fundo, border: `2px solid ${cor.borda}` }}>
            {estado === 'called' && (
                <>
                    <span className="text-[16px] font-black" style={{ color: cor.texto }}>Chamando {carro ?? 'o carro escolhido'} · {brl(preco)}</span>
                    <span className="h-2 w-full rounded-full overflow-hidden" style={{ background: cor.borda }}>
                        <span className="block h-full rounded-full" style={{ width: `${(falta / TEMPO_CHAMADA) * 100}%`, background: LARANJA, transition: 'width 1s linear' }} />
                    </span>
                    <span className="text-[13px] font-semibold" style={{ color: cor.sub }}>{falta > 0 ? `O motorista tem ${falta} s para responder.` : 'Conferindo a resposta…'}</span>
                </>
            )}
            {estado === 'declined' && (
                <>
                    <span className="text-[16px] font-black" style={{ color: cor.texto }}>{ride.direct_reason === 'timeout' ? 'O motorista não respondeu' : 'Esse carro não pode vir agora'}</span>
                    <span className="text-[13px] font-semibold" style={{ color: cor.sub }}>Escolha outro da lista, ou aumente o valor para os motoristas por perto verem.</span>
                </>
            )}
            {estado === 'open' && (
                <>
                    <span className="text-[16px] font-black" style={{ color: cor.texto }}>Aguardando um motorista aceitar · {brl(preco)}</span>
                    <span className="text-[13px] font-semibold" style={{ color: cor.sub }}>Os motoristas por perto estão vendo a sua corrida. O primeiro que aceitar vem te buscar.</span>
                </>
            )}
            {estado === 'nenhum' && (
                <>
                    <span className="text-[16px] font-black" style={{ color: cor.texto }}>Falta escolher o carro</span>
                    <span className="text-[13px] font-semibold" style={{ color: cor.sub }}>{podeTrocar ? 'Veja os carros por perto e o valor de cada um.' : 'Este pedido não tem os pontos no mapa. Cancele e peça de novo.'}</span>
                </>
            )}
            {estado !== 'called' && podeTrocar && (
                <button type="button" disabled={busy} onClick={onOutroCarro} className="h-12 rounded-full text-[15px] font-black disabled:opacity-50" style={{ background: LARANJA, color: '#ffffff' }}>
                    {estado === 'nenhum' ? 'Ver carros e preços' : 'Escolher outro carro'}
                </button>
            )}
            {(estado === 'declined' || estado === 'open') && (
                <>
                    <div className="grid grid-cols-3 gap-2">
                        {[2, 5, 10].map((mais) => (
                            <button key={mais} type="button" disabled={busy} onClick={() => setValor((preco + mais).toFixed(2).replace('.', ','))}
                                className="h-10 rounded-full text-[13px] font-black disabled:opacity-50" style={{ background: 'transparent', color: cor.texto, border: `2px solid ${cor.borda}` }}>+ R$ {mais}</button>
                        ))}
                    </div>
                    <div className="flex items-center gap-2">
                        <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^0-9,.]/g, ''))} aria-label="Novo valor da corrida"
                            placeholder={`mínimo ${brl(minimo)}`} className="h-12 flex-1 min-w-0 rounded-2xl px-3 text-[15px] font-bold outline-none"
                            style={{ background: 'transparent', color: cor.texto, border: `2px solid ${cor.borda}` }} />
                        <button type="button" disabled={busy} onClick={() => aumentar(lerValor(valor))}
                            className="h-12 px-4 rounded-full text-[14px] font-black disabled:opacity-50" style={{ background: LARANJA, color: '#ffffff' }}>
                            Aumentar valor
                        </button>
                    </div>
                </>
            )}
        </div>
    )
}
