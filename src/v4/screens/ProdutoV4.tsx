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
import ProdutoAvaliacoesV4 from '../ProdutoAvaliacoesV4'
import { useCartStore, type CartAddon } from '@/store/useCartStore'
import { toast } from '@/lib/toast'
import { claimFree } from '@/modules/digital/load'
import AddToCartModal from '@/components/AddToCartModal'
import StoreSchedule from '@/components/StoreSchedule'
import { createPortal } from 'react-dom'
import { lockBodyScroll } from '@/lib/bodyScrollLock'

const LARANJA = '#f97316'

interface Item {
    id: string; name: string; slug: string; description: string | null; image_url: string | null; price: number | null
    compare_at_price: number | null; store_id: string | null; owner_id: string | null; listing_type: string | null; type: string | null; is_active: boolean | null
    has_addons?: boolean | null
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
    const addItem = useCartStore((s) => s.addItem)
    const { colors } = useTheme()
    const [addOpen, setAddOpen] = useState(false)
    const [agendaOpen, setAgendaOpen] = useState(false)
    const [combinando, setCombinando] = useState(false)
    useEffect(() => (agendaOpen ? lockBodyScroll() : undefined), [agendaOpen])

    useEffect(() => {
        let vivo = true
        setItem(undefined); setErro(null)
        const cols = 'id, name, slug, description, image_url, price, compare_at_price, store_id, owner_id, listing_type, type, is_active, has_addons'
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
    // digital grátis (preço 0): entra na biblioteca da pessoa e abre a sala, sem passar pela v3
    const gratisDigital = item.type === 'digital' && (item.price == null || Number(item.price) === 0)
    const rotulo = tipo === 'servico' ? (item.store_id ? 'Agendar' : 'Combinar') : tipo === 'publicacao' ? 'Ver na página completa' : gratisDigital ? 'Pegar grátis' : 'Comprar'
    // enquanto a compra não tem versão v4, o botão leva à tela atual do item
    const abrirV3 = () => { window.location.href = `/${ownerSlug}/${item.slug}` }

    // Comprar: produto físico, de loja, com preço e SEM adicionais entra direto na sacola da v4.
    // Serviço, digital, grátis e produto com adicionais seguem na página da v3 (até ganharem versão v4).
    // produto físico ou digital PAGO de loja entra na sacola da v4 (digital: o checkout da v4 aceita só Pix)
    const podeSacolaV4 = tipo === 'produto' && item.price != null && Number(item.price) > 0 && !!dono && dono.loja && !!item.store_id
    const comprar = () => {
        if (tipo === 'publicacao') { router.push(`/homepage/publicacoes/${item.slug}`); return }
        if (tipo === 'servico') {
            // serviço de loja: agenda pelo mesmo agendador da loja; serviço de pessoa: conversa para combinar (como a v3)
            if (item.store_id) { if (!dono) { abrirV3(); return } setAgendaOpen(true); return }
            combinar(); return
        }
        if (gratisDigital) {
            claimFree(item.id)
                .then(() => { toast.success(`${item.name} está na sua biblioteca`); router.push(`/homepage/minhas-compras-digitais/${item.id}`) })
                .catch((e: Error) => toast.error(e.message || 'Não foi possível pegar agora.'))
            return
        }
        if (!podeSacolaV4 || !dono) { abrirV3(); return }
        // com adicionais, a pessoa escolhe antes (o diálogo chama confirmarNaSacola)
        if (item.has_addons) { setAddOpen(true); return }
        confirmarNaSacola(undefined, [])
    }
    const combinar = async () => {
        setCombinando(true)
        const { data: uid } = await supabase.auth.getUser()
        if (!uid.user) { setCombinando(false); router.push(`/homepage/login?redirect=${encodeURIComponent(`/homepage/${ownerSlug}/${item.slug}`)}`); return }
        const { data, error } = await supabase.rpc('start_conversation_about_product', { p_product: item.id })
        setCombinando(false)
        if (error || !data) { toast.message('Esse profissional não recebe conversas pelo iUser. Veja o contato na página do serviço.'); return }
        router.push(`/homepage/conversas?c=${data}`)
    }
    const confirmarNaSacola = (comentario: string | undefined, adicionais: CartAddon[]) => {
        if (!dono) return
        setAddOpen(false)
        addItem(dono.slug, { name: dono.nome, logo_url: dono.imagem }, { id: item.id, name: item.name, price: Number(item.price), image_url: foto, slug: item.slug, type: item.type ?? undefined }, comentario, adicionais)
        toast.success(`${item.name} adicionado à sacola`)
        router.push('/homepage/itens?aba=carrinho')
    }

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

            {/* avaliações do produto (com denúncia por avaliação) */}
            <ProdutoAvaliacoesV4 productId={item.id} />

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

            <button type="button" onClick={comprar} className="h-12 rounded-full text-[14px] font-black text-white" style={{ background: LARANJA }}>
                {combinando ? 'Abrindo…' : rotulo}
            </button>
            {agendaOpen && dono && item.store_id && createPortal(
                <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-3" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={(e) => { if (e.target === e.currentTarget) setAgendaOpen(false) }}>
                    <StoreSchedule storeId={item.store_id} storeName={dono.nome} storeSlug={dono.slug} preselectProductId={item.id} onClose={() => setAgendaOpen(false)} />
                </div>,
                document.body
            )}
            {addOpen && dono && (
                <AddToCartModal
                    product={{ id: item.id, name: item.name, price: Number(item.price), image_url: foto, has_addons: true }}
                    onClose={() => setAddOpen(false)}
                    onConfirm={(c, ad) => confirmarNaSacola(c, ad)}
                    colors={colors}
                    storeImageUrl={dono.imagem}
                    storeName={dono.nome}
                />
            )}
        </div>
    )
}
