// POST /api/rides/direct-choose — trocar o carro de um pedido que já existe (o chamado recusou ou não respondeu, ou o pedido ainda esperava candidatura).
import { NextResponse } from 'next/server'
import { MOTIVO, avisarMotoristas, erro, pessoaLogada, supabaseAdmin } from '@/lib/directRideServer'
import { tripRoute } from '@/lib/tripRoute'
import { carOffers, kindsOf, settlePrice } from '@/modules/direct-ride'

export async function POST(req: Request) {
    const b = await req.json().catch(() => null)
    const user = await pessoaLogada()
    if (!user) return erro(401, 'Entre na sua conta.')
    const [kind] = b?.vehicleKind === 'qualquer' ? [] : kindsOf(b?.vehicleKind)
    if (typeof b?.rideId !== 'string' || typeof b?.driverId !== 'string' || !kind) return erro(400, 'Dados inválidos')
    const { data: ride } = await supabaseAdmin.from('ride_requests').select('origin_lat, origin_lng, destination_lat, destination_lng, direct_declined_by')
        .eq('id', b.rideId).eq('requester_id', user).is('order_id', null).maybeSingle()
    if (!ride) return erro(404, 'Corrida não encontrada.')
    if (ride.origin_lat == null || ride.destination_lat == null) return erro(422, 'Este pedido não tem os pontos no mapa. Cancele e peça de novo.')
    const o = { lat: Number(ride.origin_lat), lng: Number(ride.origin_lng) }
    const rota = await tripRoute(o, { lat: Number(ride.destination_lat), lng: Number(ride.destination_lng) })
    if (!rota) return erro(503, 'Não deu para calcular o caminho agora. Tente de novo.')
    try {
        const [car] = await carOffers(supabaseAdmin, { origin: o, ...rota }, [kind], { requesterId: user, only: b.driverId, exclude: ride.direct_declined_by ?? [] })
        if (!car) return erro(409, MOTIVO.unavailable[1], { code: 'unavailable' })
        const v = settlePrice(typeof b?.shownPrice === 'number' ? b.shownPrice : null, car.price)
        if (!v.ok) return erro(409, 'O valor deste carro mudou. Confira antes de chamar.', { code: 'price_changed', price: v.price })
        const { data, error } = await supabaseAdmin.rpc('choose_direct_driver', { p_requester: user, p_ride: b.rideId, p_driver: b.driverId, p_kind: kind, p_price: v.price })
        if (error) throw error
        if (!data?.ok) { const [s, m] = MOTIVO[data?.error] ?? [409, 'Não deu para chamar esse carro agora.']; return erro(s, m, { code: data?.error }) }
        await avisarMotoristas([b.driverId], { id: b.rideId, price: v.price }, true)
        return NextResponse.json({ ok: true, rideId: b.rideId, price: v.price, etaMin: car.etaMin })
    } catch (e) {
        console.error('[direct-choose]', e)
        return erro(500, 'Não deu para trocar de carro agora.')
    }
}
