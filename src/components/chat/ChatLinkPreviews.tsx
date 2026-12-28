// src/components/chat/ChatLinkPreviews.tsx
//
// O que aparece abaixo do texto de uma mensagem de comunidade por causa dos links: link de IMAGEM mostra a imagem; link do iUser
// mostra o cartão do item (loja, perfil, serviço, produto ou publicação). Outros links não geram nada (e nem chegam a ser enviados).
'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import ShareCardView from './ShareCardView'
import { fetchRequestCard, fetchShareCards, type ShareCard } from '@/lib/shareCards'
import { isImageUrl, iuserTarget, resolveIuserLink, urlsIn } from '@/lib/chatLinks'

function IuserCard({ path, request, url, laranja, cheio, onRemover }: { path: string; request: string | null; url: string; laranja?: boolean; cheio?: boolean; onRemover?: (url: string) => void; colors?: any; compact?: boolean }) {
    const [card, setCard] = useState<ShareCard | null>(null)
    useEffect(() => {
        let alive = true
        if (request) {   // /procurar-servico?pedido=<id>
            fetchRequestCard(request).then((c) => { if (alive) setCard(c) }, () => {})
            return () => { alive = false }
        }
        resolveIuserLink(path).then(async (r) => {
            if (!r || !alive) return
            const key = r.kind === 'store' ? { ref_store_id: r.id } : r.kind === 'profile' ? { ref_profile_id: r.id } : { ref_product_id: r.id }
            const cards = await fetchShareCards([key])
            if (alive) setCard(Object.values(cards)[0] || null)
        })
        return () => { alive = false }
    }, [path, request])
    if (!card) return null
    return <LinkCartao host="iuser.com.br" titulo={card.title || null} imagem={card.imageUrl || null} url={url} doIuser laranja={laranja} cheio={cheio} onRemover={onRemover} />
}

// Link de convite (/criar-loja-com-cadastro?ref=<perfil> ou /convite?ref=<perfil>): não é loja, perfil nem item, então o cartão
// é montado com o perfil de quem convida (foto e nome), igual à prévia do link lá fora.
function InviteCard({ url, slug, kind, colors, compact }: { url: string; slug: string; kind: 'loja' | 'pessoa'; colors: any; compact: boolean }) {
    const [card, setCard] = useState<ShareCard | null>(null)
    useEffect(() => {
        let alive = true
        resolveIuserLink(`/${slug}`).then(async (r) => {
            if (!r || r.kind !== 'profile' || !alive) return
            const cards = await fetchShareCards([{ ref_profile_id: r.id }])
            if (alive) setCard(Object.values(cards)[0] || null)
        }, () => {})
        return () => { alive = false }
    }, [slug])
    if (!card) return null
    const who = card.title
    const title = kind === 'loja' ? `${who} te convida para cadastrar sua loja no iUser` : `${who} te chamou pro iUser`
    const subtitle = kind === 'loja' ? 'Crie a conta e a loja juntos e já entre na rede dele.' : 'Entre pelo convite e comece agora.'
    return (
        <a href={url} target="_blank" rel="noopener noreferrer" className="block w-full max-w-[320px] rounded-2xl overflow-hidden"
            style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
            <div className="flex items-center gap-3 p-3">
                {card.imageUrl ? (
                    <img src={card.imageUrl} alt={who} referrerPolicy="no-referrer" className={`${compact ? 'w-12 h-12' : 'w-14 h-14'} rounded-full object-cover flex-shrink-0`} />
                ) : (
                    <div className={`${compact ? 'w-12 h-12' : 'w-14 h-14'} rounded-full flex-shrink-0`} style={{ background: colors.border }} />
                )}
                <div className="min-w-0">
                    <p className="text-sm font-black leading-snug">{title}</p>
                    <p className="text-xs mt-0.5" style={{ color: colors.textSecondary }}>{subtitle}</p>
                </div>
            </div>
            <div className="px-3 pb-3">
                <span className="block text-center text-xs font-black rounded-full py-2 text-white" style={{ background: '#f97316' }}>Abrir o convite</span>
            </div>
        </a>
    )
}

