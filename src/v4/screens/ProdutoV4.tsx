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
import { useProfile } from '@/app/contexts/ProfileContext'
import { handleShareLink } from '@/lib/share'
import { trackProductView } from '@/lib/trackProductView'
import { registrarVisita } from '@/lib/itemVisit'
import { recordViews } from '@/lib/recordView'
import ReportButton from '@/components/moderation/ReportButton'
import DigitalCurriculum from '@/components/digital/DigitalCurriculum'
import AppDownloads from '@/components/digital/AppDownloads'
import { Share2, Pencil } from 'lucide-react'
import { useDigitalHidden } from '@/lib/iosDigital'
import { useReportStorePresence } from '@/modules/store-presence'
import DigitalGetV4 from '@/v4/digital/DigitalGetV4'
import type { CurriculumItem } from '@/modules/digital'

import LogoLojaV4 from '@/v4/LogoLojaV4'
import ProdutoIlustracaoV4 from '@/v4/ProdutoIlustracaoV4'
import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
import NomeProdutoV4 from '@/v4/NomeProdutoV4'
type Cartao = { id: string; name: string; slug: string; image_url: string | null; price: number | null; description?: string | null; buyers?: number }

const LARANJA = '#f97316'

interface Item {
    id: string; name: string; slug: string; description: string | null; image_url: string | null; price: number | null
    compare_at_price: number | null; store_id: string | null; owner_id: string | null; listing_type: string | null; type: string | null; is_active: boolean | null
    has_addons?: boolean | null
    view_count?: number | null
    created_at?: string | null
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
    const { userId, profileSlug } = useProfile()
    const [maisDaLoja, setMaisDaLoja] = useState<Cartao[]>([])
    const [pediram, setPediram] = useState<Cartao[]>([])
    const [curriculo, setCurriculo] = useState<CurriculumItem[] | null>(null)
    const [qtd, setQtd] = useState(1)
    const digitalHidden = useDigitalHidden() // iPhone: conteúdo digital não é vendido no app (App Store)
    // "Agora na sua loja": alguém está vendo este item (a dona olhando não conta)
    useReportStorePresence(item?.store_id, 'produto', item?.name, !!profileSlug && profileSlug === ownerSlug)
    useEffect(() => (agendaOpen ? lockBodyScroll() : undefined), [agendaOpen])

