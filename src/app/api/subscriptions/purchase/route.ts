// app/api/subscriptions/purchase/route.ts
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { createOrGetCustomer, createSubscription, getFirstPaymentForSubscription, getPixQrCodeForPayment, ensureCustomerCpfCnpj } from '@/lib/asaas'

export async function POST(req: Request) {
    try {
        const authHeader = req.headers.get('authorization') || ''
        const token = authHeader.replace('Bearer ', '')
        if (!token) {
            return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
        }

        const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
        if (authError || !user) {
            return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
        }

        const { planId, cpfCnpj, deviceId } = await req.json()
        if (!planId) {
            return NextResponse.json({ error: 'planId é obrigatório' }, { status: 400 })
        }

        const { data: plan, error: planError } = await supabaseAdmin
            .from('plans')
            .select('id, code, name, price, is_active, billing_cycle, max_active_subscriptions, promo_price, promo_starts_at, promo_ends_at')
            .eq('id', planId)
            .maybeSingle()

        if (planError || !plan || !plan.is_active) {
            return NextResponse.json({ error: 'Plano inválido' }, { status: 404 })
        }

        // Promoção temporária: nunca confia no que o client mandou — recalcula
        // a janela aqui. Fora da janela, cobra o preço normal mesmo.
        const now = Date.now()
        const promoActive = plan.promo_price && plan.promo_starts_at && plan.promo_ends_at
            && now >= new Date(plan.promo_starts_at).getTime()
            && now <= new Date(plan.promo_ends_at).getTime()
        const chargeValue = promoActive ? Number(plan.promo_price) : Number(plan.price)

        // Decisão do dono (17/12/2026): nenhuma cobrança mensal ou semanal recorrente.
        // Planos com valor (Pré-pago, Beta) não criam assinatura na Asaas. Só o Pós-pago
        // (valor zero, cobrado pela dívida acima do limite) segue ativo.
        if (chargeValue > 0) {
            return NextResponse.json({ error: 'Este plano está indisponível no momento.' }, { status: 409 })
        }

        // Se já existe uma assinatura "em aberto" (pendente ou ativa) pra
        // esse plano, reaproveita em vez de tentar criar outra (o índice
        // único do banco rejeitaria de qualquer forma).
        const { data: existing } = await supabaseAdmin
            .from('subscriptions')
            .select('id, status, asaas_subscription_id')
            .eq('user_id', user.id)
            .eq('plan_id', plan.id)
            .in('status', ['pending', 'active'])
            .maybeSingle()

        if (existing?.status === 'active') {
            return NextResponse.json({ error: 'Você já tem esse plano ativo' }, { status: 409 })
        }

        // Plano pago (Pré-pago): dívida do Pós-pago acima do limite precisa ser paga antes de assinar.
        // Até o limite não é cobrada (vira zero quando o plano ativa: ver o webhook da Asaas).
        if (chargeValue > 0) {
            const { data: debtRaw } = await supabaseAdmin.rpc('get_driver_postpaid_debt', { p_driver_id: user.id })
            const { data: limitRaw } = await supabaseAdmin.rpc('get_prepaid_free_debt_limit')
            const debt = Number(debtRaw) || 0
            const limit = Number(limitRaw) || 60
            if (debt > limit) {
                return NextResponse.json({
                    error: `Sua dívida no Pós-pago é de R$ ${debt.toFixed(2).replace('.', ',')}. Acima de R$ ${limit.toFixed(2).replace('.', ',')}, pague por Pix antes de assinar o Pré-pago.`,
                    debt, limit,
                }, { status: 409 })
            }
        }

        // Plano sem mensalidade (Pós-pago): ativa direto, sem cobrança na Asaas —
        // o dinheiro entra depois, R$ 0,50 por serviço (ver migration
        // postpaid_plan_all_services). Como não há pagamento antecipado, exige
        // CPF/CNPJ e aparelho ÚNICOS por conta pra ninguém criar várias contas
        // e largar a dívida.
        if (chargeValue === 0) {
            const { data: freeProfile } = await supabaseAdmin
                .from('profiles')
                .select('cpf_cnpj')
                .eq('id', user.id)
                .maybeSingle()

            // O CPF não é pedido para ativar: ele é pedido na cobrança (pagamento
            // da dívida) ou no saque. Até lá a trava é pelo aparelho.
            const cleanCpf = (cpfCnpj || '').replace(/\D/g, '')
            const resolvedCpf = freeProfile?.cpf_cnpj || cleanCpf || null
            if (typeof deviceId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(deviceId)) {
                return NextResponse.json({ error: 'Não foi possível identificar seu aparelho' }, { status: 400 })
            }

            const { data: clashes } = await supabaseAdmin
                .from('postpaid_identities')
                .select('profile_id')
                .or(resolvedCpf ? `cpf_cnpj.eq.${resolvedCpf},device_id.eq.${deviceId}` : `device_id.eq.${deviceId}`)
                .neq('profile_id', user.id)
            if ((clashes || []).length > 0) {
                return NextResponse.json(
                    { error: 'Este CPF/CNPJ ou aparelho já está ligado a outra conta no plano pós-pago.' },
                    { status: 409 }
                )
            }

            if (cleanCpf && cleanCpf !== freeProfile?.cpf_cnpj) {
                await supabaseAdmin.from('profiles').update({ cpf_cnpj: cleanCpf }).eq('id', user.id)
            }

            const { error: identityError } = await supabaseAdmin
                .from('postpaid_identities')
                .upsert({ profile_id: user.id, cpf_cnpj: resolvedCpf, device_id: deviceId }, { onConflict: 'profile_id' })
            if (identityError) {
                return NextResponse.json({ error: 'Este CPF/CNPJ ou aparelho já está ligado a outra conta no plano pós-pago.' }, { status: 409 })
            }

            const farFuture = '2099-12-31T00:00:00.000Z'
            const { data: subRow, error: freeSubError } = existing
                ? await supabaseAdmin
                    .from('subscriptions')
                    .update({ status: 'active', source: 'postpaid', current_period_end: farFuture, updated_at: new Date().toISOString() })
                    .eq('id', existing.id)
                    .select('id')
                    .single()
                : await supabaseAdmin
                    .from('subscriptions')
                    .insert({ user_id: user.id, plan_id: plan.id, status: 'active', source: 'postpaid', current_period_end: farFuture })
                    .select('id')
                    .single()
            if (freeSubError || !subRow) {
                return NextResponse.json({ error: 'Erro ao ativar o plano' }, { status: 500 })
            }
            return NextResponse.json({ activated: true, subscriptionId: subRow.id })
        }

        // Vagas limitadas (ex: plano Beta, 20 vagas) — só barra quem está
        // tentando abrir uma assinatura nova; quem já tinha uma pendente
        // (contada aqui embaixo) pode terminar de pagar normalmente.
        if (plan.max_active_subscriptions != null && !existing) {
            const { count } = await supabaseAdmin
                .from('subscriptions')
                .select('id', { count: 'exact', head: true })
                .eq('plan_id', plan.id)
                .in('status', ['pending', 'active'])

            if ((count || 0) >= plan.max_active_subscriptions) {
                return NextResponse.json({ error: 'Vagas desse plano esgotadas' }, { status: 409 })
            }
        }

        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('name, cpf_cnpj')
            .eq('id', user.id)
            .maybeSingle()

        // A Asaas exige CPF/CNPJ pra criar a cobrança de verdade — se o
        // perfil ainda não tem e o cliente não mandou um agora, devolve um
        // sinal específico (needsCpf) pra tela pedir e reenviar, em vez de
        // um erro genérico.
        const cpfCnpjClean = (cpfCnpj || '').replace(/\D/g, '')
        const resolvedCpfCnpj = profile?.cpf_cnpj || cpfCnpjClean || null
        if (!resolvedCpfCnpj) {
            return NextResponse.json({ error: 'Informe seu CPF ou CNPJ pra continuar', needsCpf: true }, { status: 400 })
        }
        if (cpfCnpjClean && cpfCnpjClean !== profile?.cpf_cnpj) {
            await supabaseAdmin.from('profiles').update({ cpf_cnpj: cpfCnpjClean }).eq('id', user.id)
        }

        let subscriptionRowId: string
        let asaasSubscriptionId: string

        if (existing?.asaas_subscription_id) {
            // Retomando uma compra pendente — não cria assinatura nova na
            // Asaas, só busca de novo o QR do pagamento já existente.
            subscriptionRowId = existing.id
            asaasSubscriptionId = existing.asaas_subscription_id
        } else {
            // Reaproveita o customer Asaas de uma assinatura anterior desse
            // mesmo usuário, se existir, em vez de criar um novo toda vez.
            const { data: previousSub } = await supabaseAdmin
                .from('subscriptions')
                .select('asaas_customer_id')
                .eq('user_id', user.id)
                .not('asaas_customer_id', 'is', null)
                .limit(1)
                .maybeSingle()

            let customer: { id: string }
            if (previousSub?.asaas_customer_id) {
                customer = { id: previousSub.asaas_customer_id }
                // O customer pode ter sido criado antes da gente coletar o
                // CPF (ou de exigir isso) — garante que está preenchido lá
                // antes de tentar cobrar, senão a Asaas rejeita de novo.
                await ensureCustomerCpfCnpj(customer.id, resolvedCpfCnpj)
            } else {
                customer = await createOrGetCustomer({
                    name: profile?.name || user.email || 'Usuário iuser',
                    email: user.email,
                    cpfCnpj: resolvedCpfCnpj,
                    externalReference: user.id,
                })
            }

            const { data: subRow, error: subInsertError } = existing
                ? await supabaseAdmin
                    .from('subscriptions')
                    .update({ asaas_customer_id: customer.id })
                    .eq('id', existing.id)
                    .select('id')
                    .single()
                : await supabaseAdmin
                    .from('subscriptions')
                    .insert({ user_id: user.id, plan_id: plan.id, status: 'pending', asaas_customer_id: customer.id })
                    .select('id')
                    .single()

            if (subInsertError || !subRow) {
                return NextResponse.json({ error: 'Erro ao registrar assinatura' }, { status: 500 })
            }
            subscriptionRowId = subRow.id

            const asaasSubscription = await createSubscription({
                customerId: customer.id,
                value: chargeValue,
                description: `iuser — ${plan.name}`,
                externalReference: subscriptionRowId,
                cycle: plan.billing_cycle,
            })
            asaasSubscriptionId = asaasSubscription.id

            await supabaseAdmin
                .from('subscriptions')
                .update({ asaas_subscription_id: asaasSubscriptionId, updated_at: new Date().toISOString() })
                .eq('id', subscriptionRowId)
        }

        const payment = await getFirstPaymentForSubscription(asaasSubscriptionId)
        if (!payment) {
            return NextResponse.json({ error: 'Pagamento da assinatura não encontrado' }, { status: 500 })
        }

        const pix = await getPixQrCodeForPayment(payment.id)

        return NextResponse.json({
            subscriptionId: subscriptionRowId,
            pixQrCodeImage: pix.encodedImage,
            pixCopyPaste: pix.payload,
            expirationDate: pix.expirationDate,
            invoiceUrl: payment.invoiceUrl,
        })
    } catch (err: any) {
        console.error('Erro ao criar assinatura:', err)
        return NextResponse.json({ error: err.message || 'Erro ao criar assinatura' }, { status: 500 })
    }
}
