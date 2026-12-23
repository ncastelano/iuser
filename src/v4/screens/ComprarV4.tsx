'use client'
// Comprar na v4: "o que eu quero comprar agora?". Busca, categorias, pedir de novo, em alta, lojas abertas, serviços e novidades.
// Produto simples entra na sacola com um toque ("+"); com adicionais abre a página do produto. A regra (busca, ranking, o que é
// "um toque") é a do módulo `modules/shopping`, a mesma da v3. Tudo em estilo inline (src/v4 não entra no Tailwind).
import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Flame, Plus, RotateCcw, Search, Sparkles, Store as StoreIcon, Wrench, Check, Truck, Tag } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { OutdoorFaixaV4 } from '@/v4/BlocoV4'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { categorias } from '@/lib/categorias'
import { useCartStore } from '@/store/useCartStore'
import { cartAddedFeedback } from '@/lib/cartFeedback'
import { useTheme } from '@/app/contexts/theme'
import {
    loadShop, matchesQuery, servicePriceLabel, serviceCta, sortServices, sortTrending,
    type ShopData, type ShopProduct, type ShopService,
} from '@/modules/shopping'

const ORANGE = '#f97316'
const brl = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }))
const catList = categorias.filter((c) => c.slug !== 'comunidades' && c.slug !== 'social')

function Titulo({ icon, texto }: { icon: React.ReactNode; texto: string }) {
    return (
        <p style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 17, fontWeight: 900, margin: '22px 2px 10px' }}>{icon}{texto}</p>
    )
}

