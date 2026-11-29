// src/components/v3/ProfileHeaderV3.tsx
//
// Cabeçalho da página pública de um PERFIL na interface 3.0: foto redonda, nome, atalhos em cápsulas e linha de ações (sem capa: a navbar da v3 já é a faixa laranja).
// Só apresentação (como StoreHeaderV3): dados e ações vêm de `Profile.tsx`; blocos complexos (avatar com moldura/zoom/upload, janelas
// da agenda, mapa ao vivo, botão de conversar) chegam prontos por slots, então a regra é a mesma da v2.
'use client'

import { useState, type ReactNode } from 'react'
import SocialLinksV3 from './SocialLinksV3'
import type { SocialLink } from '@/lib/socialLinks'
import { ArrowLeft, Calendar, Eye, MapPin, MessageCircle, Pencil, UserCheck, UserPlus, Users } from 'lucide-react'

const ORANGE = '#f97316'

export interface ProfileHeaderV3Store { id: string; name: string; slug: string; logoUrl: string | null }

export interface ProfileHeaderV3Props {
    colors: any
    name: string
    avatarSlot: ReactNode
    levelSlot?: ReactNode
    seen?: { online: boolean; text: string } | null
    description?: string | null
    address?: string | null
    onOpenMaps: () => void
    visits: number
    followers: number
    following: number
    onOpenFollowers: () => void
    onOpenFollowing: () => void
    canFollow: boolean
    isFollowing: boolean
    onFollowToggle: () => void
    whatsappLink?: string | null
    /** redes sociais com link (Instagram, YouTube, X, GitHub): só aparece botão de quem tiver */
    socialLinks: SocialLink[]
    contactSlot?: ReactNode
    liveLocSlot?: ReactNode
    dialogsSlot?: ReactNode
    isOwner: boolean
    onEdit: () => void
    chatEnabled: boolean
    chatSaving: boolean
    onToggleChat: () => void
    allowScheduling: boolean
    onOpenAgendaDialog: () => void
    onOpenOwnerAgenda: () => void
    onOpenSchedule: () => void
    ownerFirstName: string
    stores: ProfileHeaderV3Store[]
    onOpenStore: (slug: string) => void
    /** TIPO DO PERFIL (17/11/2026): o botão principal para quem visita (Agendar, Solicitar corrida, Contratar); o perfil Pessoal não tem */
    mainAction?: { label: string; sub?: string; icon: ReactNode; color: string; onClick: () => void } | null
    /** cartão próprio do tipo (o veículo do motorista), logo abaixo do botão principal */
    typeSlot?: ReactNode
    /** só o dono: o tipo do perfil e o que falta para ele funcionar, com o atalho para trocar */
    ownerTypeSlot?: ReactNode
    /** "Denunciar perfil" (quem não é o dono) */
    reportSlot?: ReactNode
    /** o voltar fica DENTRO do cartão (canto de cima, à esquerda) */
    onBack?: () => void
}

