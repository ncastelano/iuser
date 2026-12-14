// src/components/profile/blocks/ServicesBlock.tsx
//
// BLOCO "SERVIÇOS" do perfil (29/11/2026, decisão do dono: o perfil não tem mais TIPO; quem publicou serviço ganha este bloco).
// Cada serviço é um cartão com a foto (ou o ícone do tipo), o VALOR — o que a pessoa cobra ou "A combinar" (o valor é opcional ao
// publicar) —, o nome e a descrição; embaixo Conversar (se a pessoa recebe conversas) e Agendar (se a agenda está ligada). Mais de um
// serviço vira uma fileira que rola para o lado. Tocar no cartão abre a página do serviço.
// Avaliações: cada serviço mostra a própria nota média e o botão "N avaliações", que abre até 5 avaliações daquele serviço
// (product_reviews, uma consulta só para todos os serviços do bloco; avaliação anônima aparece como "Cliente anônimo").
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarCheck, Plus, Star, Wrench, X } from 'lucide-react'
import ChatContactButton from '@/components/ChatContactButton'
import { getServiceIcon, getServiceLabel } from '@/lib/serviceTypes'
import { servicePriceLabel } from '@/modules/shopping'
import { supabase } from '@/lib/supabase/client'
import { lockBodyScroll } from '@/lib/bodyScrollLock'

const TEAL = '#0d9488'
const ORANGE = '#f97316'
const MAX_REVIEWS = 5

export interface ProfileService { id: string; name: string; slug: string; description: string | null; image_url: string | null; service_type: string | null; price?: number | null }

interface ServiceReview { id: string; rating: number; comment: string | null; created_at: string; is_anonymous: boolean | null; name: string | null }
interface ServiceReviewSummary { sum: number; count: number; avg: number; reviews: ServiceReview[] }

