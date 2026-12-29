'use client'
import LogoLojaV4 from '@/v4/LogoLojaV4'
import NomeProdutoV4 from '@/v4/NomeProdutoV4'
// Página de perfil e de loja na v4 (/homepage/<slug>). Descobre se o endereço é de uma PESSOA (profileSlug) ou de uma LOJA (storeSlug),
// mostra o cabeçalho e as listas: loja → produtos e serviços; pessoa → publicações e serviços. As regras são as mesmas da v3
// (OwnerClientPage/Profile/Store); aqui só muda a apresentação. Ações que ainda são da v3 (catálogo, produto) abrem a tela atual
// até cada uma ganhar versão v4.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, MapPin, Star, Store as StoreIcon, UserRound } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { Esqueleto } from '@/v4/Esqueleto'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import { mediaSrc } from '@/modules/flash/load'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

type Dono =
    | { tipo: 'loja'; id: string; slug: string; nome: string; imagem: string | null; descricao: string | null; categoria: string | null; nota: number | null; notas: number; ativa: boolean }
    | { tipo: 'pessoa'; id: string; slug: string; nome: string; imagem: string | null; descricao: string | null; nota: number | null; notas: number; ativa: boolean }

interface Item { id: string; name: string; slug: string; price: number | null; image_url: string | null; listing_type: string; type: string | null; description: string | null }

const publicUrl = (bucket: string, p: string | null) => (!p ? null : p.startsWith('http') ? p : supabase.storage.from(bucket).getPublicUrl(p).data.publicUrl)
const reais = (v: number | null) => (v == null ? 'a combinar' : `R$ ${v.toFixed(2).replace('.', ',')}`)

/** Acha o dono do endereço: primeiro como pessoa, depois como loja. Devolve null se não existe (ou é loja privada). */
async function acharDono(slug: string): Promise<Dono | null> {
    const { data: p } = await supabase.from('profiles').select('id, name, profileSlug, avatar_url, description, ratings_avg, ratings_count, is_active').eq('profileSlug', slug).maybeSingle()
    if (p) return { tipo: 'pessoa', id: p.id, slug: p.profileSlug, nome: p.name || p.profileSlug, imagem: publicUrl('avatars', p.avatar_url), descricao: p.description, nota: p.ratings_avg != null ? Number(p.ratings_avg) : null, notas: Number(p.ratings_count) || 0, ativa: p.is_active !== false }
    const { data: s } = await supabase.from('stores').select('id, name, storeSlug, logo_url, description, category, ratings_avg, ratings_count, is_active').eq('storeSlug', slug).maybeSingle()
    if (s) return { tipo: 'loja', id: s.id, slug: s.storeSlug, nome: s.name, imagem: publicUrl('store-logos', s.logo_url), descricao: s.description, categoria: s.category, nota: s.ratings_avg != null ? Number(s.ratings_avg) : null, notas: Number(s.ratings_count) || 0, ativa: s.is_active !== false }
    return null
}

// degradê laranja → vermelho da loja (botões Seguir e Ver catálogo, e os produtos sem foto)
const DEGRADE_LOJA = 'linear-gradient(135deg, #f97316, #dc2626)'

