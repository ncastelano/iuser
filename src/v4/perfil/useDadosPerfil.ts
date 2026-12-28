'use client'
// Dados da página de perfil da v4: uma busca só para o cabeçalho e para todos os blocos.
// Quem é o dono sai do usuário logado (useProfile); o visitante só vê o que é público (colunas públicas e itens ativos).
// Lê: profiles (PROFILE_PUBLIC_SELECT), stores (STORE_PUBLIC_SELECT), driver_vehicles e products (listing_type service_offer | desapego | publication).
// Não grava nada.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { trackProfileVisit } from '@/lib/trackProfileVisit'
import { saveOwnProfile } from '@/lib/saveOwnProfile'
import { toast } from '@/lib/toast'
import { isPromoProduct, promoInfoOf } from '@/modules/promotions'
import { mediaSrc } from '@/modules/flash/load'
import { PROFILE_PUBLIC_SELECT, STORE_PUBLIC_SELECT } from '@/lib/publicColumns'
import { useProfile } from '@/app/contexts/ProfileContext'

/** Um item que a pessoa publica no perfil (serviço, produto para vender ou publicação). */
export interface ItemPerfil {
    id: string
    name: string
    slug: string
    price: number | null
    imagem: string | null
    usado: boolean
    criadoEm: string
}

/** Um produto ou serviço da loja, como aparece na apresentação da loja */
export interface ItemLoja { id: string; name: string; price: number | null; image: string | null; isService: boolean }

/** Uma avaliação recente da loja (quem avaliou fica anônimo aqui) */
export interface AvaliacaoLoja { rating: number; comment: string | null; createdAt: string }

export interface LojaPerfil {
    id: string; name: string; storeSlug: string; logo: string | null; category: string | null; ativa: boolean
    /** só o dono: pedidos da loja (sem os recusados) */ pedidos: number
    /** só o dono: conversas com clientes que já têm mensagem */ conversas: number
    /** capa da loja (bucket store-banners) */ capa: string | null
    /** nota média e quantas avaliações */ nota: number; avaliacoes: number
    /** quanto custa a partir de (menor preço da loja) */ precoDe: number | null
    /** quantos produtos e serviços a loja tem à venda */ totalProdutos: number; totalServicos: number
    /** os produtos da loja (sem as promoções), com foto primeiro */ produtos: ItemLoja[]
    /** os serviços da loja (sem as promoções), com foto primeiro */ servicos: ItemLoja[]
    /** a avaliação mais recente (a que tem comentário, se houver) */ avaliacao: AvaliacaoLoja | null
    /** entrega: se a loja entrega, se é grátis (e a taxa), se tem retirada e o tempo de preparo em minutos */
    entrega: { faz: boolean; gratis: boolean; taxa: number | null; retirada: boolean; tempoMin: number | null; tempoMax: number | null }
    /** as promoções da loja (combos e produtos com desconto), com o mesmo formato da vitrine da home */
    promocoes: PromocaoLoja[]
}

/** Uma promoção da loja, do mesmo jeito que a vitrine da home mostra */
export interface PromocaoLoja { id: string; name: string; slug: string; image: string | null; price: number; compareAt: number; descontoPct: number; isCombo: boolean; items: { name: string; image: string | null; quantity: number }[]; comboImageUploaded: boolean }

export interface VeiculoPerfil { tipo: string | null; marca: string | null; modelo: string | null; cor: string | null; foto: string | null }

export interface DadosPerfil {
    carregando: boolean
    naoEncontrado: boolean
    perfil: any | null
    /** true quando quem olha é o próprio dono (e ele não escolheu "ver como cliente") */
    dono: boolean
    /** o dono olhando a própria página como cliente */
    verComoCliente: boolean
    setVerComoCliente: (v: boolean) => void
    lojas: LojaPerfil[]
    veiculo: VeiculoPerfil | null
    /** seguidores e seguindo (contagem pública) */
    seguidores: number
    seguindo: number
    /** visitas: o que o perfil já tinha, mais esta visita quando conta (ver trackProfileVisit) */
    visitas: number
    servicos: ItemPerfil[]
    aVenda: ItemPerfil[]
    publicacoes: ItemPerfil[]
    recarregar: () => void
    /** o que o dono escolheu ocultar para visitantes: chave = false (blocos e cada loja, "loja:<id>") */
    blocos: Record<string, any>
    alternarBloco: (chave: string, mostrar: boolean) => Promise<void>
}

