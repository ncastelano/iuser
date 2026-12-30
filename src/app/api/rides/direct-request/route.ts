// POST /api/rides/direct-request — o passageiro confirmou o carro: cria o pedido JÁ chamando aquele motorista (uma operação só no banco).
// O valor é recalculado aqui. `shownPrice` = o que ele confirmou na tela: se subiu além da folga, nada é criado e o app mostra o valor novo.
import { NextResponse } from 'next/server'
import { MOTIVO, avisarMotoristas, erro, pessoaLogada, ponto, supabaseAdmin } from '@/lib/directRideServer'
import { rateLimitShared } from '@/lib/rateLimitShared'
import { tripRoute } from '@/lib/tripRoute'
import { MIN_TRIP_KM, carOffers, haversine, kindsOf, settlePrice } from '@/modules/direct-ride'

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function POST(req: Request) {
    const b = await req.json().catch(() => null)
    const user = await pessoaLogada()
    if (!user) return erro(401, 'Entre na sua conta para chamar um carro.')
    if (!(await rateLimitShared(`direct-request:${user}`, 12, 10 * 60_000))) return erro(429, 'Muitos pedidos seguidos. Aguarde alguns minutos.')
    const o = ponto(b?.origin), d = ponto(b?.destination), oa = texto(b?.origin?.address, 300), da = texto(b?.destination?.address, 300)
    const [kind, ...mais] = b?.vehicleKind === 'qualquer' ? [] : kindsOf(b?.vehicleKind)
    const driverId = texto(b?.driverId, 40)
    if (!o || !d || !oa || !da || !kind || mais.length || !/^[0-9a-f-]{36}$/i.test(driverId) || !['pix', 'dinheiro', 'cartao'].includes(b?.payment)) return erro(400, 'Faltou responder alguma coisa do pedido.')
    if (haversine(o.lat, o.lng, d.lat, d.lng) < MIN_TRIP_KM) return erro(422, 'A partida e a chegada são o mesmo lugar.')
    const rota = await tripRoute(o, d)
    if (!rota) return erro(503, 'Não deu para calcular o caminho agora. Tente de novo.')
    try {
        const [car] = await carOffers(supabaseAdmin, { origin: o, ...rota }, [kind], { requesterId: user, only: driverId })
        if (!car) return erro(409, MOTIVO.unavailable[1], { code: 'unavailable' })
        const v = settlePrice(typeof b?.shownPrice === 'number' ? b.shownPrice : null, car.price)
        if (!v.ok) return erro(409, 'O valor deste carro mudou. Confira antes de chamar.', { code: 'price_changed', price: v.price })
        const { data, error } = await supabaseAdmin.rpc('request_direct_ride', {
            p_requester: user, p_driver: driverId, p_kind: kind, p_price: v.price, p_origin: oa, p_origin_lat: o.lat, p_origin_lng: o.lng,
            p_dest: da, p_dest_lat: d.lat, p_dest_lng: d.lng, p_km: Math.round(rota.km * 100) / 100, p_min: Math.round(rota.minutes * 10) / 10, p_payment: b.payment, p_notes: texto(b?.notes, 200),
        })
        if (error) throw error
        if (!data?.ok) { const [s, m] = MOTIVO[data?.error] ?? [409, 'Não deu para chamar esse carro agora.']; return erro(s, m, { code: data?.error }) }
        await avisarMotoristas([driverId], { id: data.ride_id, price: v.price }, true)
        return NextResponse.json({ ok: true, rideId: data.ride_id, price: v.price, etaMin: car.etaMin, km: rota.km, minutes: rota.minutes })
    } catch (e) {
        console.error('[direct-request]', e)
        return erro(500, 'Não deu para pedir agora. Tente de novo.')
    }
}