export default function PerfilLojaV4({ slug }: { slug: string }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [dono, setDono] = useState<Dono | null | undefined>(undefined)
    const [itens, setItens] = useState<Item[] | null>(null)
    const [pubsFlash, setPubsFlash] = useState<{ id: string; nome: string; descricao: string; foto: string | null }[]>([])
    const { userId } = useProfile()
    const [seguindo, setSeguindo] = useState(false)
    const [seguidores, setSeguidores] = useState<number | null>(null)
    const [trabalhando, setTrabalhando] = useState(false)

    useEffect(() => {
        let vivo = true
        setDono(undefined); setItens(null); setPubsFlash([])
        acharDono(slug).then(async (d) => {
            if (!vivo) return
            setDono(d)
            if (!d) { setItens([]); return }
            const { count } = await supabase.from('follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', d.id)
            if (vivo) setSeguidores(count ?? 0)
            const cols = 'id, name, slug, price, image_url, listing_type, type, description'
            const q = d.tipo === 'loja'
                ? supabase.from('products').select(cols).eq('store_id', d.id).eq('is_active', true).order('created_at', { ascending: false }).limit(60)
                : supabase.from('products').select(cols).eq('owner_id', d.id).is('store_id', null).eq('is_active', true).order('created_at', { ascending: false }).limit(60)
            const { data } = await q
            if (vivo) setItens((data as Item[]) || [])
            // publicações de pessoa = cópias em flash (o flash é a fonte; as publicações originais seguem intactas)
            if (d.tipo !== 'loja') {
                const { data: fl } = await supabase.from('flashes').select('id, content, media_url, media_type, created_at').eq('author_id', d.id).is('store_id', null).not('origin_publication_id', 'is', null).order('created_at', { ascending: false }).limit(60)
                if (vivo) setPubsFlash(((fl as any[]) || []).map((f) => ({
                    id: f.id,
                    nome: (f.content || '').split('\n')[0].trim() || 'Publicação',
                    descricao: (f.content || '').split('\n').slice(1).join(' ').trim(),
                    foto: mediaSrc({ kind: 'flash', mediaUrl: f.media_url, mediaType: f.media_type } as never),
                })))
            }
        })
        return () => { vivo = false }
    }, [slug])

    // quem eu sigo: só para quem entrou e não é o próprio dono
    useEffect(() => {
        if (!dono || !userId || dono.id === userId) { setSeguindo(false); return }
        supabase.from('follows').select('follower_id').eq('follower_id', userId).eq('following_id', dono.id).maybeSingle().then(({ data }) => setSeguindo(!!data))
    }, [dono, userId])

    const alternarSeguir = async () => {
        if (!userId) { router.push(`/login?redirect=${encodeURIComponent(`/homepage/${slug}`)}`); return }
        if (!dono || trabalhando) return
        setTrabalhando(true)
        try {
            if (seguindo) {
                const { error } = await supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', dono.id)
                if (error) throw error
                setSeguindo(false); setSeguidores((n) => Math.max(0, (n ?? 1) - 1))
            } else {
                const { error } = await supabase.from('follows').insert({ follower_id: userId, following_id: dono.id })
                if (error) throw error
                setSeguindo(true); setSeguidores((n) => (n ?? 0) + 1)
            }
        } catch (e: any) {
            toast.error('Não foi possível ' + (seguindo ? 'deixar de seguir' : 'seguir') + ': ' + (e?.message || 'tente de novo'))
        } finally {
            setTrabalhando(false)
        }
    }

    // conversa: a mesma RPC do botão da v3 (ChatContactButton); a pessoa ou a loja precisa aceitar conversas
    const conversar = async () => {
        if (!userId) { router.push(`/login?redirect=${encodeURIComponent(`/homepage/${slug}`)}`); return }
        if (!dono || trabalhando) return
        setTrabalhando(true)
        try {
            const { data, error } = await supabase.rpc('start_conversation', { p_owner_profile: dono.tipo === 'pessoa' ? dono.id : null, p_store: dono.tipo === 'loja' ? dono.id : null })
            if (error || !data) throw new Error(error?.message || 'Não foi possível abrir a conversa')
            router.push(`/conversas?c=${data}`)
        } catch (e: any) {
            toast.error(e?.message || 'Não foi possível abrir a conversa')
        } finally {
            setTrabalhando(false)
        }
    }

    if (dono === undefined) {
        return <div className="flex flex-col gap-3 pt-2"><Esqueleto className="h-[200px] w-full rounded-3xl" /><Esqueleto className="h-[120px] w-full rounded-3xl" /></div>
    }
    if (!dono) {
        return (
            <div className="rounded-3xl p-6 text-center mt-4" style={{ background: cor.cinza }}>
                <p className="text-[15px] font-black">Perfil ou loja não encontrado</p>
                <button type="button" onClick={() => router.push('/homepage')} className="mt-3 h-10 px-5 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Voltar ao início</button>
            </div>
        )
    }

    const eLoja = dono.tipo === 'loja'
    const produtos = (itens || []).filter((i) => i.listing_type === 'sale' && i.type !== 'service')
    const servicos = (itens || []).filter((i) => i.type === 'service' || i.listing_type === 'service_offer')
    // publicações de pessoa vêm das cópias em flash (pubsFlash); a loja não tem essa seção
    const publicacoes = eLoja ? [] : pubsFlash
    const ir = (path: string) => router.push(path)
    const dest = (item: Item) => `/homepage/${dono.slug}/${item.slug}`

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
            </div>

            <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <div className="flex items-center gap-3">
                    <span className="w-20 h-20 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: cor.borda, border: `3px solid ${eLoja ? (dono.ativa ? '#22c55e' : '#ef4444') : cor.borda}` }}>
                        {eLoja ? <LogoLojaV4 src={dono.imagem} nome={dono.nome} className="w-full h-full" /> : dono.imagem ? <img src={dono.imagem} alt="" className="w-full h-full object-cover" /> : <UserRound size={30} style={{ color: cor.sub }} />}
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-[18px] font-black leading-tight truncate">{dono.nome}</p>
                        <p className="text-[12px] font-semibold truncate" style={{ color: cor.sub }}>@{dono.slug}{eLoja && dono.categoria ? ` · ${dono.categoria}` : ''}</p>
                        <div className="flex items-center gap-2 mt-1 text-[12px] font-bold" style={{ color: cor.sub }}>
                            {dono.nota != null && dono.notas > 0 && <span className="flex items-center gap-1"><Star size={12} fill="#eab308" color="#eab308" />{dono.nota.toFixed(1).replace('.', ',')} ({dono.notas})</span>}
                            {eLoja && <span style={{ color: dono.ativa ? '#16a34a' : '#dc2626' }}>{dono.ativa ? 'Ativa' : 'Fora do ar'}</span>}
                        </div>
                    </div>
                </div>
                {dono.descricao && <p className="text-[13.5px] font-semibold leading-snug" style={{ color: cor.texto }}>{dono.descricao}</p>}
                {(userId === undefined || dono.id !== userId) && (
                    <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={alternarSeguir} disabled={trabalhando} className="h-11 rounded-full text-[13px] font-black disabled:opacity-60" style={seguindo ? { background: cor.borda, color: cor.texto } : { background: DEGRADE_LOJA, color: '#fff' }}>
                            {seguindo ? 'Seguindo' : 'Seguir'}{seguidores != null ? ` · ${seguidores}` : ''}
                        </button>
                        <button type="button" onClick={conversar} disabled={trabalhando} className="h-11 rounded-full text-[13px] font-black disabled:opacity-60" style={{ background: cor.borda, color: cor.texto }}>Conversar</button>
                    </div>
                )}
                {eLoja && (
                    <button type="button" onClick={() => ir(`/homepage/${dono.slug}/catalogo`)} className="h-11 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LOJA }}>Ver catálogo</button>
                )}
            </section>

            {itens === null && <Esqueleto className="h-[160px] w-full rounded-3xl" />}

            {eLoja && produtos.length > 0 && (
                <Secao titulo="Produtos" cor={cor}>
                    <Grade>
                        {produtos.map((p) => <CartaoProdutoV4 key={p.id} foto={publicUrl('product-images', p.image_url)} nome={p.name} preco={p.price} descricao={p.description} cor={cor} onClick={() => ir(dest(p))} />)}
                    </Grade>
                </Secao>
            )}

            {servicos.length > 0 && (
                <Secao titulo="Serviços" cor={cor}>
                    <Lista>
                        {servicos.map((s) => <Linha key={s.id} foto={publicUrl('product-images', s.image_url)} nome={s.name} sub={s.price ? reais(s.price) : 'valor a combinar'} cor={cor} onClick={() => ir(dest(s))} />)}
                    </Lista>
                </Secao>
            )}

            {!eLoja && publicacoes.length > 0 && (
                <Secao titulo="Publicações" cor={cor}>
                    <Grade>
                        {publicacoes.map((p) => <Cartao key={p.id} foto={p.foto} nome={p.nome} sub={p.descricao} cor={cor} onClick={() => ir(`/flash?de=${p.id}`)} />)}
                    </Grade>
                </Secao>
            )}

            {itens !== null && produtos.length === 0 && servicos.length === 0 && publicacoes.length === 0 && (
                <div className="rounded-3xl p-5 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[13.5px] font-black">Nada publicado ainda</p>
                </div>
            )}
        </div>
    )
}