// Cartão de link: o MESMO desenho das figurinhas de link do Flash (escuro e translúcido, imagem à esquerda, site e título).
function LinkCartao({ host, titulo, imagem, url, doIuser, laranja, cheio, onRemover }: { host: string; titulo: string | null; imagem: string | null; url: string; doIuser: boolean; laranja?: boolean; cheio?: boolean; onRemover?: (url: string) => void }) {
    const cartao = (
        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={`inline-flex items-center w-full ${cheio ? '' : 'max-w-[260px]'}`}
            style={{ position: 'relative', padding: '6px 12px 6px 6px', borderRadius: 14, background: laranja ? '#f97316' : 'rgba(0,0,0,0.42)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.25)', textDecoration: 'none' }}>
            <span style={{ position: 'relative', width: 46, height: 46, borderRadius: 8, overflow: 'hidden', background: '#2563eb', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
                {imagem ? <img src={imagem} alt="" referrerPolicy="no-referrer" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 900, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{host}</span>
                {titulo && <span style={{ marginTop: 2, fontSize: 11, fontWeight: 700, opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 170 }}>{titulo}</span>}
            </span>
            {doIuser && <img src="/favicon-32x32.png" alt="iUser" width={14} height={14} style={{ position: 'absolute', right: 6, bottom: 6, borderRadius: 3 }} />}
        </a>
    )
    if (!onRemover) return cartao
    // o botão de fechar fica ao lado do cartão (não dentro do link)
    return (
        <div className="relative w-full">
            {cartao}
            <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRemover(url) }} aria-label="Tirar este link" className="absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center text-white" style={{ background: '#dc2626' }}>
                <X size={11} strokeWidth={3} />
            </button>
        </div>
    )
}

// Link de fora do iUser: pega a imagem, o título e o domínio que a própria página informa.
function ExternalCard({ url, laranja, cheio, onRemover }: { url: string; laranja?: boolean; cheio?: boolean; onRemover?: (url: string) => void }) {
    const [p, setP] = useState<{ title: string | null; image: string | null; domain: string } | null>(null)
    useEffect(() => {
        let alive = true
        fetch(`/api/link-preview?url=${encodeURIComponent(url)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => { if (alive && j?.preview) setP({ title: j.preview.title ?? null, image: j.preview.image ?? null, domain: j.preview.domain || '' }) })
            .catch(() => undefined)
        return () => { alive = false }
    }, [url])
    const host = (() => { try { return new URL(url).host } catch { return url } })()
    return <LinkCartao host={p?.domain || host} titulo={p?.title ?? null} imagem={p?.image && /^https:\/\//.test(p.image) ? p.image : null} url={url} doIuser={false} laranja={laranja} cheio={cheio} onRemover={onRemover} />
}

export default function ChatLinkPreviews({ content, colors, compact = false, max = 3, laranja = false, cheio = false, onRemover }: { content: string; colors: any; compact?: boolean; max?: number; laranja?: boolean; cheio?: boolean; onRemover?: (url: string) => void }) {
    const urls = urlsIn(content).slice(0, max)
    const [broken, setBroken] = useState<Record<string, boolean>>({})
    if (urls.length === 0) return null
    return (
        <div className="flex flex-col gap-2">
            {urls.map((u) => {
                if (isImageUrl(u)) {
                    if (broken[u]) return null
                    return (
                        <a key={u} href={u} target="_blank" rel="noopener noreferrer nofollow" className="block max-w-[320px]">
                            <img src={u} alt="Imagem enviada" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken((b) => ({ ...b, [u]: true }))}
                                className={`rounded-2xl w-full object-cover ${compact ? 'max-h-40' : 'max-h-72'}`} style={{ border: `1px solid ${colors.border}` }} />
                        </a>
                    )
                }
                const t = iuserTarget(u)
                const inviteRef = t && (t.path === '/criar-loja-com-cadastro' || t.path === '/convite') ? t.search.get('ref') : null
                if (inviteRef) return <InviteCard key={u} url={u} slug={inviteRef} kind={t!.path === '/convite' ? 'pessoa' : 'loja'} colors={colors} compact={compact} />
                const request = t && t.path === '/procurar-servico' ? (t.search.get('ver') || t.search.get('pedido')) : null
                return t ? <IuserCard key={u} path={t.path} request={request} url={u} laranja={laranja} cheio={cheio} onRemover={onRemover} /> : <ExternalCard key={u} url={u} laranja={laranja} cheio={cheio} onRemover={onRemover} />
            })}
        </div>
    )
}
