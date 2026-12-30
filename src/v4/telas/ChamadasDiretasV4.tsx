'use client'
// Chamadas com PREÇO FECHADO para o motorista (v4): o passageiro escolheu o SEU carro e o valor dele. O nome do passageiro não aparece.
// Aceitar = aceita pelo valor mostrado (accept_direct_ride). Recusar = a corrida volta para o passageiro escolher outro carro.
// Sem candidatura: quem aceita já fica com a corrida. Os dados vêm de get_my_direct_calls (rua + bairro, sem número).
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useTheme } from '@/app/contexts/theme'

export type Chamada = {
    ride_id: string
    direct_price: number
    direct_state: string
    vehicle_type: string
    origin_place: string
    destination_place: string
    distance_km: number | null
    duration_min: number | null
    payment_method: string | null
    pickup_km: number | null
    /** segundos que restam para responder (só na chamada para o SEU carro) */
    expires_in: number | null
    created_at: string
}

const TIPO_TEXTO: Record<string, string> = { carro: 'carro', moto: 'moto', bicicleta: 'bicicleta' }
const PAGA: Record<string, string> = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão' }
// erros em que a chamada continua valendo (o motorista resolve e aceita)
const CONTINUA = ['price_changed', 'offline', 'no_pix', 'no_plan', 'debt', 'busy']
const brl = (n: number) => `R$ ${Number(n).toFixed(2).replace('.', ',')}`
const MENSAGENS: Record<string, string> = {
    price_changed: 'O valor mudou. Confira o novo valor e aceite de novo.',
    not_called: 'Esta corrida já foi para outro motorista.',
    closed: 'Esta corrida já foi aceita ou cancelada.',
    no_vehicle: 'Você não tem um veículo desse tipo cadastrado.',
    own_ride: 'Você não pode aceitar a própria corrida.',
    expired: 'O tempo para responder acabou.',
    offline: 'Ligue o Modo motorista e a localização para aceitar.',
    no_pix: 'Cadastre a sua chave Pix para aceitar corridas.',
    no_plan: 'O seu plano de motorista não está ativo.',
    debt: 'Quite o seu Pós-pago para voltar a aceitar corridas.',
    busy: 'Termine a corrida em andamento antes de aceitar outra.',
    blocked: 'A sua conta não pode aceitar corridas agora.',
}

/** As chamadas do motorista e o que ele faz com elas. A lista em Corridas e a janela que aparece nas outras páginas usam a mesma lógica. */
export function useChamadasDiretas(ligado = true) {
    const router = useRouter()
    const [lista, setLista] = useState<Chamada[]>([])
    const [ocupado, setOcupado] = useState<string | null>(null)
    // o relógio da chamada: anda a cada segundo a partir da última leitura do banco
    const [lidoEm, setLidoEm] = useState(() => Date.now())
    const [agora, setAgora] = useState(() => Date.now())
    const falta = (c: Chamada) => (c.expires_in == null ? null : Math.max(0, c.expires_in - Math.floor((agora - lidoEm) / 1000)))
    useEffect(() => {
        if (!ligado) { setLista([]); return }
        let vivo = true
        const carregar = async () => {
            if (document.hidden) return
            const { data, error } = await supabase.rpc('get_my_direct_calls')
            if (!vivo || error) return
            setLista((data as Chamada[]) || []); setLidoEm(Date.now()); setAgora(Date.now())
        }
        void carregar()
        document.addEventListener('visibilitychange', carregar)
        const t = setInterval(carregar, 4000)
        const r = setInterval(() => setAgora(Date.now()), 1000)
        return () => { vivo = false; clearInterval(t); clearInterval(r); document.removeEventListener('visibilitychange', carregar) }
    }, [ligado])

    const tirar = (id: string) => setLista((l) => l.filter((x) => x.ride_id !== id))

    const aceitar = async (c: Chamada) => {
        setOcupado(c.ride_id)
        try {
            const { data, error } = await supabase.rpc('accept_direct_ride', { p_ride: c.ride_id, p_price: c.direct_price })
            if (error) throw error
            if (!data?.ok) {
                if (data?.error === 'price_changed' && data?.price != null) {
                    setLista((l) => l.map((x) => (x.ride_id === c.ride_id ? { ...x, direct_price: Number(data.price) } : x)))
                }
                if (!CONTINUA.includes(data?.error)) tirar(c.ride_id)
                toast.error(MENSAGENS[data?.error] || 'Não deu para aceitar agora.')
                return
            }
            toast.success('Corrida aceita', { description: brl(c.direct_price) })
            router.push('/homepage/aceitar-corridas/mapa')
        } catch (err: any) {
            toast.error(err?.message || 'Não deu para aceitar agora.')
        } finally {
            setOcupado(null)
        }
    }

    const recusar = async (c: Chamada) => {
        setOcupado(c.ride_id)
        const { data, error } = await supabase.rpc('decline_direct_ride', { p_ride: c.ride_id })
        setOcupado(null)
        if (error || !data?.ok) { if (data?.error) tirar(c.ride_id); toast.error(MENSAGENS[data?.error] || 'Não deu para recusar agora.'); return }
        tirar(c.ride_id)
        toast.info('Você recusou. O passageiro vai escolher outro carro.')
    }
    return { lista, falta, ocupado, aceitar, recusar }
}

const coresDoCartao = (claro: boolean) => (claro ? { bg: '#ffffff', borda: '#e4e4e7', texto: '#0b0d10', sub: '#71717a' } : { bg: '#14181f', borda: '#2a303a', texto: '#ffffff', sub: '#9aa3ad' })

