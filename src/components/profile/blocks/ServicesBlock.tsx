// src/components/profile/blocks/ServicesBlock.tsx
//
// BLOCO "SERVIÇOS" do perfil (29/11/2026, decisão do dono: o perfil não tem mais TIPO; quem publicou serviço ganha este bloco).
// Cada serviço é um cartão com a foto (ou o ícone do tipo), o VALOR — o que a pessoa cobra ou "A combinar" (o valor é opcional ao
// publicar) —, o nome e a descrição; embaixo Conversar (se a pessoa recebe conversas) e Agendar (se a agenda está ligada). Mais de um
// serviço vira uma fileira que rola para o lado. Tocar no cartão abre a página do serviço.
'use client'

import { useRouter } from 'next/navigation'
import { CalendarCheck, Plus, Wrench } from 'lucide-react'
import ChatContactButton from '@/components/ChatContactButton'
import { getServiceIcon, getServiceLabel } from '@/lib/serviceTypes'
import { servicePriceLabel } from '@/modules/shopping'

const TEAL = '#0d9488'

export interface ProfileService { id: string; name: string; slug: string; description: string | null; image_url: string | null; service_type: string | null; price?: number | null }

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
                                {!isOwner && (chatEnabled || allowScheduling) && (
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
        </section>
    )
}
