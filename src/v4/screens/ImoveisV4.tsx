'use client'
// Imóveis para alugar na v4 (/homepage/imoveis). A mesma busca da v3 (filtros, ordem, preço do mês) e as mesmas ações; só o desenho muda.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Home, LayoutGrid, PawPrint, Plus, Search, Sofa, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { handleShareLink } from '@/lib/share'
import RentalCardView from '@/components/rentals/RentalCardView'
import Outdoor from '@/components/outdoor/Outdoor'
import { EMPTY_FILTERS, PROPERTY_TYPES, filterListings, shareText, type PropertyType, type RentalFilters } from '@/modules/rentals/domain'
import { loadRentalListings, type RentalCard } from '@/modules/rentals/load'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const PRECOS = [800, 1200, 1800, 2500, 4000]

export default function ImoveisV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [itens, setItens] = useState<RentalCard[] | null>(null)
    const [f, setF] = useState<RentalFilters>(EMPTY_FILTERS)

    useEffect(() => {
        let vivo = true
        loadRentalListings(supabase).then((r) => { if (vivo) setItens(r) }).catch(() => { if (vivo) setItens([]) })
        return () => { vivo = false }
    }, [])

    const mostrados = useMemo(() => filterListings(itens || [], f), [itens, f])
    const set = (p: Partial<RentalFilters>) => setF((atual) => ({ ...atual, ...p }))
    const alternarTipo = (t: PropertyType) => set({ types: f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t] })
    const alterou = JSON.stringify(f) !== JSON.stringify(EMPTY_FILTERS)

    const pilula = (ligado: boolean) => ligado
        ? { background: DEGRADE_LARANJA_VERMELHO, color: '#fff', border: `1px solid ${LARANJA}` }
        : { background: cor.cinza, color: cor.texto, border: '1px solid transparent' }
    const classePilula = 'flex-shrink-0 h-10 px-4 rounded-full text-[13px] font-black flex items-center gap-1.5 whitespace-nowrap transition active:scale-95'
    const seletor = { background: cor.cinza, color: cor.texto, border: 'none' } as const

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <label className="flex-1 min-w-0 flex items-center gap-2 px-4 h-12 rounded-full" style={{ background: cor.cinza }}>
                    <Search size={17} className="flex-shrink-0" style={{ color: cor.sub }} />
                    <input value={f.where} onChange={(e) => set({ where: e.target.value })} placeholder="Bairro ou cidade" className="flex-1 min-w-0 bg-transparent text-[14px] font-semibold outline-none" style={{ color: cor.texto }} />
                    {f.where && <button type="button" onClick={() => set({ where: '' })} aria-label="Limpar" style={{ color: cor.sub }}><X size={16} /></button>}
                </label>
            </div>

            <Outdoor kind="imoveis" />

            <div className="flex items-center gap-2 overflow-x-auto -mx-4 px-4" style={{ scrollbarWidth: 'none' }}>
                {([['mensal', 'Mensal'], ['temporada', 'Temporada']] as const).map(([k, rotulo]) => (
                    <button key={k} type="button" onClick={() => set({ kind: f.kind === k ? 'todos' : k })} className={classePilula} style={pilula(f.kind === k)}>{rotulo}</button>
                ))}
                <button type="button" onClick={() => set({ pets: !f.pets })} className={classePilula} style={pilula(f.pets)}><PawPrint size={14} /> Aceita pet</button>
                <button type="button" onClick={() => set({ furnished: !f.furnished })} className={classePilula} style={pilula(f.furnished)}><Sofa size={14} /> Mobiliado</button>
                <button type="button" onClick={() => set({ types: [] })} className={classePilula} style={pilula(f.types.length === 0)}><LayoutGrid size={14} /> Tudo</button>
                {PROPERTY_TYPES.map((t) => (
                    <button key={t.id} type="button" onClick={() => alternarTipo(t.id)} className={classePilula} style={pilula(f.types.includes(t.id))}>{t.label}</button>
                ))}
                <select value={f.maxPrice ?? ''} onChange={(e) => set({ maxPrice: e.target.value ? Number(e.target.value) : null })} className="flex-shrink-0 h-10 px-3 rounded-full text-[13px] font-black outline-none" style={seletor}>
                    <option value="">Qualquer preço</option>
                    {PRECOS.map((p) => <option key={p} value={p}>Até R$ {p.toLocaleString('pt-BR')}</option>)}
                </select>
                <select value={f.minBedrooms ?? ''} onChange={(e) => set({ minBedrooms: e.target.value ? Number(e.target.value) : null })} className="flex-shrink-0 h-10 px-3 rounded-full text-[13px] font-black outline-none" style={seletor}>
                    <option value="">Quartos</option>
                    {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+ quartos</option>)}
                </select>
                <select value={f.sort} onChange={(e) => set({ sort: e.target.value as RentalFilters['sort'] })} className="flex-shrink-0 h-10 px-3 rounded-full text-[13px] font-black outline-none" style={seletor}>
                    <option value="recentes">Mais recentes</option>
                    <option value="menor_preco">Menor preço</option>
                    <option value="maior_preco">Maior preço</option>
                </select>
                {alterou && <button type="button" onClick={() => setF(EMPTY_FILTERS)} className="flex-shrink-0 h-10 px-3 text-[13px] font-black" style={{ color: LARANJA }}>Limpar</button>}
            </div>

            <div className="flex items-center justify-between">
                <p className="text-[12px] font-black" style={{ color: cor.sub }}>{itens === null ? 'Buscando…' : `${mostrados.length} ${mostrados.length === 1 ? 'imóvel' : 'imóveis'}`}</p>
                <button type="button" onClick={() => router.push('/homepage/meus-imoveis')} className="text-[12px] font-black" style={{ color: LARANJA }}>Meus imóveis</button>
            </div>

            {itens === null ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{[0, 1].map((i) => <Esqueleto key={i} className="h-[260px] rounded-3xl" />)}</div>
            ) : mostrados.length === 0 ? (
                <div className="rounded-3xl p-8 text-center flex flex-col items-center gap-2" style={{ background: cor.cinza }}>
                    <Home size={34} style={{ color: cor.sub }} />
                    <p className="text-[14px] font-black">{itens.length === 0 ? 'Nenhum imóvel anunciado ainda' : 'Nenhum imóvel com esses filtros'}</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>{itens.length === 0 ? 'Seja o primeiro: anunciar leva poucos minutos.' : 'Tente outro bairro, preço ou tire algum filtro.'}</p>
                    {itens.length > 0 && alterou && <button type="button" onClick={() => setF(EMPTY_FILTERS)} className="mt-1 text-[12px] font-black" style={{ color: LARANJA }}>Limpar filtros</button>}
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {mostrados.map((l) => (
                        <RentalCardView
                            key={l.id}
                            l={l}
                            onOpen={() => router.push(`/homepage/imoveis/${l.slug}`)}
                            onShare={() => void handleShareLink({ title: l.title, text: shareText(l), url: `${window.location.origin}/imoveis/${l.slug}`, imageUrl: l.photos[0] || null })}
                        />
                    ))}
                </div>
            )}

            <button type="button" onClick={() => router.push('/homepage/anunciar-imovel')} className="h-14 w-full rounded-full flex items-center justify-center gap-2 text-white font-black text-[14px] transition active:scale-95" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                <Plus size={20} /> Anunciar imóvel
            </button>
        </div>
    )
}
