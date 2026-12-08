// app/api/internal/credit-gate/route.ts
// Atualiza a foto do saldo da conta Asaas usada pelo portão das missões de crédito (migração 20261130000233).
// Chamada pelo Vercel Cron com Authorization: Bearer <CRON_SECRET>. FALHA FECHADA: sem CRON_SECRET de 16+ caracteres = 503; senha errada = 401.
import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { getBalance } from '@/lib/asaas'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function authorized(req: Request, secret: string): boolean {
    const given = Buffer.from(req.headers.get('authorization') || '')
    const want = Buffer.from(`Bearer ${secret}`)
    return given.length === want.length && timingSafeEqual(given, want)
}

export async function GET(req: Request) {
    const secret = process.env.CRON_SECRET || ''
    if (secret.length < 16) return NextResponse.json({ error: 'Rotina não configurada' }, { status: 503 })
    if (!authorized(req, secret)) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    try {
        const { balance } = await getBalance()
        const cents = Math.max(0, Math.round(Number(balance) * 100))
        const { error } = await supabaseAdmin.rpc('admin_set_asaas_balance', { p_cents: cents })
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        return NextResponse.json({ ok: true, updated: true }, { headers: { 'Cache-Control': 'no-store' } })
    } catch (e) {
        console.error('credit-gate: falha ao ler o saldo do Asaas', e)
        return NextResponse.json({ error: 'Não consegui ler o saldo do Asaas' }, { status: 502 })
    }
}
