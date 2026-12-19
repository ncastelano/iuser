'use client'
// Outdoor completo na v4 (/homepage/outdoor/<tipo>): a lista inteira de um Outdoor (lojas, pessoas, serviços, produtos, digitais, imóveis
// ou motoristas), na ordem e com os pontos que o banco calcula (get_outdoor). "Como pontua" abre as regras do tipo (loadOutdoorRules).
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Crown, Info, X } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { useTheme } from '@/app/contexts/theme'
import { lockBodyScroll } from '@/lib/bodyScrollLock'
import { Esqueleto } from '@/v4/Esqueleto'
import MinhaPontuacaoV4 from '@/v4/screens/MinhaPontuacaoV4'
import { loadOutdoorPage, loadOutdoorRules, OUTDOOR_INFO, OUTDOOR_PAGE, outdoorHref, outdoorImageUrl, medalOf, pointsLabel, isOutdoorKind, type OutdoorItem, type OutdoorKind } from '@/modules/outdoor'

const COR_MEDALHA = { gold: '#eab308', silver: '#94a3b8', bronze: '#b45309' } as const

export default function OutdoorV4() {
    const router = useRouter()
    const params = useParams()
    const tipo = (Array.isArray(params.kind) ? params.kind[0] : params.kind) || ''
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [itens, setItens] = useState<OutdoorItem[] | null | undefined>(undefined)
    const [fim, setFim] = useState(false)
    const [regrasAbertas, setRegrasAbertas] = useState(false)
    const carregando = useRef(false)
    const sentinela = useRef<HTMLDivElement | null>(null)

    const carregarMais = useCallback(async (de: number) => {
        if (!isOutdoorKind(tipo) || carregando.current) return
        carregando.current = true
        const pagina = await loadOutdoorPage(tipo, OUTDOOR_PAGE, de)
        carregando.current = false
        if (pagina === null) { if (de === 0) setItens(null); return }
        setItens((antes) => {
            const vistos = new Set((de === 0 ? [] : antes || []).map((i) => i.id))
            return [...(de === 0 ? [] : antes || []), ...pagina.filter((i) => !vistos.has(i.id))]
        })
        if (pagina.length < OUTDOOR_PAGE) setFim(true)
    }, [tipo])

    useEffect(() => { setItens(undefined); setFim(false); void carregarMais(0) }, [carregarMais])

    // ao chegar perto do fim da lista, carrega a próxima página
    useEffect(() => {
        const el = sentinela.current
        if (!el || fim || !itens || itens.length === 0) return
        const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) void carregarMais(itens.length) }, { rootMargin: '400px' })
        io.observe(el)
        return () => io.disconnect()
    }, [itens, fim, carregarMais])

    if (!isOutdoorKind(tipo)) {
        return <FrameV4><div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Este Outdoor não existe.</p></div></FrameV4>
    }
    const info = OUTDOOR_INFO[tipo]
    const voltar = () => (window.history.length > 1 ? router.back() : router.push('/homepage'))

    return (
        <FrameV4>
            <div className="flex items-center gap-3 mt-2 mb-3 pr-14">
                <button type="button" onClick={voltar} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}>
                    <ChevronLeft size={20} />
                </button>
                <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-black leading-tight truncate flex items-center gap-1.5"><Crown size={17} style={{ color: '#eab308' }} fill="#facc15" /> {info.title}</p>
                    <p className="text-[12px] font-semibold truncate" style={{ color: cor.sub }}>{info.subtitle}</p>
                </div>
                <button type="button" onClick={() => setRegrasAbertas(true)} className="h-9 px-3 rounded-full text-[12px] font-black flex items-center gap-1 flex-shrink-0" style={{ background: cor.borda, color: cor.texto }}>
                    <Info size={13} /> Como pontua
                </button>
            </div>

            {tipo === 'pessoas' && <MinhaPontuacaoV4 />}

            {itens === undefined ? (
                <div className="flex flex-col gap-2">{Array.from({ length: 8 }).map((_, i) => <Esqueleto key={i} className="h-[68px] w-full rounded-2xl" />)}</div>
            ) : itens === null || itens.length === 0 ? (
                <p className="text-center text-[13px] font-semibold py-12" style={{ color: cor.sub }}>Ainda não há ninguém neste Outdoor.</p>
            ) : (
                <div className="flex flex-col gap-2">
                    {itens.map((item) => {
                        const medalha = medalOf(item.rank)
                        const href = outdoorHref(tipo, item)
                        const imagem = outdoorImageUrl(tipo, item.image)
                        return (
                            <button key={item.id} type="button" disabled={!href} onClick={() => href && router.push(href)}
                                className="w-full flex items-center gap-3 rounded-2xl p-2.5 text-left transition active:scale-[0.99] disabled:opacity-100"
                                style={{ background: cor.cinza, border: `1.5px solid ${medalha ? COR_MEDALHA[medalha] : 'transparent'}` }}>
                                <span className="w-9 text-center text-[13px] font-black flex-shrink-0" style={{ color: medalha ? COR_MEDALHA[medalha] : cor.sub }}>{item.rank}º</span>
                                <span className="w-11 h-11 rounded-2xl overflow-hidden flex items-center justify-center flex-shrink-0 text-[15px] font-black" style={{ background: cor.borda, color: cor.texto }}>
                                    {imagem ? <img src={imagem} alt="" className="w-full h-full object-cover" loading="lazy" /> : (item.name || '?').charAt(0).toUpperCase()}
                                </span>
                                <span className="flex-1 min-w-0 text-[14px] font-black truncate">{item.name}</span>
                                <span className="text-[11px] font-black px-2 py-1 rounded-full flex-shrink-0" style={{ background: `${info.color}26`, color: info.color }}>{pointsLabel(item.points)}</span>
                            </button>
                        )
                    })}
                    {!fim && <div ref={sentinela} className="h-[68px] rounded-2xl" style={{ background: cor.borda }} />}
                    {fim && <p className="text-center text-[12px] font-semibold pt-2" style={{ color: cor.sub }}>{itens.length} no total</p>}
                </div>
            )}

            {regrasAbertas && <FolhaRegras tipo={tipo} cor={cor} onFechar={() => setRegrasAbertas(false)} />}
        </FrameV4>
    )
}

