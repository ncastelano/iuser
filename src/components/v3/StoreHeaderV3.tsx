// src/components/v3/StoreHeaderV3.tsx
//
// Cabeçalho da página pública de uma LOJA na interface 3.0: logo, nome, status, atalhos em cápsulas e uma linha de ações (sem capa: a navbar da v3 já é a faixa laranja).
// Só apresentação: todos os dados e ações vêm de `Store.tsx`.
'use client'

import ImageZoomDialog from '@/components/ImageZoomDialog'
import AnunciarEntrada from '@/components/anuncio/AnunciarEntrada'
import type { StoreModel } from '@/lib/storeModel'
import { useState, type ReactNode } from 'react'
import LinkLinesV3, { type LinkLine } from './LinkLinesV3'
import type { StoreLink } from '@/lib/storeLinks'
import StoreFrame from '@/components/store/StoreFrame'
import {
    ArrowLeft, ShoppingBag, Calendar, Clock, Eye, MapPin, MessageCircle, Star, Users,
    Share2,
} from 'lucide-react'

const ORANGE = '#f97316'

export interface StoreHeaderV3Props {
    colors: any
    name: string
    imageUrl: string | null
    /** nível da loja (`stores.store_level`): a moldura do nível vai por fora do anel de aberta/fechada */
    level?: number
    description?: string | null
    isOpen: boolean
    statusText: string
    nextOpen?: { day: string; open: string } | null
    hasHours: boolean
    onOpenHours: () => void
    address?: string | null
    onOpenMaps: () => void
    rating: number
    ratingsCount: number
    visitors: number
    followers: number
    onOpenFollowers: () => void
    canFollow: boolean
    isFollowing: boolean
    onFollowToggle: () => void
    onOpenCatalog: () => void
    /** a nota (do lado das visitas) abre o diálogo de avaliações */
    onOpenReviews: () => void
    whatsappLink?: string | null
        /** links que a loja cadastrou (texto + endereço), mostrados sob a descrição */
    links: StoreLink[]
    allowScheduling: boolean
    /** modelo da loja: quais botões centrais aparecem (Comprar, Agendar, os dois) — ver lib/storeModel */
    model?: StoreModel
    showBuy?: boolean
    showSchedule?: boolean
    /** loja de atendimento com produtos: "Produtos" vira um botão discreto */
    productsSecondary?: boolean
    onOpenSchedule: () => void
    isOwner: boolean
    /** id do dono (para o cartão 'Anuncie sua entrada'); só aparece quando isOwner */
    announceId?: string
    chatEnabled: boolean
    chatSaving: boolean
    onToggleChat: () => void
    onOpenAgendaDialog: () => void
    /** botão "Conversar" (quando o chat da loja está ativo e quem vê não é o dono) */
    contactSlot?: ReactNode
    /** compartilhar a loja (botão redondo de ícone, na mesma linha de Comprar, Seguir e Conversar) */
    onShare?: () => void
    /** voltar: o botão fica na mesma linha do logo e do nome da loja */
    onBack?: () => void
    /** agenda de horários disponíveis (lojas de atendimento): logo abaixo das ações */
    agendaSlot?: ReactNode
    /** "Estou aqui": quem está na loja agora (componente StoreHere) */
    hereSlot?: ReactNode
    /** Clube VIP e demais blocos que já existiam no cabeçalho da v2 */
    extraSlot?: ReactNode
    /** só o dono: ajustar dias e horários */
    ownerToolsSlot?: ReactNode
    /** "Denunciar loja" (quem não é o dono) */
    reportSlot?: ReactNode
    /** Quem vende (Decreto 7.962/2013): nome/razão social, CNPJ ou CPF mascarado e endereço */
    seller?: { name: string; doc: string | null; address: string | null } | null
}

/** Endereço curto no cabeçalho: rua, número e cidade (sem bairro, CEP e país) */
function shortAddress(full: string): string {
    const parts = full.split(',').map((x) => x.trim()).filter(Boolean)
    if (parts.length < 2) return full
    const street = parts[0]
    const cityPart = parts.find((x) => / - [A-Z]{2}$/.test(x))
    const city = cityPart ? cityPart.replace(/\s*-\s*[A-Z]{2}$/, '') : ''
    const head = /^\d/.test(parts[1]) ? `${street}, ${parts[1]}` : street
    return city ? `${head}, ${city}` : head
}

