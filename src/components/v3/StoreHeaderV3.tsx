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
    ArrowLeft, ShoppingBag, Calendar, Clock, Eye, MapPin, MessageCircle, Star, UserCheck, UserPlus, Users,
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

export default function StoreHeaderV3(p: StoreHeaderV3Props) {
    const { colors } = p
    const [expanded, setExpanded] = useState(false)
    const [zoom, setZoom] = useState(false)   // tocar no logo abre ele grande
    const soft = `${colors.border}40`
    const statusColor = p.isOpen ? '#16a34a' : '#ef4444'
    const DESC_LIMIT = 90
    const desc = p.description || ''
    const initial = (p.name || '?').charAt(0).toUpperCase()

    // Seguir SOZINHO na linha (sem Comprar e sem Conversar): a nota e as visitas vão para o lado dele, em vez de ficar na fileira de cápsulas
    const followAlone = !!p.canFollow && !(p.showBuy ?? true) && !p.contactSlot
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
                    <StoreFrame level={p.level} size={46} innerRadius={16} ring={3} bg={colors.background} className="flex-shrink-0">
                    <div onClick={() => p.imageUrl && setZoom(true)} role={p.imageUrl ? 'button' : undefined} aria-label={p.imageUrl ? 'Ver o logo grande' : undefined} className={`flex-shrink-0 w-[46px] h-[46px] rounded-2xl overflow-hidden flex items-center justify-center ${p.imageUrl ? 'cursor-zoom-in' : ''}`} style={{ background: colors.surface, outline: `2px solid ${statusColor}`, outlineOffset: 1 }}>
                        {p.imageUrl ? <img src={p.imageUrl} alt="" className="w-full h-full object-cover" /> : <span className="text-xl font-black" style={{ color: ORANGE }}>{initial}</span>}
                    </div>
                    </StoreFrame>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[17px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{p.name}</h2>
                        <button
                            onClick={() => { if (p.hasHours) p.onOpenHours() }}
                            className="flex items-center gap-1 text-[11px] font-bold mt-0.5 max-w-full"
                            style={{ color: statusColor }}
                        >
                            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: statusColor }} />
                            <span className="truncate">{p.statusText}</span>
                        </button>
                    </div>
                </div>

                {/* atalhos em cápsulas, numa fileira só (rola para o lado se não couber) */}
                {/* 23/11/2026: as cápsulas QUEBRAM de linha (uma embaixo da outra quando não cabem), compactas, em vez de rolar de lado */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {!followAlone && <>
                    {p.ratingsCount > 0 && (
                        <button onClick={p.onOpenReviews} aria-label="Ver as avaliações da loja" className={`${capsule} flex-shrink-0 active:scale-95 transition`} style={{ background: soft, color: colors.textPrimary }}>
                            <Star size={13} className="flex-shrink-0" style={{ color: ORANGE, fill: ORANGE }} />
                            {p.rating.toFixed(1).replace('.', ',')} ({p.ratingsCount})
                        </button>
                    )}
                    <span className={`${capsule} flex-shrink-0`} style={{ background: soft, color: colors.textSecondary }}>
                        <Eye size={13} className="flex-shrink-0" />
                        <b style={{ color: colors.textPrimary }}>{p.visitors}</b>
                    </span>
                    </>}
                    <button onClick={p.onOpenFollowers} className={`${capsule} flex-shrink-0`} style={{ background: soft, color: colors.textSecondary }}>
                        <Users size={13} className="flex-shrink-0" />
                        <b style={{ color: colors.textPrimary }}>{p.followers}</b> seguidores
                    </button>
                    {!p.isOpen && p.nextOpen && (
                        <button onClick={() => p.hasHours && p.onOpenHours()} className={`${capsule} flex-shrink-0`} style={{ background: `${ORANGE}1a`, color: ORANGE }}>
                            <Clock size={13} className="flex-shrink-0" />
                            Abre {p.nextOpen.day} às {p.nextOpen.open}
                        </button>
                    )}
                    {p.address && (
                        <button onClick={p.onOpenMaps} className={`${capsule} flex-shrink-0`} style={{ background: soft, color: colors.textPrimary }}>
                            <MapPin size={13} className="flex-shrink-0" style={{ color: ORANGE }} />
                            <span className="truncate">{p.address}</span>
                        </button>
                    )}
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

                {/* Comprar (quando a loja vende), Seguir e Conversar (quando o chat está ativo) numa linha só. O AGENDAR não é mais um botão aqui: mora na seção "Horários livres" logo abaixo (escolher um horário ou "Agendar um serviço") */}
                {(() => {
                    const buy = p.showBuy ?? true
                    const big = 'h-11 rounded-full text-[14px] font-black flex items-center justify-center gap-1.5 transition active:scale-95'
                    const follow = p.canFollow ? (
                        <button
                            onClick={p.onFollowToggle}
                            className={`flex-1 px-4 ${big}`}
                            style={p.isFollowing ? { background: soft, color: colors.textPrimary } : { background: 'transparent', color: ORANGE, border: `2px solid ${ORANGE}` }}
                        >
                            {p.isFollowing ? <UserCheck size={16} /> : <UserPlus size={16} />}
                            {p.isFollowing ? 'Seguindo' : 'Seguir'}
                        </button>
                    ) : null
                    // Comprar, Seguir e Conversar ficam NUMA linha só
                    return (
                        <div className="mt-3 flex items-center gap-2">
                            {buy && (
                                <button onClick={p.onOpenCatalog} className={`flex-1 ${big}`} style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}>
                                    <ShoppingBag size={16} /> Comprar
                                </button>
                            )}
                            {follow}
                            {followAlone && <div className="flex flex-wrap gap-1.5 min-w-0">
                    {p.ratingsCount > 0 && (
                        <button onClick={p.onOpenReviews} aria-label="Ver as avaliações da loja" className={`${capsule} flex-shrink-0 active:scale-95 transition`} style={{ background: soft, color: colors.textPrimary }}>
                            <Star size={13} className="flex-shrink-0" style={{ color: ORANGE, fill: ORANGE }} />
                            {p.rating.toFixed(1).replace('.', ',')} ({p.ratingsCount})
                        </button>
                    )}
                    <span className={`${capsule} flex-shrink-0`} style={{ background: soft, color: colors.textSecondary }}>
                        <Eye size={13} className="flex-shrink-0" />
                        <b style={{ color: colors.textPrimary }}>{p.visitors}</b>
                    </span>
                            </div>}
                            {p.contactSlot}
                        </div>
                    )
                })()}

                {/* loja de produtos com agenda ligada: a agenda fica como atalho discreto */}
                {p.allowScheduling && !p.agendaSlot && (
                    <button onClick={p.onOpenSchedule} className="mt-2 w-full h-11 rounded-2xl px-3 flex items-center gap-2.5 text-left transition active:scale-[0.99]" style={{ background: soft }}>
                        <Calendar size={17} style={{ color: ORANGE }} className="flex-shrink-0" />
                        <span className="text-[13px] font-black flex-1" style={{ color: colors.textPrimary }}>Agendar atendimento</span>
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
