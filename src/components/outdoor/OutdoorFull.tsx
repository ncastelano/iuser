// src/components/outdoor/OutdoorFull.tsx — a lista COMPLETA de um Outdoor (o "Ver mais" de cada vitrine leva aqui: /outdoor/<tipo>).
// Mesma ordem e mesmos pontos do get_outdoor; uma linha por item, com a colocação, a foto, o nome e os pontos.
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { recordPageView } from '@/lib/recordView'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Crown, Info } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { loadOutdoorPage, OUTDOOR_PAGE, OUTDOOR_INFO, outdoorHref, medalOf, pointsLabel, type OutdoorItem, type OutdoorKind } from '@/modules/outdoor'
import { CROWN_COLOR } from '@/lib/outdoorCrowns'
import { OutdoorLogo, RulesSheet } from './Outdoor'

export default function OutdoorFull({ kind, hero = false, between }: { kind: OutdoorKind; hero?: boolean; between?: React.ReactNode }) {
    const router = useRouter()
    const { colors } = useTheme()
    const info = OUTDOOR_INFO[kind]
    const [items, setItems] = useState<OutdoorItem[] | null | undefined>(undefined)
    const [rulesOpen, setRulesOpen] = useState(false)

    // páginas de 50: carrega a próxima ao chegar perto do fim (sem teto: mostra todos os itens da plataforma)
    const [done, setDone] = useState(false)
    const loading = useRef(false)
    const endRef = useRef<HTMLDivElement | null>(null)
    const loadMore = useCallback(async (from: number) => {
        if (loading.current) return
        loading.current = true
        const page = await loadOutdoorPage(kind, OUTDOOR_PAGE, from)
        loading.current = false
        if (page === null) { if (from === 0) setItems(null); return }
        setItems((prev) => {
            const seen = new Set((prev || []).map((i) => i.id))
            return [...(from === 0 ? [] : prev || []), ...page.filter((i) => !seen.has(i.id))]
        })
        if (page.length < OUTDOOR_PAGE) setDone(true)
    }, [kind])

    useEffect(() => { setItems(undefined); setDone(false); void loadMore(0) }, [kind, loadMore])
    useEffect(() => { recordPageView('outdoor') }, [kind])

    useEffect(() => {
        const el = endRef.current
        if (!el || done || !items || items.length === 0) return
        const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) void loadMore(items.length) }, { rootMargin: '400px' })
        io.observe(el)
        return () => io.disconnect()
    }, [items, done, loadMore])

    return (
        <div className="px-4 pb-8">
            {hero ? (
                // Cabeçalho grande (ex.: Outdoor iUser): título em destaque, sem a barra presa
                <div className="pt-1 pb-3 flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                        <button onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))} aria-label="Voltar"
                            className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-90" style={{ background: `${colors.border}40`, color: colors.textPrimary }}>
                            <ArrowLeft size={18} />
                        </button>
                        <button onClick={() => setRulesOpen(true)} aria-label="Como pontua" className="ml-auto flex items-center gap-1 h-8 pl-2 pr-2.5 rounded-full text-[11px] font-black flex-shrink-0" style={{ background: `${colors.border}40`, color: colors.textSecondary }}>
                            <Info size={13} /> Como pontua
                        </button>
                    </div>
                    <div className="flex items-center gap-2.5 mt-1">
                        <Crown size={28} className="flex-shrink-0" style={{ color: '#eab308' }} fill="#facc15" />
                        <h1 className="text-[28px] font-black leading-tight" style={{ color: colors.textPrimary }}>{info.title}</h1>
                    </div>
                    <p className="text-[14px] font-bold" style={{ color: colors.textSecondary }}>{info.subtitle}</p>
                </div>
            ) : (
            // a sombra sólida para cima cobre a faixa entre o topo da tela e o cabeçalho preso (senão a lista aparece por trás)
            <div className="sticky z-10 -mx-4 px-4 flex items-center gap-2 py-3"
                style={{ top: 'var(--shell-top, 0px)', background: colors.background, boxShadow: `0 calc(-1 * var(--shell-top, 0px)) 0 0 ${colors.background}` }}>
                <button onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))} aria-label="Voltar"
                    className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-90" style={{ background: `${colors.border}40`, color: colors.textPrimary }}>
                    <ArrowLeft size={18} />
                </button>
                <Crown size={17} className="flex-shrink-0" style={{ color: '#eab308' }} fill="#facc15" />
                <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-black truncate" style={{ color: colors.textPrimary }}>{info.title}</p>
                    <p className="text-[11.5px] truncate" style={{ color: colors.textSecondary }}>{info.subtitle}</p>
                </div>
                <button onClick={() => setRulesOpen(true)} aria-label="Como pontua" className="flex items-center gap-1 h-8 pl-2 pr-2.5 rounded-full text-[11px] font-black flex-shrink-0" style={{ background: `${colors.border}40`, color: colors.textSecondary }}>
                    <Info size={13} /> Como pontua
                </button>
            </div>

            )}

            {between}

            {items === undefined ? (
                <div className="flex flex-col gap-2 mt-1">
                    {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-[68px] rounded-2xl animate-pulse" style={{ background: `${colors.border}40` }} />)}
                </div>
            ) : items === null || items.length === 0 ? (
                <p className="text-center text-sm py-12" style={{ color: colors.textSecondary }}>Ainda não há ninguém neste Outdoor.</p>
            ) : (
                <div className="flex flex-col gap-2 mt-1">
                    {items.map((item) => {
                        const medal = medalOf(item.rank)
                        const href = outdoorHref(kind, item)
                        return (
                            <button key={item.id} disabled={!href} onClick={() => href && router.push(href)}
                                className="w-full flex items-center gap-3 rounded-2xl p-2.5 text-left transition active:scale-[0.99] disabled:active:scale-100"
                                style={{ background: colors.surface, border: `1px solid ${medal ? CROWN_COLOR[medal] : colors.border}` }}>
                                <span className="w-9 text-center text-[13px] font-black flex-shrink-0" style={{ color: medal ? CROWN_COLOR[medal] : colors.textSecondary }}>{item.rank}º</span>
                                <OutdoorLogo kind={kind} item={item} size={46} medal={medal} index={item.rank - 1} />
                                <span className="flex-1 min-w-0 text-[14px] font-black truncate" style={{ color: colors.textPrimary }}>{item.name}</span>
                                <span className="text-[11px] font-black px-2 py-1 rounded-full flex-shrink-0" style={{ background: `${info.color}1f`, color: info.color }}>{pointsLabel(item.points)}</span>
                            </button>
                        )
                    })}
                    {!done && <div ref={endRef} className="h-[68px] rounded-2xl animate-pulse" style={{ background: `${colors.border}30` }} />}
                    {done && <p className="text-center text-[11.5px] pt-2" style={{ color: colors.textSecondary }}>{items.length} no total</p>}
                </div>
            )}
            {rulesOpen && <RulesSheet kind={kind} onClose={() => setRulesOpen(false)} />}
        </div>
    )
}
