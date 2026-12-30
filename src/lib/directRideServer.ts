// lib/directRideServer.ts — SERVIDOR APENAS: o que as rotas /api/rides/direct-* têm em comum (login, leitura dos pontos, aviso no aparelho).
import { NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendPushToUser } from '@/lib/serverPush'

export const erro = (status: number, error: string, extra?: object) => NextResponse.json({ error, ...extra }, { status })

export async function pessoaLogada(): Promise<string | null> {
    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    return user?.id ?? null
}

export function ponto(v: any): { lat: number; lng: number } | null {
    const lat = v?.lat, lng = v?.lng
    return typeof lat === 'number' && typeof lng === 'number' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0) ? { lat, lng } : null
}

const brl = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`

/** Notificação no aparelho do motorista (melhor esforço: nunca derruba o pedido). Sem nome nem endereço do passageiro */
export async function avisarMotoristas(ids: string[], ride: { id: string; price: number }, chamada: boolean): Promise<void> {
    await Promise.allSettled(ids.map((id) => sendPushToUser(id, {
        title: chamada ? `Chamaram você para uma corrida ·${brl(ride.price)}` : `Corrida perto de você · ${brl(ride.price)}`,
        body: chamada ? 'Você tem 1 minuto para aceitar.' : 'O passageiro aumentou o valor. O primeiro que aceitar leva.',
        url: '/homepage/aceitar-corridas', tag: `direct-ride-${ride.id}`, urgent: true,
    })))
}

/** Erros do banco (request_direct_ride / choose_direct_driver) em português */
export const MOTIVO: Record<string, [number, string]> = {
    already_active: [409, 'Você já tem uma corrida em andamento.'],
    unavailable: [409, 'Esse carro acabou de ficar ocupado. Escolha outro.'],
    still_calling: [409, 'Ainda estamos esperando a resposta do carro chamado.'],
    closed: [409, 'Este pedido já foi encerrado.'],
    not_found: [404, 'Corrida não encontrada.'],
    invalid_driver: [400, 'Você não pode chamar o seu próprio carro.'],
}
export { supabaseAdmin }
