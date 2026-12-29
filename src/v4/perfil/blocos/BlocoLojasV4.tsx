'use client'
import LogoLojaV4 from '@/v4/LogoLojaV4'
// Bloco LOJAS: a apresentação de cada loja, de ponta a ponta do bloco, sem fundos nem chips.
// Ordem: (capa, se a loja tem) → identidade → 3 informações em linhas coloridas (entrega, tempo, a partir de)
// → promoções, produtos e serviços (até 3 de cada; com mais, um botão para visitar a loja) → avaliação recente → ação.
import { ShoppingBag, MessageCircle, LayoutDashboard, Star, Wrench, Package, ArrowRight, Flame, Truck, Clock, Tag } from 'lucide-react'
import { useRouter } from '@/v4/useRouterV4'
import { BlocoPerfilV4, LARANJA, ChaveMostrar, ControleBlocoProvider } from '../BlocoPerfilV4'
import { useCoresV4 } from '@/v4/paletaV4'
import type { LojaPerfil, ItemLoja, PromocaoLoja } from '../useDadosPerfil'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const reais = (v: number | null) => (v == null ? null : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v))
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const LIMITE = 3
const COR_ENTREGA = '#2563eb'
const COR_GRATIS = '#16a34a'
const COR_TEMPO = '#d97706'
const COR_PRECO = LARANJA

// movimento da apresentação
const ANIMA = `
@keyframes iuLojaSubir { from { opacity: 0; transform: translateY(18px) } to { opacity: 1; transform: none } }
@keyframes iuLojaPop { 0% { opacity: 0; transform: scale(.5) } 70% { transform: scale(1.06) } 100% { opacity: 1; transform: scale(1) } }
@keyframes iuLojaZoom { from { transform: scale(1.12) } to { transform: scale(1) } }
@keyframes iuLojaBrilho { 0% { transform: translateX(-120%) skewX(-18deg) } 100% { transform: translateX(260%) skewX(-18deg) } }
@keyframes iuLojaEstrela { from { transform: scale(0) rotate(-90deg) } to { transform: scale(1) rotate(0) } }
@media (prefers-reduced-motion: reduce) { .iu-loja-anima, .iu-loja-anima * { animation: none !important; transition: none !important } }
`

export function BlocoLojasV4({ lojas, dono, blocos, alternarBloco }: { lojas: LojaPerfil[]; dono: boolean; blocos: Record<string, any>; alternarBloco: (chave: string, mostrar: boolean) => Promise<void> }) {
    const router = useRouter()
    const { colors } = useCoresV4()
    // o visitante vê só as lojas ativas e que o dono não escondeu ("loja:<id>" = false); o dono vê todas, com a marca
    const visiveis = dono ? lojas : lojas.filter((l) => l.ativa && blocos[`loja:${l.id}`] !== false)
    const temConteudo = visiveis.length > 0
    return (
        <BlocoPerfilV4
            titulo="Lojas"
            sub={temConteudo ? plural(visiveis.length, 'loja', 'lojas') : undefined}
            ativo={temConteudo}
            temConteudo={temConteudo}
            dono={dono}
            semChave
            convite="Tem um negócio? Crie uma loja para vender produtos, atender serviços ou receber pedidos."
            acao={{ label: 'Criar minha loja', href: '/homepage/criar-loja' }}
        >
            <div className="iu-loja-anima flex flex-col gap-4">
                <style>{ANIMA}</style>
                {visiveis.map((l, i) => (
                    <VitrineLoja key={l.id} loja={l} dono={dono} atraso={i * 120} onAbrir={() => router.push(`/${l.storeSlug}`)}
                        oculta={blocos[`loja:${l.id}`] === false}
                        onAlternar={() => { void alternarBloco(`loja:${l.id}`, blocos[`loja:${l.id}`] === false) }} />
                ))}
            </div>
            {dono && (
                <div className="flex justify-center mt-5">
                    <button onClick={() => router.push('/homepage/criar-loja')} className="h-10 px-5 rounded-full text-[12.5px] font-black transition hover:-translate-y-0.5 active:scale-[0.98]"
                        style={{ border: `1px solid ${colors.border}`, color: colors.textPrimary, background: 'transparent' }}>
                        + Criar outra loja
                    </button>
                </div>
            )}
        </BlocoPerfilV4>
    )
}

