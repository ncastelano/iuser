'use client'
// Serviços disponíveis na v4 (/homepage/servicos-disponiveis): serviços de LOJAS (type service, de loja ativa) e de PESSOAS
// (service_offer, sem loja), no mesmo cartão. Filtro Todos · Profissionais · Lojas e busca. Tocar abre a página v4 do serviço.
// Mesma regra de dados da lista v3 (src/app/(main)/servicos-disponiveis).
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Search, Store as StoreIcon, UserRound, Wrench } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
type Tipo = 'todos' | 'profissionais' | 'lojas'

interface Servico { id: string; slug: string; nome: string; dono: string; donoNome: string; tipo: 'loja' | 'pessoa'; preco: number | null; foto: string | null; vistas: number }

const publicUrl = (bucket: string, p: string | null) => (!p ? null : p.startsWith('http') ? p : supabase.storage.from(bucket).getPublicUrl(p).data.publicUrl)
const reais = (v: number | null) => (v == null ? 'Valor a combinar' : `R$ ${Number(v).toFixed(2).replace('.', ',')}`)

export default function ServicosV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [lista, setLista] = useState<Servico[] | null>(null)
    const [tipo, setTipo] = useState<Tipo>('todos')
    const [busca, setBusca] = useState('')

    useEffect(() => {
        let vivo = true
        const cols = 'id, name, slug, image_url, price, view_count, store_id, owner_id'
        const ativo = 'is_active.is.null,is_active.eq.true'
        const carregar = async () => {
            const [{ data: lojaRows }, { data: pessoaRows }] = await Promise.all([
                supabase.from('products').select(`${cols}, stores!inner(storeSlug, name, is_active)`)
                    .eq('listing_type', 'sale').eq('type', 'service').eq('stores.is_active', true).or(ativo)
                    .order('view_count', { ascending: false }).limit(300),
                supabase.from('products').select(cols).eq('listing_type', 'service_offer').is('store_id', null).or(ativo)
                    .order('view_count', { ascending: false }).limit(150),
            ])
            const donos = [...new Set(((pessoaRows as any[]) || []).map((r) => r.owner_id).filter(Boolean))] as string[]
            const perfis = new Map<string, { slug: string; nome: string }>()
            if (donos.length) {
                const { data } = await supabase.from('profiles').select('id, name, profileSlug').in('id', donos)
                for (const p of (data as any[]) || []) perfis.set(p.id, { slug: p.profileSlug, nome: p.name || p.profileSlug })
            }
            const out: Servico[] = []
            for (const r of (lojaRows as any[]) || []) {
                if (!r.stores) continue
                out.push({ id: r.id, slug: r.slug, nome: r.name, dono: r.stores.storeSlug, donoNome: r.stores.name, tipo: 'loja', preco: r.price != null ? Number(r.price) : null, foto: publicUrl('product-images', r.image_url), vistas: Number(r.view_count) || 0 })
            }
            for (const r of (pessoaRows as any[]) || []) {
                const p = perfis.get(r.owner_id)
                if (!p) continue
                out.push({ id: r.id, slug: r.slug, nome: r.name, dono: p.slug, donoNome: p.nome, tipo: 'pessoa', preco: null, foto: publicUrl('product-images', r.image_url), vistas: Number(r.view_count) || 0 })
            }
            return out
        }
        carregar().then((l) => { if (vivo) setLista(l) }).catch(() => { if (vivo) setLista([]) })
        return () => { vivo = false }
    }, [])

    const visiveis = useMemo(() => {
        const t = busca.trim().toLowerCase()
        return (lista || [])
            .filter((s) => tipo === 'todos' || (tipo === 'profissionais' ? s.tipo === 'pessoa' : s.tipo === 'loja'))
            .filter((s) => !t || s.nome.toLowerCase().includes(t) || s.donoNome.toLowerCase().includes(t))
            .sort((a, b) => b.vistas - a.vistas)
    }, [lista, tipo, busca])

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-black">Serviços disponíveis</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>{lista ? `${visiveis.length} ${visiveis.length === 1 ? 'serviço' : 'serviços'}` : 'Carregando…'}</p>
                </div>
            </div>

            <label className="h-11 rounded-full flex items-center gap-2 px-4" style={{ background: cor.cinza }}>
                <Search size={16} style={{ color: cor.sub }} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar serviço ou profissional" className="flex-1 bg-transparent outline-none text-[14px] font-semibold" style={{ color: cor.texto }} />
            </label>

            <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                {([['todos', 'Todos'], ['profissionais', 'Profissionais'], ['lojas', 'Lojas']] as [Tipo, string][]).map(([id, label]) => (
                    <button key={id} type="button" onClick={() => setTipo(id)} className="flex-shrink-0 h-9 px-3.5 rounded-full text-[12.5px] font-black" style={tipo === id ? { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' } : { background: cor.cinza, color: cor.texto }}>{label}</button>
                ))}
            </div>

            {lista === null && <Esqueleto className="h-[260px] w-full rounded-3xl" />}

            {lista !== null && visiveis.length === 0 && (
                <div className="rounded-3xl p-5 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[13.5px] font-black">Nenhum serviço encontrado</p>
                </div>
            )}

            {visiveis.length > 0 && (
                <div className="flex flex-col gap-2">
                    {visiveis.map((s) => (
                        <button key={`${s.tipo}-${s.id}`} type="button" onClick={() => router.push(`/homepage/${s.dono}/${s.slug}`)} className="rounded-2xl p-2.5 flex items-center gap-3 text-left" style={{ background: cor.cinza }}>
                            <span className="w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: cor.borda }}>
                                {s.foto ? <img src={s.foto} alt="" className="w-full h-full object-cover" /> : <Wrench size={18} style={{ color: cor.sub }} />}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[14px] font-black truncate" style={{ color: cor.texto }}>{s.nome}</span>
                                <span className="flex items-center gap-1 text-[12px] font-semibold truncate" style={{ color: cor.sub }}>
                                    {s.tipo === 'loja' ? <StoreIcon size={11} /> : <UserRound size={11} />} {s.donoNome}
                                </span>
                                <span className="block text-[12px] font-black" style={{ color: s.preco != null ? LARANJA : cor.sub }}>{reais(s.preco)}</span>
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
