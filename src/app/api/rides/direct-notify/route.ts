// POST /api/rides/direct-notify {rideId} — o passageiro aumentou o valor e o pedido ficou aberto: avisa no aparelho os motoristas livres perto da partida.
import { NextResponse } from 'next/server'
import { avisarMotoristas, erro, pessoaLogada, supabaseAdmin } from '@/lib/directRideServer'
import { rateLimit } from '@/lib/rateLimit'
import { carOffers, kindsOf } from '@/modules/direct-ride'

export async function POST(req: Request) {
    const b = await req.json().catch(() => null)
    const user = await pessoaLogada()
    if (!user) return erro(401, 'Entre na sua conta.')
    if (!rateLimit(`direct-notify:${user}`, 5, 60_000)) return erro(429, 'Aguarde um pouco.')
    const { data: r } = await supabaseAdmin.from('ride_requests').select('id, origin_lat, origin_lng, distance_km, duration_min, vehicle_type, direct_price, direct_state, status')
        .eq('id', String(b?.rideId ?? '')).eq('requester_id', user).maybeSingle()
    if (!r || r.status !== 'pending' || r.direct_state !== 'open' || r.origin_lat == null) return NextResponse.json({ ok: true, avisados: 0 })
    const cars = await carOffers(supabaseAdmin, { origin: { lat: Number(r.origin_lat), lng: Number(r.origin_lng) }, km: Number(r.distance_km) || 1, minutes: Number(r.duration_min) || 1 }, kindsOf(r.vehicle_type), { requesterId: user, onlyOn: true }).catch(() => [])
    await avisarMotoristas([...new Set(cars.map((c) => c.driverId))], { id: r.id, price: Number(r.direct_price) }, false)
    return NextResponse.json({ ok: true, avisados: cars.length })
}
