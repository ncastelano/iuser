// app/api/admin/credit-promo/route.ts
// Crédito promocional (admin geral): ver o orçamento e os saques, salvar regras e pagar/recusar saques por Pix.
// O id do admin vem do login (requireSuperAdmin), nunca do corpo. Pagamento = transferência Pix pela Asaas;
// só marca como pago depois que a Asaas aceita. Se a Asaas recusar, o saque fica pendente e o erro volta.
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { requireSuperAdmin } from '@/lib/adminAuth'
import { createTransfer, type AsaasPixKeyType } from '@/lib/asaas'

export const maxDuration = 60

const PIX_TYPE: Record<string, AsaasPixKeyType> = { cpf: 'CPF', cnpj: 'CNPJ', email: 'EMAIL', phone: 'PHONE', random: 'EVP' }

// Campo opcional: vazio = sem limite (null). Número inválido ou abaixo do mínimo = erro (não apaga um limite em silêncio).
class BadLimit extends Error {}
function intOrNull(v: unknown, min: number): number | null {
    if (v === null || v === undefined || v === '') return null
    const n = Math.round(Number(v))
    if (!Number.isFinite(n) || n < min) throw new BadLimit('Os limites e os minutos precisam ser números válidos')
    return n
}

async function load() {
    const [settings, rules, pending, budget, fund] = await Promise.all([
        supabaseAdmin.from('credit_settings').select('enabled, cashout_min_cents, monthly_cap_cents, daily_cap_cents, referral_monthly_cap_cents, fund_percent_bp, updated_at').eq('id', 1).single(),
        supabaseAdmin.from('credit_earning_rules').select('code, label, amount_cents, once_per_profile, is_active, sort_order, daily_limit, monthly_limit, minutes_estimate, recurring').order('sort_order'),
        supabaseAdmin.from('promo_cashouts')
            .select('id, amount_cents, pix_key, pix_key_type, requested_at, profiles!profile_id(name, profileSlug)')
            .eq('status', 'pending').order('requested_at'),
        supabaseAdmin.rpc('_budget_available'),
        supabaseAdmin.rpc('admin_fund_overview'),
    ])
    const firstError = settings.error || rules.error || pending.error || budget.error || fund.error
    if (firstError) throw new Error(firstError.message)
    return {
        settings: settings.data,
        rules: rules.data,
        pending: pending.data,
        budgetAvailableCents: Number(budget.data ?? 0),
        fund: fund.data,
    }
}

