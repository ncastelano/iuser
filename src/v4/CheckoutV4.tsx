'use client'
// Finalizar a compra de UMA loja, na v4 (folha de baixo). Mesma regra da v3 (CarrinhoScreen):
// 1) recebimento: retirar na loja ou receber em casa (endereço salvo, frete da loja);
// 2) pagamento: Pix, cartão ou dinheiro (com troco), código de desconto e o envio do pedido.
// Pedido V2 (entrega iUser com estimativa oficial) usa a revisão compartilhada (V2CheckoutReview).
// Preços, frete, desconto e total são calculados pelo banco; aqui só mostramos e enviamos o que o cliente escolheu.
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Store as StoreIcon, Truck, QrCode, CreditCard, Banknote, MapPin, Check, Tag } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useCartStore, cartItemLineTotal, type CartItem } from '@/store/useCartStore'
import { createStoreOrder, CreateStoreOrderError } from '@/lib/createStoreOrder'
import { useCheckoutFlow } from '@/lib/useCheckoutFlow'
import { loadMyLocation, saveMyLocation, type MyLocation } from '@/lib/myLocation'
import { validateCampaignCode, calculateCampaignDiscountAmount, CREDIT_CODE_KEY, type CampaignDiscount } from '@/lib/campaignRedemption'
import { isEstimateRejection } from '@/modules/delivery-estimate'
import { isDigitalCart } from '@/modules/digital'
import { V2CheckoutReview } from '@/components/DeliveryEstimate/V2CheckoutReview'
import LocationPicker from '@/components/LocationPicker'
import { toast } from '@/lib/toast'
import { useRouter } from '@/v4/useRouterV4'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// campos da loja que o checkout usa (todos públicos: ver src/lib/publicColumns.ts)
interface StoreRow {
    id: string
    accepts_delivery: boolean
    accepts_pickup: boolean
    accepts_pix: boolean
    accepts_card: boolean
    accepts_cash: boolean
    delivery_type: string | null
    delivery_fee: number | null
    delivery_fee_per_km: number | null
    delivery_base_distance: number | null
    delivery_base_fee: number | null
    store_lat: number | null
    store_lng: number | null
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371
    const dLat = ((lat2 - lat1) * Math.PI) / 180
    const dLng = ((lng2 - lng1) * Math.PI) / 180
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// frete que a loja cobra (V1). O servidor recalcula e grava o valor final ao enviar.
function freteDaLoja(s: StoreRow, destino: { lat: number; lng: number } | null): { valor: number; pronto: boolean } {
    if (s.delivery_type === 'fixed') return { valor: Number(s.delivery_fee) || 0, pronto: true }
    if (s.delivery_type === 'distance') {
        if (s.store_lat == null || s.store_lng == null || !destino) return { valor: 0, pronto: false }
        const perKm = Number(s.delivery_fee_per_km) || 0
        const dist = haversineKm(s.store_lat, s.store_lng, destino.lat, destino.lng)
        if (s.delivery_base_distance != null && s.delivery_base_fee != null) {
            const base = Number(s.delivery_base_distance) || 0
            const baseFee = Number(s.delivery_base_fee) || 0
            return { valor: dist <= base ? baseFee : baseFee + (dist - base) * perKm, pronto: true }
        }
        return { valor: dist * perKm, pronto: true }
    }
    return { valor: 0, pronto: true }
}

export default function CheckoutV4({ slug, itens, nomeLoja, onClose, onDone }: { slug: string; itens: CartItem[]; nomeLoja: string; onClose: () => void; onDone: () => void }) {
    const router = useRouter()
    const tema = useTheme((s) => s.current)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7', fundo: '#ffffff' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c', fundo: '#0b0d10' }
    const { userId } = useProfile()
    const clearStoreCart = useCartStore((s) => s.clearStoreCart)

    const [store, setStore] = useState<StoreRow | null>(null)
    const [carregando, setCarregando] = useState(true)
    const [etapa, setEtapa] = useState<'recebimento' | 'pagamento'>('recebimento')
    const [loc, setLoc] = useState<MyLocation | null>(null)
    const [escolhendoLocal, setEscolhendoLocal] = useState(false)
    const [enviando, setEnviando] = useState(false)

    const digital = isDigitalCart(itens)
    const [entrega, setEntrega] = useState<'entrega' | 'retirada'>('retirada')
    const [pagamento, setPagamento] = useState<'pix' | 'cartao' | 'dinheiro'>('pix')
    const [troco, setTroco] = useState('')
    const [aproximacao, setAproximacao] = useState<boolean | null>(null)
    const [codigo, setCodigo] = useState('')
    const [desconto, setDesconto] = useState<CampaignDiscount | null>(null)
    const [aplicando, setAplicando] = useState(false)
    // erro mostrado DENTRO da folha (um aviso de canto ficaria atrás dela)
    const [erro, setErro] = useState<string | null>(null)

    // carrega a loja (configuração de entrega e pagamento) e o endereço salvo da pessoa
    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data } = await supabase
                .from('stores')
                .select('id, accepts_delivery, accepts_pickup, accepts_pix, accepts_card, accepts_cash, delivery_type, delivery_fee, delivery_fee_per_km, delivery_base_distance, delivery_base_fee, store_lat, store_lng')
                .eq('storeSlug', slug)
                .single()
            if (!vivo) return
            const s = (data as StoreRow | null) ?? null
            setStore(s)
            setCarregando(false)
            if (s) {
                if (digital) {
                    setEntrega('retirada')
                } else {
                    setEntrega(s.accepts_delivery ? 'entrega' : 'retirada')
                }
                setPagamento(s.accepts_pix ? 'pix' : s.accepts_card ? 'cartao' : 'dinheiro')
                if (digital) setEtapa('pagamento')
            }
        })()
        return () => { vivo = false }
    }, [slug, digital])

    useEffect(() => {
        let vivo = true
        void loadMyLocation(supabase, userId).then((l) => { if (vivo) setLoc(l) })
        return () => { vivo = false }
    }, [userId])

    const itensTotal = useMemo(() => itens.reduce((t, it) => t + cartItemLineTotal(it), 0), [itens])
    const ehEntrega = entrega === 'entrega' && !digital
    const destino = loc ? { lat: loc.lat, lng: loc.lng } : null
    const frete = useMemo(() => (store && ehEntrega ? freteDaLoja(store, destino) : { valor: 0, pronto: true }), [store, ehEntrega, loc])   // eslint-disable-line react-hooks/exhaustive-deps
    const descontoValor = desconto ? calculateCampaignDiscountAmount(desconto, itens.map((it) => ({ productId: it.product.id, lineTotal: cartItemLineTotal(it) }))) : 0
    const total = Math.max(0, itensTotal - descontoValor + (frete.pronto ? frete.valor : 0))

    // pedido V2: a estimativa oficial vem da revisão compartilhada (só entrega iUser)
    const fluxo = useCheckoutFlow(store?.id ?? null, userId)
    const v2 = fluxo === 'v2' && ehEntrega

    const aplicarCodigo = async () => {
        if (!codigo.trim() || !store) return
        setAplicando(true)
        try {
            const d = await validateCampaignCode(codigo.trim(), store.id)
            setDesconto(d)
            toast.success(d.discountType === 'iuser_credit' ? 'Cartão do iUser aplicado' : 'Código aplicado!')
        } catch (err: any) {
            setDesconto(null)
            setErro(err?.message || 'Código inválido')
        } finally {
            setAplicando(false)
        }
    }

    const enviar = async (estimateId?: string | null): Promise<{ estimateRejected?: boolean } | void> => {
        if (!store) return
        if (ehEntrega && (!loc || !loc.address.trim())) { toast.error('Escolha o endereço de entrega.'); return }
        setEnviando(true)
        setErro(null)
        try {
            const created = await createStoreOrder({
                storeId: store.id,
                items: itens,
                deliveryOption: digital ? 'retirada' : entrega,
                paymentMethod: digital ? 'pix' : pagamento,
                estimateId: estimateId ?? null,
                address: ehEntrega ? loc!.address : 'Retirada no local',
                lat: ehEntrega ? loc!.lat : null,
                lng: ehEntrega ? loc!.lng : null,
                cashChangeFor: !digital && pagamento === 'dinheiro' && troco.trim() ? Number(troco.replace(',', '.')) : null,
                cardIsContactless: !digital && pagamento === 'cartao' ? aproximacao : null,
                discountCode: desconto ? codigo.trim() : null,
            })
            if (desconto?.discountType === 'iuser_credit') { try { localStorage.removeItem(CREDIT_CODE_KEY) } catch { /* sem storage */ } }
            clearStoreCart(slug)
            toast.success(created.awaitingDriver ? 'Pedido feito! Procurando um entregador — a loja recebe quando um aceitar.' : estimateId ? 'Pedido enviado! Aguarde a loja aceitar.' : 'Pedido realizado com sucesso!')
            onDone()
            router.push('/homepage/itens?aba=historico')
        } catch (err: any) {
            setErro(err?.message || 'Erro ao criar pedido')
            if (err instanceof CreateStoreOrderError && isEstimateRejection(err.hint)) return { estimateRejected: true }
        } finally {
            setEnviando(false)
        }
    }

    if (typeof document === 'undefined') return null

    const pagamentos = [
        { id: 'pix' as const, label: 'Pix', icon: QrCode, ok: !!store?.accepts_pix },
        { id: 'cartao' as const, label: 'Cartão', icon: CreditCard, ok: !!store?.accepts_card },
        { id: 'dinheiro' as const, label: 'Dinheiro', icon: Banknote, ok: !!store?.accepts_cash },
    ].filter((p) => p.ok)

    return createPortal(
        <div className="fixed inset-0 z-[80] flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={onClose}>
            <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-[520px] rounded-t-3xl flex flex-col" style={{ background: cor.fundo, color: cor.texto, maxHeight: '92vh' }}>
                <div className="flex items-center gap-3 px-5 pt-4 pb-3" style={{ borderBottom: `1px solid ${cor.borda}` }}>
                    <span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: LARANJA }}><StoreIcon size={18} /></span>
                    <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-black truncate">{nomeLoja}</p>
                        <p className="text-[11.5px] font-semibold" style={{ color: cor.sub }}>
                            {etapa === 'recebimento' ? 'Etapa 1 de 2 · Recebimento' : 'Etapa 2 de 2 · Pagamento'}
                        </p>
                    </div>
                    <button onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.cinza }}><X size={16} /></button>
                </div>

                <div className="overflow-y-auto px-5 py-4 flex flex-col gap-4">
                    {carregando && <p className="text-[13px] py-6 text-center" style={{ color: cor.sub }}>Carregando a loja…</p>}

                    {!carregando && !store && <p className="text-[13px] py-6 text-center" style={{ color: cor.sub }}>Não foi possível abrir a loja agora.</p>}

                    {store && etapa === 'recebimento' && (
                        <>
                            {digital ? (
                                <p className="text-[13px] font-semibold rounded-2xl p-3" style={{ background: cor.cinza, color: cor.sub }}>Produto digital: não tem entrega. O acesso abre quando a loja confirmar o Pix.</p>
                            ) : (
                                <div className="grid grid-cols-2 gap-2.5">
                                    {store.accepts_pickup || !store.accepts_delivery ? (
                                        <Opcao ativa={entrega === 'retirada'} onClick={() => setEntrega('retirada')} icone={<StoreIcon size={18} />} titulo="Retirar na loja" sub="Busque no balcão" cor={cor} />
                                    ) : null}
                                    {store.accepts_delivery && (
                                        <Opcao ativa={entrega === 'entrega'} onClick={() => setEntrega('entrega')} icone={<Truck size={18} />} titulo="Receber em casa" sub={frete.pronto ? (frete.valor > 0 ? `+ ${brl(frete.valor)} de frete` : 'Entrega sem taxa') : 'Frete ao escolher o endereço'} cor={cor} />
                                    )}
                                </div>
                            )}

                            {ehEntrega && (
                                <div className="rounded-2xl p-3.5 flex items-center gap-3" style={{ background: cor.cinza }}>
                                    <MapPin size={18} style={{ color: LARANJA }} className="flex-shrink-0" />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Endereço de entrega</p>
                                        <p className="text-[13.5px] font-bold truncate">{loc ? loc.address : 'Nenhum endereço escolhido'}</p>
                                    </div>
                                    <button onClick={() => setEscolhendoLocal(true)} className="h-9 px-3 rounded-full text-[12px] font-black flex-shrink-0" style={{ background: cor.borda }}>{loc ? 'Alterar' : 'Escolher'}</button>
                                </div>
                            )}

                            <button
                                onClick={() => {
                                    if (ehEntrega && !loc) { toast.error('Escolha o endereço de entrega.'); return }
                                    setEtapa('pagamento')
                                }}
                                className="h-12 rounded-full text-[14px] font-black text-white flex items-center justify-center"
                                style={{ background: GRADIENT }}
                            >
                                Continuar
                            </button>
                        </>
                    )}

                    {store && etapa === 'pagamento' && (
                        <>
                            {v2 ? (
                                <V2CheckoutReview
                                    storeId={store.id}
                                    itemsTotal={itensTotal}
                                    address={loc?.address || ''}
                                    lat={loc?.lat ?? null}
                                    lng={loc?.lng ?? null}
                                    submitting={enviando}
                                    onBack={() => setEtapa('recebimento')}
                                    onSubmit={(estimateId) => enviar(estimateId)}
                                />
                            ) : (
                                <>
                                    {!digital && (
                                        <div className="flex flex-col gap-2">
                                            <p className="text-[12px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Como você paga</p>
                                            <div className="grid grid-cols-3 gap-2">
                                                {pagamentos.map((p) => {
                                                    const Icone = p.icon
                                                    const ativo = pagamento === p.id
                                                    return (
                                                        <button key={p.id} onClick={() => setPagamento(p.id)} className="h-16 rounded-2xl flex flex-col items-center justify-center gap-1 text-[12.5px] font-black"
                                                            style={{ background: ativo ? GRADIENT : cor.cinza, color: ativo ? '#ffffff' : cor.texto, border: `1.5px solid ${ativo ? 'transparent' : cor.borda}` }}>
                                                            <Icone size={18} />{p.label}
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                            {pagamento === 'pix' && <p className="text-[12px]" style={{ color: cor.sub }}>Depois de enviar, pague direto à loja pelo QR Pix que aparece no seu pedido.</p>}
                                            {pagamento === 'dinheiro' && (
                                                <input value={troco} onChange={(e) => setTroco(e.target.value)} inputMode="decimal" placeholder="Precisa de troco para quanto? (opcional)" className="h-11 rounded-2xl px-3.5 text-[13.5px] outline-none" style={{ background: cor.cinza, color: cor.texto, border: `1px solid ${cor.borda}` }} />
                                            )}
                                            {pagamento === 'cartao' && (
                                                <div className="grid grid-cols-2 gap-2">
                                                    <button onClick={() => setAproximacao(true)} className="h-10 rounded-full text-[12.5px] font-black" style={{ background: aproximacao === true ? LARANJA : cor.cinza, color: aproximacao === true ? '#fff' : cor.texto }}>Por aproximação</button>
                                                    <button onClick={() => setAproximacao(false)} className="h-10 rounded-full text-[12.5px] font-black" style={{ background: aproximacao === false ? LARANJA : cor.cinza, color: aproximacao === false ? '#fff' : cor.texto }}>Na maquininha</button>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div className="flex flex-col gap-2">
                                        <p className="text-[12px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Código de desconto</p>
                                        <div className="flex gap-2">
                                            <div className="flex-1 flex items-center gap-2 h-11 rounded-2xl px-3" style={{ background: cor.cinza, border: `1px solid ${cor.borda}` }}>
                                                <Tag size={15} style={{ color: cor.sub }} />
                                                <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="Cartão do iUser ou código VIP" className="flex-1 bg-transparent outline-none text-[13.5px] font-semibold" style={{ color: cor.texto }} />
                                            </div>
                                            <button onClick={aplicarCodigo} disabled={aplicando || !codigo.trim()} className="h-11 px-4 rounded-2xl text-[12.5px] font-black disabled:opacity-50" style={{ background: cor.borda }}>{aplicando ? '…' : 'Aplicar'}</button>
                                        </div>
                                        {desconto && <p className="text-[12px] font-bold flex items-center gap-1" style={{ color: '#22c55e' }}><Check size={13} /> Desconto de {brl(descontoValor)} aplicado</p>}
                                    </div>

                                    <div className="rounded-2xl p-3.5 flex flex-col gap-1.5" style={{ background: cor.cinza }}>
                                        <Linha rotulo="Produtos" valor={brl(itensTotal)} cor={cor} />
                                        {descontoValor > 0 && <Linha rotulo="Desconto" valor={`- ${brl(descontoValor)}`} cor={cor} />}
                                        {ehEntrega && <Linha rotulo="Entrega" valor={frete.pronto ? brl(frete.valor) : 'calculada ao enviar'} cor={cor} />}
                                        <div className="flex items-center justify-between pt-2 mt-1" style={{ borderTop: `1px solid ${cor.borda}` }}>
                                            <span className="text-[13px] font-black">Total</span>
                                            <span className="text-[20px] font-black">{brl(total)}</span>
                                        </div>
                                    </div>

                                    {erro && (
                                        <p role="alert" className="rounded-2xl p-3 text-[12.5px] font-bold" style={{ background: 'rgba(220,38,38,0.12)', color: '#dc2626', border: '1px solid rgba(220,38,38,0.35)' }}>
                                            {erro}
                                        </p>
                                    )}
                                    <button onClick={() => enviar(null)} disabled={enviando} className="h-12 rounded-full text-[14px] font-black text-white disabled:opacity-60" style={{ background: GRADIENT }}>
                                        {enviando ? 'Enviando…' : `Enviar pedido · ${brl(total)}`}
                                    </button>
                                    {!digital && (
                                        <button onClick={() => setEtapa('recebimento')} className="text-[12.5px] font-bold text-center" style={{ color: cor.sub }}>Voltar</button>
                                    )}
                                </>
                            )}
                        </>
                    )}
                </div>

                {escolhendoLocal && (
                    <LocationPicker
                        initialLocation={loc ? { lat: loc.lat, lng: loc.lng, address: loc.address, addressNumber: loc.addressNumber, addressComplement: loc.addressComplement } : null}
                        onSave={async (l) => {
                            const novo: MyLocation = { lat: l.lat, lng: l.lng, address: l.address, addressNumber: l.addressNumber, addressComplement: l.addressComplement }
                            setLoc(novo)
                            setEscolhendoLocal(false)
                            const erro = await saveMyLocation(supabase, userId, novo)
                            if (erro) toast.error('Endereço usado neste pedido, mas não foi salvo no seu perfil.')
                        }}
                        onClose={() => setEscolhendoLocal(false)}
                        allowDriverSync={false}
                    />
                )}
            </div>
        </div>,
        document.body,
    )
}

function Opcao({ ativa, onClick, icone, titulo, sub, cor }: { ativa: boolean; onClick: () => void; icone: React.ReactNode; titulo: string; sub: string; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    return (
        <button onClick={onClick} className="rounded-2xl p-3.5 text-left flex flex-col gap-1.5 transition active:scale-[0.98]" style={{ background: ativa ? 'rgba(249,115,22,0.12)' : cor.cinza, border: `1.5px solid ${ativa ? LARANJA : cor.borda}` }}>
            <span className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: ativa ? LARANJA : cor.borda, color: ativa ? '#fff' : cor.texto }}>{icone}</span>
            <span className="text-[13.5px] font-black leading-tight" style={{ color: cor.texto }}>{titulo}</span>
            <span className="text-[11.5px] font-semibold leading-snug" style={{ color: cor.sub }}>{sub}</span>
        </button>
    )
}

function Linha({ rotulo, valor, cor }: { rotulo: string; valor: string; cor: { sub: string; texto: string } }) {
    return (
        <div className="flex items-center justify-between text-[13px]">
            <span style={{ color: cor.sub }}>{rotulo}</span>
            <span className="font-bold" style={{ color: cor.texto }}>{valor}</span>
        </div>
    )
}
