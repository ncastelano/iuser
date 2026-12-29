'use client'
import { origemSeItem } from '@/lib/itemVisit'
// Seções de Flash e de publicações da home v4 (cópias das seções do Social, no desenho da v4).
// Regra de espaço: com 1 ou 2 cartões, eles dividem a largura toda; a partir de 3, a fileira rola para o lado.
import { useEffect, useState, type ReactNode } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Heart, MessageCircle, Plus } from 'lucide-react'
import { flashGradient, mediaSrc, shortCount, timeAgo, authorAvatarUrl, type FlashItem } from '@/modules/flash'
import { loadFlashes, loadPublications, loadStorePublications } from '@/modules/people'
import { TituloV4 } from './BlocoV4'
import { ImagemV4 } from './Esqueleto'

import LogoLojaV4 from '@/v4/LogoLojaV4'
const LARG = 128
const ALT = 210
const ACCENT = '#f97316'

function useSecao<T>(load: () => Promise<T[]>): T[] | null {
    const [dados, setDados] = useState<T[] | null>(null)
    useEffect(() => {
        let vivo = true
        load().then((d) => vivo && setDados(d), () => vivo && setDados([]))
        return () => { vivo = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return dados
}

/** Fileira: 1 ou 2 itens dividem a largura; 3 ou mais rolam para o lado com o tamanho fixo. */
function TrilhoV4({ n, children }: { n: number; children: (largura: number | string) => ReactNode }) {
    const curta = n <= 2
    return (
        <div className={`${curta ? 'flex gap-2.5' : 'flex gap-2.5 overflow-x-auto scrollbar-hide snap-x'} -mx-4 px-4 pb-2`}>
            {children(curta ? '100%' : LARG)}
        </div>
    )
}

const Esqueleto = () => <span className="block w-[128px] h-[210px] rounded-3xl v4-shimmer flex-shrink-0" />

function Avatar({ src, nome, loja = false }: { src: string | null; nome: string; loja?: boolean }) {
    return (
        <span className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center text-[11px] font-black flex-shrink-0" style={{ background: 'rgba(255,255,255,0.3)', boxShadow: '0 0 0 1.5px #fff' }}>
            {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : loja ? <LogoLojaV4 nome={nome} className="w-full h-full" /> : nome.charAt(0).toUpperCase()}
        </span>
    )
}

export function FlashV4({ onOpen, onNew, onAll }: { onOpen: (f: FlashItem) => void; onNew: () => void; onAll: () => void }) {
    const flashes = useSecao(() => loadFlashes(12, 'all'))
    if (flashes && flashes.length === 0) return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="flash" sub="Posts rápidos das pessoas, em tela cheia" acao={{ label: 'Abrir o feed', onClick: onAll }}>Flash</TituloV4>
            <button onClick={onNew} className="w-full h-14 rounded-2xl flex items-center gap-3 px-3 text-left transition active:scale-[0.99]" style={{ border: `1.5px dashed ${ACCENT}`, background: `${ACCENT}10`, color: ACCENT }}>
                <span className="w-9 h-9 rounded-full flex items-center justify-center text-white flex-shrink-0" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}><Plus size={18} strokeWidth={3} /></span>
                <span className="text-[13px] font-black">Seja o primeiro: postar um flash</span>
            </button>
        </section>
    )
    const itens = flashes ?? []
    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="flash" sub="Posts rápidos das pessoas, em tela cheia" acao={{ label: 'Abrir o feed', onClick: onAll }}>Flash</TituloV4>
            {flashes === null ? <TrilhoV4 n={3}>{() => <><Esqueleto /><Esqueleto /><Esqueleto /></>}</TrilhoV4> : (
                <TrilhoV4 n={itens.length + 1}>
                    {(larg) => (
                        <>
                            <button onClick={onNew} className="flex-shrink-0 rounded-3xl flex flex-col items-center justify-center gap-2 transition active:scale-95 snap-start" style={{ width: larg, height: ALT, border: `2px dashed ${ACCENT}`, color: ACCENT, background: `${ACCENT}10` }}>
                                <span className="w-11 h-11 rounded-full flex items-center justify-center text-white" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}><Plus size={22} strokeWidth={3} /></span>
                                <span className="text-[12px] font-black">Postar um flash</span>
                            </button>
                            {itens.map((f) => {
                                const src = mediaSrc(f)
                                const [c1, c2] = flashGradient(f.id)
                                const avatar = authorAvatarUrl(f.authorAvatar)
                                return (
                                    <button key={f.id} onClick={() => onOpen(f)} className="snap-start flex-shrink-0 rounded-3xl overflow-hidden relative text-left transition active:scale-95" style={{ width: larg, height: ALT, background: `linear-gradient(160deg, ${c1}, ${c2})` }}>
                                        {src && f.mediaType !== 'video' && <img src={src} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}
                                        {src && f.mediaType === 'video' && <video src={src} muted playsInline preload="metadata" className="absolute inset-0 w-full h-full object-cover" />}
                                        {!src && <span className="absolute inset-0 flex items-center justify-center px-3 pb-10 text-white text-[14px] font-black leading-tight text-center line-clamp-6">{f.content}</span>}
                                        <span className="absolute inset-x-0 bottom-0 h-20" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)' }} />
                                        <span className="absolute left-2 right-2 bottom-2 flex items-center gap-1.5 text-white">
                                            <Avatar src={avatar} nome={f.authorName} loja={f.authorKind === 'store'} />
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[11px] font-black truncate">{f.authorName}</span>
                                                <span className="flex items-center gap-1 text-[9px] opacity-90"><Heart size={9} fill="#fff" /> {shortCount(f.likeCount)} · {timeAgo(f.createdAt)}</span>
                                            </span>
                                        </span>
                                    </button>
                                )
                            })}
                        </>
                    )}
                </TrilhoV4>
            )}
        </section>
    )
}