export default function ComprarV4() {
    const router = useRouter()
    const { userId, loading: perfilCarregando } = useProfile()
    const { colors } = useTheme()
    const [data, setData] = useState<ShopData | null>(null)
    const [carregando, setCarregando] = useState(true)
    const [busca, setBusca] = useState('')
    const [categoria, setCategoria] = useState('todas')
    // a categoria vem do endereço (?categoria=saude), como a home manda: reage também quando a tela já está aberta
    const parametros = useSearchParams()
    const categoriaDaUrl = parametros.get('categoria')
    useEffect(() => {
        setCategoria(categoriaDaUrl && catList.some((c) => c.slug === categoriaDaUrl) ? categoriaDaUrl : 'todas')
    }, [categoriaDaUrl])
    const [soAbertas, setSoAbertas] = useState(false)
    const [entregaGratis, setEntregaGratis] = useState(false)

    const itensPorLoja = useCartStore((s) => s.itemsByStore)
    const addItem = useCartStore((s) => s.addItem)

    useEffect(() => {
        if (perfilCarregando) return
        let vivo = true
        setCarregando(true)
        loadShop(supabase, userId || null, null)
            .then((d) => { if (vivo) setData(d) })
            .catch(() => { if (vivo) setData({ stores: [], products: [], reorder: [], services: [] }) })
            .finally(() => { if (vivo) setCarregando(false) })
        return () => { vivo = false }
    }, [userId, perfilCarregando])

    const naSacola = (id: string) => {
        let n = 0
        for (const itens of Object.values(itensPorLoja)) for (const i of itens) if (i.product.id === id) n += i.quantity
        return n
    }

    const umToque = (p: ShopProduct) => {
        addItem(p.storeSlug, { name: p.storeName, logo_url: p.storeLogo }, { id: p.id, name: p.name, price: p.price || 0, image_url: p.imageUrl, slug: p.slug })
        toast.success(`${p.name} na sacola`)
        void cartAddedFeedback()
    }
    const abrirProduto = (p: ShopProduct) => router.push(`/${p.storeSlug}/${p.slug}`)
    const abrirServico = (s: ShopService) => router.push(`/${s.ownerSlug}/${s.slug}`)

    // filtros: categoria, "só abertas" e o texto da busca
    const passa = (categoriaDoItem: string | null | undefined, aberto: boolean | undefined, texto: (string | null | undefined)[], entrega?: string | null) => {
        if (categoria !== 'todas' && categoriaDoItem !== categoria) return false
        if (soAbertas && aberto === false) return false
        if (entregaGratis && !/gr[aá]tis/i.test(entrega || '')) return false
        return busca.trim() ? matchesQuery(texto, busca) : true
    }

    const produtos = useMemo(() => (data?.products ?? []).filter((p) => passa(p.storeCategorySlug, p.storeOpen, [p.name, p.category, p.storeName], p.delivery)), [data, busca, categoria, soAbertas, entregaGratis]) // eslint-disable-line react-hooks/exhaustive-deps
    const lojas = useMemo(() => (data?.stores ?? []).filter((s) => passa(s.categorySlug, s.open, [s.name, s.category], s.delivery)), [data, busca, categoria, soAbertas, entregaGratis]) // eslint-disable-line react-hooks/exhaustive-deps
    const servicos = useMemo(() => sortServices((data?.services ?? []).filter((s) => passa(s.storeCategorySlug, s.kind === 'store' ? s.storeOpen : true, [s.name, s.category, s.ownerName]))), [data, busca, categoria, soAbertas]) // eslint-disable-line react-hooks/exhaustive-deps
    const emAlta = useMemo(() => sortTrending(produtos).slice(0, 6), [produtos])
    // promoções: produtos com preço "de" maior que o atual, o maior desconto primeiro
    const promocoes = useMemo(() => produtos.filter((p) => p.storeOpen && p.oldPrice && p.price && p.oldPrice > p.price)
        .sort((a, b) => (b.oldPrice! - b.price!) / b.oldPrice! - (a.oldPrice! - a.price!) / a.oldPrice!).slice(0, 10), [produtos])
    // entrega grátis: itens das lojas que entregam sem taxa (sem filtro ligado, para a vitrine)
    const gratis = useMemo(() => (data?.products ?? []).filter((p) => /gr[aá]tis/i.test(p.delivery || '') && p.storeOpen).slice(0, 10), [data])
    const novidades = useMemo(() => [...produtos].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 6), [produtos])
    const pedirDeNovo = useMemo(() => (data?.reorder ?? []).filter((p) => passa(p.storeCategorySlug, p.storeOpen, [p.name, p.storeName])).slice(0, 6), [data, busca, categoria, soAbertas]) // eslint-disable-line react-hooks/exhaustive-deps

    const vazio = !carregando && produtos.length === 0 && lojas.length === 0 && servicos.length === 0

    const cartao: React.CSSProperties = { background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 18, overflow: 'hidden' }

    const Produto = ({ p, largo }: { p: ShopProduct; largo?: boolean }) => {
        const qtd = naSacola(p.id)
        // o "+" põe o produto na sacola sempre que a loja está aberta e tem estoque (o desapego segue pela conversa)
        const bloqueio = p.desapego ? 'Combine pela conversa' : !p.storeOpen ? 'Loja fechada agora' : p.stock === 0 ? 'Esgotado' : null
        return (
            <div style={{ ...cartao, width: largo ? 150 : undefined, flexShrink: largo ? 0 : undefined, display: 'flex', flexDirection: 'column' }}>
                <button type="button" onClick={() => abrirProduto(p)} style={{ position: 'relative', display: 'block', width: '100%', aspectRatio: '4 / 3', background: `${colors.border}40`, border: 'none', padding: 0, cursor: 'pointer' }}>
                    {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    {p.oldPrice && p.price && p.oldPrice > p.price && <span style={{ position: 'absolute', left: 8, top: 8, padding: '3px 8px', borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 11, fontWeight: 900 }}>-{Math.round((1 - p.price / p.oldPrice) * 100)}%</span>}
                    {/gr[aá]tis/i.test(p.delivery || '') && <span style={{ position: 'absolute', right: 8, bottom: 8, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 999, background: '#16a34a', color: '#fff', fontSize: 10, fontWeight: 800 }}><Truck size={11} />Entrega grátis</span>}
                    {!p.storeOpen && <span style={{ position: 'absolute', left: 8, top: 8, padding: '3px 8px', borderRadius: 999, background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 10, fontWeight: 800 }}>Fechada</span>}
                </button>
                <div style={{ padding: '9px 10px 10px', display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
                    <p style={{ fontSize: 13, fontWeight: 800, lineHeight: 1.25, color: colors.textPrimary, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.name}</p>
                    <p style={{ fontSize: 11, color: colors.textSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.storeName}</p>
                    <div style={{ marginTop: 'auto', paddingTop: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
                            {p.oldPrice && p.price && p.oldPrice > p.price && <span style={{ fontSize: 11, color: colors.textSecondary, textDecoration: 'line-through' }}>{brl(p.oldPrice)}</span>}
                            <span style={{ fontSize: 14, fontWeight: 900, color: p.oldPrice ? '#dc2626' : colors.textPrimary }}>{brl(p.price)}</span>
                        </span>
                        {qtd > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, height: 28, padding: '0 9px', borderRadius: 999, background: '#16a34a', color: '#fff', fontSize: 12, fontWeight: 900 }}><Check size={12} />{qtd}</span>
                        ) : (
                            <button type="button" aria-label={`Adicionar ${p.name}`}
                                onClick={() => {
                                    if (bloqueio) { if (p.desapego) abrirProduto(p); else toast.error(`${bloqueio}: não dá para pôr "${p.name}" na sacola agora`); return }
                                    umToque(p)
                                }}
                                style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', cursor: 'pointer', background: bloqueio ? `${colors.border}80` : ORANGE, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <Plus size={16} />
                            </button>
                        )}
                    </div>
                </div>
            </div>
        )
    }

    return (
        <FrameV4>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <button type="button" onClick={() => router.push('/homepage')} aria-label="Voltar" style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', cursor: 'pointer', background: `${colors.border}40`, color: colors.textPrimary, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <ArrowLeft size={18} />
                </button>
                <p style={{ fontSize: 22, fontWeight: 900, color: colors.textPrimary }}>Comprar</p>
            </div>

            {/* outdoor das lojas: o ranking por pontos, logo no topo da compra */}
            <div style={{ marginTop: 14 }}><OutdoorFaixaV4 kind="lojas" /></div>

            {/* busca */}
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 46, padding: '0 14px', borderRadius: 16, background: colors.surface, border: `1px solid ${colors.border}` }}>
                <Search size={17} color={colors.textSecondary} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procure um produto ou loja"
                    style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none', fontSize: 15, color: colors.textPrimary }} />
            </label>

            {/* categorias */}
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '12px -16px 0', padding: '0 16px 2px', scrollbarWidth: 'none' }}>
                {[{ slug: 'todas', nome: 'Todas' }, ...catList.map((c) => ({ slug: c.slug, nome: c.nome }))].map((c) => {
                    const ativa = categoria === c.slug
                    return (
                        <button key={c.slug} type="button" onClick={() => setCategoria(c.slug)} aria-pressed={ativa}
                            style={{ flexShrink: 0, height: 34, padding: '0 14px', borderRadius: 999, border: ativa ? 'none' : `1px solid ${colors.border}`, cursor: 'pointer', fontSize: 13, fontWeight: 800, background: ativa ? ORANGE : colors.surface, color: ativa ? '#fff' : colors.textPrimary }}>
                            {c.nome}
                        </button>
                    )
                })}
            </div>
            <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12, color: colors.textSecondary, minWidth: 0 }}>{carregando ? 'Carregando…' : `${lojas.length} lojas · ${produtos.length} produtos · ${servicos.length} serviços`}</span>
                <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" onClick={() => setEntregaGratis((v) => !v)} aria-pressed={entregaGratis}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 28, padding: '0 10px', borderRadius: 999, whiteSpace: 'nowrap', border: `1px solid ${entregaGratis ? '#16a34a' : colors.border}`, cursor: 'pointer', fontSize: 12, fontWeight: 800, background: entregaGratis ? '#16a34a' : 'transparent', color: entregaGratis ? '#fff' : colors.textPrimary }}>
                    <Truck size={12} />Entrega grátis
                </button>
                <button type="button" onClick={() => setSoAbertas((v) => !v)} aria-pressed={soAbertas}
                    style={{ height: 28, padding: '0 10px', borderRadius: 999, whiteSpace: 'nowrap', border: `1px solid ${soAbertas ? ORANGE : colors.border}`, cursor: 'pointer', fontSize: 12, fontWeight: 800, background: soAbertas ? `${ORANGE}1f` : 'transparent', color: soAbertas ? ORANGE : colors.textSecondary }}>
                    Só abertas
                </button>
                </div>
            </div>

            {vazio && (
                <div style={{ ...cartao, marginTop: 24, padding: 28, textAlign: 'center' }}>
                    <p style={{ fontSize: 16, fontWeight: 900, color: colors.textPrimary }}>Nada encontrado</p>
                    <p style={{ fontSize: 13, color: colors.textSecondary, marginTop: 6 }}>Tente outra busca ou tire o filtro de categoria.</p>
                </div>
            )}

            {pedirDeNovo.length > 0 && (
                <>
                    <Titulo icon={<RotateCcw size={16} color={ORANGE} />} texto="Pedir de novo" />
                    <div style={{ display: 'flex', gap: 10, overflowX: 'auto', margin: '0 -16px', padding: '0 16px 4px', scrollbarWidth: 'none' }}>
                        {pedirDeNovo.map((p) => <Produto key={`r-${p.id}`} p={p} largo />)}
                    </div>
                </>
            )}

            {promocoes.length > 0 && (
                <>
                    <Titulo icon={<Tag size={16} color="#dc2626" />} texto="Promoções" />
                    <div style={{ display: 'flex', gap: 10, overflowX: 'auto', margin: '0 -16px', padding: '0 16px 4px', scrollbarWidth: 'none' }}>
                        {promocoes.map((p) => <Produto key={`p-${p.id}`} p={p} largo />)}
                    </div>
                </>
            )}

            {!entregaGratis && !busca.trim() && gratis.length > 0 && (
                <>
                    <Titulo icon={<Truck size={16} color="#16a34a" />} texto="Entrega grátis" />
                    <div style={{ display: 'flex', gap: 10, overflowX: 'auto', margin: '0 -16px', padding: '0 16px 4px', scrollbarWidth: 'none' }}>
                        {gratis.map((p) => <Produto key={`g-${p.id}`} p={p} largo />)}
                    </div>
                </>
            )}

            {emAlta.length > 0 && (
                <>
                    <Titulo icon={<Flame size={16} color={ORANGE} />} texto="Em alta" />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        {emAlta.map((p) => <Produto key={`a-${p.id}`} p={p} />)}
                    </div>
                </>
            )}

            {lojas.length > 0 && (
                <>
                    <Titulo icon={<StoreIcon size={16} color={ORANGE} />} texto="Lojas" />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {lojas.slice(0, 8).map((s) => (
                            <button key={s.id} type="button" onClick={() => router.push(`/${s.slug}`)}
                                style={{ ...cartao, display: 'flex', alignItems: 'center', gap: 12, padding: 10, textAlign: 'left', cursor: 'pointer', width: '100%' }}>
                                <span style={{ width: 52, height: 52, borderRadius: 14, overflow: 'hidden', flexShrink: 0, background: `${colors.border}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: colors.textSecondary }}>
                                    {s.logo ? <img src={s.logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : s.name.charAt(0)}
                                </span>
                                <span style={{ minWidth: 0, flex: 1 }}>
                                    <span style={{ display: 'block', fontSize: 14, fontWeight: 900, color: colors.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
                                    <span style={{ display: 'block', fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                                        {s.open ? 'Aberta' : 'Fechada'}{s.rating != null ? ` · ★ ${s.rating.toFixed(1)}` : ''}{s.time ? ` · ${s.time}` : ''}
                                    </span>
                                </span>
                                <span style={{ fontSize: 12, fontWeight: 800, color: s.open ? '#16a34a' : colors.textSecondary }}>{s.open ? 'Abrir' : 'Ver'}</span>
                            </button>
                        ))}
                    </div>
                </>
            )}

            {servicos.length > 0 && (
                <>
                    <Titulo icon={<Wrench size={16} color={ORANGE} />} texto="Serviços" />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {servicos.slice(0, 8).map((s) => (
                            <button key={`${s.kind}-${s.id}`} type="button" onClick={() => abrirServico(s)}
                                style={{ ...cartao, display: 'flex', alignItems: 'center', gap: 12, padding: 10, textAlign: 'left', cursor: 'pointer', width: '100%' }}>
                                <span style={{ width: 52, height: 52, borderRadius: 14, overflow: 'hidden', flexShrink: 0, background: `${colors.border}40` }}>
                                    {s.imageUrl && <img src={s.imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                                </span>
                                <span style={{ minWidth: 0, flex: 1 }}>
                                    <span style={{ display: 'block', fontSize: 14, fontWeight: 900, color: colors.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
                                    <span style={{ display: 'block', fontSize: 12, color: colors.textSecondary, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.ownerName} · {servicePriceLabel(s.price)}</span>
                                </span>
                                <span style={{ flexShrink: 0, height: 30, padding: '0 11px', borderRadius: 999, background: ORANGE, color: '#fff', fontSize: 12, fontWeight: 900, display: 'inline-flex', alignItems: 'center' }}>{serviceCta(s.kind)}</span>
                            </button>
                        ))}
                    </div>
                </>
            )}

            {novidades.length > 0 && (
                <>
                    <Titulo icon={<Sparkles size={16} color={ORANGE} />} texto="Novidades" />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        {novidades.map((p) => <Produto key={`n-${p.id}`} p={p} />)}
                    </div>
                </>
            )}
        </FrameV4>
    )
}