/** A apresentação de UMA loja. */
function VitrineLoja({ loja, dono, atraso, onAbrir, oculta, onAlternar }: { loja: LojaPerfil; dono: boolean; atraso: number; onAbrir: () => void; oculta: boolean; onAlternar: () => void }) {
    const router = useRouter()
    const { colors } = useCoresV4()
    const nota = Math.round(loja.avaliacao?.rating ?? loja.nota)
    const e = loja.entrega
    const temCapa = !!loja.capa

    return (
        // cada loja é o seu próprio cartão dentro do bloco
        <article className="rounded-3xl overflow-hidden pb-5" style={{ background: colors.background, border: `1px solid ${colors.border}`, animation: `iuLojaSubir .6s cubic-bezier(.2,.7,.2,1) ${atraso}ms both` }}>

            {/* o interruptor de visibilidade desta loja, como o de um bloco: só o dono vê */}
            {dono && (
                <div className="px-4 pt-4 flex items-center justify-between gap-3">
                    <span className="text-[12px] font-bold" style={{ color: loja.ativa ? colors.textSecondary : '#dc2626' }}>{loja.ativa ? 'Loja no ar' : 'Loja pausada'}</span>
                    <ControleBlocoProvider value={{ chave: `loja:${loja.id}`, oculto: oculta, alternar: onAlternar }} dono={dono}>
                        <ChaveMostrar />
                    </ControleBlocoProvider>
                </div>
            )}

            {/* capa: só quando a loja tem uma. Sem capa, não há faixa nenhuma no topo */}
            {temCapa && (
                <div className="relative h-[180px] overflow-hidden">
                    <img src={loja.capa!} alt="" className="absolute inset-0 w-full h-full object-cover" style={{ animation: 'iuLojaZoom 2.2s ease-out both' }} />
                    <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.6), rgba(0,0,0,0) 60%)' }} />
                    <span aria-hidden className="absolute top-0 bottom-0 w-1/3" style={{ left: 0, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.3), transparent)', animation: `iuLojaBrilho 1.6s ease-in-out ${atraso + 400}ms both` }} />
                    {!loja.ativa && <span className="absolute left-4 top-4 text-[11px] font-black px-3 py-1 rounded-full bg-black/65 text-white">Pausada</span>}
                </div>
            )}

            <div className="px-4 pt-4 flex flex-col gap-5">
                {/* identidade: logo, nome e categoria, cada um uma vez; com capa, a logo sobe sobre ela */}
                <div className={`flex items-end gap-3 ${temCapa ? '-mt-14 relative' : ''}`}>
                    <div className="w-[68px] h-[68px] rounded-2xl overflow-hidden flex-shrink-0 flex items-center justify-center text-2xl font-black text-white"
                        style={{ background: LARANJA, border: `3px solid ${temCapa ? '#fff' : 'transparent'}`, animation: `iuLojaPop .6s cubic-bezier(.2,.8,.2,1) ${atraso + 150}ms both` }}>
                        <LogoLojaV4 src={loja.logo} nome={loja.name} className="w-full h-full" />
                    </div>
                    <div className="min-w-0 pb-1">
                        <p className="text-[20px] font-black leading-tight break-words" style={{ color: colors.textPrimary }}>{loja.name}</p>
                        {loja.category && <p className="text-[12.5px] font-semibold break-words" style={{ color: colors.textSecondary }}>{loja.category}</p>}
                        {!temCapa && !loja.ativa && <p className="text-[11px] font-black mt-0.5" style={{ color: colors.textSecondary }}>Pausada</p>}
                        {dono && oculta && <p className="text-[11px] font-black mt-0.5" style={{ color: '#dc2626' }}>Oculta para visitantes</p>}
                    </div>
                </div>

                {/* as três informações, uma em cima da outra, cada uma na sua cor, sem caixa */}
                {(e.faz || e.tempoMin != null || loja.precoDe != null) && (
                    <div className="flex flex-col gap-1.5">
                        {e.faz && (e.gratis
                            ? <Linha cor={COR_GRATIS} icone={<Truck size={15} />}>Entrega grátis</Linha>
                            : e.taxa != null && <Linha cor={COR_ENTREGA} icone={<Truck size={15} />}>Entrega {reais(e.taxa)}</Linha>)}
                        {e.tempoMin != null && (
                            <Linha cor={COR_TEMPO} icone={<Clock size={15} />}>
                                {e.tempoMax != null && e.tempoMax !== e.tempoMin ? `${e.tempoMin}–${e.tempoMax} min` : `${e.tempoMin} min`}
                            </Linha>
                        )}
                        {loja.precoDe != null && <Linha cor={COR_PRECO} icone={<Tag size={15} />}>a partir de {reais(loja.precoDe)}</Linha>}
                    </div>
                )}

                {/* promoções no mesmo cartão alto da vitrine da home: até 3, e um botão para ver as demais na loja */}
                {loja.promocoes.length > 0 && (
                    <Secao titulo="Promoções" total={loja.promocoes.length} onVerMais={onAbrir} rotuloMais="promoções">
                        <div className="-mx-4 px-4 flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2" style={{ scrollbarWidth: 'none' }}>
                            {loja.promocoes.slice(0, LIMITE).map((p, j) => <PromoCardV4 key={p.id} promo={p} storeSlug={loja.storeSlug} atraso={atraso + 300 + j * 80} />)}
                        </div>
                    </Secao>
                )}

                {/* produtos: até 3 */}
                {loja.produtos.length > 0 && (
                    <Secao titulo="Produtos" total={loja.produtos.length} onVerMais={onAbrir} rotuloMais="produtos">
                        <div className="grid grid-cols-3 gap-3">
                            {loja.produtos.slice(0, LIMITE).map((item, j) => <ItemLojaV4 key={item.id} item={item} atraso={atraso + 400 + j * 70} onClick={onAbrir} />)}
                        </div>
                    </Secao>
                )}

                {/* serviços: até 3 */}
                {loja.servicos.length > 0 && (
                    <Secao titulo="Serviços" total={loja.servicos.length} onVerMais={onAbrir} rotuloMais="serviços">
                        <div className="grid grid-cols-3 gap-3">
                            {loja.servicos.slice(0, LIMITE).map((item, j) => <ItemLojaV4 key={item.id} item={item} atraso={atraso + 500 + j * 70} onClick={onAbrir} />)}
                        </div>
                    </Secao>
                )}

                {/* avaliação recente: compacta, sem caixa */}
                {loja.avaliacao && (
                    <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                            {[1, 2, 3, 4, 5].map((n) => (
                                <Star key={n} size={12} fill={n <= nota ? '#facc15' : 'transparent'} color={n <= nota ? '#facc15' : colors.border}
                                    style={{ animation: `iuLojaEstrela .45s cubic-bezier(.2,.8,.2,1) ${atraso + 500 + n * 70}ms both` }} />
                            ))}
                            <span className="text-[12px] font-black" style={{ color: colors.textPrimary }}>{loja.nota.toFixed(1)}</span>
                            <span className="text-[11.5px] font-semibold" style={{ color: colors.textSecondary }}>· {plural(loja.avaliacoes, 'avaliação', 'avaliações')}</span>
                        </div>
                        <p className="text-[13px] leading-relaxed break-words" style={{ color: colors.textSecondary }}>
                            {loja.avaliacao.comment ? `“${loja.avaliacao.comment}”` : 'Cliente avaliou sem escrever comentário.'}
                        </p>
                    </div>
                )}

                {/* ações: o dono gerencia; o visitante entra na loja */}
                {dono ? (
                    <div className="flex flex-wrap gap-2">
                        <button onClick={() => router.push(`/homepage/painel-loja/${loja.storeSlug}`)} className="h-11 px-5 rounded-full text-[13px] font-black text-white inline-flex items-center gap-2 transition hover:-translate-y-0.5 active:scale-[0.98]" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                            <LayoutDashboard size={15} /> Painel
                        </button>
                        {loja.pedidos > 0 && <BotaoSelo icone={<ShoppingBag size={15} />} rotulo="Pedidos" n={loja.pedidos} cor={COR_GRATIS} onClick={() => router.push(`/homepage/painel-loja/${loja.storeSlug}/pedidos`)} />}
                        {loja.conversas > 0 && <BotaoSelo icone={<MessageCircle size={15} />} rotulo="Conversas" n={loja.conversas} cor={COR_ENTREGA} onClick={() => router.push(`/homepage/conversas?sala=${loja.storeSlug}`)} />}
                    </div>
                ) : (
                    <button onClick={onAbrir} className="group h-12 w-full rounded-full text-[14px] font-black text-white inline-flex items-center justify-center gap-2 transition hover:-translate-y-0.5 active:scale-[0.99]" style={{ background: DEGRADE_LARANJA_VERMELHO, boxShadow: `0 12px 24px -12px ${LARANJA}` }}>
                        Ver loja <ArrowRight size={16} className="transition group-hover:translate-x-1" />
                    </button>
                )}
            </div>
        </article>
    )
}

