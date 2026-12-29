// src/components/v3/SocialAroundCard.tsx
//
// "Social" da home 3.0, no molde do "Ver ao redor": um de cada coisa da parte social do iUser — flash, publicação, perfil em destaque, gente nova,
// quem oferece serviços e comunidade —, cada tile alternando entre os (até) 3 mais recentes a cada 5 s. Tocar em um tile abre o item; tocar no título abre a página Social.
// Cada fonte carrega sozinha (as mesmas da página /social, `modules/people`); a que falhar ou vier vazia só some do card.
'use client'
import { origemSeItem } from '@/lib/itemVisit'
import { TituloV4 } from './BlocoV4'

import { useEffect, useState, type ReactNode } from 'react'
import { HOME_ICON_BG } from '@/components/v3/homeIcon'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, Newspaper, Sparkles, Trophy, UserPlus, Users, Wrench, Zap } from 'lucide-react'
import { useCoresV4 as useTheme } from './paletaV4'
import PlanAvatarRing from '@/components/PlanAvatarRing'
import { avatarOf, loadCommunities, loadFlashes, loadNewPeople, loadPublications, loadServiceProviders, loadTopPeople, joinedLabel } from '@/modules/people'
import { authorAvatarUrl, mediaSrc, shortCount, timeAgo, type FlashItem } from '@/modules/flash'

import Outdoor from '@/components/outdoor/Outdoor'
const COLOR = '#f97316'

interface Tile { letra?: string; key: string; kind: string; label: string; color: string; icon: typeof Zap; name: string; sub?: string; image: string | null; round: boolean; href: string; /** a pessoa (borda e coroa) quando o tile é de uma pessoa */ userId?: string | null }
const META = {
    flash: { label: 'Flash', color: '#ea580c', icon: Zap },
    publication: { label: 'Publicação', color: '#2563eb', icon: Newspaper },
    top: { label: 'Em destaque', color: '#ca8a04', icon: Trophy },
    fresh: { label: 'Novo por aqui', color: '#16a34a', icon: UserPlus },
    service: { label: 'Faz serviços', color: '#7c3aed', icon: Wrench },
    community: { label: 'Comunidade', color: '#0891b2', icon: Users },
} as const
type Kind = keyof typeof META

const fromItem = (kind: 'flash' | 'publication', f: FlashItem): Tile => ({
    letra: (f.authorName || '?').charAt(0).toUpperCase(),
    key: `${kind}-${f.id}`, kind, ...META[kind],
    name: (kind === 'publication' ? f.title || f.content : f.content) || f.authorName,
    sub: `${f.authorName} · ${f.likeCount > 0 ? `${shortCount(f.likeCount)} curtidas` : timeAgo(f.createdAt)}`,
    image: kind === 'flash' && f.mediaType === 'video' ? authorAvatarUrl(f.authorAvatar) : mediaSrc(f) ?? authorAvatarUrl(f.authorAvatar),
    round: !mediaSrc(f) || (kind === 'flash' && f.mediaType === 'video'),
    href: kind === 'publication' && f.link ? `/${f.authorSlug}/${f.link}` : `/flash?de=${f.id}`,
})

