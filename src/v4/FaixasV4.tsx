'use client'
// Faixas da home v4 com dados reais, no desenho da v4 (cópias das faixas da v3):
// "Promoções das lojas" (combos e produtos em desconto) e "Conteúdos digitais" (cursos, músicas, e-books...).
import { TituloV4 } from './BlocoV4'
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { fetchHomePromotions, type PromotionShowcaseItem } from '@/modules/promotions'
import { loadDigitalShowcase, type ShowcaseItem } from '@/modules/digital'
import { Esqueleto, ImagemV4 } from './Esqueleto'
import { supabase } from '@/lib/supabase/client'
import { loadRentalPreview, type RentalCard } from '@/modules/rentals/load'
import { priceLabel, propertyLabel, specsLine } from '@/modules/rentals/domain'

const TEXTO = '#ffffff'
const LARGURA = 172
const ALTURA = 220
const GRADE_FUNDO = 'linear-gradient(to top, rgba(11,13,16,0.92) 0%, rgba(11,13,16,0.55) 38%, rgba(11,13,16,0) 62%)'

const fileira = (n: number) => Array.from({ length: n }, (_, i) => (
    <div key={i} className="snap-start flex-shrink-0" style={{ width: LARGURA, height: ALTURA }}><Esqueleto className="w-full h-full" /></div>
))

const Pilula = ({ children, cor }: { children: React.ReactNode; cor?: string }) => (
    <span className="self-start px-2 py-0.5 rounded-full text-[11px] font-black" style={{ background: cor ?? 'rgba(11,13,16,0.6)', color: TEXTO }}>{children}</span>
)

/** Promoções das lojas: combos e produtos com desconto. Sem nenhuma oferta, a faixa some. */
export function PromoStripV4() {
    const router = useRouter()
    const [itens, setItens] = useState<PromotionShowcaseItem[] | null>(null)
    useEffect(() => {
        let vivo = true
        fetchHomePromotions(12).then((r) => vivo && setItens(r)).catch(() => vivo && setItens([]))
        return () => { vivo = false }
    }, [])
    if (itens !== null && itens.length === 0) return null
    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="promo" sub="Combos com desconto montados pelas lojas">Promoções das lojas</TituloV4>
            <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto scrollbar-hide snap-x pt-3 pb-6 -mt-3 -mb-4">
                {itens === null ? fileira(3) : itens.map((p) => {
                    const desc = Math.round(p.discount_pct)
                    return (
                    <div key={p.id} className="snap-start flex-shrink-0" style={{ width: 300, height: 128 }}>
                        {/* combo: cartão LARGO e na horizontal (as lojas abaixo são cartões altos): foto à esquerda, preço e desconto à direita */}
                        <button onClick={() => router.push(`/${p.store_slug}/${p.slug}`)} className="relative w-full h-full flex text-left rounded-2xl overflow-hidden transition active:scale-[0.98]" style={{ background: 'linear-gradient(120deg,#dc2626,#f97316)', boxShadow: '0 10px 22px -14px rgba(220,38,38,0.7)' }}>
                            <span className="relative flex-shrink-0 m-2 rounded-xl overflow-hidden" style={{ width: 112 }}>
                                {p.image_url ? <ImagemV4 src={p.image_url} alt={p.name} className="absolute inset-0" /> : null}
                                <span className="absolute left-1.5 top-1.5 px-1.5 py-0.5 rounded-md text-[9.5px] font-black tracking-wide" style={{ background: '#ffffff', color: '#dc2626' }}>COMBO</span>
                            </span>
                            <span className="flex-1 min-w-0 flex flex-col justify-center gap-0.5 pl-1 pr-12 py-2.5">
                                <span className="text-[13.5px] font-black leading-tight line-clamp-2" style={{ color: '#ffffff' }}>{p.name}</span>
                                <span className="text-[10.5px] font-bold truncate" style={{ color: 'rgba(255,255,255,0.85)' }}>{p.store_name}</span>
                                <span className="flex items-baseline gap-1.5 mt-0.5">
                                    <span className="text-[18px] font-black" style={{ color: '#ffffff' }}>R$ {p.price.toFixed(2).replace('.', ',')}</span>
                                    <span className="text-[10.5px] line-through" style={{ color: 'rgba(255,255,255,0.7)' }}>R$ {p.compare_at_price.toFixed(2).replace('.', ',')}</span>
                                </span>
                            </span>
                            <span className="absolute right-2 top-2 w-11 h-11 rounded-full flex flex-col items-center justify-center" style={{ background: '#facc15', color: '#0b0d10', boxShadow: '0 3px 8px rgba(0,0,0,0.25)' }}>
                                <span className="text-[13px] font-black leading-none">-{desc}%</span>
                                <span className="text-[7px] font-black leading-none mt-0.5">OFF</span>
                            </span>
                        </button>
                    </div>
                    )
                })}
            </div>
        </section>
    )
}