export default function StoreHeaderV3(p: StoreHeaderV3Props) {
    const { colors } = p
    const [expanded, setExpanded] = useState(false)
    const [zoom, setZoom] = useState(false)   // tocar no logo abre ele grande
    const soft = `${colors.border}40`
    const statusColor = p.isOpen ? '#16a34a' : '#ef4444'
    const DESC_LIMIT = 90
    const desc = p.description || ''
    const initial = (p.name || '?').charAt(0).toUpperCase()

    const capsule = 'inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-bold transition active:scale-95 max-w-full'
    
    return (
        <section className="-mb-3">
            {zoom && p.imageUrl && <ImageZoomDialog src={p.imageUrl} alt={p.name} onClose={() => setZoom(false)} />}
            <div className="px-1 pt-0 pb-0">
                {/* voltar + logo + nome + situação, numa linha só */}
                <div className="flex items-center gap-2.5">
                    {p.onBack && (
                        <button onClick={p.onBack} aria-label="Voltar" className="flex-shrink-0 rounded-full flex items-center justify-center transition active:scale-95" style={{ width: 46, height: 46, background: soft, color: colors.textPrimary }}>
                            <ArrowLeft size={20} />
                        </button>
                    )}
                    <StoreFrame level={p.level} size={54} innerRadius={16} ring={3} bg={colors.background} className="flex-shrink-0">
                    <div onClick={() => p.imageUrl && setZoom(true)} role={p.imageUrl ? 'button' : undefined} aria-label={p.imageUrl ? 'Ver o logo grande' : undefined} className={`flex-shrink-0 w-[54px] h-[54px] rounded-2xl overflow-hidden flex items-center justify-center ${p.imageUrl ? 'cursor-zoom-in' : ''}`} style={{ background: colors.surface, outline: `2px solid ${statusColor}`, outlineOffset: 1 }}>
                        {p.imageUrl ? <img src={p.imageUrl} alt="" className="w-full h-full object-cover" /> : <span className="text-xl font-black" style={{ color: ORANGE }}>{initial}</span>}
                    </div>
                    </StoreFrame>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[17px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{p.name}</h2>
                        <div className="flex items-center gap-2 mt-0.5 min-w-0">
                            <button
                                onClick={() => { if (p.hasHours) p.onOpenHours() }}
                                className="flex items-center gap-1 text-[11px] font-bold min-w-0"
                                style={{ color: statusColor }}
                            >
                                <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: statusColor }} />
                                <span className="truncate">{p.statusText}</span>
                            </button>
                        </div>
                        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold" style={{ color: colors.textSecondary }} aria-label={`${p.visitors} visitas`}>
                            <Eye size={12} className="flex-shrink-0" />
                            <b style={{ color: colors.textPrimary }}>{p.visitors}</b>
                        </span>
                    </div>
                    {p.onShare && (
                        <button onClick={p.onShare} aria-label="Compartilhar a loja" className="flex-shrink-0 w-11 h-11 rounded-full flex items-center justify-center transition active:scale-95" style={{ background: soft, color: colors.textPrimary }}>
                            <Share2 size={24} />
                        </button>
                    )}
                </div>

                {/* atalhos em cápsulas, numa fileira só (rola para o lado se não couber) */}
                {/* 23/11/2026: as cápsulas QUEBRAM de linha (uma embaixo da outra quando não cabem), compactas, em vez de rolar de lado */}
                <div className="mt-3 flex items-center gap-2 min-w-0">
                    {p.address && (
                        <button onClick={p.onOpenMaps} className={`${capsule} min-w-0 flex-1`} style={{ background: soft, color: colors.textPrimary }}>
                            <MapPin size={13} className="flex-shrink-0" style={{ color: ORANGE }} />
                            <span className="truncate">{shortAddress(p.address)}</span>
                        </button>
                    )}
                    {/* seguidores + seguir num chip só: tocar no número abre a lista; o switch segue/deixa de seguir */}
                    <span className={`${capsule} flex-shrink-0 pr-1`} style={{ background: soft, color: colors.textSecondary }}>
                        <button onClick={p.onOpenFollowers} className="inline-flex items-center gap-1.5">
                            <Users size={13} className="flex-shrink-0" />
                            <b style={{ color: colors.textPrimary }}>{p.followers}</b> seguidores
                        </button>
                        {p.canFollow && (
                            <button
                                role="switch"
                                aria-checked={p.isFollowing}
                                aria-label={p.isFollowing ? 'Deixar de seguir' : 'Seguir'}
                                onClick={p.onFollowToggle}
                                className="inline-flex items-center gap-1.5 h-6 pl-1.5 pr-0.5 rounded-full transition active:scale-95"
                            >
                                <span className="font-black" style={{ color: p.isFollowing ? ORANGE : colors.textPrimary }}>{p.isFollowing ? 'Seguindo' : 'Seguir'}</span>
                                <span className="relative inline-block w-8 h-[18px] rounded-full transition-colors" style={{ background: p.isFollowing ? ORANGE : colors.border }}>
                                    <span className="absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all" style={{ left: p.isFollowing ? 16 : 2 }} />
                                </span>
                            </button>
                        )}
                    </span>
                </div>

                {desc && (
                    <p className="mt-3 text-[13px] leading-relaxed" style={{ color: colors.textSecondary }}>
                        {expanded || desc.length <= DESC_LIMIT ? desc : `${desc.slice(0, DESC_LIMIT)}…`}
                        {desc.length > DESC_LIMIT && (
                            <button onClick={() => setExpanded((v) => !v)} className="ml-1 font-black text-[11px]" style={{ color: ORANGE }}>{expanded ? 'ver menos' : 'ver mais'}</button>
                        )}
                    </p>
                )}

                {/* links em texto (WhatsApp e redes sociais que tiverem link), juntos numa linha */}
                <LinkLinesV3
                    inline
                    lines={[
                        ...(p.whatsappLink ? [{ label: 'WhatsApp', url: p.whatsappLink } as LinkLine] : []),
                        ...p.links,
                    ]}
                    colors={colors}
                />

                {/* Comprar (destaque, quando a loja vende) e, numa linha só, Conversar e Compartilhar. Seguir fica no chip de seguidores lá em cima. O AGENDAR mora na seção "Horários livres" logo abaixo */}
                {(() => {
                    const buy = p.showBuy ?? true
                    const linkCls = 'inline-flex items-center gap-1.5 h-10 text-[13px] font-bold transition active:scale-95'
                    const hero = 'w-full h-12 rounded-2xl text-[15px] font-black flex items-center justify-center gap-2 transition active:scale-95'
                    return (
                        <div className="mt-3">
                            {(buy || p.contactSlot) && (
                                <div className="flex gap-2">
                                    {buy && (
                                        <button onClick={p.onOpenCatalog} className={hero} style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}>
                                            <ShoppingBag size={18} /> Comprar
                                        </button>
                                    )}
                                    {p.ratingsCount > 0 && (
                                        <button onClick={p.onOpenReviews} aria-label="Ver as avaliações da loja" className="flex-shrink-0 h-12 px-3.5 rounded-2xl inline-flex items-center gap-1.5 text-[13px] font-bold transition active:scale-95" style={{ background: soft, color: colors.textPrimary }}>
                                            <Star size={14} className="flex-shrink-0" style={{ color: ORANGE, fill: ORANGE }} />
                                            {p.rating.toFixed(1).replace('.', ',')} ({p.ratingsCount})
                                        </button>
                                    )}
                                    {p.contactSlot}
                                </div>
                            )}
                        </div>
                    )
                })()}

                {/* loja de produtos com agenda ligada: a agenda fica como atalho discreto */}
                {p.allowScheduling && !p.agendaSlot && (
                    <button onClick={p.onOpenSchedule} className="mt-2 w-full h-11 rounded-2xl px-3 flex items-center gap-2.5 text-left transition active:scale-[0.99]" style={{ background: soft }}>
                        <Calendar size={17} style={{ color: ORANGE }} className="flex-shrink-0" />
                        <span className="text-[13px] font-black flex-1" style={{ color: colors.textPrimary }}>Agendar serviço</span>
                        {p.nextOpen && <span className="text-[10px] font-bold" style={{ color: colors.textSecondary }}>{p.nextOpen.day} {p.nextOpen.open}</span>}
                    </button>
                )}

                {/* só o dono: chat e agenda */}
                {p.isOwner && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        <button onClick={p.onToggleChat} disabled={p.chatSaving} className={`${capsule} disabled:opacity-60`} style={p.chatEnabled ? { background: soft, color: colors.textPrimary } : { background: `${ORANGE}1a`, color: ORANGE, border: `1px dashed ${ORANGE}` }}>
                            <MessageCircle size={13} />
                            {p.chatEnabled ? 'Chat ativo' : 'Ativar chat'}
                        </button>
                        {!p.allowScheduling && (   /* agenda já ativa: não precisa dizer — os horários livres aparecem logo abaixo */
                        <button onClick={p.onOpenAgendaDialog} className={capsule} style={p.allowScheduling ? { background: soft, color: colors.textPrimary } : { background: `${ORANGE}1a`, color: ORANGE, border: `1px dashed ${ORANGE}` }}>
                            <Calendar size={13} />
                            {p.allowScheduling ? 'Agenda ativa' : 'Ativar agenda'}
                        </button>
                        )}
                    </div>
                )}

                {p.hereSlot}
                {p.agendaSlot}

                {p.extraSlot && <div className="mt-2 empty:hidden">{p.extraSlot}</div>}

                {p.ownerToolsSlot && <div className="mt-2">{p.ownerToolsSlot}</div>}

                {p.seller && (
                    <div className="mt-2 flex items-start justify-between gap-3">
                        {p.seller ? (
                            <details className="text-[11.5px] min-w-0" style={{ color: colors.textSecondary }}>
                                <summary className="cursor-pointer font-bold select-none">Quem vende</summary>
                                <p className="mt-1 leading-snug">{p.seller.name}{p.seller.doc ? ` · ${p.seller.doc}` : ''}{p.seller.address ? <><br />{p.seller.address}</> : null}</p>
                            </details>
                        ) : <span />}
                    </div>
                )}
            </div>
                    {p.isOwner && p.announceId && <div className="px-4 pb-4"><AnunciarEntrada kind="loja" subjectId={p.announceId} colors={colors} /></div>}
        </section>
    )
}
