// POST /api/rides/direct-cars — os carros livres perto da partida, cada um com o valor fechado para ESTA viagem.
// Só logado. A distância é medida aqui (o navegador manda os pontos, nunca km nem preço). Com rideId, quem já recusou aquele pedido não volta.
import { NextResponse } from 'next/server'
import { erro, pessoaLogada, ponto, supabaseAdmin } from '@/lib/directRideServer'
import { rateLimit } from '@/lib/rateLimit'
import { tripRoute } from '@/lib/tripRoute'
import { MIN_TRIP_KM, carOffers, haversine, kindsOf } from '@/modules/direct-ride'

export async function POST(req: Request) {
    const body = await req.json().catch(() => null)
    const user = await pessoaLogada()
    if (!user) return erro(401, 'Entre na sua conta para ver os carros.')
    if (!rateLimit(`direct-cars:${user}`, 40, 60_000)) return erro(429, 'Muitas consultas. Tente de novo em instantes.')
    const o = ponto(body?.origin), d = ponto(body?.destination), kinds = kindsOf(body?.vehicleKind)
    if (!o || !d || kinds.length === 0) return erro(400, 'Confira a partida e a chegada.')
    if (haversine(o.lat, o.lng, d.lat, d.lng) < MIN_TRIP_KM) return erro(422, 'A partida e a chegada são o mesmo lugar.')
    const rota = await tripRoute(o, d)
    if (!rota) return erro(503, 'Não deu para calcular o caminho agora. Tente de novo.')
    // "Chamar <motorista>": só o valor dele
    const only = typeof body?.driverId === 'string' && /^[0-9a-f-]{36}$/i.test(body.driverId) ? body.driverId : undefined
    let exclude: string[] = []
    if (typeof body?.rideId === 'string') {
        const { data } = await supabaseAdmin.from('ride_requests').select('direct_declined_by').eq('id', body.rideId).eq('requester_id', user).maybeSingle()
        exclude = data?.direct_declined_by ?? []
    }
    try {
        const cars = await carOffers(supabaseAdmin, { origin: o, ...rota }, kinds, { requesterId: user, exclude, only })
        return NextResponse.json({ cars, km: rota.km, minutes: rota.minutes })
    } catch (e) {
        console.error('[direct-cars]', e)
        return erro(500, 'Não deu para ver os carros agora.')
    }
}