export function CartaoChamada({ c, falta, ocupado, aceitar, recusar, dispensar }: {
    c: Chamada; falta: number | null; ocupado: boolean; aceitar: (c: Chamada) => void; recusar: (c: Chamada) => void; dispensar?: (c: Chamada) => void
}) {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const card = coresDoCartao(claro)
    return (
        <div className="rounded-2xl p-4 flex flex-col gap-3" style={{ background: card.bg, border: `2px solid ${card.borda}` }}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex flex-col">
                    <span className="text-[15px] font-black truncate" style={{ color: card.texto }}>{c.direct_state === 'called' ? `Chamaram o seu ${TIPO_TEXTO[c.vehicle_type] || 'veículo'}`.replace('o seu moto', 'a sua moto').replace('o seu bicicleta', 'a sua bicicleta') : 'Corrida perto de você'}</span>
                    <span className="text-[13px] font-bold leading-snug mt-1" style={{ color: card.texto }}><span aria-hidden style={{ color: '#22c55e' }}>● </span>{c.origin_place}</span>
                    <span className="text-[13px] font-bold leading-snug mb-1" style={{ color: card.texto }}><span aria-hidden style={{ color: '#dc2626' }}>■ </span>{c.destination_place}</span>
                    <span className="text-[12px] font-semibold" style={{ color: card.sub }}>
                        {c.distance_km != null ? `${Number(c.distance_km).toFixed(1).replace('.', ',')} km` : ''}{c.duration_min != null ? ` · ${Math.round(Number(c.duration_min))} min` : ''}{c.payment_method ? ` · paga com ${PAGA[c.payment_method] ?? c.payment_method}` : ''}
                    </span>
                    <span className="text-[12px] font-semibold" style={{ color: card.sub }}>
                        {c.pickup_km != null ? `Partida a ${Number(c.pickup_km).toFixed(1).replace('.', ',')} km de você` : ''}
                    </span>
                </div>
                <span className="text-[22px] font-black leading-none flex-shrink-0" style={{ color: '#f97316' }}>{brl(c.direct_price)}</span>
            </div>
            {falta != null && (
                <span className="text-[13px] font-black" style={{ color: (falta ?? 0) <= 15 ? '#dc2626' : '#f97316' }}>Responda em {falta} s</span>
            )}
            <div className="flex gap-2">
                {c.direct_state !== 'called' && dispensar && (
                    <button type="button" onClick={() => dispensar(c)} className="h-12 px-4 rounded-full text-[14px] font-black" style={{ background: 'transparent', color: card.texto, border: `2px solid ${card.borda}` }}>Agora não</button>
                )}
                {c.direct_state === 'called' && (
                    <button type="button" disabled={ocupado} onClick={() => recusar(c)}
                        className="h-12 px-4 rounded-full text-[14px] font-black disabled:opacity-50" style={{ background: 'transparent', color: card.texto, border: `2px solid ${card.borda}` }}>
                        Recusar
                    </button>
                )}
                <button type="button" disabled={ocupado} onClick={() => aceitar(c)}
                    className="h-12 flex-1 rounded-full text-[15px] font-black disabled:opacity-50" style={{ background: '#f97316', color: '#ffffff' }}>
                    Aceitar {brl(c.direct_price)}
                </button>
            </div>
        </div>
    )
}

export default function ChamadasDiretasV4() {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const { lista, falta, ocupado, aceitar, recusar } = useChamadasDiretas()
    // o motorista decide se o passageiro vê o ROSTO dele antes de aceitar (padrão: não). Só aparece para quem é motorista.
    const [mostrarRosto, setMostrarRosto] = useState<boolean | null>(null)
    useEffect(() => {
        supabase.from('driver_pricing').select('show_face_to_passenger').maybeSingle()
            .then(({ data }) => { if (data) setMostrarRosto(!!(data as any).show_face_to_passenger) })
    }, [])
    const trocarRosto = async (valor: boolean) => {
        const { data, error } = await supabase.rpc('set_show_face_to_passenger', { p_show: valor })
        if (error || !data?.ok) { toast.error('Não deu para mudar agora.'); return }
        setMostrarRosto(valor)
        toast.success(valor ? 'O passageiro vai ver o seu rosto' : 'O seu rosto está oculto para o passageiro')
    }

    const rostoBloco = mostrarRosto !== null && (
        <label className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3" style={{ background: claro ? '#ffffff' : '#14181f', border: `2px solid ${claro ? '#e4e4e7' : '#2a303a'}` }}>
            <span className="flex flex-col min-w-0">
                <span className="text-[14px] font-black" style={{ color: claro ? '#0b0d10' : '#ffffff' }}>Mostrar meu rosto ao passageiro</span>
                <span className="text-[12px] font-semibold" style={{ color: claro ? '#71717a' : '#9aa3ad' }}>Quando ligado, a sua foto aparece no seu carro na escolha.</span>
            </span>
            <input type="checkbox" checked={mostrarRosto} onChange={(e) => trocarRosto(e.target.checked)} className="h-5 w-5 flex-shrink-0" />
        </label>
    )

    const visiveis = lista.filter((c) => falta(c) !== 0)
    if (visiveis.length === 0) return rostoBloco ? <section className="px-4 pt-3 pb-2">{rostoBloco}</section> : null

    const card = coresDoCartao(claro)

    return (
        <section className="flex flex-col gap-3 px-4 pt-3 pb-2">
            <span className="text-[12px] font-black uppercase tracking-wide" style={{ color: card.sub }}>Corridas para você · preço fechado</span>
            {visiveis.map((c) => (
                <CartaoChamada key={c.ride_id} c={c} falta={falta(c)} ocupado={ocupado === c.ride_id} aceitar={aceitar} recusar={recusar} />
            ))}
            {rostoBloco}
        </section>
    )
}