export default function ProfileHeaderV3(p: ProfileHeaderV3Props) {
    const { colors } = p
    const [expanded, setExpanded] = useState(false)
    const soft = `${colors.border}40`
    const DESC_LIMIT = 120
    const desc = p.description || ''
    const capsule = 'inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-bold transition active:scale-95 max-w-full'
    
    return (
        <section className="relative rounded-[28px] overflow-hidden" style={{ background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: colors.shadow }}>
            {p.onBack && (
                <button onClick={p.onBack} aria-label="Voltar" className="absolute left-3 top-3 z-10 w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90" style={{ background: soft, color: colors.textPrimary }}>
                    <ArrowLeft size={20} />
                </button>
            )}
            <div className="px-4 pb-4 pt-1">
                {/* foto redonda sobre a capa, nome centralizado */}
                <div className="flex flex-col items-center text-center">
                    {p.avatarSlot}
                    <h1 className="mt-2 text-[19px] font-black leading-tight" style={{ color: colors.textPrimary }}>{p.name}</h1>
                    {p.seen && (
                        <p className="mt-1 flex items-center justify-center gap-1.5 text-[11px] font-bold" style={{ color: p.seen.online ? '#16a34a' : colors.textSecondary }}>
                            <span className={`w-1.5 h-1.5 rounded-full ${p.seen.online ? 'animate-pulse' : ''}`} style={{ background: p.seen.online ? '#22c55e' : colors.textSecondary, opacity: p.seen.online ? 1 : 0.5 }} />
                            {p.seen.text}
                        </p>
                    )}
                </div>

                {desc && (
                    <p className="mt-3 text-[13px] leading-relaxed text-center" style={{ color: colors.textSecondary }}>
                        {expanded || desc.length <= DESC_LIMIT ? desc : `${desc.slice(0, DESC_LIMIT)}…`}
                        {desc.length > DESC_LIMIT && (
                            <button onClick={() => setExpanded((v) => !v)} className="ml-1 font-black text-[11px]" style={{ color: ORANGE }}>{expanded ? 'ver menos' : 'ver mais'}</button>
                        )}
                    </p>
                )}

                {p.address && (
                    <div className="mt-3 flex justify-center">
                        <button onClick={p.onOpenMaps} className={capsule} style={{ background: soft, color: colors.textPrimary }}>
                            <MapPin size={13} className="flex-shrink-0" style={{ color: ORANGE }} />
                            <span className="truncate max-w-[220px]">{p.address}</span>
                        </button>
                    </div>
                )}
                <div className="mt-3 grid grid-cols-3 gap-2">
                    <button onClick={p.onOpenFollowers} className="rounded-2xl px-2 py-2.5 flex flex-col items-center text-center transition active:scale-95" style={{ background: soft }}>
                        <span className="text-[16px] font-black leading-none" style={{ color: colors.textPrimary }}>{p.followers}</span>
                        <span className="mt-1 text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>seguidores</span>
                    </button>
                    <button onClick={p.onOpenFollowing} className="rounded-2xl px-2 py-2.5 flex flex-col items-center text-center transition active:scale-95" style={{ background: soft }}>
                        <span className="text-[16px] font-black leading-none" style={{ color: colors.textPrimary }}>{p.following}</span>
                        <span className="mt-1 text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>seguindo</span>
                    </button>
                    <div className="rounded-2xl px-2 py-2.5 flex flex-col items-center text-center" style={{ background: soft }}>
                        <span className="flex items-center gap-1 text-[16px] font-black leading-none" style={{ color: colors.textPrimary }}><Eye size={13} />{p.visits}</span>
                        <span className="mt-1 text-[10.5px] font-bold" style={{ color: colors.textSecondary }}>visitas</span>
                    </div>
                </div>

                {/* botão principal do TIPO do perfil (Agendar, Solicitar corrida, Contratar) — o perfil Pessoal não tem */}
                {p.mainAction && (
                    <button onClick={p.mainAction.onClick} className="mt-3 w-full h-14 rounded-2xl px-4 flex items-center gap-3 text-left text-white transition active:scale-[0.99]" style={{ background: p.mainAction.color, boxShadow: `0 8px 20px -10px ${p.mainAction.color}` }}>
                        <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,255,255,0.2)' }}>{p.mainAction.icon}</span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-black leading-tight truncate">{p.mainAction.label}</span>
                            {p.mainAction.sub && <span className="block text-[11.5px] font-bold leading-tight truncate opacity-90">{p.mainAction.sub}</span>}
                        </span>
                    </button>
                )}
                {p.typeSlot && <div className="mt-2">{p.typeSlot}</div>}
                {p.ownerTypeSlot && <div className="mt-3">{p.ownerTypeSlot}</div>}

                {/* ações */}
                <div className="mt-3 flex items-center gap-2">
                    {p.canFollow && (
                        <button
                            onClick={p.onFollowToggle}
                            className="flex-1 h-11 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 transition active:scale-95"
                            style={p.isFollowing ? { background: 'transparent', color: ORANGE, border: `2px solid ${ORANGE}` } : { background: ORANGE, color: '#fff' }}
                        >
                            {p.isFollowing ? <UserCheck size={16} /> : <UserPlus size={16} />}
                            {p.isFollowing ? 'Seguindo' : 'Seguir'}
                        </button>
                    )}
                    {p.isOwner && (
                        <button onClick={p.onEdit} className="flex-1 h-11 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 transition active:scale-95" style={{ background: ORANGE, color: '#fff' }}>
                            <Pencil size={15} />
                            Editar perfil
                        </button>
                    )}
                </div>

                {/* contatos: WhatsApp (nome escrito) e a conversa pelo iUser; depois as redes sociais que tiverem link */}
                {(p.whatsappLink || p.contactSlot) && (
                    <div className="mt-2 flex items-center gap-2">
                        {p.whatsappLink && (
                            <a href={p.whatsappLink} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-0 h-11 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 transition active:scale-95" style={{ background: '#25D3661f', color: '#16a34a' }}>
                                <MessageCircle size={16} />
                                WhatsApp
                            </a>
                        )}
                        {p.contactSlot}
                    </div>
                )}
                <SocialLinksV3 links={p.socialLinks} colors={colors} />

                {!p.isOwner && p.allowScheduling && !p.mainAction?.label.startsWith('Agendar') && (
                    <button onClick={p.onOpenSchedule} className="mt-2 w-full h-11 rounded-2xl px-3 flex items-center gap-2.5 text-left transition active:scale-[0.99]" style={{ background: soft }}>
                        <Calendar size={17} style={{ color: ORANGE }} className="flex-shrink-0" />
                        <span className="text-[13px] font-black flex-1 truncate" style={{ color: colors.textPrimary }}>Agendar com {p.ownerFirstName}</span>
                    </button>
                )}

                {p.isOwner && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        <button onClick={p.onToggleChat} disabled={p.chatSaving} className={`${capsule} disabled:opacity-60`} style={p.chatEnabled ? { background: soft, color: colors.textPrimary } : { background: `${ORANGE}1a`, color: ORANGE, border: `1px dashed ${ORANGE}` }}>
                            <MessageCircle size={13} />
                            {p.chatEnabled ? 'Chat ativo' : 'Ativar chat'}
                        </button>
                        <button onClick={p.onOpenAgendaDialog} className={capsule} style={p.allowScheduling ? { background: soft, color: colors.textPrimary } : { background: `${ORANGE}1a`, color: ORANGE, border: `1px dashed ${ORANGE}` }}>
                            <Calendar size={13} />
                            {p.allowScheduling ? 'Agenda ativa' : 'Ativar agenda'}
                        </button>
                        {p.allowScheduling && (
                            <button onClick={p.onOpenOwnerAgenda} className={capsule} style={{ background: soft, color: colors.textPrimary }}>
                                Ver minha agenda
                            </button>
                        )}
                        {p.chatEnabled && (
                            <a href="/conversas" className={capsule} style={{ background: soft, color: colors.textPrimary }}>Ver conversas</a>
                        )}
                    </div>
                )}

                {p.liveLocSlot && <div className="mt-3">{p.liveLocSlot}</div>}

                {p.stores.length > 0 && (
                    <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
                        <span className="flex-shrink-0 text-[10px] font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Lojas</span>
                        {p.stores.map((s) => (
                            <button key={s.id} onClick={() => p.onOpenStore(s.slug)} className="flex-shrink-0 h-8 pl-1 pr-3 rounded-full flex items-center gap-1.5 text-[11px] font-black transition active:scale-95" style={{ background: soft, color: colors.textPrimary }}>
                                <span className="w-6 h-6 rounded-full overflow-hidden flex items-center justify-center" style={{ background: `${ORANGE}26` }}>
                                    {s.logoUrl ? <img src={s.logoUrl} alt={s.name} className="w-full h-full object-cover" /> : <span style={{ color: ORANGE }}>{s.name?.charAt(0).toUpperCase()}</span>}
                                </span>
                                {s.name}
                            </button>
                        ))}
                    </div>
                )}

                {p.dialogsSlot}

                {p.reportSlot && <div className="mt-2 flex justify-end">{p.reportSlot}</div>}
            </div>
        </section>
    )
}