export function PublicacoesPessoasV4({ onOpen }: { onOpen: (f: FlashItem) => void }) {
    const router = useRouter()
    const pubs = useSecao(() => loadPublications(10, 'all'))
    if (pubs && pubs.length === 0) return null
    const lista = pubs ?? []
    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="social" sub="O que estão compartilhando agora" acao={{ label: 'Ver todas', onClick: () => router.push('/flash?filtro=publicacoes') }}>Publicações das pessoas</TituloV4>
            {pubs === null ? <TrilhoV4 n={3}>{() => <><Esqueleto /><Esqueleto /><Esqueleto /></>}</TrilhoV4> : (
                <TrilhoV4 n={lista.length}>
                    {(larg) => lista.map((f) => {
                        const src = mediaSrc(f)
                        const [c1, c2] = flashGradient(f.id)
                        const texto = f.title || f.content
                        const avatar = authorAvatarUrl(f.authorAvatar)
                        return (
                            <button key={f.id} onClick={() => onOpen(f)} className="snap-start flex-shrink-0 rounded-3xl overflow-hidden relative text-left transition active:scale-95" style={{ width: larg, height: ALT, background: `linear-gradient(160deg, ${c1}, ${c2})` }}>
                                {src && <img src={src} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}
                                {!src && <span className="absolute inset-0 flex items-center justify-center px-3 pb-12 text-white text-[14px] font-black leading-tight text-center line-clamp-6">{texto}</span>}
                                <span className="absolute inset-x-0 bottom-0 h-28" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.8), transparent)' }} />
                                <span className="absolute left-2 right-2 bottom-2 flex flex-col gap-1.5 text-white">
                                    {src && <span className="text-[11px] font-black leading-snug line-clamp-2">{texto}</span>}
                                    <span className="flex items-center gap-1.5">
                                        <Avatar src={avatar} nome={f.authorName} loja={f.authorKind === 'store'} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[11px] font-black truncate">{f.authorName}</span>
                                            <span className="flex items-center gap-1.5 text-[9px] opacity-90">
                                                <span className="flex items-center gap-0.5"><Heart size={9} fill="#fff" /> {shortCount(f.likeCount)}</span>
                                                <span className="flex items-center gap-0.5"><MessageCircle size={9} /> {shortCount(f.commentCount)}</span>
                                                <span>· {timeAgo(f.createdAt)}</span>
                                            </span>
                                        </span>
                                    </span>
                                </span>
                            </button>
                        )
                    })}
                </TrilhoV4>
            )}
        </section>
    )
}

export function PublicacoesLojasV4() {
    const router = useRouter()
    const pubs = useSecao(() => loadStorePublications(10))
    if (pubs && pubs.length === 0) return null
    const lista = pubs ?? []
    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="loja" sub="Novidades e avisos das lojas do iUser" acao={{ label: 'Ver todas', onClick: () => router.push('/flash?filtro=publicacoes') }}>Publicações das lojas</TituloV4>
            {pubs === null ? <TrilhoV4 n={3}>{() => <><Esqueleto /><Esqueleto /><Esqueleto /></>}</TrilhoV4> : (
                <TrilhoV4 n={lista.length}>
                    {(larg) => lista.map((p) => {
                        const [c1, c2] = flashGradient(p.id)
                        return (
                            <button key={p.id} onClick={() => router.push(origemSeItem(`/flash?de=${p.id}`, 'social'))} className="snap-start flex-shrink-0 rounded-3xl overflow-hidden relative text-left transition active:scale-95" style={{ width: larg, height: ALT, background: `linear-gradient(160deg, ${c1}, ${c2})` }}>
                                {p.image && <img src={p.image} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}
                                {!p.image && <span className="absolute inset-0 flex items-center justify-center px-3 pb-12 text-white text-[14px] font-black leading-tight text-center line-clamp-6">{p.title}</span>}
                                <span className="absolute inset-x-0 bottom-0 h-28" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.8), transparent)' }} />
                                <span className="absolute left-2 right-2 bottom-2 flex flex-col gap-1.5 text-white">
                                    {p.image && <span className="text-[11px] font-black leading-snug line-clamp-2">{p.title}</span>}
                                    <span className="flex items-center gap-1.5">
                                        <Avatar src={p.storeLogo} nome={p.storeName ?? ''} loja />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[11px] font-black truncate">{p.storeName}</span>
                                            <span className="block text-[9px] opacity-90">{timeAgo(p.createdAt)}</span>
                                        </span>
                                    </span>
                                </span>
                            </button>
                        )
                    })}
                </TrilhoV4>
            )}
        </section>
    )
}