    // visita contada (o dono olhando o próprio item não conta) e digital grátis/sumário
    useEffect(() => {
        if (!item) return
        if (profileSlug && profileSlug === ownerSlug) return
        if (item.type === 'digital') void recordViews('digital_page', [item.id])
        void trackProductView(item.id)
        void registrarVisita('product', item.id)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [item?.id])

    // "Mais da loja" e "Outras pessoas pediram" (a mesma consulta da página atual)
    useEffect(() => {
        if (!item?.store_id) { setMaisDaLoja([]); setPediram([]); return }
        let vivo = true
        void (async () => {
            const { data: outros } = await supabase.from('products').select('id, name, slug, image_url, price, description')
                .eq('store_id', item.store_id!).eq('listing_type', 'sale').neq('id', item.id)
                .order('created_at', { ascending: false }).limit(12)
            if (vivo) setMaisDaLoja((outros || []) as Cartao[])
            const { data: contagens } = await supabase.rpc('get_store_ordered_products', { p_store_id: item.store_id!, p_exclude_product: item.id })
            const linhas = (contagens || []) as { product_id: string; buyers: number }[]
            if (!linhas.length) { if (vivo) setPediram([]); return }
            const { data: prods } = await supabase.from('products').select('id, name, slug, image_url, price, description').in('id', linhas.map((r) => r.product_id))
            const porId = new Map(((prods || []) as Cartao[]).map((p) => [p.id, p]))
            const lista = linhas.filter((r) => porId.has(r.product_id)).map((r) => ({ ...porId.get(r.product_id)!, buyers: Number(r.buyers) }))
            if (vivo) setPediram(lista)
        })()
        return () => { vivo = false }
    }, [item?.id, item?.store_id])

    useEffect(() => {
        let vivo = true
        setItem(undefined); setErro(null)
        const cols = 'id, name, slug, description, image_url, price, compare_at_price, store_id, owner_id, listing_type, type, is_active, has_addons, view_count, created_at'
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
                <button type="button" onClick={() => router.push(`/homepage/${ownerSlug}`)} className="mt-3 h-10 px-5 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Voltar à página</button>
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
        // a quantidade vira uma linha por unidade, como na página atual (cada uma com a mesma observação e adicionais)
        for (let i = 0; i < qtd; i++) {
            addItem(dono.slug, { name: dono.nome, logo_url: dono.imagem }, { id: item.id, name: item.name, price: Number(item.price), image_url: foto, slug: item.slug, type: item.type ?? undefined }, comentario, adicionais)
        }
        toast.success(qtd > 1 ? `${qtd} × ${item.name} adicionados à sacola` : `${item.name} adicionado à sacola`)
        router.push('/homepage/itens?aba=carrinho')
    }

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="sticky top-0 z-30 flex items-center gap-2 pt-2 pb-2" style={{ background: colors.background }}>
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push(`/homepage/${ownerSlug}`))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
            {!(item.type === 'digital' && (gratisDigital || digitalHidden)) && (
                <div className="flex items-center gap-2 flex-1 min-w-0">
                {/* quantidade só onde a compra é de produto de loja (como na página atual) */}
                {podeSacolaV4 && tipo === 'produto' && item.type !== 'digital' && (
                    <div className="flex items-center gap-1 rounded-full p-1 flex-shrink-0" style={{ background: cor.cinza }}>
                        <button type="button" onClick={() => setQtd((q) => Math.max(1, q - 1))} aria-label="Diminuir quantidade" className="w-9 h-9 rounded-full flex items-center justify-center font-black">−</button>
                        <span className="w-6 text-center font-black">{qtd}</span>
                        <button type="button" onClick={() => setQtd((q) => q + 1)} aria-label="Aumentar quantidade" className="w-9 h-9 rounded-full flex items-center justify-center font-black">+</button>
                    </div>
                )}
                <button type="button" onClick={comprar} className="h-12 flex-1 min-w-0 rounded-full text-[14px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                    {combinando ? 'Abrindo…' : podeSacolaV4 && tipo === 'produto' && item.type !== 'digital' && qtd > 1 ? `${rotulo} · ${reais(Number(item.price) * qtd)}` : rotulo}
                </button>
                </div>
            )}
            </div>

            <section className="rounded-3xl overflow-hidden" style={{ background: cor.cinza }}>
                <span className="w-full flex items-center justify-center" style={{ aspectRatio: '4 / 3', background: cor.borda }}>
                    {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : <ProdutoIlustracaoV4 nome={item.name} lojaLogo={dono?.loja ? dono.imagem : null} lojaNome={dono?.nome ?? ""} className="w-full h-full" />}
                </span>
                <div className="p-4 flex flex-col gap-2">
                    <p className="text-[20px] font-black leading-tight">{item.name}</p>
                    {/* quem vende, a data e as visitas (como na página atual) */}
                    {dono && (
                        <button type="button" onClick={() => router.push(`/homepage/${dono.slug}`)} className="flex items-center gap-2 text-left self-start">
                            <span className="w-7 h-7 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: cor.borda }}>
                                {dono.loja ? <LogoLojaV4 src={dono.imagem} nome={dono.nome} className="w-full h-full" /> : dono.imagem ? <img src={dono.imagem} alt="" className="w-full h-full object-cover" /> : <UserRound size={14} style={{ color: cor.sub }} />}
                            </span>
                            <span className="text-[13px] font-black">{dono.nome}</span>
                        </button>
                    )}
                    <p className="text-[12px] font-semibold flex items-center gap-3" style={{ color: cor.sub }}>
                        {item.created_at && <span>{new Date(item.created_at).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</span>}
                        {item.view_count != null && <span>{item.view_count} visitas</span>}
                    </p>
                    <div className="flex items-baseline gap-2">
                        {item.price != null && Number(item.price) > 0
                            ? <span className="text-[22px] font-black" style={{ color: LARANJA }}>{reais(item.price)}</span>
                            : <span className="text-[15px] font-black" style={{ color: cor.sub }}>{tipo === 'servico' ? 'Valor a combinar' : 'Grátis'}</span>}
                        {emPromo && <span className="text-[13px] font-bold line-through" style={{ color: cor.sub }}>{reais(item.compare_at_price)}</span>}
                    </div>
                    {item.description && (
                        <>
                            <p className="text-[11px] font-black uppercase tracking-wider mt-1" style={{ color: cor.sub }}>Sobre o produto</p>
                            <p className="text-[13.5px] font-semibold leading-snug whitespace-pre-line" style={{ color: cor.texto }}>{item.description}</p>
                        </>
                    )}
                </div>
            </section>

            {/* ações: compartilhar, denunciar, editar (só o dono) */}
            <div className="flex items-center gap-2">
                <button type="button" onClick={() => handleShareLink({ title: item.name, text: item.name, url: `${window.location.origin}/homepage/${ownerSlug}/${item.slug}`, startPanel: 'chat' })}
                    className="h-10 px-4 rounded-full text-[13px] font-black flex items-center gap-2" style={{ background: cor.cinza }}>
                    <Share2 size={15} /> Compartilhar
                </button>
                <span className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: cor.cinza }}>
                    <ReportButton type="product" id={item.id} authorId={item.owner_id} size={16} />
                </span>
                {profileSlug === ownerSlug && (
                    <button type="button" onClick={() => router.push(`/homepage/${ownerSlug}/${item.slug}/editar`)}
                        className="h-10 px-4 rounded-full text-[13px] font-black flex items-center gap-2 ml-auto" style={{ background: cor.cinza }}>
                        <Pencil size={14} /> Editar
                    </button>
                )}
            </div>