/** Uma informação em linha, na sua cor, sem caixa nem fundo */
function Linha({ cor, icone, children }: { cor: string; icone: React.ReactNode; children: React.ReactNode }) {
    return (
        <p className="inline-flex items-center gap-2 text-[14px] font-black" style={{ color: cor }}>
            {icone}{children}
        </p>
    )
}

/** Título de uma seção com a contagem e, quando há mais do que aparece, o botão para visitar a loja */
function Secao({ titulo, total, onVerMais, rotuloMais, children }: { titulo: string; total: number; onVerMais: () => void; rotuloMais: string; children: React.ReactNode }) {
    const { colors } = useCoresV4()
    const mais = total > LIMITE
    return (
        <section className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between">
                <p className="text-[14px] font-black" style={{ color: colors.textPrimary }}>{titulo}</p>
                <span className="text-[11.5px] font-bold" style={{ color: colors.textSecondary }}>{total}</span>
            </div>
            {children}
            {mais && (
                <button onClick={onVerMais} className="self-start h-9 px-4 rounded-full inline-flex items-center gap-1.5 text-[12.5px] font-black text-white transition active:scale-[0.98]" style={{ background: LARANJA }}>
                    Visitar loja para ver mais {rotuloMais} <ArrowRight size={14} />
                </button>
            )}
        </section>
    )
}