export default function ServicesBlock({ services, ownerSlug, colors, isOwner, chatEnabled, allowScheduling, onSchedule }: {
    services: ProfileService[]
    ownerSlug: string
    colors: any
    isOwner: boolean
    chatEnabled: boolean
    allowScheduling: boolean
    onSchedule: (serviceTitle: string) => void
}) {
    const router = useRouter()
    const soft = `${colors.border}30`
    const many = services.length > 1
    const [bySvc, setBySvc] = useState<Record<string, ServiceReviewSummary>>({})
    const [openId, setOpenId] = useState<string | null>(null)
    const idsKey = services.map((s) => s.id).join(',')

    // Uma consulta para todos os serviços do bloco; agrupa por product_id no cliente.
    // O limite cobre o caso normal; a contagem mostrada é a das linhas recebidas.
    useEffect(() => {
        let alive = true
        if (services.length === 0) { setBySvc({}); return }
        supabase
            .from('product_reviews')
            .select('id, product_id, rating, comment, created_at, is_anonymous, profiles:profile_id(name)')
            .in('product_id', services.map((s) => s.id))
            .order('created_at', { ascending: false })
            .limit(1000)
            .then(({ data }) => {
                if (!alive) return
                const map: Record<string, ServiceReviewSummary> = {}
                for (const r of (data || []) as any[]) {
                    const pid = r.product_id as string
                    const item: ServiceReview = {
                        id: r.id,
                        rating: Number(r.rating) || 0,
                        comment: r.comment,
                        created_at: r.created_at,
                        is_anonymous: r.is_anonymous,
                        name: r.profiles?.name ?? null,
                    }
                    const cur = map[pid] || { sum: 0, count: 0, avg: 0, reviews: [] }
                    cur.sum += item.rating
                    cur.count += 1
                    if (cur.reviews.length < MAX_REVIEWS) cur.reviews.push(item)
                    map[pid] = cur
                }
                for (const k of Object.keys(map)) map[k].avg = map[k].sum / map[k].count
                setBySvc(map)
            })
        return () => { alive = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [idsKey])

    const openSvc = openId ? services.find((s) => s.id === openId) ?? null : null
    const openSum = openId ? bySvc[openId] : undefined
    const isOpen = !!openSvc

    // Trava a rolagem da página enquanto a janela de avaliações está aberta (regra do projeto: lockBodyScroll).
    useEffect(() => {
        if (!isOpen) return
        return lockBodyScroll()
    }, [isOpen])

    return (
        <section id="bloco-servicos" className="rounded-[28px] p-4 scroll-mt-24" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
            <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full flex items-center justify-center text-white flex-shrink-0" style={{ background: TEAL }}><Wrench size={16} /></span>
                <h2 className="flex-1 min-w-0 text-[16px] font-black truncate" style={{ color: colors.textPrimary }}>Serviços <span className="text-[12px] font-bold" style={{ color: colors.textSecondary }}>({services.length})</span></h2>
                {isOwner && (
                    <button onClick={() => router.push('/meus-servicos')} className="h-8 px-3 rounded-full text-[11.5px] font-black text-white flex items-center gap-1" style={{ background: TEAL }}><Plus size={13} /> Novo</button>
                )}
            </div>

            <div className={many ? 'mt-3 flex gap-2.5 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 scroll-px-4 pb-1' : 'mt-3'} style={many ? { scrollbarWidth: 'none' } : undefined}>
                {services.map((svc) => {
                    const SvcIcon = getServiceIcon(svc.service_type || 'outro')
                    const priced = Number(svc.price) > 0
                    const sum = bySvc[svc.id]
                    return (
                        <article key={svc.id} className={`${many ? 'snap-start flex-shrink-0 w-[78%] max-w-[300px]' : 'w-full'} rounded-3xl overflow-hidden flex flex-col`} style={{ background: soft }}>
                            <button onClick={() => router.push(`/${ownerSlug}/${svc.slug}`)} className="relative w-full h-[130px] flex items-center justify-center text-left" style={{ background: svc.image_url ? undefined : `${TEAL}1f` }}>
                                {svc.image_url ? <img src={svc.image_url} alt={svc.name} className="absolute inset-0 w-full h-full object-cover" loading="lazy" /> : <SvcIcon size={40} color={TEAL} />}
                                {/* o valor em destaque: o que cobra ou "A combinar" */}
                                <span className="absolute right-2.5 bottom-2.5 h-7 px-3 rounded-full text-[12.5px] font-black flex items-center shadow"
                                    style={priced ? { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' } : { background: '#ffffffee', color: '#334155' }}>
                                    {servicePriceLabel(svc.price)}
                                </span>
                            </button>
                            <div className="p-3 flex-1 flex flex-col">
                                <span className="text-[10px] font-black uppercase tracking-wide flex items-center gap-1" style={{ color: TEAL }}><SvcIcon size={11} />{svc.service_type ? getServiceLabel(svc.service_type) : 'Serviço'}</span>
                                <h3 className="mt-0.5 text-[14px] font-black leading-tight line-clamp-2" style={{ color: colors.textPrimary }}>{svc.name}</h3>
                                {svc.description && <p className="mt-1 text-[12px] leading-snug line-clamp-2" style={{ color: colors.textSecondary }}>{svc.description}</p>}
                                {sum && sum.count > 0 && (
                                    <div className="mt-1.5 flex items-center gap-2">
                                        <span className="flex items-center gap-1 text-[12px] font-black" style={{ color: colors.textPrimary }}>
                                            <Star size={12} style={{ color: ORANGE, fill: ORANGE }} />
                                            {sum.avg.toFixed(1).replace('.', ',')}
                                        </span>
                                        <button onClick={() => setOpenId(svc.id)} className="text-[11.5px] font-bold underline underline-offset-2" style={{ color: colors.textSecondary }}>
                                            {sum.count} {sum.count === 1 ? 'avaliação' : 'avaliações'}
                                        </button>
                                    </div>
                                )}
                                {(chatEnabled || allowScheduling) && (
                                    <div className="mt-auto pt-2.5 flex gap-2">
                                        {chatEnabled && <div className="flex-1 min-w-0 flex"><ChatContactButton productId={svc.id} colors={colors} variant="v3quiet" label="Conversar" /></div>}
                                        {allowScheduling && (
                                            <button onClick={() => onSchedule(svc.name)} className="flex-1 h-10 rounded-full text-[12.5px] font-black text-white flex items-center justify-center gap-1.5 transition active:scale-95" style={{ background: TEAL }}><CalendarCheck size={15} /> Agendar</button>
                                        )}
                                    </div>
                                )}
                            </div>
                        </article>
                    )
                })}
            </div>

            {openSvc && (
                <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={() => setOpenId(null)}>
                    <div role="dialog" aria-modal="true" aria-label={`Avaliações de ${openSvc.name}`} onClick={(e) => e.stopPropagation()}
                        className="w-full sm:max-w-md max-h-[80vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-4" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                        <div className="flex items-center gap-2">
                            <h3 className="flex-1 min-w-0 text-[15px] font-black truncate" style={{ color: colors.textPrimary }}>Avaliações · {openSvc.name}</h3>
                            <button onClick={() => setOpenId(null)} aria-label="Fechar" className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: soft }}>
                                <X size={16} style={{ color: colors.textPrimary }} />
                            </button>
                        </div>
                        {openSum && (
                            <>
                                <p className="mt-1 text-[12.5px]" style={{ color: colors.textSecondary }}>
                                    Nota média {openSum.avg.toFixed(1).replace('.', ',')} · {openSum.count} {openSum.count === 1 ? 'avaliação' : 'avaliações'}
                                    {openSum.count > MAX_REVIEWS ? ` (mostrando as ${MAX_REVIEWS} mais recentes)` : ''}
                                </p>
                                <div className="mt-3 flex flex-col gap-2.5">
                                    {openSum.reviews.map((r) => (
                                        <div key={r.id} className="rounded-2xl p-3" style={{ background: soft }}>
                                            <div className="flex items-center gap-2">
                                                <span className="text-[12.5px] font-black truncate" style={{ color: colors.textPrimary }}>{r.is_anonymous ? 'Cliente anônimo' : (r.name || 'Cliente')}</span>
                                                <span className="ml-auto flex items-center gap-0.5 flex-shrink-0">
                                                    {[1, 2, 3, 4, 5].map((n) => (
                                                        <Star key={n} size={12} style={{ color: n <= r.rating ? ORANGE : colors.border, fill: n <= r.rating ? ORANGE : 'transparent' }} />
                                                    ))}
                                                </span>
                                            </div>
                                            {r.comment && <p className="mt-1 text-[12.5px] leading-snug" style={{ color: colors.textSecondary }}>{r.comment}</p>}
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
        </section>
    )
}
