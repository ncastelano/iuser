'use client'
// Cursos e produtos digitais na v4 (/homepage/digitais). Mesma fonte da v3 (loadDigitalShowcase, SHOWCASE_FILTERS): busca, filtro por
// tipo e cartões. Tocar num cartão abre o produto na v4 (/homepage/<loja>/<produto>). Só o desenho muda.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, GraduationCap, Search, X } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { loadDigitalShowcase, SHOWCASE_FILTERS, type ShowcaseItem } from '@/modules/digital'
import Outdoor from '@/components/outdoor/Outdoor'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

export default function DigitaisV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [itens, setItens] = useState<ShowcaseItem[] | null>(null)
    const [busca, setBusca] = useState('')
    const [buscaAtrasada, setBuscaAtrasada] = useState('')
    const [filtro, setFiltro] = useState('todos')

    // ?tipo=<filtro> vem do "Ver todos" da vitrine; lido depois de montar para não quebrar a hidratação
    useEffect(() => {
        const t = new URLSearchParams(window.location.search).get('tipo')
        if (t && SHOWCASE_FILTERS.some((f) => f.id === t)) setFiltro(t)
    }, [])
    useEffect(() => { const t = setTimeout(() => setBuscaAtrasada(busca), 250); return () => clearTimeout(t) }, [busca])
    useEffect(() => {
        let vivo = true
        loadDigitalShowcase(100, buscaAtrasada).then((r) => { if (vivo) setItens(r) }).catch(() => { if (vivo) setItens([]) })
        return () => { vivo = false }
    }, [buscaAtrasada])

    const tipos = SHOWCASE_FILTERS.find((f) => f.id === filtro)?.kinds ?? null
    const mostrados = useMemo(() => (itens || []).filter((p) => !tipos || tipos.includes(p.kind)), [itens, tipos])
    const contar = (id: string) => {
        const k = SHOWCASE_FILTERS.find((f) => f.id === id)?.kinds ?? null
        return (itens || []).filter((p) => !k || k.includes(p.kind)).length
    }

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <div className="min-w-0">
                    <p className="text-[18px] font-black leading-tight">Cursos e produtos digitais</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Aulas, cursos, músicas, e-books e programas.</p>
                </div>
            </div>

            <label className="flex items-center gap-2 rounded-full px-4 h-12" style={{ background: cor.cinza }}>
                <Search size={17} style={{ color: cor.sub }} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar curso, aula ou loja" className="flex-1 bg-transparent outline-none text-[14px] font-semibold" style={{ color: cor.texto }} />
                {busca && <button type="button" onClick={() => setBusca('')} aria-label="Limpar busca" style={{ color: cor.sub }}><X size={16} /></button>}
            </label>

            {!busca && <Outdoor kind="digitais" />}

            <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4" style={{ scrollbarWidth: 'none' }}>
                {SHOWCASE_FILTERS.map((f) => {
                    const ligado = filtro === f.id
                    return (
                        <button key={f.id} type="button" onClick={() => setFiltro(f.id)} className="h-10 px-4 rounded-full text-[13px] font-black whitespace-nowrap flex items-center gap-1.5 transition"
                            style={ligado ? { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' } : { background: cor.cinza, color: cor.texto }}>
                            {f.label} {itens && <span className="text-[11px] opacity-80">{contar(f.id)}</span>}
                        </button>
                    )
                })}
            </div>

            {itens === null ? (
                <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3].map((i) => <Esqueleto key={i} className="h-[210px] rounded-2xl" />)}</div>
            ) : mostrados.length === 0 ? (
                <div className="rounded-3xl p-8 text-center flex flex-col items-center gap-2" style={{ background: cor.cinza }}>
                    <GraduationCap size={30} style={{ color: cor.sub }} />
                    <p className="text-[14px] font-black">{busca || filtro !== 'todos' ? 'Nada encontrado' : 'Ainda não há produtos digitais'}</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>{busca || filtro !== 'todos' ? 'Tente outra busca ou outro filtro.' : 'Quando uma loja publicar um curso ou e-book, ele aparece aqui.'}</p>
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-3">
                    {mostrados.map((p) => (
                        <button key={p.id} type="button" onClick={() => router.push(`/homepage/${p.storeSlug}/${p.slug}`)}
                            className="rounded-2xl overflow-hidden flex flex-col text-left active:scale-[0.98] transition" style={{ background: cor.cinza }}>
                            <span className="relative block w-full aspect-[4/3] flex-shrink-0" style={{ background: cor.borda }}>
                                {p.imageUrl && <img src={p.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}
                            </span>
                            <span className="flex flex-col gap-1 p-3">
                                <span className="text-[10.5px] font-black uppercase tracking-wider" style={{ color: LARANJA }}>{p.kind ? String(p.kind).replace(/_/g, ' ') : 'Digital'}</span>
                                <span className="text-[13px] font-black leading-snug line-clamp-2" style={{ color: cor.texto }}>{p.name}</span>
                                <span className="text-[11.5px] font-semibold truncate" style={{ color: cor.sub }}>{p.storeName}</span>
                                <span className="text-[13px] font-black mt-1" style={{ color: cor.texto }}>{p.price > 0 ? p.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'Grátis'}</span>
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
