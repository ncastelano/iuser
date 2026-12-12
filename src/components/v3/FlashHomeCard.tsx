// src/components/v3/FlashHomeCard.tsx
//
// Cartão FLASH da home 3.0 (29/11/2026), no molde do cartão Social: um cabeçalho que abre o Flash, atalhos para os FILTROS dele
// (Perto de você, Em alta, Novos, Serviços, Lojas) e um mosaico 2x2 de flashes reais que troca a cada 5 s. Tocar em um flash abre
// ele no feed; tocar em um atalho abre o Flash já filtrado. Carrega sozinho (`loadFlashes`); sem flash nenhum, o cartão some.
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight, Flame, MapPin, Wrench, Store, UserPlus, Zap } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { HOME_ICON_BG } from './homeIcon'
import { loadFlashes } from '@/modules/people'
import { authorAvatarUrl, flashGradient, mediaSrc, shortCount, timeAgo, type FlashItem } from '@/modules/flash'

const FLASH = '#ea580c'
const TILES = 4
const SHOW_MS = 5000

// os atalhos para os filtros do Flash (os mesmos ids de FLASH_FILTERS, na forma do endereço ?filtro=)
const SHORTCUTS = [
    { slug: 'perto', label: 'Perto de você', icon: MapPin, color: '#16a34a' },
    { slug: 'em-alta', label: 'Em alta', icon: Flame, color: '#dc2626' },
    { slug: 'novos', label: 'Novos', icon: UserPlus, color: '#2563eb' },
    { slug: 'servicos', label: 'Serviços', icon: Wrench, color: '#0d9488' },
    { slug: 'lojas', label: 'Lojas', icon: Store, color: '#7c3aed' },
] as const

export default function FlashHomeCard() {
    const router = useRouter()
    const { colors } = useTheme()
    const [items, setItems] = useState<FlashItem[] | null>(null)
    const [tick, setTick] = useState(0)

    useEffect(() => {
        let cancelled = false
        loadFlashes(12).then((rows) => { if (!cancelled) setItems(rows) }, () => { if (!cancelled) setItems([]) })
        return () => { cancelled = true }
    }, [])

    // troca o mosaico a cada 5 s (só com a aba à vista e se há mais flashes do que cabem)
    useEffect(() => {
        if (!items || items.length <= TILES) return
        const t = setInterval(() => { if (!document.hidden) setTick((n) => n + 1) }, SHOW_MS)
        return () => clearInterval(t)
    }, [items])

    const soft = `${colors.border}40`
    if (items !== null && items.length === 0) return null

    // o mosaico mostra TILES flashes, deslizando a cada troca (sem repetir o que já está na tela)
    const tiles = items ? Array.from({ length: Math.min(TILES, items.length) }, (_, k) => items[(tick * TILES + k) % items.length]) : null

    return (
        <div className="col-span-2 md:col-span-4 rounded-3xl border overflow-hidden" style={{ background: colors.surface, borderColor: colors.border, boxShadow: colors.shadow }}>
            {/* cabeçalho: abre o Flash */}
            <button onClick={() => router.push('/flash')} className="w-full p-3.5 pb-2.5 flex items-center gap-3 text-left transition active:opacity-80">
                <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 text-white" style={{ background: HOME_ICON_BG }}><Zap size={21} fill="#fff" /></span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-black leading-tight" style={{ color: colors.textPrimary }}>Flash</span>
                    <span className="block text-xs mt-0.5 leading-snug" style={{ color: colors.textSecondary }}>Fotos, vídeos e textos rápidos das pessoas</span>
                </span>
                <span className="flex items-center gap-0.5 text-xs font-black flex-shrink-0" style={{ color: FLASH }}>Abrir <ChevronRight size={14} /></span>
            </button>

            {/* atalhos para os filtros: rolam para o lado, sem barra */}
            <div className="px-3.5 pb-3 flex gap-2 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                {SHORTCUTS.map((s) => {
                    const Icon = s.icon
                    return (
                        <button key={s.slug} onClick={() => router.push(`/flash?filtro=${s.slug}`)}
                            className="flex-shrink-0 h-8 pl-2 pr-3 rounded-full flex items-center gap-1.5 text-[12px] font-black whitespace-nowrap transition active:scale-95"
                            style={{ background: `${s.color}1a`, color: s.color }}>
                            <Icon size={13} /> {s.label}
                        </button>
                    )
                })}
            </div>

            {/* mosaico 2x2 no MESMO desenho do cartão Social: uma linha compacta por flash (miniatura, quem postou e o texto) */}
            {tiles === null ? (
                <div className="px-3.5 pb-3.5 grid grid-cols-2 gap-2.5">
                    {[0, 1, 2, 3].map((i) => <div key={i} className="iuser-home-shimmer h-[66px] rounded-2xl" style={{ background: soft }} />)}
                </div>
            ) : (
                <div className="px-3.5 pb-3.5 grid grid-cols-2 gap-2.5">
                    {tiles.map((f) => {
                        const src = mediaSrc(f)
                        const [c1, c2] = flashGradient(f.id)
                        const avatar = authorAvatarUrl(f.authorAvatar)
                        const text = (f.content || '').trim() || `Flash de @${f.authorSlug}`
                        const sub = f.distanceKm != null ? `a ${f.distanceKm.toFixed(1).replace('.', ',')} km` : f.likeCount > 0 ? `${shortCount(f.likeCount)} curtidas` : timeAgo(f.createdAt)
                        return (
                            <button key={`${f.id}-${tick}`} data-imp={f.id} onClick={() => router.push(`/flash?de=${f.id}`)}
                                className="flash-in min-w-0 rounded-2xl p-2 flex items-center gap-2.5 text-left transition active:scale-[0.98]" style={{ background: soft }}>
                                <span className="w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center text-white" style={{ background: `linear-gradient(160deg, ${c1}, ${c2})` }}>
                                    {src && f.mediaType !== 'video' ? <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" /> : (avatar ? <img src={avatar} alt="" className="w-full h-full object-cover" /> : <Zap size={18} />)}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[10px] font-black uppercase tracking-wide" style={{ color: FLASH }}>{f.authorName}</span>
                                    <span className="block text-[13px] font-black leading-tight" style={{ color: colors.textPrimary, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word' }}>{text}</span>
                                    <span className="block text-[11px] truncate" style={{ color: colors.textSecondary }}>{sub}</span>
                                </span>
                            </button>
                        )
                    })}
                </div>
            )}
            <style jsx>{`
                .flash-in { animation: flashIn .4s ease both; }
                @keyframes flashIn { from { opacity: 0; transform: scale(.97); } to { opacity: 1; transform: none; } }
                @media (prefers-reduced-motion: reduce) { .flash-in { animation: none; } }
            `}</style>
        </div>
    )
}
