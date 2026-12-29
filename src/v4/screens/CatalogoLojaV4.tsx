'use client'
import LogoLojaV4 from '@/v4/LogoLojaV4'
// Catálogo da loja na v4 (/homepage/<loja>/catalogo). Mesma regra da v3 (CatalogoClientPage): só produtos de venda ativos da loja,
// do mais novo para o mais antigo, com categorias e busca. Tocar num produto abre a página v4 dele.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Search, Store as StoreIcon } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { Esqueleto } from '@/v4/Esqueleto'

import ProdutoIlustracaoV4 from '@/v4/ProdutoIlustracaoV4'
import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

interface Prod { id: string; name: string; slug: string; price: number | null; compare_at_price: number | null; image_url: string | null; category: string | null; description: string | null }

const publicUrl = (bucket: string, p: string | null) => (!p ? null : p.startsWith('http') ? p : supabase.storage.from(bucket).getPublicUrl(p).data.publicUrl)
const reais = (v: number | null | undefined) => (v == null ? '' : `R$ ${Number(v).toFixed(2).replace('.', ',')}`)

export default function CatalogoLojaV4({ slug }: { slug: string }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [loja, setLoja] = useState<{ id: string; name: string; logo: string | null } | null | undefined>(undefined)
    const [produtos, setProdutos] = useState<Prod[] | null>(null)
    const [categoria, setCategoria] = useState<string | null>(null)
    const [busca, setBusca] = useState('')

    useEffect(() => {
        let vivo = true
        setLoja(undefined); setProdutos(null)
        supabase.from('stores').select('id, name, logo_url').eq('storeSlug', slug).maybeSingle().then(async ({ data: s }) => {
            if (!vivo) return
            if (!s) { setLoja(null); return }
            setLoja({ id: s.id, name: s.name, logo: publicUrl('store-logos', s.logo_url) })
            const { data } = await supabase.from('products')
                .select('id, name, slug, price, compare_at_price, image_url, category, description')
                .eq('store_id', s.id).eq('listing_type', 'sale')
                .or('is_active.is.null,is_active.eq.true')
                .order('created_at', { ascending: false })
            if (vivo) setProdutos((data as Prod[]) || [])
        })
        return () => { vivo = false }
    }, [slug])

    const categorias = useMemo(() => {
        const cont = new Map<string, number>()
        for (const p of produtos || []) if (p.category) cont.set(p.category, (cont.get(p.category) || 0) + 1)
        return [...cont.entries()].sort((a, b) => b[1] - a[1]).map(([nome, n]) => ({ nome, n }))
    }, [produtos])

    const visiveis = useMemo(() => {
        const t = busca.trim().toLowerCase()
        return (produtos || []).filter((p) => (!categoria || p.category === categoria) && (!t || p.name.toLowerCase().includes(t)))
    }, [produtos, categoria, busca])

    if (loja === undefined) {
        return <div className="flex flex-col gap-3 pt-2"><Esqueleto className="h-[120px] w-full rounded-3xl" /><Esqueleto className="h-[320px] w-full rounded-3xl" /></div>
    }
    if (!loja) {
        return (
            <div className="rounded-3xl p-6 text-center mt-4" style={{ background: cor.cinza }}>
                <p className="text-[15px] font-black">Loja não encontrada</p>
                <button type="button" onClick={() => router.push('/homepage')} className="mt-3 h-10 px-5 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Voltar ao início</button>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => router.push(`/homepage/${slug}`)} aria-label="Voltar à loja" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <span className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                    <LogoLojaV4 src={loja.logo} nome={loja.name} className="w-full h-full" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-[16px] font-black truncate">{loja.name}</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Catálogo</p>
                </div>
            </div>

            <label className="h-11 rounded-full flex items-center gap-2 px-4" style={{ background: cor.cinza }}>
                <Search size={16} style={{ color: cor.sub }} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar no catálogo" className="flex-1 bg-transparent outline-none text-[14px] font-semibold" style={{ color: cor.texto }} />
            </label>

            {categorias.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                    <Chip ativo={categoria === null} onClick={() => setCategoria(null)} cor={cor}>Todos</Chip>
                    {categorias.map((c) => <Chip key={c.nome} ativo={categoria === c.nome} onClick={() => setCategoria(c.nome)} cor={cor}>{c.nome} · {c.n}</Chip>)}
                </div>
            )}

            {produtos === null && <Esqueleto className="h-[320px] w-full rounded-3xl" />}

            {produtos !== null && visiveis.length === 0 && (
                <div className="rounded-3xl p-5 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[13.5px] font-black">{produtos.length === 0 ? 'Nenhum produto cadastrado ainda' : 'Nada encontrado'}</p>
                </div>
            )}

            {visiveis.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                    {visiveis.map((p) => {
                        const foto = publicUrl('product-images', p.image_url)
                        const promo = p.compare_at_price != null && Number(p.compare_at_price) > Number(p.price)
                        return (
                            <button key={p.id} type="button" onClick={() => router.push(`/homepage/${slug}/${p.slug}?src=catalogo`)} className="rounded-2xl overflow-hidden text-left flex flex-col" style={{ background: cor.cinza }}>
                                <span className="w-full flex items-center justify-center" style={{ aspectRatio: '1 / 1', background: cor.borda }}>
                                    {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : <ProdutoIlustracaoV4 nome={p.name} categoria={p.category} lojaLogo={loja.logo} lojaNome={loja.name} className="w-full h-full" />}
                                </span>
                                <span className="p-2.5 flex flex-col gap-0.5">
                                    <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{p.name}</span>
                                    <span className="flex items-baseline gap-1.5">
                                        <span className="text-[13px] font-black" style={{ color: LARANJA }}>{p.price != null && Number(p.price) > 0 ? reais(p.price) : 'Grátis'}</span>
                                        {promo && <span className="text-[11px] font-bold line-through" style={{ color: cor.sub }}>{reais(p.compare_at_price)}</span>}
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

function Chip({ ativo, onClick, cor, children }: { ativo: boolean; onClick: () => void; cor: { cinza: string; borda: string; texto: string }; children: React.ReactNode }) {
    return (
        <button type="button" onClick={onClick} className="flex-shrink-0 h-9 px-3.5 rounded-full text-[12.5px] font-black" style={ativo ? { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' } : { background: cor.cinza, color: cor.texto }}>
            {children}
        </button>
    )
}