function Secao({ titulo, cor, children }: { titulo: string; cor: { texto: string; sub: string }; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-2">
            <p className="text-[16px] font-black px-1" style={{ color: cor.texto }}>{titulo}</p>
            {children}
        </section>
    )
}

function Grade({ children }: { children: React.ReactNode }) {
    return <div className="grid grid-cols-2 gap-2.5">{children}</div>
}

function Lista({ children }: { children: React.ReactNode }) {
    return <div className="flex flex-col gap-2">{children}</div>
}

// Produto da loja (grade): imagem com bordas arredondadas nos quatro cantos (2/3 do card) e, embaixo, em área transparente,
// o valor (degradê verde) e a descrição em até duas linhas. Mesmo desenho dos cards de "Mais da loja" da página do produto.
function CartaoProdutoV4({ foto, nome, preco, descricao, cor, onClick }: { foto: string | null; nome: string; preco: number | null; descricao: string | null; cor: { cinza: string; borda: string; texto: string; sub: string }; onClick: () => void }) {
    const temPreco = preco != null && Number(preco) > 0
    return (
        <button type="button" onClick={onClick} className="w-full text-left flex flex-col" style={{ background: 'transparent' }}>
            <span className="block w-full relative rounded-2xl overflow-hidden flex-shrink-0" style={{ height: '152px', background: cor.borda }}>
                {foto
                    ? <img src={foto} alt="" className="w-full h-full object-cover" />
                    : <NomeProdutoV4 nome={nome} fundo={DEGRADE_LARANJA_VERMELHO} texto="#ffffff" className="w-full h-full" />}
            </span>
            <span className="block px-1 pt-1.5 pb-1 h-[88px] flex-shrink-0 flex flex-col overflow-hidden">
                {temPreco && (
                    <span className="block text-[16px] font-black leading-none" style={{ color: 'transparent', backgroundImage: 'linear-gradient(90deg, #14532d, #86efac)', WebkitBackgroundClip: 'text', backgroundClip: 'text' }}>{reais(preco)}</span>
                )}
                <span className="block text-[11px] font-semibold leading-snug mt-1 line-clamp-2" style={{ color: cor.texto }}>{descricao || ' '}</span>
            </span>
        </button>
    )
}

