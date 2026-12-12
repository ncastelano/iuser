// src/components/v3/ProfileHeaderV3.tsx
//
// Cabeçalho da página pública de um PERFIL: a CAPA (foto de fundo, qualquer perfil pode pôr; 29/11/2026), a foto redonda, o nome, os números
// e os BOTÕES DO QUE A PESSOA FAZ (Chamar, Agendar, Serviços: um por bloco que o perfil tem; o perfil não tem mais "tipo").
// Só apresentação (como StoreHeaderV3): dados e ações vêm de `Profile.tsx`; blocos complexos (avatar com moldura/zoom/upload, janelas
// da agenda, mapa ao vivo, botão de conversar) chegam prontos por slots, então a regra é a mesma da v2.
'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import AnunciarEntrada from '@/components/anuncio/AnunciarEntrada'
import SocialLinksV3 from './SocialLinksV3'
import type { SocialLink } from '@/lib/socialLinks'
import { ArrowLeft, Calendar, Camera, Eye, ImagePlus, MapPin, MessageCircle, Pencil, Share2, Star, UserCheck, UserPlus, Users, Volume2 } from 'lucide-react'
import { toast } from '@/lib/toast'

const ORANGE = '#f97316'
// o botão padrão do iUser: laranja que vai para o vermelho
const PRIMARY_BG = 'linear-gradient(135deg, #f97316, #dc2626)'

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
    /** id do dono (para o cartão 'Anuncie sua entrada'); só aparece quando isOwner */
    announceId?: string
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
    /** a CAPA (profiles.banner_url); o dono troca pelo botão da câmera */
    cover?: string | null
    /** formato da capa: imagem (mais alta), banner (tamanho atual) ou vídeo (mais alta, mudo em loop) */
    coverKind?: 'imagem' | 'banner' | 'video'
    /** abre a janela "Trocar capa" (imagem, banner ou vídeo) */
    onOpenCover?: () => void
    /** compartilhar o perfil (para todos) */
    onShare?: () => void
    /** o dono vê a página como o cliente vê */
    onViewAsClient?: () => void
    /** um botão por coisa que a pessoa faz (motorista, agenda, serviços), na cor do bloco; levam ao bloco na página */
    actions?: { key: string; label: string; icon: ReactNode; color: string; onClick: () => void }[]
    /** "Denunciar perfil" (quem não é o dono) */
    reportSlot?: ReactNode
    /** o voltar fica DENTRO do cartão (canto de cima, à esquerda) */
    onBack?: () => void
    /** cartão de motorista: avatar e nome à esquerda, o botão Seguir à direita */
    driverLayout?: boolean
    /** blocos do perfil que o DONO liga ou desliga (botões no modo dono) */
    blockToggles?: { key: string; label: string; icon: ReactNode; on: boolean; saving: boolean; available: boolean; hint: string; onToggle: () => void }[]
    /** bloco de lojas desligado: some para quem não é o dono (o dono continua vendo, para religar) */
    hideStores?: boolean
    /** nota média e quantidade de avaliações (desenho igual ao da loja) */
    rating?: number
    ratingsCount?: number
}

