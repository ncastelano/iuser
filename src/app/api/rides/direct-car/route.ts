// GET /api/rides/direct-car?rideId= — o carro escolhido numa corrida com preço fechado (para o passageiro ver o carro ao recarregar).
// Só o passageiro da corrida recebe. Devolve o carro (marca, modelo, cor e a foto), nunca o nome nem a foto da pessoa.
import { NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

const TIPO: Record<string, string> = { carro: 'Carro', moto: 'Moto', bicicleta: 'Bicicleta' }

export async function GET(req: Request) {
    const rideId = new URL(req.url).searchParams.get('rideId') || ''
    if (!rideId) return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 })
    const supabase = await createServerSupabase()
    await supabase.auth.getSession()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Entre na sua conta.' }, { status: 401 })

    const { data: ride } = await supabase.from('ride_requests').select('requester_id, preferred_driver_id, vehicle_type').eq('id', rideId).maybeSingle()
    if (!ride || ride.requester_id !== user.id || !ride.preferred_driver_id) return NextResponse.json({ error: 'Corrida não encontrada.' }, { status: 404 })

    const { data: v } = await supabaseAdmin.from('driver_vehicles')
        .select('vehicle_kind, car_brand, car_model, car_color, car_photo_url')
        .eq('driver_id', ride.preferred_driver_id).eq('vehicle_kind', ride.vehicle_type).maybeSingle()
    if (!v) return NextResponse.json({ error: 'Carro não encontrado.' }, { status: 404 })
    const modelo = [v.car_brand, v.car_model].filter(Boolean).join(' ') || TIPO[v.vehicle_kind] || 'Veículo'
    const label = [modelo, v.car_color].filter(Boolean).join(' · ')
    return NextResponse.json({ label, photoPath: v.car_photo_url ?? null })
}
