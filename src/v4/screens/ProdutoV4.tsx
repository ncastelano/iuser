'use client'
// Página de produto, serviço ou publicação na v4 (/homepage/<dono>/<item>). Mesma descoberta da v3 (SlugClientPage): acha o item
// pelo slug (ou pelo id), confere que ele pertence ao dono do endereço e mostra foto, nome, preço, descrição e a loja/pessoa dona.
// A compra (carrinho, checkout, agendamento, conversa) ainda é a da v3: o botão leva à página atual até essas partes ganharem versão v4.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Store as StoreIcon, UserRound } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { Esqueleto } from '@/v4/Esqueleto'

const LARANJA = '#f97316'

interface Item {
    id: string; name: string; slug: string; description: string | null; image_url: string | null; price: number | null
    compare_at_price: number | null; store_id: string | null; owner_id: string | null; listing_type: string | null; type: string | null; is_active: boolean | null
}
interface Dono { nome: string; slug: string; imagem: string | null; loja: boolean }

const publicUrl = (bucket: string, p: string | null) => (!p ? null : p.startsWith('http') ? p : supabase.storage.from(bucket).getPublicUrl(p).data.publicUrl)
const reais = (v: number | null | undefined) => (v == null ? '' : `R$ ${Number(v).toFixed(2).replace('.', ',')}`)

/** Tipo do item, igual à v3: serviço de pessoa (service_offer), serviço de loja (type service), publicação ou produto. */
function tipoDe(i: Item): 'produto' | 'servico' | 'publicacao' {
    if (i.listing_type === 'publication') return 'publicacao'
    if (i.listing_type === 'service_offer' || i.type === 'service') return 'servico'
    return 'produto'
}

export default function ProdutoV4({ ownerSlug, slug }: { ownerSlug: string; slug: string }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [item, setItem] = useState<Item | null | undefined>(undefined)
    const [dono, setDono] = useState<Dono | null>(null)
    const [erro, setErro] = useState<string | null>(null)

    useEffect(() => {
        let vivo = true
        setItem(undefined); setErro(null)
        const cols = 'id, name, slug, description, image_url, price, compare_at_price, store_id, owner_id, listing_type, type, is_active'
        const buscar = async () => {
            const { data: porSlug } = await supabase.from('products').select(cols).eq('slug', slug).maybeSingle()
            if (porSlug) return porSlug as Item
            const { data: porId } = await supabase.from('products').select(cols).eq('id', slug).maybeSingle()
            return (porId as Item) || null
        }
        buscar().then(async (i) => {
            if (!vivo) return
            if (!i) { setItem(null); return }
            // confere que o item é do dono do endereço (loja pelo storeSlug, pessoa pelo profileSlug)
            if (i.store_id) {
                const { data: s } = await supabase.from('stores').select('name, storeSlug, logo_url').eq('id', i.store_id).maybeSingle()
                if (!s || s.storeSlug !== ownerSlug) { setErro('Este item não pertence a este endereço.'); setItem(null); return }
                if (vivo) setDono({ nome: s.name, slug: s.storeSlug, imagem: publicUrl('store-logos', s.logo_url), loja: true })
            } else if (i.owner_id) {
                const { data: p } = await supabase.from('profiles').select('name, profileSlug, avatar_url').eq('id', i.owner_id).maybeSingle()
                if (!p || p.profileSlug !== ownerSlug) { setErro('Este item não pertence a este endereço.'); setItem(null); return }
                if (vivo) setDono({ nome: p.name || p.profileSlug, slug: p.profileSlug, imagem: publicUrl('avatars', p.avatar_url), loja: false })
            }
            if (vivo) setItem(i)
        })
        return () => { vivo = false }
    }, [ownerSlug, slug])

    if (item === undefined) {
        return <div className="flex flex-col gap-3 pt-2"><Esqueleto className="h-[260px] w-full rounded-3xl" /><Esqueleto className="h-[120px] w-full rounded-3xl" /></div>
    }
    if (!item) {
        return (
            <div className="rounded-3xl p-6 text-center mt-4" style={{ background: cor.cinza }}>
                <p className="text-[15px] font-black">{erro || 'Item não encontrado'}</p>
                <button type="button" onClick={() => router.push(`/homepage/${ownerSlug}`)} className="mt-3 h-10 px-5 rounded-full text-[13px] font-black text-white" style={{ background: LARANJA }}>Voltar à página</button>
            </div>
        )
    }

    const tipo = tipoDe(item)
    const foto = publicUrl('product-images', item.image_url)
    const emPromo = item.compare_at_price != null && Number(item.compare_at_price) > Number(item.price)
    const rotulo = tipo === 'servico' ? 'Contratar' : tipo === 'publicacao' ? 'Ver na página completa' : 'Comprar'
    // enquanto a compra não tem versão v4, o botão leva à tela atual do item
    const abrirV3 = () => { window.location.href = `/${ownerSlug}/${item.slug}` }

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push(`/homepage/${ownerSlug}`))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
            </div>

            <section className="rounded-3xl overflow-hidden" style={{ background: cor.cinza }}>
                <span className="w-full flex items-center justify-center" style={{ aspectRatio: '4 / 3', background: cor.borda }}>
                    {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : <StoreIcon size={40} style={{ color: cor.sub }} />}
                </span>
                <div className="p-4 flex flex-col gap-2">
                    <p className="text-[20px] font-black leading-tight">{item.name}</p>
                    <div className="flex items-baseline gap-2">
                        {item.price != null && Number(item.price) > 0
                            ? <span className="text-[22px] font-black" style={{ color: LARANJA }}>{reais(item.price)}</span>
                            : <span className="text-[15px] font-black" style={{ color: cor.sub }}>{tipo === 'servico' ? 'Valor a combinar' : 'Grátis'}</span>}
                        {emPromo && <span className="text-[13px] font-bold line-through" style={{ color: cor.sub }}>{reais(item.compare_at_price)}</span>}
                    </div>
                    {item.description && <p className="text-[13.5px] font-semibold leading-snug whitespace-pre-line" style={{ color: cor.texto }}>{item.description}</p>}
                </div>
            </section>

            {dono && (
                <button type="button" onClick={() => router.push(`/homepage/${dono.slug}`)} className="rounded-2xl p-3 flex items-center gap-3 text-left" style={{ background: cor.cinza }}>
                    <span className="w-11 h-11 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: cor.borda }}>
                        {dono.imagem ? <img src={dono.imagem} alt="" className="w-full h-full object-cover" /> : dono.loja ? <StoreIcon size={18} style={{ color: cor.sub }} /> : <UserRound size={18} style={{ color: cor.sub }} />}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-black truncate">{dono.nome}</span>
                        <span className="block text-[12px] font-semibold truncate" style={{ color: cor.sub }}>@{dono.slug}</span>
                    </span>
                </button>
            )}

            <button type="button" onClick={abrirV3} className="h-12 rounded-full text-[14px] font-black text-white" style={{ background: LARANJA }}>
                {rotulo}
            </button>
        </div>
    )
}