/**
 * Cartão de promoção no MESMO desenho da vitrine da home: foto de fundo, selo de desconto, nome e preço de/por.
 * Combo sem foto usa a do primeiro item; sem foto nenhuma, a inicial.
 */
function PromoCardV4({ promo, storeSlug, atraso }: { promo: PromocaoLoja; storeSlug: string; atraso: number }) {
    const router = useRouter()
    const foto = promo.image || promo.items[0]?.image || null
    return (
        <button onClick={() => router.push(`/${storeSlug}/${promo.slug}`)} className="relative flex-shrink-0 snap-start w-[156px] h-[250px] rounded-3xl overflow-hidden text-left transition hover:-translate-y-1 active:scale-[0.98]"
            style={{ background: `linear-gradient(135deg, ${LARANJA}, #dc2626)`, boxShadow: '0 8px 22px rgba(220,38,38,0.22)', animation: `iuLojaSubir .5s ease ${atraso}ms both` }}>
            {foto
                ? <img src={foto} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                : <span className="absolute inset-0 flex items-center justify-center text-white/90 text-4xl font-black">{promo.name.trim().charAt(0).toUpperCase()}</span>}
            <div className="absolute inset-0 pointer-events-none" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 42%, rgba(0,0,0,0) 74%)' }} />
            <span className="absolute left-2 top-2 text-[11px] font-black px-2 py-1 rounded-full text-white inline-flex items-center gap-1" style={{ background: 'linear-gradient(135deg, #ef4444, #f97316)' }}>
                <Flame size={11} />-{promo.descontoPct}%
            </span>
            <div className="absolute inset-x-0 bottom-0 p-2.5 flex flex-col gap-0.5">
                {promo.isCombo && <span className="self-start text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded-full text-white/90" style={{ background: 'rgba(255,255,255,0.18)' }}>Combo</span>}
                <p className="text-[12.5px] font-black leading-snug text-white break-words">{promo.name}</p>
                <p className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-base font-black text-white">{reais(promo.price)}</span>
                    <span className="text-[10px] line-through text-white/70">{reais(promo.compareAt)}</span>
                </p>
            </div>
        </button>
    )
}

/** Um produto ou serviço: foto (ou ícone), nome por inteiro e o preço. Sem fundo. */
function ItemLojaV4({ item, atraso, onClick }: { item: ItemLoja; atraso: number; onClick: () => void }) {
    const { colors } = useCoresV4()
    return (
        <button onClick={onClick} className="group flex flex-col text-left min-w-0 transition hover:-translate-y-1 active:scale-[0.97]"
            style={{ animation: `iuLojaSubir .5s ease ${atraso}ms both` }}>
            <div className="relative aspect-square w-full overflow-hidden flex items-center justify-center" style={{ border: `1px solid ${colors.border}` }}>
                {item.image
                    ? <img src={item.image} alt="" className="w-full h-full object-cover transition duration-500 group-hover:scale-105" />
                    : (item.isService ? <Wrench size={22} style={{ color: colors.textSecondary }} /> : <Package size={22} style={{ color: colors.textSecondary }} />)}
            </div>
            <p className="mt-1.5 text-[12.5px] font-black leading-snug break-words" style={{ color: colors.textPrimary }}>{item.name}</p>
            <p className="text-[12px] font-black" style={{ color: COR_PRECO }}>{item.price ? reais(item.price) : 'A combinar'}</p>
        </button>
    )
}

/** Botão de atalho com selo de contagem (pedidos, conversas), sem fundo */
function BotaoSelo({ icone, rotulo, n, cor, onClick }: { icone: React.ReactNode; rotulo: string; n: number; cor: string; onClick: () => void }) {
    const { colors } = useCoresV4()
    return (
        <button onClick={onClick} className="h-11 px-4 rounded-full text-[13px] font-black inline-flex items-center gap-2 transition hover:-translate-y-0.5 active:scale-[0.98]"
            style={{ background: LARANJA, color: '#ffffff' }}>
            <span className="inline-flex items-center gap-1.5">{icone}{rotulo}</span>
            <span className="min-w-[26px] h-6 px-2 rounded-full text-[11.5px] font-black inline-flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.25)' }}>{n}</span>
        </button>
    )
}
