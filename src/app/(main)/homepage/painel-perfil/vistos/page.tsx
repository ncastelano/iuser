// /homepage/painel-perfil/vistos — tudo o que a pessoa abriu: lojas, perfis, produtos, publicações e flashes (v4).
// Vem da função my_recent_views (só o que é dela, do mais recente ao mais antigo, sem repetir).
'use client'
import { Fragment, useEffect, useState } from 'react'
import { Zap, User, Store, Tag, Newspaper } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useRouter } from '@/v4/useRouterV4'
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import { Esqueleto } from '@/v4/Esqueleto'

type Tipo = 'store' | 'profile' | 'product' | 'publication' | 'flash'
type Visto = { tipo: Tipo; id: string; nome: string; slug?: string; preco?: number; imagem?: string | null; loja?: string; donoSlug?: string; dono?: string; em?: string }

// Dia no fuso de Porto Velho (o do iUser): AAAA-MM-DD, para agrupar a lista por dia.
const TZ = 'America/Porto_Velho'
function diaKey(iso?: string | null): string {
    return iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ }) : 'antes'
}
function rotuloDia(iso: string | undefined, hoje: string, ontem: string): string {
    const k = diaKey(iso)
    if (k === hoje) return 'Hoje'
    if (k === ontem) return 'Ontem'
    if (!iso) return 'Antes'
    const txt = new Date(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ })
    return txt.charAt(0).toUpperCase() + txt.slice(1)
}

const ROTULO: Record<Tipo, string> = { store: 'Loja', profile: 'Perfil', product: 'Produto', publication: 'Publicação', flash: 'Flash' }
// Cada categoria tem o seu ícone e o seu canto da foto (o ícone fica colado na imagem).
const ICONE: Record<Tipo, { icone: typeof Zap; pos: string }> = {
    flash: { icone: Zap, pos: '-top-1 -left-1' },
    profile: { icone: User, pos: '-bottom-1 -right-1' },
    store: { icone: Store, pos: '-bottom-1 -left-1' },
    product: { icone: Tag, pos: '-top-1 -right-1' },
    publication: { icone: Newspaper, pos: '-top-1 left-1/2 -translate-x-1/2' },
}
const COR: Record<Tipo, string> = { store: '#f97316', profile: '#8b5cf6', product: '#10b981', publication: '#a855f7', flash: '#eab308' }
// bucket de cada imagem: o caminho guardado no banco vira endereço público; um endereço completo é usado como está
const BUCKET: Partial<Record<Tipo, string>> = { product: 'product-images', publication: 'product-images', store: 'store-logos', profile: 'avatars' }

function urlImagem(v: Visto): string | null {
    if (!v.imagem) return null
    if (v.imagem.startsWith('http')) return v.imagem
    const bucket = BUCKET[v.tipo]
    return bucket ? supabase.storage.from(bucket).getPublicUrl(v.imagem).data.publicUrl : null
}

function destino(v: Visto): string {
    if (v.tipo === 'flash') return `/flash?de=${v.id}`
    if (v.tipo === 'profile' || v.tipo === 'store') return `/${v.slug}`
    return `/${v.donoSlug}/${v.slug}`
}