export async function POST(req: Request) {
    const admin = await requireSuperAdmin(req)
    if (!admin) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })

    const body = await req.json().catch(() => ({}))
    const action = body?.action

    try {
        if (action === 'load') {
            return NextResponse.json(await load())
        }

        if (action === 'save') {
            const enabled = body.enabled === true
            const min = Math.round(Number(body.cashoutMinCents))
            if (!Number.isFinite(min) || min < 1000) return NextResponse.json({ error: 'O saque mínimo é de pelo menos R$ 10' }, { status: 400 })
            const rules = Array.isArray(body.rules) ? body.rules.map((r: { code: unknown; amount_cents: unknown; is_active: unknown }) => ({
                code: String(r.code), amount_cents: Math.round(Number(r.amount_cents)), is_active: r.is_active === true,
            })) : []
            const cap = Math.round(Number(body.monthlyCapCents))
            if (!Number.isFinite(cap) || cap < 100) return NextResponse.json({ error: 'O teto mensal é de pelo menos R$ 1' }, { status: 400 })
            const fundBp = Math.round(Number(body.fundBp))
            if (!Number.isFinite(fundBp) || fundBp < 0 || fundBp > 10000) return NextResponse.json({ error: 'O fundo precisa ficar entre 0% e 100%' }, { status: 400 })
            const { error } = await supabaseAdmin.rpc('admin_credit_save', {
                p_admin: admin.id, p_enabled: enabled, p_cashout_min_cents: min, p_rules: rules,
            })
            if (error) return NextResponse.json({ error: error.message }, { status: 400 })
            const { error: capError } = await supabaseAdmin.rpc('admin_credit_save_cap', { p_admin: admin.id, p_monthly_cap_cents: cap })
            if (capError) return NextResponse.json({ error: capError.message }, { status: 400 })
            const { error: fundError } = await supabaseAdmin.rpc('admin_credit_save_fund', { p_admin: admin.id, p_fund_bp: fundBp })
            if (fundError) return NextResponse.json({ error: fundError.message }, { status: 400 })
            const dailyCap = Math.round(Number(body.dailyCapCents))
            if (!Number.isFinite(dailyCap) || dailyCap < 100) return NextResponse.json({ error: 'O teto diário é de pelo menos R$ 1' }, { status: 400 })
            const referralCap = Math.round(Number(body.referralCapCents))
            if (!Number.isFinite(referralCap) || referralCap < 100) return NextResponse.json({ error: 'O teto mensal de indicação é de pelo menos R$ 1' }, { status: 400 })
            const { error: referralError } = await supabaseAdmin.rpc('admin_credit_save_referral_cap', { p_admin: admin.id, p_cents: referralCap })
            if (referralError) return NextResponse.json({ error: referralError.message }, { status: 400 })
            let limits
            try {
            limits = Array.isArray(body.rules) ? body.rules.map((r: { code: unknown; daily_limit: unknown; monthly_limit: unknown; minutes_estimate: unknown }) => ({
                code: String(r.code),
                daily_limit: intOrNull(r.daily_limit, 1),
                monthly_limit: intOrNull(r.monthly_limit, 1),
                minutes_estimate: intOrNull(r.minutes_estimate, 0),
            })) : []
            } catch (e) {
                return NextResponse.json({ error: e instanceof BadLimit ? e.message : 'Limite inválido' }, { status: 400 })
            }
            const { error: limitsError } = await supabaseAdmin.rpc('admin_credit_save_limits', { p_admin: admin.id, p_daily_cap_cents: dailyCap, p_rules: limits })
            if (limitsError) return NextResponse.json({ error: limitsError.message }, { status: 400 })
            return NextResponse.json({ ok: true, ...(await load()) })
        }

        if (action === 'pay' || action === 'reject') {
            const id = String(body.id || '')
            const { data: c, error: fetchError } = await supabaseAdmin
                .from('promo_cashouts').select('id, amount_cents, pix_key, pix_key_type, status').eq('id', id).single()
            if (fetchError || !c) return NextResponse.json({ error: 'Saque não encontrado' }, { status: 404 })
            if (c.status !== 'pending') return NextResponse.json({ error: 'Esse saque já foi resolvido' }, { status: 400 })

            if (action === 'reject') {
                const notes = String(body.notes || 'Recusado pelo admin').slice(0, 300)
                const { error } = await supabaseAdmin.rpc('resolve_promo_cashout', { p_id: id, p_status: 'rejected', p_admin: admin.id, p_notes: notes })
                if (error) return NextResponse.json({ error: error.message }, { status: 400 })
                return NextResponse.json({ ok: true, ...(await load()) })
            }

            const pixType = PIX_TYPE[c.pix_key_type]
            if (!pixType) return NextResponse.json({ error: 'Tipo de chave Pix inválido' }, { status: 400 })
            let transferId: string
            try {
                const transfer = await createTransfer({
                    value: Number(c.amount_cents) / 100,
                    pixKey: c.pix_key,
                    pixKeyType: pixType,
                    description: 'Crédito promocional — iuser',
                })
                transferId = String(transfer.id)
            } catch (err: unknown) {
                console.error('Saque de crédito promocional recusado pela Asaas:', err)
                return NextResponse.json({
                    error: 'A Asaas não aceitou a transferência agora. O saque continua pendente; tente de novo.',
                    detail: err instanceof Error ? err.message : null,
                }, { status: 502 })
            }
            const { error } = await supabaseAdmin.rpc('resolve_promo_cashout', {
                p_id: id, p_status: 'paid', p_admin: admin.id, p_notes: `Pix pago · Asaas ${transferId}`,
            })
            if (error) {
                // A transferência JÁ saiu: registrar isso é obrigatório. Avisa para conferir na mão.
                console.error('Pix pago mas não marcado no banco:', transferId, error)
                return NextResponse.json({ error: `Pix enviado (Asaas ${transferId}), mas não foi marcado. Confira antes de tentar de novo.` }, { status: 500 })
            }
            return NextResponse.json({ ok: true, ...(await load()) })
        }

        return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
    } catch (err: unknown) {
        return NextResponse.json({ error: err instanceof Error ? err.message : 'Erro' }, { status: 500 })
    }
}