/** Conteúdos digitais: cursos, músicas, e-books, programas. Sem nenhum produto digital, a faixa some. */
export function DigitalStripV4() {
    const router = useRouter()
    const [itens, setItens] = useState<ShowcaseItem[] | null>(null)
    useEffect(() => {
        let vivo = true
        loadDigitalShowcase(60).then((r) => vivo && setItens(r)).catch(() => vivo && setItens([]))
        return () => { vivo = false }
    }, [])
    if (itens !== null && itens.length === 0) return null
    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="digital" sub="Separados por tipo · cursos, músicas, e-books e programas" acao={{ label: 'Ver todos', onClick: () => router.push('/digitais') }}>Conteúdos digitais</TituloV4>
            <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto scrollbar-hide snap-x pt-3 pb-6 -mt-3 -mb-4">
                {itens === null ? fileira(3) : itens.map((d) => (
                    <div key={d.id} className="snap-start flex-shrink-0" style={{ width: LARGURA, height: ALTURA }}>
                        <button onClick={() => router.push(`/${d.storeSlug}/${d.slug}`)} className="relative w-full h-full text-left rounded-2xl overflow-hidden transition active:scale-[0.98]" style={{ background: 'linear-gradient(135deg,#0ea5e9,#2563eb)', color: TEXTO }}>
                            {d.imageUrl && <ImagemV4 src={d.imageUrl} alt={d.name} className="absolute inset-0" />}
                            <span className="absolute inset-0" style={{ background: GRADE_FUNDO }} />
                            <span className="absolute top-2 left-2"><Pilula cor="#0ea5e9">{d.kind}</Pilula></span>
                            <span className="absolute left-0 right-0 bottom-0 flex flex-col gap-1 px-3 pb-3 min-w-0">
                                <span className="text-[13.5px] font-black leading-tight line-clamp-2" style={{ color: TEXTO }}>{d.name}</span>
                                <span className="text-[11px] font-bold truncate" style={{ color: 'rgba(255,255,255,0.78)' }}>{d.storeName}</span>
                                <Pilula>{d.price > 0 ? `R$ ${d.price.toFixed(2).replace('.', ',')}` : 'Grátis'}</Pilula>
                            </span>
                        </button>
                    </div>
                ))}
            </div>
        </section>
    )
}

/** "Buscar imóvel" na home v4: a mesma faixa das "Promoções das lojas", com o tipo do imóvel (casa, apartamento, kitnet...),
 *  e, quando há mais fotos, até 3 miniaturas embaixo e o + se houver mais. */
export function RentalsStripV4() {
    const router = useRouter()
    const [itens, setItens] = useState<RentalCard[] | null>(null)
    useEffect(() => {
        let vivo = true
        loadRentalPreview(supabase, 10).then((r) => vivo && setItens(r)).catch(() => vivo && setItens([]))
        return () => { vivo = false }
    }, [])
    if (itens !== null && itens.length === 0) return null
    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="imovel" sub="Casa, apartamento, salas comerciais, kitnets, etc." acao={{ label: 'Ver todos', onClick: () => router.push('/imoveis') }}>Buscar imóvel</TituloV4>
            <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto scrollbar-hide snap-x pt-3 pb-6 -mt-3 -mb-4">
                {itens === null ? fileira(3) : itens.map((l) => (
                    <div key={l.id} className="snap-start flex-shrink-0 rounded-2xl overflow-hidden" style={{ width: 300, background: '#15803d' }}>
                        <button onClick={() => router.push(`/imoveis/${l.slug}`)} className="relative w-full flex text-left transition active:scale-[0.98]" style={{ height: 128 }}>
                            <span className="relative flex-shrink-0 m-2 rounded-xl overflow-hidden" style={{ width: 112 }}>
                                {l.photos[0] ? <ImagemV4 src={l.photos[0]} alt={l.title} className="absolute inset-0" /> : null}
                                <span className="absolute left-1.5 top-1.5 px-1.5 py-0.5 rounded-md text-[9.5px] font-black tracking-wide uppercase" style={{ background: '#ffffff', color: '#15803d' }}>{propertyLabel(l.propertyType)}</span>
                            </span>
                            <span className="flex-1 min-w-0 flex flex-col justify-center gap-0.5 pl-1 pr-12 py-2.5">
                                <span className="text-[13.5px] font-black leading-tight line-clamp-2" style={{ color: TEXTO }}>{l.title}</span>
                                <span className="text-[10.5px] font-bold truncate" style={{ color: 'rgba(255,255,255,0.85)' }}>{l.neighborhood}</span>
                                <span className="text-[16px] font-black mt-0.5" style={{ color: TEXTO }}>{priceLabel(l)}</span>
                                {specsLine(l) && <span className="text-[10.5px] truncate" style={{ color: 'rgba(255,255,255,0.8)' }}>{specsLine(l)}</span>}
                            </span>
                            <span className="absolute right-2 top-2 w-11 h-11 rounded-full flex flex-col items-center justify-center" style={{ background: '#facc15', color: '#0b0d10', boxShadow: '0 2px 8px rgba(0,0,0,0.25)' }}>
                                <span className="text-[13px] font-black leading-none">{l.bedrooms ?? '—'}</span>
                                <span className="text-[7px] font-black leading-none mt-0.5">QUARTOS</span>
                            </span>
                        </button>
                        {/* mais fotos do local: até 3 miniaturas e o + quando há mais */}
                        {l.photos.length > 1 && (
                            <div className="flex items-center gap-1.5 px-2 pb-2">
                                {l.photos.slice(0, 3).map((f, i) => (
                                    <button key={i} onClick={() => router.push(`/imoveis/${l.slug}`)} aria-label="Ver fotos do imóvel" className="w-10 h-10 rounded-md overflow-hidden flex-shrink-0 relative">
                                        <ImagemV4 src={f} alt="" className="absolute inset-0" />
                                    </button>
                                ))}
                                {l.photos.length > 3 && (
                                    <button onClick={() => router.push(`/imoveis/${l.slug}`)} aria-label={`Mais ${l.photos.length - 3} fotos`} className="w-10 h-10 rounded-md flex items-center justify-center flex-shrink-0 text-[18px] font-black" style={{ background: 'rgba(255,255,255,0.2)', color: '#ffffff' }}>+</button>
                                )}
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </section>
    )
}
