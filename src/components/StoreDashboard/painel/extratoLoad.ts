// Carga dos lançamentos do extrato da loja (o que ENTROU no período): pedidos pagos, vendas no balcão, entradas de serviços,
// vendas digitais e apoios confirmados. Compartilhada pela tela do extrato (v3) e pela v4, para a conta ser uma só.
import { supabase } from '@/lib/supabase/client'
import { fetchTipsPanel } from '@/modules/tips'
import { intervalo, type ExtratoPeriodo } from './ExtratoCompleto'

export type Tipo = 'pedido' | 'balcao' | 'servico' | 'digital' | 'apoio'
export type Forma = 'Pix' | 'Cartão' | 'Dinheiro' | 'Outro'
export interface Lanc { at: Date; tipo: Tipo; desc: string; quem: string; forma: Forma; valor: number }

export const NOME_TIPO: Record<Tipo, string> = { pedido: 'Pedidos', balcao: 'Balcão', servico: 'Serviços', digital: 'Digital', apoio: 'Apoios' }

export const formaDe = (m: string | null | undefined): Forma => {
    const s = (m || '').toLowerCase()
    if (s.includes('pix')) return 'Pix'
    if (s.includes('cart') || s.includes('card') || s.includes('créd') || s.includes('déb')) return 'Cartão'
    if (s.includes('dinheiro') || s.includes('cash')) return 'Dinheiro'
    return 'Outro'
}

export async function loadLancs(storeId: string, periodo: ExtratoPeriodo): Promise<Lanc[]> {
    const [de, ate] = intervalo(periodo)
    const out: Lanc[] = []
    const [ord, apt, tips] = await Promise.all([
        supabase.from('orders')
            .select('id, total_amount, payment_method, buyer_name, buyer_profile_slug, buyer_id, delivery_option, created_at, order_items(product_id, product_name, quantity)')
            .eq('store_id', storeId).eq('status', 'paid').gte('created_at', de.toISOString()).lt('created_at', ate.toISOString())
            .order('created_at', { ascending: false }).limit(1000),
        supabase.from('appointments')
            .select('id, deposit_amount, deposit_paid_at, service_name, customer_slug')
            .eq('store_id', storeId).eq('deposit_status', 'paid').gte('deposit_paid_at', de.toISOString()).lt('deposit_paid_at', ate.toISOString()).limit(1000),
        fetchTipsPanel(storeId).catch(() => null),
    ])
    // order_items não tem vínculo declarado com products: os tipos vêm numa consulta só, pelos produtos digitais da loja
    const { data: dig } = await supabase.from('products').select('id').eq('store_id', storeId).eq('type', 'digital').limit(1000)
    const digitais = new Set((dig || []).map((p: any) => p.id))
    for (const o of (ord.data || []) as any[]) {
        const itens = (o.order_items || []) as any[]
        const digital = itens.length > 0 && itens.every((i) => digitais.has(i.product_id))
        const balcao = !o.buyer_id || o.delivery_option === 'pickup'
        const primeiro = itens[0] ? `${itens[0].quantity > 1 ? `${itens[0].quantity}× ` : ''}${itens[0].product_name}` : 'Pedido'
        out.push({
            at: new Date(o.created_at),
            tipo: digital ? 'digital' : balcao ? 'balcao' : 'pedido',
            desc: balcao && !digital ? `Venda no balcão · ${itens.reduce((t, i) => t + (i.quantity || 1), 0)} ${itens.length === 1 && itens[0].quantity === 1 ? 'item' : 'itens'}` : itens.length > 1 ? `${primeiro} +${itens.length - 1}` : primeiro,
            quem: o.buyer_profile_slug ? `@${o.buyer_profile_slug}` : (o.buyer_name || 'cliente do balcão'),
            forma: formaDe(o.payment_method),
            valor: Number(o.total_amount || 0),
        })
    }
    for (const a of (apt.data || []) as any[]) {
        out.push({ at: new Date(a.deposit_paid_at), tipo: 'servico', desc: `Entrada · ${a.service_name || 'serviço'}`, quem: a.customer_slug ? `@${a.customer_slug}` : 'cliente da agenda', forma: 'Pix', valor: Number(a.deposit_amount || 0) })
    }
    for (const t of tips?.rows || []) {
        const at = new Date(t.createdAt)
        if (t.status !== 'confirmed' || at < de || at >= ate) continue
        out.push({ at, tipo: 'apoio', desc: t.productName ? `Apoio · ${t.productName}` : 'Apoio à loja', quem: t.tipperSlug ? `@${t.tipperSlug}` : (t.tipperName || 'fã'), forma: 'Pix', valor: Number(t.amountCents || 0) / 100 })
    }
    return out.sort((a, b) => b.at.getTime() - a.at.getTime())
}