export default function V4VistosPerfil() {
    const { userId } = useProfile()
    const router = useRouter()
    const [itens, setItens] = useState<Visto[] | null>(null)
    const [filtro, setFiltro] = useState<'todos' | Tipo>('todos')
    const [busca, setBusca] = useState('')

    const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const termo = semAcento(busca.trim())
    const visiveis = (itens || []).filter((v) => {
        if (filtro !== 'todos' && v.tipo !== filtro) return false
        if (!termo) return true
        return semAcento([v.nome, v.loja, v.dono].filter(Boolean).join(' ')).includes(termo)
    })
    const contagem = (t: 'todos' | Tipo) => (itens || []).filter((v) => t === 'todos' || v.tipo === t).length
    const FILTROS: { id: 'todos' | Tipo; rotulo: string }[] = [
        { id: 'todos', rotulo: 'Todos' },
        { id: 'store', rotulo: 'Lojas' },
        { id: 'profile', rotulo: 'Perfis' },
        { id: 'product', rotulo: 'Produtos' },
        { id: 'flash', rotulo: 'Flashes' },
    ]

    useEffect(() => {
        if (!userId) return
        let vivo = true
        void (async () => {
            const { data, error } = await supabase.rpc('my_recent_views', { p_limit: 60 })
            if (!vivo) return
            setItens(error ? [] : ((data || []) as Visto[]))
        })()
        return () => { vivo = false }
    }, [userId])

    return (
        <SecaoPainelV4 titulo="Vistos recentemente">
            {itens !== null && itens.length > 0 && (
                <div className="flex flex-col gap-2.5 mb-3">
                    <input
                        type="search"
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                        placeholder="Buscar nos vistos (nome, loja, autor)"
                        className="w-full h-10 rounded-xl px-3 text-[13px] font-semibold outline-none"
                        style={{ background: 'rgba(127,127,127,0.12)' }}
                    />
                    <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                        {FILTROS.map((f) => {
                            const ativo = filtro === f.id
                            const n = contagem(f.id)
                            return (
                                <button key={f.id} onClick={() => setFiltro(f.id)} disabled={f.id !== 'todos' && n === 0}
                                    className="flex-shrink-0 h-8 px-3 rounded-full text-[12px] font-black transition active:scale-95 disabled:opacity-40"
                                    style={ativo ? { background: '#f97316', color: '#fff' } : { background: 'rgba(127,127,127,0.14)' }}>
                                    {f.rotulo} <span className="opacity-70">{n}</span>
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}
            {itens === null ? (
                <div className="grid grid-cols-2 gap-3"><Esqueleto className="h-40 rounded-2xl" /><Esqueleto className="h-40 rounded-2xl" /></div>
            ) : itens.length === 0 ? (
                <p className="text-sm opacity-70 mt-6 text-center">Você ainda não abriu nada no iUser.</p>
            ) : visiveis.length === 0 ? (
                <p className="text-sm opacity-70 mt-6 text-center">Nada encontrado com esse filtro ou busca.</p>
            ) : (
                <div className="flex flex-col gap-2">
                    {visiveis.map((v, i) => {
                        const img = urlImagem(v)
                        const cor = COR[v.tipo]
                        const redonda = v.tipo === 'profile' || v.tipo === 'store'
                        // coisas com valor (produto, publicação, loja): a foto vai para a direita
                        const fotoNaDireita = v.tipo === 'product' || v.tipo === 'publication' || v.tipo === 'store'
                        const Icone = ICONE[v.tipo].icone
                        const hoje = diaKey(new Date().toISOString())
                        const ontem = diaKey(new Date(Date.now() - 86400000).toISOString())
                        const diaAtual = diaKey(v.em)
                        const mudouDia = i === 0 || diaKey(visiveis[i - 1].em) !== diaAtual
                        const cabecalhoDia = mudouDia ? (
                            <p className="text-[11px] font-black uppercase tracking-wide opacity-60 mt-2 first:mt-0">{rotuloDia(v.em, hoje, ontem)}</p>
                        ) : null
                        const titulo = v.tipo === 'flash' ? (v.dono || 'Flash') : v.nome
                        const sub = v.tipo === 'flash' ? v.nome : (v.tipo === 'product' || v.tipo === 'publication')
                            ? [v.preco ? `R$ ${Number(v.preco).toFixed(2).replace('.', ',')}` : '', v.loja].filter(Boolean).join(' · ')
                            : ''
                        return (
                            <Fragment key={`${v.tipo}-${v.id}`}>
                            {cabecalhoDia}
                            <button onClick={() => router.push(destino(v))} className={`relative flex items-center gap-3 text-left rounded-xl p-2 transition active:scale-[0.99] ${fotoNaDireita ? 'flex-row-reverse' : ''}`} style={{ background: 'rgba(127,127,127,0.12)' }}>
                                <span className="relative flex-shrink-0 w-14 h-14">
                                <span className={`relative flex-shrink-0 w-14 h-14 overflow-hidden flex items-center justify-center ${redonda ? 'rounded-full' : 'rounded-lg'}`} style={{ background: v.tipo === 'flash' ? `linear-gradient(135deg, ${cor}55, #6366f155)` : 'rgba(127,127,127,0.18)' }}>
                                    {img ? (
                                        <img src={img} alt="" className="w-full h-full object-cover" />
                                    ) : (
                                        <span className="text-[13px] font-black opacity-80">{v.nome.slice(0, 1).toUpperCase()}</span>
                                    )}
                                </span>
                                <span aria-label={ROTULO[v.tipo]} title={ROTULO[v.tipo]} className={`absolute w-5 h-5 rounded-full flex items-center justify-center text-white shadow-sm ${ICONE[v.tipo].pos}`} style={{ background: cor, border: '2px solid #fff' }}>
                                    <Icone size={10} />
                                </span>
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[13px] font-black truncate">{titulo}</span>
                                    {sub && <span className="block text-[11.5px] font-semibold opacity-75 truncate mt-0.5">{sub}</span>}
                                </span>
                            </button>
                            </Fragment>
                        )
                    })}
                </div>
            )}
        </SecaoPainelV4>
    )
}