/** `abaixoDoTitulo`: um bloco que fica entre o título do Flash e os cards (o Outdoor de pessoas) */
export default function SocialAroundCardV4({ abaixoDoTitulo }: { abaixoDoTitulo?: ReactNode } = {}) {
    const router = useRouter()
    const { colors } = useTheme()
    const [lists, setLists] = useState<Partial<Record<Kind, Tile[]>> | null>(null)
    const [tick, setTick] = useState(0)

    useEffect(() => {
        let cancelled = false
        const safe = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[])
        Promise.all([
            safe(loadFlashes(3)), safe(loadPublications(3)), safe(loadTopPeople(3)), safe(loadNewPeople(3)), safe(loadServiceProviders(3)), safe(loadCommunities(3)),
        ]).then(([flash, pubs, top, fresh, service, comm]) => {
            if (cancelled) return
            setLists({
                flash: flash.map((f) => fromItem('flash', f)),
                publication: pubs.map((f) => fromItem('publication', f)),
                top: top.map((p) => ({ key: `top-${p.id}`, kind: 'top', ...META.top, letra: p.name.charAt(0).toUpperCase(), name: p.name, sub: `${p.points} pontos`, image: avatarOf(p.avatarPath), round: true, href: `/${p.slug}`, userId: p.id })),
                fresh: fresh.map((p) => ({ key: `fresh-${p.id}`, kind: 'fresh', ...META.fresh, letra: p.name.charAt(0).toUpperCase(), name: p.name, sub: (joinedLabel(p.joinedAt) || '').replace('entrou ', 'entrou '), image: avatarOf(p.avatarPath), round: true, href: `/${p.slug}`, userId: p.id })),
                service: service.map((p) => ({ key: `service-${p.id}`, kind: 'service', ...META.service, letra: p.name.charAt(0).toUpperCase(), name: p.name, sub: p.offers || 'Oferece serviços', image: avatarOf(p.avatarPath), round: true, href: `/${p.slug}`, userId: p.id })),
                community: comm.map((c) => ({ key: `community-${c.id}`, kind: 'community', ...META.community, letra: c.name.charAt(0).toUpperCase(), name: c.name, sub: c.city || 'Sala de conversa', image: c.image, round: false, href: `/comunidade/${c.slug}` })),
            })
        })
        return () => { cancelled = true }
    }, [])

    useEffect(() => {
        if (!lists || !Object.values(lists).some((l) => (l?.length || 0) > 1)) return
        const t = setInterval(() => { if (!document.hidden) setTick((n) => n + 1) }, 5000)
        return () => clearInterval(t)
    }, [lists])

    const tiles = lists ? (Object.keys(META) as Kind[]).filter((k) => (lists[k]?.length || 0) > 0).map((k) => lists[k]![tick % lists[k]!.length]) : null
    const soft = `${colors.border}40`

    return (
        <div className="col-span-2 md:col-span-4">
            <TituloV4 tipo="flash" sub="O que está rolando no iUser..." acao={{ label: 'Abrir', onClick: () => router.push('/homepage/flash') }}>Flash</TituloV4>
            {abaixoDoTitulo}

            {tiles === null ? (
                <div className="pb-3.5" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 2 }}>
                    {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="iuser-home-shimmer" style={{ aspectRatio: '1 / 1', background: soft }} />)}
                </div>
            ) : tiles.length > 0 && (
                <div className="pb-3.5" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 2 }}>
                    {tiles.map((t, i) => {
                        const Icon = t.icon
                        // a última linha nunca fica com espaço vazio: o último item ocupa o que sobra (2 ou 3 colunas), na mesma altura
                        const sobra = tiles.length % 3
                        const ultimo = i === tiles.length - 1
                        const colunas = ultimo && sobra === 1 ? 3 : ultimo && sobra === 2 ? 2 : 1
                        return (
                            <button key={t.key} data-imp={t.userId ?? t.key.slice(t.key.indexOf('-') + 1)} onClick={() => router.push(origemSeItem(t.href, 'social'))}
                                className="social-in relative overflow-hidden text-left text-white min-w-0" style={{ gridColumn: colunas > 1 ? `span ${colunas}` : undefined, aspectRatio: `${colunas} / 1`, background: t.color }}>
                                {t.image
                                    ? <img src={t.image} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                                    : <span className="absolute inset-0 flex items-center justify-center text-[64px] font-black" style={{ color: 'rgba(255,255,255,0.9)' }}>{t.letra ?? t.name.charAt(0).toUpperCase()}</span>}
                                {/* só a imagem: sem textos sobre o cartão (o toque continua levando ao assunto) */}
                            </button>
                        )
                    })}
                </div>
            )}
            <style jsx>{`
                .social-in { animation: socialIn .4s ease both; }
                @keyframes socialIn { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
                @media (prefers-reduced-motion: reduce) { .social-in { animation: none; } }
            `}</style>
        </div>
    )
}