export default function ProfileHeaderV3(p: ProfileHeaderV3Props) {
    const { colors } = p
    const [expanded, setExpanded] = useState(false)
    const soft = `${colors.border}40`
    const DESC_LIMIT = 120
    if (!p.driverLayout) return <ProfileHeaderCompact {...p} />
    const desc = p.description || ''
    const capsule = 'inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-bold transition active:scale-95 max-w-full'
    const shareButton = p.onShare ? (
                    <button onClick={p.onShare} className="h-11 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 transition active:scale-95" style={{ background: soft, color: colors.textPrimary }}>
                        <Share2 size={15} />
                        Compartilhar
                    </button>
    ) : null
    
    return (
        <section className="relative rounded-[28px] overflow-hidden" style={{ background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: colors.shadow }}>
            {/* a capa: com foto, o topo do cartão; sem foto, nada (o dono vê o atalho para pôr uma) */}
            {p.cover && (
                <div className={`relative w-full overflow-hidden ${p.coverKind === 'banner' || !p.coverKind ? 'h-[150px]' : 'aspect-[4/5] max-h-[560px]'}`} style={{ background: soft }}>
                    {p.coverKind === 'video'
                        ? <CoverVideo src={p.cover} />
                        : <img src={p.cover} alt="" className="w-full h-full object-cover" />}
                </div>
            )}
            {p.onBack && (
                <button onClick={p.onBack} aria-label="Voltar" className="absolute left-3 top-3 z-10 w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90"
                    style={p.cover ? { background: 'rgba(0,0,0,0.45)', color: '#fff', backdropFilter: 'blur(8px)' } : { background: soft, color: colors.textPrimary }}>
                    <ArrowLeft size={20} />
                </button>
            )}
            {p.isOwner && p.onOpenCover && (
                <button data-owner-only onClick={p.onOpenCover} className="absolute right-3 top-3 z-10 h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-black transition active:scale-95"
                    style={p.cover ? { background: 'rgba(0,0,0,0.45)', color: '#fff', backdropFilter: 'blur(8px)' } : { background: soft, color: colors.textPrimary }}>
                    <Camera size={14} />
                    Trocar capa
                </button>
            )}
            {/* modo motorista: "Ver como cliente" no meio da linha de cima, entre o voltar e a capa */}
            {p.isOwner && p.driverLayout && p.onViewAsClient && (
                <button data-owner-only onClick={p.onViewAsClient} className="absolute left-1/2 -translate-x-1/2 top-3 z-10 h-9 px-3 rounded-full flex items-center gap-1.5 text-[12px] font-black whitespace-nowrap transition active:scale-95"
                    style={p.cover ? { background: 'rgba(0,0,0,0.45)', color: '#fff', backdropFilter: 'blur(8px)' } : { background: soft, color: colors.textPrimary }}>
                    <Eye size={14} />
                    Ver como cliente
                </button>
            )}
            <div className={`px-4 pb-4 ${p.driverLayout ? (p.cover ? 'pt-2 relative' : 'pt-14 relative') : p.cover ? (p.coverKind && p.coverKind !== 'banner' ? '-mt-5 relative' : '-mt-14 relative') : 'pt-1'}`}>
                {/* foto redonda (sobre a capa, quando há), nome centralizado */}
                {p.driverLayout ? (
                    <div className="flex items-center gap-3">
                        <div className={`flex-shrink-0 relative ${p.cover ? '-mt-10' : ''}`}>{p.avatarSlot}</div>
                        <div className="min-w-0 flex-1 text-left pb-1">
                            <h1 className="text-[19px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{p.name}</h1>
                            {p.seen && (
                                <p className="mt-1 flex items-center gap-1.5 text-[11px] font-bold" style={{ color: p.seen.online ? '#16a34a' : colors.textSecondary }}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${p.seen.online ? 'animate-pulse' : ''}`} style={{ background: p.seen.online ? '#22c55e' : colors.textSecondary, opacity: p.seen.online ? 1 : 0.5 }} />
                                    {p.seen.text}
                                </p>
                            )}
                        </div>
                    </div>
                ) : (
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
                )}

                {desc && (
                    <p className={`mt-3 text-[13px] leading-relaxed ${p.driverLayout ? 'text-left' : 'text-center'}`} style={{ color: colors.textSecondary }}>
                        {expanded || desc.length <= DESC_LIMIT ? desc : `${desc.slice(0, DESC_LIMIT)}…`}
                        {desc.length > DESC_LIMIT && (
                            <button onClick={() => setExpanded((v) => !v)} className="ml-1 font-black text-[11px]" style={{ color: ORANGE }}>{expanded ? 'ver menos' : 'ver mais'}</button>
                        )}
                    </p>
                )}

                {p.address && (
                    <div className={`mt-3 flex ${p.driverLayout ? 'justify-start' : 'justify-center'}`}>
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

                {/* o que a pessoa FAZ: um botão por bloco (Chamar, Agendar, Serviços), na cor dele; leva ao bloco na página */}
                {p.actions && p.actions.length > 0 && (
                    <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${p.actions.length}, minmax(0, 1fr))` }}>
                        {p.actions.map((a) => (
                            <button key={a.key} onClick={a.onClick} className="h-12 rounded-2xl px-2 flex items-center justify-center gap-1.5 text-white text-[13px] font-black transition active:scale-[0.98]" style={{ background: a.color }}>
                                {a.icon}<span className="truncate">{a.label}</span>
                            </button>
                        ))}
                    </div>
                )}

                {/* ações */}
                <div className="mt-3 grid grid-cols-2 gap-2">
                    {p.isOwner && (
                        <button onClick={p.onEdit} className="col-span-2 h-11 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 transition active:scale-95" style={{ background: PRIMARY_BG, color: '#fff' }}>
                            <Pencil size={15} />
                            Editar perfil
                        </button>
                    )}
                    {p.isOwner && !p.driverLayout && p.onViewAsClient && (
                        <button onClick={p.onViewAsClient} className="h-11 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 transition active:scale-95" style={{ background: soft, color: colors.textPrimary }}>
                            <Eye size={15} />
                            Ver como cliente
                        </button>
                    )}
                    {!p.driverLayout && shareButton}
                    {(p.canFollow || (p.isOwner && p.driverLayout)) && (
                        <button
                            onClick={p.canFollow ? p.onFollowToggle : undefined}
                            disabled={!p.canFollow}
                            title={p.canFollow ? undefined : 'Você não segue o seu próprio perfil'}
                            className="h-11 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 transition active:scale-95 disabled:opacity-50 disabled:active:scale-100"
                            style={p.isFollowing ? { background: 'transparent', color: ORANGE, border: `2px solid ${ORANGE}` } : { background: PRIMARY_BG, color: '#fff' }}
                        >
                            {p.isFollowing ? <UserCheck size={16} /> : <UserPlus size={16} />}
                            {p.isFollowing ? 'Seguindo' : 'Seguir'}
                        </button>
                    )}
                    {p.driverLayout && shareButton}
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
                        {(p.blockToggles || []).map((b) => (
                            <button key={b.key} disabled={b.saving} className={`${capsule} disabled:opacity-60`}
                                onClick={() => (b.available ? b.onToggle() : toast.info(b.hint))}
                                style={b.on && b.available ? { background: soft, color: colors.textPrimary } : { background: `${colors.border}40`, color: colors.textSecondary, border: `1px dashed ${colors.textSecondary}` }}>
                                {b.icon}
                                {!b.available ? `${b.label} · sem cadastro` : b.on ? `${b.label} no perfil` : `${b.label} oculto`}
                            </button>
                        ))}
                    </div>
                )}

                {p.liveLocSlot && <div className="mt-3">{p.liveLocSlot}</div>}

                {p.stores.length > 0 && (!p.hideStores || p.isOwner) && (
                    <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
                        <span className="flex-shrink-0 text-[10px] font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Lojas</span>
                        {p.stores.map((s) => (
                            <button key={s.id} onClick={() => p.onOpenStore(s.slug)} aria-label={s.name} className="flex-shrink-0 relative w-[104px] h-[104px] rounded-2xl overflow-hidden text-left transition active:scale-95" style={{ background: `linear-gradient(135deg, ${ORANGE}, ${ORANGE}99)`, border: `1px solid ${colors.border}` }}>
                                {s.logoUrl ? <img src={s.logoUrl} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <span className="absolute inset-0 flex items-center justify-center text-white text-2xl font-black">{s.name?.charAt(0).toUpperCase()}</span>}
                                <span className="absolute inset-x-0 bottom-0 h-[60%] pointer-events-none" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.75), rgba(0,0,0,0))' }} />
                                <span className="absolute right-2 bottom-2 left-2 text-right text-[12px] font-black leading-tight text-white line-clamp-2">{s.name}</span>
                            </button>
                        ))}
                    </div>
                )}

                {p.dialogsSlot}

                {p.reportSlot && <div className="mt-2 flex justify-end">{p.reportSlot}</div>}
            </div>
                    {p.isOwner && p.announceId && <div className="px-4 pb-4"><AnunciarEntrada kind="pessoa" subjectId={p.announceId} colors={colors} /></div>}
        </section>
    )
}

