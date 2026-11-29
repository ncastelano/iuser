// app/api/purchases/create/route.ts — compra de multiplicador do Outdoor. A pessoa logada escolhe o Outdoor, o período e o
// item dela. O banco confere o item e o preço; aqui se cria a cobrança no Asaas (Pix ou cartão, na fatura do Asaas).
// A confirmação chega pelo webhook (purchase:<id>) e ativa o multiplicador (purchase_fulfill).
import { NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { createOrGetCustomer, ensureCustomerCpfCnpj, createHostedPayment, createOnePixPayment, getPixQrCodeForPayment } from '@/lib/asaas'

export const dynamic = 'force-dynamic'

async function qrWithRetry(paymentId: string) {
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const pix = await Promise.race([
                getPixQrCodeForPayment(paymentId),
                new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
            ])
            if (pix?.encodedImage || pix?.payload) return pix
        } catch { /* tenta de novo */ }
        await new Promise((r) => setTimeout(r, 1500))
    }
    return null
}
const NO_STORE = { 'Cache-Control': 'no-store' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KINDS = ['pessoas', 'lojas', 'produtos', 'servicos', 'digitais', 'imoveis', 'motoristas']
const PERIODS: Record<string, string> = { day: '1 dia', week: '1 semana', month: '1 mês' }

export async function POST(req: Request) {
    const supabase = await createServerSupabase()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Entre na sua conta.' }, { status: 401, headers: NO_STORE })
    const b = (await req.json().catch(() => ({}))) as Record<string, any>
    const kind = String(b.outdoor || '')
    const period = String(b.period || '')
    const subject = String(b.subject || '')
    // pix: QR Code e copia e cola dentro do iUser; card: página segura do Asaas (Pix e cartão)
    const method = b.method === 'pix' ? 'pix' : 'card'
    if (!KINDS.includes(kind) || !PERIODS[period] || !UUID.test(subject)) {
        return NextResponse.json({ error: 'Escolha o Outdoor, o período e o item.' }, { status: 400, headers: NO_STORE })
    }

    // 1) o banco cria a compra (confere que o item é da pessoa e pega o preço da tabela)
    const { data: purchaseId, error } = await supabase.rpc('purchase_create_multiplier', { p_kind: kind, p_period: period, p_subject: subject })
    if (error || !purchaseId) {
        const msg = (error as any)?.hint === 'purchase_not_owner' ? 'Esse item não é seu.' : 'Não foi possível criar a compra.'
        return NextResponse.json({ error: msg }, { status: 400, headers: NO_STORE })
    }
    const { data: purchase } = await supabaseAdmin.from('purchases').select('amount_cents').eq('id', purchaseId).maybeSingle()
    const amount = (purchase?.amount_cents || 0) / 100

    // 2) cobrança no Asaas com CPF/CNPJ da pessoa (mesmo caminho da quitação do pós-pago)
    const { data: profile } = await supabaseAdmin.from('profiles').select('name, cpf_cnpj').eq('id', user.id).maybeSingle()
    if (!profile?.cpf_cnpj) {
        return NextResponse.json({ error: 'Informe seu CPF ou CNPJ no perfil para pagar.', needsCpf: true }, { status: 400, headers: NO_STORE })
    }
    try {
        const customer = await createOrGetCustomer({ name: profile.name || user.email || 'Usuário iuser', email: user.email, cpfCnpj: profile.cpf_cnpj, externalReference: user.id })
        await ensureCustomerCpfCnpj(customer.id, profile.cpf_cnpj)
        const description = `iuser — multiplicador de ${PERIODS[period]} no Outdoor (${kind})`
        const externalReference = `purchase:${purchaseId}`
        if (method === 'pix') {
            const payment = await createOnePixPayment({ customerId: customer.id, value: amount, description, externalReference })
            await supabaseAdmin.from('purchases').update({ asaas_payment_id: payment.id, invoice_url: payment.invoiceUrl ?? null }).eq('id', purchaseId)
            // o QR Code às vezes demora ou falha no Asaas: tenta de novo com limite de tempo; se não vier, a página do Asaas também mostra o Pix
            const pix = await qrWithRetry(payment.id)
            if (!pix) {
                return NextResponse.json({ purchaseId, amount, method: 'pix', invoiceUrl: payment.invoiceUrl ?? null }, { headers: NO_STORE })
            }
            return NextResponse.json({
                purchaseId, amount, method: 'pix', invoiceUrl: payment.invoiceUrl ?? null,
                pixQrCodeImage: pix.encodedImage, pixCopyPaste: pix.payload, expirationDate: pix.expirationDate,
            }, { headers: NO_STORE })
        }
        const payment = await createHostedPayment({ customerId: customer.id, value: amount, description, externalReference })
        await supabaseAdmin.from('purchases').update({ asaas_payment_id: payment.id, invoice_url: payment.invoiceUrl }).eq('id', purchaseId)
        return NextResponse.json({ purchaseId, amount, method: 'card', invoiceUrl: payment.invoiceUrl }, { headers: NO_STORE })
    } catch (err: any) {
        console.error('[purchases] falha ao criar a cobrança', err)
        await supabaseAdmin.from('purchases').update({ status: 'cancelled' }).eq('id', purchaseId).eq('status', 'pending')
        return NextResponse.json({ error: 'Não foi possível criar o pagamento agora. Tente de novo.' }, { status: 500, headers: NO_STORE })
    }
}