            {/* conteúdo digital: o que a pessoa recebe e, nos programas, as versões para baixar */}
            {item.type === 'digital' && !digitalHidden && (
                <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                    <p className="text-[12px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>O que você recebe</p>
                    <DigitalCurriculum productId={item.id} onLoaded={setCurriculo} />
                    <DigitalGetV4 productId={item.id} productName={item.name} price={item.price == null ? null : Number(item.price)} items={curriculo} storeId={item.store_id} storeName={dono?.nome} />
                    <AppDownloads productId={item.id} free={gratisDigital} />
                    <button type="button" onClick={() => router.push('/homepage/minhas-compras-digitais')} className="text-[12px] font-bold self-start" style={{ color: LARANJA }}>Já comprou? Abrir minhas compras digitais</button>
                </section>
            )}

            {/* avaliações do produto (com denúncia por avaliação) */}
            <ProdutoAvaliacoesV4 productId={item.id} />

            {maisDaLoja.length > 0 && (
                <section>
                    <p className="text-[13px] font-black mb-2">Mais da loja</p>
                    <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4" style={{ scrollbarWidth: 'none' }}>
                        {maisDaLoja.map((p) => (
                            <button key={p.id} type="button" onClick={() => router.push(`/homepage/${ownerSlug}/${p.slug}`)}
                                className="flex-shrink-0 w-[132px] h-[240px] text-left flex flex-col" style={{ background: 'transparent' }}>
                                <span className="block w-full relative flex-shrink-0 rounded-2xl overflow-hidden" style={{ height: '152px', background: cor.borda }}>
                                    {p.image_url
                                        ? <img src={publicUrl('product-images', p.image_url) || ''} alt="" className="w-full h-full object-cover" />
                                        : <NomeProdutoV4 nome={p.name} fundo={DEGRADE_LARANJA_VERMELHO} texto="#ffffff" className="w-full h-full" />}
                                </span>
                                {/* rodapé de altura fixa: o valor, a descrição (até 2 linhas); igual em todos os cards */}
                                <span className="block px-2 pt-1.5 pb-1 h-[88px] flex-shrink-0 flex flex-col overflow-hidden">
                                    {p.price != null && Number(p.price) > 0 && (
                                        <span className="block text-[16px] font-black leading-none" style={{ color: 'transparent', backgroundImage: 'linear-gradient(90deg, #14532d, #86efac)', WebkitBackgroundClip: 'text', backgroundClip: 'text',  }}>{reais(p.price)}</span>
                                    )}
                                    <span className="block text-[11px] font-semibold leading-snug mt-1 line-clamp-2" style={{ color: cor.texto }}>{p.description || ' '}</span>
                                    
                                </span>
                            </button>
                        ))}
                    </div>
                </section>
            )}

            {pediram.length > 0 && (
                <section>
                    <p className="text-[13px] font-black mb-2">Outras pessoas pediram</p>
                    <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4" style={{ scrollbarWidth: 'none' }}>
                        {pediram.map((p) => (
                            <button key={p.id} type="button" onClick={() => router.push(`/homepage/${ownerSlug}/${p.slug}`)}
                                className="flex-shrink-0 w-[132px] h-[240px] text-left flex flex-col" style={{ background: 'transparent' }}>
                                <span className="block w-full relative flex-shrink-0 rounded-2xl overflow-hidden" style={{ height: '152px', background: cor.borda }}>
                                    {p.image_url
                                        ? <img src={publicUrl('product-images', p.image_url) || ''} alt="" className="w-full h-full object-cover" />
                                        : <NomeProdutoV4 nome={p.name} fundo={DEGRADE_LARANJA_VERMELHO} texto="#ffffff" className="w-full h-full" />}
                                </span>
                                {/* rodapé de altura fixa: o valor, a descrição (até 2 linhas) e a contagem; igual em todos os cards */}
                                <span className="block px-2 pt-1.5 pb-1 h-[88px] flex-shrink-0 flex flex-col overflow-hidden">
                                    {p.price != null && Number(p.price) > 0 && (
                                        <span className="block text-[16px] font-black leading-none" style={{ color: 'transparent', backgroundImage: 'linear-gradient(90deg, #14532d, #86efac)', WebkitBackgroundClip: 'text', backgroundClip: 'text',  }}>{reais(p.price)}</span>
                                    )}
                                    <span className="block text-[11px] font-semibold leading-snug mt-1 line-clamp-2" style={{ color: cor.texto }}>{p.description || ' '}</span>
                                    
                                    <span className="block mt-auto text-[10.5px] font-bold" style={{ color: cor.sub }}>{p.buyers} {p.buyers === 1 ? 'pessoa pediu' : 'pessoas pediram'}</span>
                                </span>
                            </button>
                        ))}
                    </div>
                </section>
            )}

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