function FolhaRegras({ tipo, cor, onFechar }: { tipo: OutdoorKind; cor: { texto: string; sub: string; cinza: string; borda: string }; onFechar: () => void }) {
    const [regras, setRegras] = useState<{ label: string; points: number }[] | null | undefined>(undefined)
    useEffect(() => { loadOutdoorRules(tipo).then((r) => setRegras(r)).catch(() => setRegras(null)) }, [tipo])
    useEffect(() => lockBodyScroll(), [])
    useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onFechar])
    return createPortal(
        <div className="fixed inset-0 z-[110] flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Como pontua">
            <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onFechar} />
            <div className="relative w-full max-w-lg max-h-[80dvh] overflow-y-auto rounded-t-3xl p-4 pb-[calc(18px+env(safe-area-inset-bottom))]" style={{ background: cor.cinza === '#f4f5f7' ? '#ffffff' : '#0b0d10', color: cor.texto }}>
                <div className="flex items-center justify-between gap-2 mb-3">
                    <p className="text-[15px] font-black">Como pontua</p>
                    <button type="button" onClick={onFechar} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.borda, color: cor.texto }}><X size={16} /></button>
                </div>
                {regras === undefined ? <Esqueleto className="h-[90px] w-full rounded-2xl" /> : regras === null || regras.length === 0 ? (
                    <p className="text-[13px] font-semibold" style={{ color: cor.sub }}>As regras deste Outdoor ainda não estão disponíveis.</p>
                ) : (
                    <div className="flex flex-col gap-2">
                        {regras.map((r) => (
                            <div key={r.label} className="flex items-center justify-between gap-3 rounded-2xl p-3" style={{ background: cor.cinza }}>
                                <span className="text-[13.5px] font-semibold">{r.label}</span>
                                <span className="text-[13px] font-black flex-shrink-0" style={{ color: r.points < 0 ? '#ef4444' : '#f97316' }}>{r.points > 0 ? '+' : ''}{r.points}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>, document.body)
}