function Cartao({ foto, nome, sub, cor, onClick, valorNaImagem = false }: { foto: string | null; nome: string; sub: string; cor: { cinza: string; borda: string; texto: string; sub: string }; onClick: () => void; valorNaImagem?: boolean }) {
    // produto: o valor fica no canto inferior direito da imagem (amarelo, sobre uma pastilha escura para ler bem)
    const valorNoCanto = valorNaImagem && sub
    // produto sem foto: verde-floresta, nome em branco e valor amarelo
    const semFotoVerde = !foto && valorNoCanto
    const fundoCard = semFotoVerde ? DEGRADE_LOJA : cor.cinza
    return (
        <button type="button" onClick={onClick} className="rounded-2xl overflow-hidden text-left flex flex-col" style={{ background: fundoCard }}>
            <span className="w-full relative flex items-center justify-center" style={{ aspectRatio: '1 / 1', background: semFotoVerde ? DEGRADE_LOJA : cor.borda }}>
                {foto
                    ? <img src={foto} alt="" className="w-full h-full object-cover" />
                    : <NomeProdutoV4 nome={nome} fundo={semFotoVerde ? DEGRADE_LOJA : cor.borda} texto={semFotoVerde ? '#ffffff' : cor.texto} className="w-full h-full" />}
                {valorNoCanto && (
                    <span className="absolute left-2.5 bottom-2 text-[26px] font-black leading-none" style={{ color: 'transparent', backgroundImage: 'linear-gradient(90deg, #14532d, #86efac)', WebkitBackgroundClip: 'text', backgroundClip: 'text',  }}>{sub}</span>
                )}
            </span>
            {/* faixa de baixo: nome (com foto) e valor (quando não está na imagem); sem foto e com valor na imagem, não há faixa */}
            {(foto || (!valorNoCanto && sub)) && (
                <span className="p-2.5 flex flex-col gap-0.5">
                    {foto && <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{nome}</span>}
                    {!valorNoCanto && <span className="text-[12px] font-bold truncate" style={{ color: cor.sub }}>{sub}</span>}
                </span>
            )}
        </button>
    )
}

function Linha({ foto, nome, sub, cor, onClick }: { foto: string | null; nome: string; sub: string; cor: { cinza: string; borda: string; texto: string; sub: string }; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="rounded-2xl p-2.5 flex items-center gap-3 text-left" style={{ background: cor.cinza }}>
            <span className="w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: cor.borda }}>
                {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : <MapPin size={18} style={{ color: cor.sub }} />}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black truncate" style={{ color: cor.texto }}>{nome}</span>
                <span className="block text-[12px] font-bold truncate" style={{ color: cor.sub }}>{sub}</span>
            </span>
        </button>
    )
}
