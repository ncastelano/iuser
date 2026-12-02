// app/api/admin/investors/route.ts
//
// Admin → Participações: quem o administrador liberou, o valor fixo combinado por período e o registro do que foi pago por fora.
// Só o administrador geral. O sistema não move dinheiro: o administrador faz o Pix da conta dele e marca aqui como pago.
//   action 'list'     → { participants, periods }
//   action 'add'      → { profileSlug, amountCents, pixKey?, note? }
//   action 'update'   → { id, amountCents?, pixKey?, note? }
//   action 'remove'   → { id }                      (sai da lista; os pagamentos já marcados ficam)
//   action 'generate' → { period: 'AAAA-MM' }      (cria o pendente de cada participação ativa; repetir não duplica)
//   action 'paid'     → { payoutId }               (marca como pago; não desfaz)
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { requireSuperAdmin } from '@/lib/adminAuth'

const MIN_CENTS = 300
const MAX_CENTS = 500
const PERIOD = /^[0-9]{4}-(0[1-9]|1[0-2])$/
const UUID = /^[0-9a-f-]{36}$/i

const money = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`

async function audit(setting: string, oldValue: unknown, newValue: unknown, adminId: string) {
    await supabaseAdmin.from('admin_config_audit').insert({ scope: 'investors', setting, old_value: oldValue ?? null, new_value: newValue ?? null, changed_by: adminId })
}

export async function POST(req: Request) {
    const admin = await requireSuperAdmin(req)
    if (!admin) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '')

    if (action === 'list') {
        const { data: participants, error } = await supabaseAdmin
            .from('investor_participants')
            .select('id, profile_id, amount_cents, pix_key, note, status, created_at, profiles(name, "profileSlug")')
            .order('created_at', { ascending: true })
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        const { data: payouts } = await supabaseAdmin
            .from('investor_payouts')
            .select('id, participant_id, period, amount_cents, status, paid_at')
            .order('period', { ascending: false })
        return NextResponse.json({ participants: participants || [], payouts: payouts || [] })
    }

    if (action === 'add') {
        const slug = String(body.profileSlug || '').trim().replace(/^@/, '')
        const cents = Math.round(Number(body.amountCents))
        if (!slug) return NextResponse.json({ error: 'Informe o @ da pessoa.' }, { status: 400 })
        if (!Number.isFinite(cents) || cents < MIN_CENTS || cents > MAX_CENTS) return NextResponse.json({ error: 'O valor precisa ficar entre R$ 3,00 e R$ 5,00.' }, { status: 400 })
        const { data: profile } = await supabaseAdmin.from('profiles').select('id, name, "profileSlug"').eq('profileSlug', slug).maybeSingle()
        if (!profile) return NextResponse.json({ error: `Não achei a pessoa @${slug}.` }, { status: 404 })
        const { data: row, error } = await supabaseAdmin
            .from('investor_participants')
            .insert({ profile_id: profile.id, amount_cents: cents, pix_key: body.pixKey ? String(body.pixKey).trim() : null, note: body.note ? String(body.note).trim().slice(0, 300) : null, created_by: admin.id })
            .select('id').single()
        if (error) {
            if (error.hint === 'investor_limit' || /investor_limit/.test(error.message)) return NextResponse.json({ error: 'Já são 20 participações ativas. Tire alguém antes de liberar outra pessoa.' }, { status: 409 })
            if (error.code === '23505') return NextResponse.json({ error: `@${slug} já está na lista.` }, { status: 409 })
            return NextResponse.json({ error: error.message }, { status: 500 })
        }
        await audit('add', null, { profile: profile.profileSlug, amount_cents: cents }, admin.id)
        return NextResponse.json({ success: true, id: row.id })
    }

    if (action === 'update') {
        const id = String(body.id || '')
        if (!UUID.test(id)) return NextResponse.json({ error: 'Participação inválida.' }, { status: 400 })
        const patch: Record<string, unknown> = {}
        if (body.amountCents !== undefined) {
            const cents = Math.round(Number(body.amountCents))
            if (!Number.isFinite(cents) || cents < MIN_CENTS || cents > MAX_CENTS) return NextResponse.json({ error: 'O valor precisa ficar entre R$ 3,00 e R$ 5,00.' }, { status: 400 })
            patch.amount_cents = cents
        }
        if (body.pixKey !== undefined) patch.pix_key = body.pixKey ? String(body.pixKey).trim() : null
        if (body.note !== undefined) patch.note = body.note ? String(body.note).trim().slice(0, 300) : null
        const { error } = await supabaseAdmin.from('investor_participants').update(patch).eq('id', id)
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        if (patch.amount_cents !== undefined) await audit('amount', id, { amount_cents: patch.amount_cents }, admin.id)
        return NextResponse.json({ success: true })
    }

    if (action === 'remove') {
        const id = String(body.id || '')
        if (!UUID.test(id)) return NextResponse.json({ error: 'Participação inválida.' }, { status: 400 })
        const { error } = await supabaseAdmin.from('investor_participants').update({ status: 'removed' }).eq('id', id)
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        await audit('remove', id, { status: 'removed' }, admin.id)
        return NextResponse.json({ success: true })
    }

    if (action === 'generate') {
        const period = String(body.period || '')
        if (!PERIOD.test(period)) return NextResponse.json({ error: 'Período inválido (use AAAA-MM).' }, { status: 400 })
        const { data: active, error } = await supabaseAdmin.from('investor_participants').select('id, amount_cents').eq('status', 'active')
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        const rows = (active || []).map((p) => ({ participant_id: p.id, period, amount_cents: p.amount_cents, status: 'pending' }))
        if (rows.length) {
            const { error: insErr } = await supabaseAdmin.from('investor_payouts').upsert(rows, { onConflict: 'participant_id,period', ignoreDuplicates: true })
            if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 })
        }
        await audit('generate', null, { period, count: rows.length, total: money(rows.reduce((s, r) => s + r.amount_cents, 0)) }, admin.id)
        return NextResponse.json({ success: true, count: rows.length })
    }

    if (action === 'paid') {
        const payoutId = String(body.payoutId || '')
        if (!UUID.test(payoutId)) return NextResponse.json({ error: 'Pagamento inválido.' }, { status: 400 })
        const { data: current } = await supabaseAdmin.from('investor_payouts').select('id, status, period, amount_cents').eq('id', payoutId).maybeSingle()
        if (!current) return NextResponse.json({ error: 'Pagamento não encontrado.' }, { status: 404 })
        if (current.status === 'paid') return NextResponse.json({ error: 'Esse pagamento já foi marcado como pago.' }, { status: 409 })
        const { error } = await supabaseAdmin.from('investor_payouts').update({ status: 'paid', paid_at: new Date().toISOString(), paid_by: admin.id }).eq('id', payoutId).eq('status', 'pending')
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        await audit('paid', payoutId, { period: current.period, amount: money(current.amount_cents) }, admin.id)
        return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
}
