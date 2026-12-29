'use client'
import LogoLojaV4 from '@/v4/LogoLojaV4'
// Lista de lojas na v4 (/homepage/lojas). Usa o mesmo carregador da v3 (fetchStoreCards): só lojas ativas, com abertas primeiro
// (padrão), categoria, ordenação e busca. Tocar numa loja abre a página v4 dela.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Search, Star, Store as StoreIcon } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { fetchStoreCards, type StoreCardData } from '@/lib/storeCards'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
type Ordem = 'vistas' | 'recentes' | 'melhores'
const ORDENS: { id: Ordem; label: string }[] = [{ id: 'vistas', label: 'Mais vistas' }, { id: 'recentes', label: 'Recentes' }, { id: 'melhores', label: 'Melhor avaliadas' }]

export default function LojasV4({ destaque = false }: { destaque?: boolean }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [lojas, setLojas] = useState<StoreCardData[] | null>(null)
    const [categoria, setCategoria] = useState<string | null>(null)
    const [ordem, setOrdem] = useState<Ordem>(destaque ? 'melhores' : 'vistas')
    const [soAbertas, setSoAbertas] = useState(true)
    const [busca, setBusca] = useState('')

    useEffect(() => {
        let vivo = true
        fetchStoreCards({ limit: 300 }).then((l) => { if (vivo) setLojas(l) }).catch(() => { if (vivo) setLojas([]) })
        return () => { vivo = false }
    }, [])

    const categorias = useMemo(() => {
        const cont = new Map<string, number>()
        for (const l of lojas || []) if (l.category) cont.set(l.category, (cont.get(l.category) || 0) + 1)
        return [...cont.entries()].sort((a, b) => b[1] - a[1]).map(([nome, n]) => ({ nome, n }))
    }, [lojas])

    const visiveis = useMemo(() => {
        const t = busca.trim().toLowerCase()
        const lista = (lojas || []).filter((l) =>
            (!categoria || l.category === categoria) && (!soAbertas || l.open) && (!t || l.name.toLowerCase().includes(t)))
        const ordenada = [...lista]
        if (ordem === 'vistas') ordenada.sort((a, b) => b.views - a.views)
        else if (ordem === 'recentes') ordenada.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        else ordenada.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.ratingsCount - a.ratingsCount)
        // abertas primeiro, sem perder a ordem escolhida
        return ordenada.sort((a, b) => Number(b.open) - Number(a.open))
    }, [lojas, categoria, ordem, soAbertas, busca])

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-black">{destaque ? 'Lojas em destaque' : 'Lojas'}</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>{lojas ? `${visiveis.length} ${visiveis.length === 1 ? 'loja' : 'lojas'}` : 'Carregando…'}</p>
                </div>
            </div>

            <label className="h-11 rounded-full flex items-center gap-2 px-4" style={{ background: cor.cinza }}>
                <Search size={16} style={{ color: cor.sub }} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar loja" className="flex-1 bg-transparent outline-none text-[14px] font-semibold" style={{ color: cor.texto }} />
            </label>

            <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                <Chip ativo={soAbertas} onClick={() => setSoAbertas((v) => !v)} cor={cor}>Abertas agora</Chip>
                {ORDENS.map((o) => <Chip key={o.id} ativo={ordem === o.id} onClick={() => setOrdem(o.id)} cor={cor}>{o.label}</Chip>)}
            </div>

            {categorias.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                    <Chip ativo={categoria === null} onClick={() => setCategoria(null)} cor={cor}>Todas</Chip>
                    {categorias.map((c) => <Chip key={c.nome} ativo={categoria === c.nome} onClick={() => setCategoria(c.nome)} cor={cor}>{c.nome} · {c.n}</Chip>)}
                </div>
            )}

            {lojas === null && <Esqueleto className="h-[320px] w-full rounded-3xl" />}

            {lojas !== null && visiveis.length === 0 && (
                <div className="rounded-3xl p-5 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[13.5px] font-black">{soAbertas ? 'Nenhuma loja aberta agora com esse filtro' : 'Nenhuma loja encontrada'}</p>
                </div>
            )}

            {visiveis.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                    {visiveis.map((l) => (
                        <button key={l.id} type="button" onClick={() => router.push(`/homepage/${l.slug}`)} className="rounded-2xl p-3 flex flex-col items-center gap-2 text-center" style={{ background: cor.cinza }}>
                            <span className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center" style={{ background: cor.borda, border: `3px solid ${l.open ? '#22c55e' : '#ef4444'}` }}>
                                <LogoLojaV4 src={l.logo} nome={l.name} className="w-full h-full" />
                            </span>
                            <span className="w-full min-w-0">
                                <span className="block text-[13px] font-black truncate" style={{ color: cor.texto }}>{l.name}</span>
                                <span className="block text-[11px] font-semibold truncate" style={{ color: cor.sub }}>{l.category || 'Loja'}</span>
                            </span>
                            <span className="flex items-center gap-2 text-[11px] font-bold" style={{ color: cor.sub }}>
                                {l.rating != null && <span className="flex items-center gap-0.5"><Star size={11} fill="#eab308" color="#eab308" />{l.rating.toFixed(1).replace('.', ',')}</span>}
                                <span style={{ color: l.open ? '#16a34a' : '#dc2626' }}>{l.open ? 'Aberta' : 'Fechada'}</span>
                            </span>
                            {l.delivery && <span className="text-[11px] font-black" style={{ color: LARANJA }}>{l.delivery}</span>}
                        </button>
                    ))}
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
