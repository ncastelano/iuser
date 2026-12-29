'use client'
// Lista de produtos na v4 (/homepage/produtos): produtos de venda ativos de lojas ativas, com busca, mais vistos ou novidades.
// Tocar num produto abre a página v4 dele (/homepage/<loja>/<produto>). Mesma regra de dados da lista v3 (/produtos).
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Search, Store as StoreIcon } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { Esqueleto } from '@/v4/Esqueleto'

import ProdutoIlustracaoV4 from '@/v4/ProdutoIlustracaoV4'
import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

interface Linha {
    id: string; name: string; slug: string; price: number | null; compare_at_price: number | null; image_url: string | null
    view_count: number | null; created_at: string | null
    stores: { storeSlug: string; name: string } | null
}
interface Prod { id: string; nome: string; slug: string; loja: string; lojaNome: string; preco: number | null; antes: number | null; foto: string | null; vistas: number; criado: string }

const publicUrl = (bucket: string, p: string | null) => (!p ? null : p.startsWith('http') ? p : supabase.storage.from(bucket).getPublicUrl(p).data.publicUrl)
const reais = (v: number | null | undefined) => (v == null ? '' : `R$ ${Number(v).toFixed(2).replace('.', ',')}`)

export default function ProdutosV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [produtos, setProdutos] = useState<Prod[] | null>(null)
    const [ordem, setOrdem] = useState<'vistas' | 'novidades'>('vistas')
    const [busca, setBusca] = useState('')

    useEffect(() => {
        let vivo = true
        supabase.from('products')
            .select('id, name, slug, price, compare_at_price, image_url, view_count, created_at, stores!inner(storeSlug, name)')
            .eq('listing_type', 'sale').not('store_id', 'is', null)
            .or('is_active.is.null,is_active.eq.true')
            .eq('stores.is_active', true)
            .order('created_at', { ascending: false })
            .limit(300)
            .then(({ data }) => {
                if (!vivo) return
                const linhas = ((data as unknown as Linha[]) || []).filter((l) => l.stores)
                setProdutos(linhas.map((l) => ({
                    id: l.id, nome: l.name, slug: l.slug, loja: l.stores!.storeSlug, lojaNome: l.stores!.name,
                    preco: l.price != null ? Number(l.price) : null, antes: l.compare_at_price != null ? Number(l.compare_at_price) : null,
                    foto: publicUrl('product-images', l.image_url), vistas: Number(l.view_count) || 0, criado: l.created_at || '',
                })))
            })
        return () => { vivo = false }
    }, [])

    const visiveis = useMemo(() => {
        const t = busca.trim().toLowerCase()
        const lista = (produtos || []).filter((p) => !t || p.nome.toLowerCase().includes(t) || p.lojaNome.toLowerCase().includes(t))
        return ordem === 'vistas' ? [...lista].sort((a, b) => b.vistas - a.vistas) : lista
    }, [produtos, busca, ordem])

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-black">Produtos</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>{produtos ? `${visiveis.length} ${visiveis.length === 1 ? 'produto' : 'produtos'}` : 'Carregando…'}</p>
                </div>
            </div>

            <label className="h-11 rounded-full flex items-center gap-2 px-4" style={{ background: cor.cinza }}>
                <Search size={16} style={{ color: cor.sub }} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto ou loja" className="flex-1 bg-transparent outline-none text-[14px] font-semibold" style={{ color: cor.texto }} />
            </label>

            <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                <Chip ativo={ordem === 'vistas'} onClick={() => setOrdem('vistas')} cor={cor}>Mais vistos</Chip>
                <Chip ativo={ordem === 'novidades'} onClick={() => setOrdem('novidades')} cor={cor}>Novidades</Chip>
            </div>

            {produtos === null && <Esqueleto className="h-[320px] w-full rounded-3xl" />}

            {produtos !== null && visiveis.length === 0 && (
                <div className="rounded-3xl p-5 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[13.5px] font-black">Nenhum produto encontrado</p>
                </div>
            )}

            {visiveis.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                    {visiveis.map((p) => {
                        const promo = p.antes != null && p.preco != null && p.antes > p.preco
                        return (
                            <button key={p.id} type="button" onClick={() => router.push(`/homepage/${p.loja}/${p.slug}`)} className="rounded-2xl overflow-hidden text-left flex flex-col" style={{ background: cor.cinza }}>
                                <span className="w-full flex items-center justify-center" style={{ aspectRatio: '1 / 1', background: cor.borda }}>
                                    {p.foto ? <img src={p.foto} alt="" className="w-full h-full object-cover" /> : <ProdutoIlustracaoV4 nome={p.nome} className="w-full h-full" />}
                                </span>
                                <span className="p-2.5 flex flex-col gap-0.5">
                                    <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{p.nome}</span>
                                    <span className="text-[11px] font-semibold truncate" style={{ color: cor.sub }}>{p.lojaNome}</span>
                                    <span className="flex items-baseline gap-1.5">
                                        <span className="text-[13px] font-black" style={{ color: LARANJA }}>{p.preco != null && p.preco > 0 ? reais(p.preco) : 'Grátis'}</span>
                                        {promo && <span className="text-[11px] font-bold line-through" style={{ color: cor.sub }}>{reais(p.antes)}</span>}
                                    </span>
                                </span>
                            </button>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

function Chip({ ativo, onClick, cor, children }: { ativo: boolean; onClick: () => void; cor: { cinza: string; texto: string }; children: React.ReactNode }) {
    return (
        <button type="button" onClick={onClick} className="flex-shrink-0 h-9 px-3.5 rounded-full text-[12.5px] font-black" style={ativo ? { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' } : { background: cor.cinza, color: cor.texto }}>
            {children}
        </button>
    )
}