const imgProduto = (p: string | null) => (p ? supabase.storage.from('product-images').getPublicUrl(p).data.publicUrl : null)
const imgLoja = (p: string | null) => (p ? supabase.storage.from('store-logos').getPublicUrl(p).data.publicUrl : null)
const imgCarro = (p: string | null) => (p ? (p.startsWith('http') ? p : supabase.storage.from('driver-car-photos').getPublicUrl(p).data.publicUrl) : null)

function paraItem(r: any): ItemPerfil {
    return { id: r.id, name: r.name, slug: r.slug, price: r.price == null ? null : Number(r.price), imagem: imgProduto(r.image_url), usado: !!r.is_used, criadoEm: r.created_at }
}

const COLUNAS_ITEM = 'id, name, slug, price, image_url, is_used, created_at'

export function useDadosPerfil(slug: string): DadosPerfil {
    const { userId } = useProfile()
    const [carregando, setCarregando] = useState(true)
    const [naoEncontrado, setNaoEncontrado] = useState(false)
    const [perfil, setPerfil] = useState<any | null>(null)
    const [lojas, setLojas] = useState<LojaPerfil[]>([])
    const [veiculo, setVeiculo] = useState<VeiculoPerfil | null>(null)
    const [servicos, setServicos] = useState<ItemPerfil[]>([])
    const [aVenda, setAVenda] = useState<ItemPerfil[]>([])
    const [publicacoes, setPublicacoes] = useState<ItemPerfil[]>([])
    const [verComoCliente, setVerComoCliente] = useState(false)
    // ?cliente=1 abre o perfil já como o cliente vê (lido depois de montar, para não quebrar a hidratação)
    useEffect(() => { if (new URLSearchParams(window.location.search).get('cliente') === '1') setVerComoCliente(true) }, [])
    const [versao, setVersao] = useState(0)
    const [seguidores, setSeguidores] = useState(0)
    const [blocos, setBlocos] = useState<Record<string, any>>({})
    const [seguindo, setSeguindo] = useState(0)
    const [visitas, setVisitas] = useState(0)

    const recarregar = useCallback(() => setVersao((v) => v + 1), [])

    useEffect(() => {
        let vivo = true
        ;(async () => {
            setCarregando(true)
            const { data: p } = await supabase.from('profiles').select(PROFILE_PUBLIC_SELECT).eq('profileSlug', slug).maybeSingle()
            if (!vivo) return
            if (!p) { setNaoEncontrado(true); setCarregando(false); return }
            const pr: any = p
            const souDono = !!userId && userId === pr.id

            const [{ data: lj }, { data: veh }, { data: svc }, { data: ven }, { data: pub }, seguidoresRes, seguindoRes] = await Promise.all([
                supabase.from('stores').select(STORE_PUBLIC_SELECT).eq('owner_id', pr.id),
                supabase.from('driver_vehicles').select('vehicle_kind, car_brand, car_model, car_color, car_photo_url').eq('driver_id', pr.id).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
                supabase.from('products').select(COLUNAS_ITEM).eq('owner_id', pr.id).is('store_id', null).eq('listing_type', 'service_offer').eq('is_active', true).order('created_at', { ascending: false }),
                supabase.from('products').select(COLUNAS_ITEM).eq('owner_id', pr.id).is('store_id', null).eq('listing_type', 'desapego').eq('is_active', true).order('created_at', { ascending: false }),
                // publicações da pessoa vêm das cópias em flash (o flash é a fonte; a publicação original segue intacta)
                supabase.from('flashes').select('id, content, media_url, media_type, created_at').eq('author_id', pr.id).is('store_id', null).not('origin_publication_id', 'is', null).order('created_at', { ascending: false }),
                supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', pr.id),
                supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', pr.id),
            ])
            if (!vivo) return

            let todasLojas: LojaPerfil[] = ((lj as any[]) || []).map((l) => ({
                id: l.id, name: l.name, storeSlug: l.storeSlug, logo: imgLoja(l.logo_url), category: l.category || null, ativa: !!l.is_active, pedidos: 0, conversas: 0,
                capa: l.banner_url ? supabase.storage.from('store-banners').getPublicUrl(l.banner_url).data.publicUrl : null,
                nota: Number(l.ratings_avg || 0), avaliacoes: Number(l.ratings_count || 0), precoDe: null, totalProdutos: 0, totalServicos: 0, produtos: [], servicos: [], avaliacao: null,
                entrega: {
                    faz: !!l.accepts_delivery,
                    gratis: !!l.accepts_delivery && Number(l.delivery_fee || 0) === 0,
                    taxa: l.accepts_delivery && Number(l.delivery_fee || 0) > 0 ? Number(l.delivery_fee) : null,
                    retirada: !!l.accepts_pickup,
                    tempoMin: l.prep_time_min != null ? Number(l.prep_time_min) : null,
                    tempoMax: l.prep_time_max != null ? Number(l.prep_time_max) : null,
                },
                promocoes: [],
            }))
            if (souDono && todasLojas.length) {
                // contagens só para o dono: pedidos que ainda andam e conversas que já têm mensagem
                const ids = todasLojas.map((l) => l.id)
                const [{ data: ped }, { data: con }] = await Promise.all([
                    supabase.from('orders').select('store_id').in('store_id', ids).neq('status', 'rejected'),
                    supabase.from('conversations').select('store_id').in('store_id', ids).not('last_message_at', 'is', null),
                ])
                if (!vivo) return
                const contar = (linhas: any[] | null) => {
                    const m = new Map<string, number>()
                    for (const r of linhas || []) m.set(r.store_id, (m.get(r.store_id) || 0) + 1)
                    return m
                }
                const pm = contar(ped as any[]), cm = contar(con as any[])
                todasLojas = todasLojas.map((l) => ({ ...l, pedidos: pm.get(l.id) || 0, conversas: cm.get(l.id) || 0 }))
            }
            // apresentação de cada loja: capa, nota, preços, destaques e a avaliação mais recente (visível a todos)
            if (todasLojas.length) {
                const ids = todasLojas.map((l) => l.id)
                const [{ data: itens }, { data: avals }] = await Promise.all([
                    supabase.from('products').select('id, name, slug, price, compare_at_price, description, category, is_combo, combo_image_uploaded, image_url, store_id, type, created_at').in('store_id', ids).eq('is_active', true).order('created_at', { ascending: false }),
                    supabase.from('product_reviews').select('store_id, rating, comment, created_at').in('store_id', ids).order('created_at', { ascending: false }).limit(200),
                ])
                if (!vivo) return
                const porLoja = new Map<string, any[]>()
                for (const it of (itens as any[]) || []) porLoja.set(it.store_id, [...(porLoja.get(it.store_id) || []), it])
                const avalPorLoja = new Map<string, any[]>()
                for (const a of (avals as any[]) || []) avalPorLoja.set(a.store_id, [...(avalPorLoja.get(a.store_id) || []), a])
                todasLojas = todasLojas.map((l) => {
                    const lista = porLoja.get(l.id) || []
                    const servicos = lista.filter((i) => i.type === 'service')
                    const produtos = lista.filter((i) => i.type !== 'service')
                    const precos = lista.map((i) => Number(i.price)).filter((p) => p > 0)
                    const av = avalPorLoja.get(l.id) || []
                    const nota = av.length ? av.reduce((s, a) => s + Number(a.rating || 0), 0) / av.length : 0
                    const comComentario = av.find((a) => (a.comment || '').trim())
                    const recente = comComentario || av[0] || null
                    // promoções: a MESMA regra do catálogo (desconto, combo ou categoria Promoções); ficam fora dos destaques para não repetir
                    const promos = lista.filter((i) => i.type !== 'service' && (i.is_combo || isPromoProduct(i)))
                    const promoIds = new Set(promos.map((i) => i.id))
                    const promocoes: PromocaoLoja[] = promos.slice(0, 8).map((i) => {
                        const info = promoInfoOf(i)
                        const preco = Number(i.price)
                        return {
                            id: i.id, name: i.name, slug: i.slug, image: imgProduto(i.image_url), price: preco,
                            compareAt: info ? info.old : preco, descontoPct: info ? info.pct : 0,
                            isCombo: !!i.is_combo, items: [], comboImageUploaded: !!i.combo_image_uploaded,
                        }
                    })
                    // destaques: o que não é promoção, com foto primeiro
                    const comFotoPrimeiro = (a: any, b: any) => Number(!!b.image_url) - Number(!!a.image_url)
                    const comoItem = (i: any): ItemLoja => ({ id: i.id, name: i.name, price: i.price == null ? null : Number(i.price), image: imgProduto(i.image_url), isService: i.type === 'service' })
                    const produtosLoja = lista.filter((i) => i.type !== 'service' && !promoIds.has(i.id)).sort(comFotoPrimeiro).map(comoItem)
                    const servicosLoja = lista.filter((i) => i.type === 'service' && !promoIds.has(i.id)).sort(comFotoPrimeiro).map(comoItem)
                    return {
                        ...l,
                        promocoes,
                        nota, avaliacoes: av.length,
                        precoDe: precos.length ? Math.min(...precos) : null,
                        totalProdutos: produtos.length, totalServicos: servicos.length,
                        produtos: produtosLoja,
                        servicos: servicosLoja,
                        avaliacao: recente ? { rating: Number(recente.rating || 0), comment: (recente.comment || '').trim() || null, createdAt: recente.created_at } : null,
                    }
                })
            }

            const v: any = veh
            setPerfil(pr)
            setBlocos((pr.profile_blocks ?? {}) as Record<string, any>)
            setSeguidores(seguidoresRes.count || 0)
            setSeguindo(seguindoRes.count || 0)
            setVisitas(pr.view_count || 0)
            // a visita conta uma vez por sessão (a própria pessoa e o dono não contam): mesma regra da v3
            if (!souDono) void trackProfileVisit(pr.id, userId).then((contou) => { if (contou && vivo) setVisitas((v) => v + 1) })
            setLojas(souDono ? todasLojas : todasLojas.filter((l) => l.ativa))
            setVeiculo(v ? { tipo: v.vehicle_kind || null, marca: v.car_brand || null, modelo: v.car_model || null, cor: v.car_color || null, foto: imgCarro(v.car_photo_url) } : null)
            setServicos(((svc as any[]) || []).map(paraItem))
            setAVenda(((ven as any[]) || []).map(paraItem))
            setPublicacoes(((pub as any[]) || []).map((f) => ({
                id: f.id,
                name: (f.content || '').split('\n')[0].trim() || 'Publicação',
                slug: '',
                price: null,
                imagem: mediaSrc({ kind: 'flash', mediaUrl: f.media_url, mediaType: f.media_type } as never),
                usado: false,
                criadoEm: f.created_at,
            })))
            setCarregando(false)
        })()
        return () => { vivo = false }
    }, [slug, userId, versao])

    /** liga/desliga um bloco (ou uma loja) para os visitantes; grava em profile_blocks e volta atrás se falhar */
    const alternarBloco = useCallback(async (chave: string, mostrar: boolean) => {
        if (!userId) return
        const antes = blocos
        const proximo = { ...blocos, [chave]: mostrar }
        setBlocos(proximo)
        const { error } = await saveOwnProfile(supabase, userId, { profile_blocks: proximo })
        if (error) { setBlocos(antes); toast.error('Não deu para mudar agora. Tente de novo.') }
    }, [blocos, userId])

    const dono = !!perfil && !!userId && userId === perfil.id && !verComoCliente

    return { carregando, naoEncontrado, perfil, dono, verComoCliente, setVerComoCliente, lojas, veiculo, seguidores, seguindo, visitas, servicos, aVenda, publicacoes, recarregar, blocos, alternarBloco }
}