/** Endereço curto no cabeçalho (mesma regra da loja): rua, número e cidade */
function shortAddress(full: string): string {
    const parts = full.split(',').map((x) => x.trim()).filter(Boolean)
    if (parts.length < 2) return full
    const street = parts[0]
    const cityPart = parts.find((x) => / - [A-Z]{2}$/.test(x))
    const city = cityPart ? cityPart.replace(/\s*-\s*[A-Z]{2}$/, '') : ''
    const head = /^\d/.test(parts[1]) ? `${street}, ${parts[1]}` : street
    return city ? `${head}, ${city}` : head
}

/** Cabeçalho do perfil com o MESMO desenho do cabeçalho da loja: voltar + foto + nome + situação numa linha,
    compartilhar redondo à direita, endereço e seguidores (com seguir) em cápsulas, Conversar e a ação principal. */
function ProfileHeaderCompact(p: ProfileHeaderV3Props) {
    const { colors } = p
    const [expanded, setExpanded] = useState(false)
    const soft = `${colors.border}40`
    const DESC_LIMIT = 90
    const desc = p.description || ''
    const capsule = 'inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-bold transition active:scale-95 max-w-full'
    const online = !!p.seen?.online

    return (
        <section className="relative rounded-[28px] overflow-hidden" style={{ background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: colors.shadow }}>
            {/* a capa (mesma de antes) */}
            {p.cover && (
                <div className={`relative w-full overflow-hidden ${p.coverKind === 'banner' || !p.coverKind ? 'h-[150px]' : 'aspect-[4/5] max-h-[560px]'}`} style={{ background: soft }}>
                    {p.coverKind === 'video'
                        ? <CoverVideo src={p.cover} />
                        : <img src={p.cover} alt="" className="w-full h-full object-cover" />}
                </div>
            )}
            {p.onBack && p.cover && (
                <button onClick={p.onBack} aria-label="Voltar" className="absolute left-3 top-3 z-10 w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90"
                    style={{ background: 'rgba(0,0,0,0.45)', color: '#fff', backdropFilter: 'blur(8px)' }}>
                    <ArrowLeft size={20} />
                </button>
            )}
            {p.isOwner && p.onOpenCover && p.cover && (
                <button data-owner-only onClick={p.onOpenCover} className="absolute right-3 top-3 z-10 h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-black transition active:scale-95"
                    style={{ background: 'rgba(0,0,0,0.45)', color: '#fff', backdropFilter: 'blur(8px)' }}>
                    <Camera size={14} />
                    Trocar capa
                </button>
            )}

            <div className={`px-4 pb-4 ${p.cover ? '-mt-10 relative' : 'pt-3'}`}>
                {/* voltar + foto + nome + situação + visitas, numa linha; compartilhar redondo à direita */}
                <div className="flex items-center gap-2.5">
                    {!p.cover && p.onBack && (
                        <button onClick={p.onBack} aria-label="Voltar" className="flex-shrink-0 rounded-full flex items-center justify-center transition active:scale-95" style={{ width: 46, height: 46, background: soft, color: colors.textPrimary }}>
                            <ArrowLeft size={20} />
                        </button>
                    )}
                    <div className="flex-shrink-0">{p.avatarSlot}</div>
                    <div className="min-w-0 flex-1">
                        <h1 className="text-[17px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{p.name}</h1>
                        {p.seen && (
                            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-bold min-w-0" style={{ color: online ? '#16a34a' : colors.textSecondary }}>
                                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${online ? 'animate-pulse' : ''}`} style={{ background: online ? '#22c55e' : colors.textSecondary, opacity: online ? 1 : 0.5 }} />
                                <span className="truncate">{p.seen.text}</span>
                            </p>
                        )}
                        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold" style={{ color: colors.textSecondary }} aria-label={`${p.visits} visitas`}>
                            <Eye size={12} className="flex-shrink-0" />
                            <b style={{ color: colors.textPrimary }}>{p.visits}</b>
                        </span>
                    </div>
                    {p.onShare && (
                        <button onClick={p.onShare} aria-label="Compartilhar o perfil" className="flex-shrink-0 w-11 h-11 rounded-full flex items-center justify-center transition active:scale-95" style={{ background: soft, color: colors.textPrimary }}>
                            <Share2 size={24} />
                        </button>
                    )}
                </div>

                {/* endereço + seguidores (com seguir) em cápsulas, numa linha */}
                <div className="mt-3 flex items-center gap-2 min-w-0">
                    {p.address && (
                        <button onClick={p.onOpenMaps} className={`${capsule} min-w-0 flex-1`} style={{ background: soft, color: colors.textPrimary }}>
                            <MapPin size={13} className="flex-shrink-0" style={{ color: ORANGE }} />
                            <span className="truncate">{shortAddress(p.address)}</span>
                        </button>
                    )}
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

                {p.liveLocSlot && <div className="mt-3">{p.liveLocSlot}</div>}

                {/* ação principal (laranja, como o Comprar da loja) + Conversar + nota */}
                {(() => {
                    const hero = 'w-full h-12 rounded-2xl text-[15px] font-black flex items-center justify-center gap-2 transition active:scale-95'
                    const main = p.isOwner ? null : (p.actions || [])[0]
                    return (
                        <div className="mt-3">
                            {p.isOwner ? (
                                <div className="flex gap-2">
                                    <button onClick={p.onEdit} className={hero} style={{ background: PRIMARY_BG, color: '#fff' }}>
                                        <Pencil size={16} /> Editar perfil
                                    </button>
                                    {p.onViewAsClient && (
                                        <button data-owner-only onClick={p.onViewAsClient} className="flex-shrink-0 h-12 px-3.5 rounded-2xl inline-flex items-center gap-1.5 text-[13px] font-bold transition active:scale-95" style={{ background: soft, color: colors.textPrimary }}>
                                            <Eye size={15} /> Como cliente
                                        </button>
                                    )}
                                </div>
                            ) : (main || p.contactSlot || (p.ratingsCount || 0) > 0) && (
                                <div className="flex gap-2">
                                    {main && (
                                        <button onClick={main.onClick} className={hero} style={{ background: main.color || PRIMARY_BG, color: '#fff' }}>
                                            {main.icon}{main.label}
                                        </button>
                                    )}
                                    {(p.ratingsCount || 0) > 0 && (
                                        <span className="flex-shrink-0 h-12 px-3.5 rounded-2xl inline-flex items-center gap-1.5 text-[13px] font-bold" style={{ background: soft, color: colors.textPrimary }}>
                                            <Star size={14} className="flex-shrink-0" style={{ color: ORANGE, fill: ORANGE }} />
                                            {(p.rating || 0).toFixed(1).replace('.', ',')} ({p.ratingsCount})
                                        </span>
                                    )}
                                    {p.contactSlot}
                                </div>
                            )}
                            {/* as outras ações da pessoa (Agendar, Serviços...) continuam como botões menores */}
                            {!p.isOwner && (p.actions || []).length > 1 && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                    {(p.actions || []).slice(1).map((a) => (
                                        <button key={a.key} onClick={a.onClick} className={capsule} style={{ background: soft, color: colors.textPrimary }}>
                                            <span style={{ color: a.color }}>{a.icon}</span>{a.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )
                })()}

                {/* contatos: WhatsApp (nome escrito) e as redes sociais que tiverem link */}
                {p.whatsappLink && (
                    <div className="mt-2">
                        <a href={p.whatsappLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 h-10 text-[13px] font-bold" style={{ color: colors.textPrimary }}>
                            <MessageCircle size={16} style={{ color: '#25D366' }} /> WhatsApp
                        </a>
                    </div>
                )}
                <SocialLinksV3 links={p.socialLinks} colors={colors} />

                {p.isOwner && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        {!p.cover && p.onOpenCover && (
                            <button data-owner-only onClick={p.onOpenCover} className={capsule} style={{ background: `${ORANGE}1a`, color: ORANGE, border: `1px dashed ${ORANGE}` }}>
                                <Camera size={13} />
                                Pôr capa
                            </button>
                        )}
                        <button onClick={p.onToggleChat} disabled={p.chatSaving} className={`${capsule} disabled:opacity-60`} style={p.chatEnabled ? { background: soft, color: colors.textPrimary } : { background: `${ORANGE}1a`, color: ORANGE, border: `1px dashed ${ORANGE}` }}>
                            <MessageCircle size={13} />
                            {p.chatEnabled ? 'Chat ativo' : 'Ativar chat'}
                        </button>
                        <button onClick={p.onOpenAgendaDialog} className={capsule} style={p.allowScheduling ? { background: soft, color: colors.textPrimary } : { background: `${ORANGE}1a`, color: ORANGE, border: `1px dashed ${ORANGE}` }}>
                            <Calendar size={13} />
                            {p.allowScheduling ? 'Agenda ativa' : 'Ativar agenda'}
                        </button>
                        {p.allowScheduling && (
                            <button onClick={p.onOpenOwnerAgenda} className={capsule} style={{ background: soft, color: colors.textPrimary }}>Ver minha agenda</button>
                        )}
                        {p.chatEnabled && (
                            <a href="/conversas" className={capsule} style={{ background: soft, color: colors.textPrimary }}>Ver conversas</a>
                        )}
                        {(p.blockToggles || []).map((b) => (
                            <button key={b.key} disabled={b.saving} className={`${capsule} disabled:opacity-60`}
                                onClick={() => (b.available ? b.onToggle() : toast.info(b.hint))}
                                style={b.on && b.available ? { background: soft, color: colors.textPrimary } : { background: `${colors.border}40`, color: colors.textSecondary, border: `1px dashed ${colors.textSecondary}` }}>
                                {b.icon}
                                {!b.available ? `${b.label} · sem cadastro` : b.on ? `${b.label} no perfil` : `${b.label} oculto`}
                            </button>
                        ))}
                    </div>
                )}

                {p.stores.length > 0 && (!p.hideStores || p.isOwner) && (
                    <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
                        <span className="flex-shrink-0 text-[10px] font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Lojas</span>
                        {p.stores.map((s) => (
                            <button key={s.id} onClick={() => p.onOpenStore(s.slug)} aria-label={s.name} className="flex-shrink-0 relative w-[104px] h-[104px] rounded-2xl overflow-hidden text-left transition active:scale-95" style={{ background: `linear-gradient(135deg, ${ORANGE}, ${ORANGE}99)`, border: `1px solid ${colors.border}` }}>
                                {s.logoUrl ? <img src={s.logoUrl} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <span className="absolute inset-0 flex items-center justify-center text-white text-2xl font-black">{s.name?.charAt(0).toUpperCase()}</span>}
                                <span className="absolute inset-x-0 bottom-0 h-[60%] pointer-events-none" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.75), rgba(0,0,0,0))' }} />
                                <span className="absolute right-2 bottom-2 left-2 text-right text-[12px] font-black leading-tight text-white line-clamp-2">{s.name}</span>
                            </button>
                        ))}
                    </div>
                )}

                {p.dialogsSlot}
                {p.reportSlot && <div className="mt-2 flex justify-end">{p.reportSlot}</div>}
            </div>
            {p.isOwner && p.announceId && <div className="px-4 pb-4"><AnunciarEntrada kind="pessoa" subjectId={p.announceId} colors={colors} /></div>}
        </section>
    )
}

/** a capa em vídeo: tenta tocar COM SOM logo ao abrir (navegadores que deixam); se não deixar, fica parada na 1ª imagem
    e a pessoa toca nela para ouvir. Um botão branco pisca ao entrar na página e some, para mostrar que há som. */
function CoverVideo({ src }: { src: string }) {
    const ref = useRef<HTMLVideoElement>(null)
    const [playing, setPlaying] = useState(false)
    const [hint, setHint] = useState(true)
    useEffect(() => {
        const v = ref.current
        if (!v) return
        v.muted = false
        const t = window.setTimeout(() => setHint(false), 1300)
        v.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
        return () => window.clearTimeout(t)
    }, [src])
    const toggle = () => {
        const v = ref.current
        if (!v) return
        if (v.paused) { v.muted = false; void v.play().then(() => setPlaying(true)).catch(() => setPlaying(false)) } else { v.pause(); setPlaying(false) }
    }
    return (
        <div className="relative w-full h-full">
            <style>{`@keyframes coverSoundPulse { 0% { opacity: .45; transform: scale(.92) } 45% { opacity: 1; transform: scale(1) } 100% { opacity: 0; transform: scale(1.06) } }`}</style>
            <video ref={ref} src={src} playsInline preload="auto" aria-label="Vídeo da capa" className="w-full h-full object-cover" onEnded={() => setPlaying(false)} onClick={toggle} />
            {hint && !playing && (
                <button type="button" onClick={toggle} aria-label="Ouvir o som do vídeo" className="absolute inset-0 m-auto w-16 h-16 rounded-full flex items-center justify-center bg-white text-[#111827] shadow-lg pointer-events-auto"
                    style={{ animation: 'coverSoundPulse 1.2s ease-out forwards', height: 64, width: 64, top: '50%', left: '50%', right: 'auto', bottom: 'auto', transform: 'translate(-50%, -50%)' }}>
                    <Volume2 size={26} />
                </button>
            )}
            {!playing && !hint && (
                <button type="button" onClick={toggle} aria-label="Tocar o vídeo da capa" className="absolute inset-0 flex items-center justify-center">
                    <span className="w-14 h-14 rounded-full flex items-center justify-center bg-black/50 text-white text-[22px]">▶</span>
                </button>
            )}
        </div>
    )
}
