'use client'

// Figurinhas sobre a imagem da publicação. O mesmo desenho serve para o editor (arrastar, girar, aumentar)
// e para o feed (só toca). A regra e os limites estão em src/modules/stickers/domain.ts.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AtSign, Clock, Link2, Loader2, MapPin, Music, Package, Pause, Play, Store, Type, UserRound, X, ZoomIn, ZoomOut, RotateCw } from 'lucide-react'
import { STICKER_KIND_INFO, MAX_STICKERS, MAX_STICKER_TEXT, stickerHref, dentroDaArea, STICKER_AREA, type Sticker, type StickerKind } from '@/modules/stickers/domain'
import { quebrarLinks } from '@/modules/flash/links'
import { TextoComLinks } from '@/components/flash/TextoComLinks'
import { usePlayerStore } from '@/store/usePlayerStore'
import { fetchAudioPreview } from '@/modules/digital/load'
import { searchEverything, hitImageUrl } from '@/modules/search'
import type { SearchHit } from '@/modules/search/domain'
import { supabase } from '@/lib/supabase/client'

const ICON: Record<StickerKind, typeof AtSign> = { mencao: AtSign, perfil: UserRound, loja: Store, produto: Package, musica: Music, local: MapPin, horario: Clock, texto: Type }

function iconFor(tipo: StickerKind) {
    const Icon = ICON[tipo]
    return <Icon size={13} />
}

const SOMBRA = '0 2px 8px rgba(0,0,0,0.35)'
const ANEL = '0 0 0 2px #ffffff, 0 0 0 4px #f97316'

/** Foto redonda (ou a inicial) para pessoas */
function AvatarRedondo({ s, size, selected }: { s: Sticker; size: number; selected: boolean }) {
    return (
        <span style={{ width: size, height: size, borderRadius: 999, overflow: 'hidden', background: 'rgba(0,0,0,0.42)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: Math.round(size * 0.42), flexShrink: 0, border: '2px solid rgba(255,255,255,0.7)', boxShadow: selected ? ANEL : SOMBRA }}>
            {s.img ? <img src={s.img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : s.rotulo.trim().charAt(0).toUpperCase()}
        </span>
    )
}

/** Menção e perfil: o avatar redondo (sem nome) e um selo com o ícone de arroba ou de pessoa */
function FiguraPessoa({ s, selected }: { s: Sticker; selected: boolean }) {
    const info = STICKER_KIND_INFO[s.tipo]
    const Icone = s.tipo === 'mencao' ? AtSign : UserRound
    return (
        <span style={{ position: 'relative', display: 'inline-flex', whiteSpace: 'nowrap' }}>
            <AvatarRedondo s={s} size={54} selected={selected} />
            <span style={{ position: 'absolute', right: -3, bottom: -3, width: 24, height: 24, borderRadius: 999, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#fff', border: `2px solid ${info.cor}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: SOMBRA }}>
                <Icone size={12} strokeWidth={2.6} />
            </span>
        </span>
    )
}

/** Música: cartão de áudio, com a capa, o botão de tocar, a onda e o nome da faixa */
/** Figurinha de link: mesmo tamanho e desenho do cartão de música. O endereço só abre com um toque e a confirmação. */
function FiguraLink({ s, selected }: { s: Sticker; selected: boolean }) {
    const link = s.link as NonNullable<Sticker['link']>
    // o cartão todo abre a confirmação (o endereço só sai do app depois de um toque confirmado)
    const conteudo = (
        <>
            <span style={{ position: 'relative', width: 46, height: 46, borderRadius: 8, overflow: 'hidden', background: '#2563eb', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {link.imagem && <img src={link.imagem} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 900, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{link.host}</span>
                {link.titulo && <span style={{ marginTop: 2, fontSize: 11, fontWeight: 700, opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>{link.titulo}</span>}
            </span>
        </>
    )
    return (
        <span style={{ display: 'inline-flex', padding: '6px 12px 6px 6px', borderRadius: 14, background: 'rgba(0,0,0,0.42)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#fff', boxShadow: selected ? '0 0 0 2px #ffffff, 0 0 0 4px #f97316' : '0 2px 8px rgba(0,0,0,0.35)', maxWidth: 240 }}>
            <TextoComLinks texto={link.url} conteudo={conteudo} />
        </span>
    )
}

function FiguraMusica({ s, selected }: { s: Sticker; selected: boolean }) {
    const faixa = usePlayerStore((st) => (s.ref ? st.faixas[s.ref] : undefined))
    const ativa = usePlayerStore((st) => !!faixa && st.item?.id === faixa)
    const tocando = usePlayerStore((st) => !!faixa && st.item?.id === faixa && st.playing)
    const pos = usePlayerStore((st) => (!!faixa && st.item?.id === faixa ? st.pos : 0))
    const dur = usePlayerStore((st) => (!!faixa && st.item?.id === faixa ? st.dur : 0))
    const fmt = (sec: number) => { const t = Math.max(0, Math.floor(sec)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }
    const ondas = [6, 11, 16, 9, 18, 12, 7, 14, 10, 17, 8, 13, 6, 11, 15, 9]
    const progresso = dur > 0 ? Math.min(1, pos / dur) : 0
    const tocar = () => {
        // a música já é esta: pausa ou despausa sem voltar ao começo
        if (ativa) { usePlayerStore.getState().toggle(); return }
        if (!s.ref) return
        void fetchAudioPreview(s.ref).then((p) => {
            if (!p) return
            usePlayerStore.getState().registrarFaixa(s.ref as string, p.itemId)
            usePlayerStore.getState().startMusic({ queue: [{ itemId: p.itemId, title: s.rotulo }], index: 0, artist: null, cover: s.img ?? null, href: typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/flash' })
        })
    }
    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 12px 5px 5px', borderRadius: 999, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#fff', boxShadow: selected ? '0 0 0 2px #ffffff, 0 0 0 4px #f97316' : '0 2px 8px rgba(0,0,0,0.35)', maxWidth: 280 }}>
            <button type="button" onClick={(e) => { e.stopPropagation(); tocar() }} aria-label={tocando ? 'Pausar' : 'Tocar'}
                style={{ position: 'relative', width: 36, height: 36, borderRadius: 10, overflow: 'hidden', border: 'none', padding: 0, cursor: 'pointer', background: '#f97316', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {s.img && <img src={s.img} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
                <span style={{ position: 'relative', width: 20, height: 20, borderRadius: 999, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {tocando ? <Pause size={10} fill="#ffffff" color="#ffffff" /> : <Play size={10} fill="#ffffff" color="#ffffff" style={{ marginLeft: 1 }} />}
                </span>
            </button>
            <span style={{ fontSize: 11, fontWeight: 800, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{fmt(pos)}</span>
            {/* tocar numa parte da onda leva a música para aquele tempo */}
            <span
                onClick={(e) => {
                    e.stopPropagation()
                    if (!ativa || !dur) { tocar(); return }
                    const r = e.currentTarget.getBoundingClientRect()
                    const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
                    usePlayerStore.getState().seek(frac * dur)
                }}
                style={{ display: 'flex', alignItems: 'center', gap: 2, height: 22, minWidth: 0, flex: '1 1 auto', cursor: 'pointer' }}>
                {ondas.map((h, i) => (
                    <span key={i} style={{ width: 3, height: h, borderRadius: 2, flexShrink: 0, background: (i + 1) / ondas.length <= progresso && dur > 0 ? '#f97316' : 'rgba(255,255,255,0.85)', transition: 'background 0.15s' }} />
                ))}
            </span>
            <span style={{ fontSize: 11, fontWeight: 800, fontVariantNumeric: 'tabular-nums', flexShrink: 0, opacity: 0.9 }}>{dur > 0 ? fmt(dur) : '--:--'}</span>
        </span>
    )
}

/** Loja e produto: um quadrado com cantos arredondados (a foto ou a logo) e o nome embaixo */
function FiguraQuadrada({ s, selected }: { s: Sticker; selected: boolean }) {
    const info = STICKER_KIND_INFO[s.tipo]
    const Icone = s.tipo === 'loja' ? Store : Package
    return (
        <span style={{ position: 'relative', display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: 6, width: 96, borderRadius: 18, background: 'rgba(0,0,0,0.42)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#ffffff', boxShadow: selected ? ANEL : SOMBRA }}>
            <span style={{ width: 80, height: 80, borderRadius: 14, overflow: 'hidden', background: 'rgba(255,255,255,0.12)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 28 }}>
                {s.img ? <img src={s.img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Icone size={30} />}
            </span>
            <span style={{ fontSize: 11, fontWeight: 800, maxWidth: 88, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.rotulo}</span>
            <span style={{ position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 999, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#fff', border: `2px solid ${info.cor}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icone size={11} strokeWidth={2.6} />
            </span>
        </span>
    )
}

/** Local: o mesmo desenho das outras (vidro escuro semitransparente, texto e ícone brancos), com o selo vermelho do tipo */
function FiguraLocal({ s, selected }: { s: Sticker; selected: boolean }) {
    const info = STICKER_KIND_INFO[s.tipo]
    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 14px 6px 6px', borderRadius: 999, background: 'rgba(0,0,0,0.42)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#ffffff', whiteSpace: 'nowrap', maxWidth: 240, boxShadow: selected ? ANEL : SOMBRA }}>
            <span style={{ width: 30, height: 30, borderRadius: 999, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: `2px solid ${info.cor}` }}>
                <MapPin size={14} strokeWidth={2.6} />
            </span>
            <span style={{ fontSize: 13, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.rotulo}</span>
        </span>
    )
}

/** Uma figurinha, sem posicionamento (quem posiciona é o container). Cada tipo tem o seu desenho. */
function StickerChip({ s, selected = false }: { s: Sticker; selected?: boolean }) {
    if (s.tipo === 'mencao' || s.tipo === 'perfil') return <FiguraPessoa s={s} selected={selected} />
    if (s.tipo === 'musica') return <FiguraMusica s={s} selected={selected} />
    if (s.tipo === 'texto' && s.link) return <FiguraLink s={s} selected={selected} />
    if (s.tipo === 'loja' || s.tipo === 'produto') return <FiguraQuadrada s={s} selected={selected} />
    if (s.tipo === 'local') return <FiguraLocal s={s} selected={selected} />
    const info = STICKER_KIND_INFO[s.tipo]
    const texto = s.tipo === 'texto'
    return (
        <div
            style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
                padding: texto ? '6px 12px' : '5px 10px 5px 6px', borderRadius: 999,
                background: texto ? 'rgba(0,0,0,0.5)' : '#ffffff',
                color: texto ? '#ffffff' : '#111827',
                fontSize: texto ? 16 : 13, fontWeight: 800, lineHeight: 1.2,
                boxShadow: selected ? '0 0 0 2px #ffffff, 0 0 0 4px #f97316' : '0 2px 8px rgba(0,0,0,0.35)',
                textShadow: texto ? '0 1px 3px rgba(0,0,0,0.6)' : 'none',
            }}
        >
            {!texto && <span style={{ width: 22, height: 22, borderRadius: 999, background: info.cor, color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{iconFor(s.tipo)}</span>}
            <span style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.rotulo}</span>
        </div>
    )
}

/** Qual resultado de busca serve para cada tipo de figurinha (a referência tem de ser do tipo certo no banco) */
function pertenceAoTipo(mode: StickerKind | null, kind: string): boolean {
    if (mode === 'mencao' || mode === 'perfil') return kind === 'pessoa'
    if (mode === 'loja') return kind === 'loja'
    if (mode === 'produto') return ['produto', 'servico', 'publicacao', 'digital'].includes(kind)
    if (mode === 'musica') return kind === 'digital'
    return false
}

const btn: React.CSSProperties = { width: 30, height: 30, borderRadius: 999, border: 'none', background: 'rgba(0,0,0,0.75)', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }

/** Desenha as figurinhas sobre a área da imagem. Editável: arrasta, toca para escolher, aumenta/gira/tira. */
export function StickerCanvas({ stickers, onChange, className = '', style }: {
    stickers: Sticker[]
    onChange?: (next: Sticker[]) => void
    className?: string
    style?: React.CSSProperties
}) {
    const router = useRouter()
    const box = useRef<HTMLDivElement>(null)
    const [sel, setSel] = useState<number | null>(null)
    const editable = !!onChange

    // a lista mais recente (o arrastar roda vários movimentos seguidos antes de a tela atualizar)
    const ultimas = useRef(stickers)
    ultimas.current = stickers
    const elementos = useRef<(HTMLDivElement | null)[]>([])
    const [, repintar] = useState(0)
    const chaveMedidas = useRef('')
    // metade do tamanho real de cada figurinha (já com a escala e a rotação), em % da área
    const meiaDe = (i: number): { x: number; y: number } | undefined => {
        const el = elementos.current[i]
        const caixa = box.current
        if (!el || !caixa) return undefined
        const r = el.getBoundingClientRect()
        const b = caixa.getBoundingClientRect()
        if (!b.width || !b.height) return undefined
        return { x: (r.width / 2 / b.width) * 100, y: (r.height / 2 / b.height) * 100 }
    }
    // quando uma figurinha muda de tamanho (texto, escala, foto carregando), reposiciona para caber inteira
    useLayoutEffect(() => {
        const chave = stickers.map((_, i) => { const m = meiaDe(i); return m ? `${m.x.toFixed(1)},${m.y.toFixed(1)}` : '-' }).join('|')
        if (chave !== chaveMedidas.current) { chaveMedidas.current = chave; repintar((n) => n + 1) }
    })
    const update = (i: number, patch: Partial<Sticker>) => onChange?.(ultimas.current.map((s, k) => (k === i ? { ...s, ...patch } : s)))

    const drag = (i: number, e: React.PointerEvent) => {
        if (!editable || !box.current) return
        e.stopPropagation()
        setSel(i)
        const rect = box.current.getBoundingClientRect()
        const ponteiro = (cx: number, cy: number) => ({ x: ((cx - rect.left) / rect.width) * 100, y: ((cy - rect.top) / rect.height) * 100 })
        // guarda a distância entre o dedo e o centro da figurinha: ela não pula para o dedo ao começar
        const agarrada = ponteiro(e.clientX, e.clientY)
        const inicio = ultimas.current[i]
        const folga = { x: agarrada.x - inicio.x, y: agarrada.y - inicio.y }
        // o tamanho da figurinha é medido uma vez, ao começar (medir a cada toque travava)
        const meia = meiaDe(i)
        const el = elementos.current[i]
        let ultimo: { x: number; y: number } | null = null
        let pendente: PointerEvent | null = null
        let quadro = 0
        // o movimento vai direto para o elemento, uma vez por quadro: a lista de figurinhas só é atualizada ao soltar
        const aplicar = () => {
            quadro = 0
            if (!pendente) return
            const p = ponteiro(pendente.clientX, pendente.clientY)
            const area = dentroDaArea(p.x - folga.x, p.y - folga.y, meia)
            ultimo = { x: Math.round(area.x * 10) / 10, y: Math.round(area.y * 10) / 10 }
            if (el) { el.style.left = `${ultimo.x}%`; el.style.top = `${ultimo.y}%` }
        }
        const move = (ev: PointerEvent) => {
            pendente = ev
            if (!quadro) quadro = requestAnimationFrame(aplicar)
        }
        const up = () => {
            if (quadro) cancelAnimationFrame(quadro)
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            if (ultimo) update(i, ultimo)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
    }

    return (
        <div ref={box} className={`overflow-hidden ${className}`} style={{ position: className.includes('absolute') ? undefined : 'relative', ...style, pointerEvents: editable ? undefined : 'none' }} onClick={() => setSel(null)}>
            {/* a faixa vermelha mostra até onde a figurinha pode ir: passando dela, bate nos botões, no avatar ou na descrição */}
            {editable && (
                <div aria-hidden style={{ position: 'absolute', left: `${STICKER_AREA.minX}%`, right: `${100 - STICKER_AREA.maxX}%`, top: `${STICKER_AREA.minY}%`, bottom: `${100 - STICKER_AREA.maxY}%`, border: '2px dashed #ef4444', borderRadius: 14, background: 'rgba(239,68,68,0.06)', pointerEvents: 'none', zIndex: 1 }}>
                    <span style={{ position: 'absolute', top: 4, left: 8, fontSize: 10, fontWeight: 900, color: '#fca5a5', textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}>Área das figurinhas</span>
                </div>
            )}
            {stickers.map((s, i) => {
                const href = !editable ? stickerHref(s) : null
                const selected = sel === i
                // figurinhas salvas antes da regra são exibidas dentro da área permitida
                const pos = dentroDaArea(s.x, s.y, meiaDe(i))
                return (
                    <div
                        key={i}
                        ref={(el) => { elementos.current[i] = el }}
                        onPointerDown={(e) => drag(i, e)}
                        onClick={(e) => {
                            e.stopPropagation()
                            if (editable) { setSel(i); return }
                            if (href) router.push(href)
                        }}
                        style={{
                            position: 'absolute', left: `${pos.x}%`, top: `${pos.y}%`,
                            transform: `translate(-50%, -50%) rotate(${s.rot}deg) scale(${s.escala})`,
                            cursor: editable ? 'grab' : href ? 'pointer' : 'default', touchAction: 'none', zIndex: selected ? 3 : 2, pointerEvents: editable || href || s.link || s.tipo === 'musica' ? 'auto' : 'none',
                        }}
                    >
                        <StickerChip s={s} selected={selected} />
                        {editable && selected && (
                            <div className="absolute left-1/2 -translate-x-1/2 flex gap-1" style={{ top: 'calc(100% + 6px)' }} onPointerDown={(e) => e.stopPropagation()}>
                                <button type="button" aria-label="Diminuir" onClick={(e) => { e.stopPropagation(); update(i, { escala: Math.max(0.5, +(s.escala - 0.1).toFixed(2)) }) }} style={btn}><ZoomOut size={14} /></button>
                                <button type="button" aria-label="Aumentar" onClick={(e) => { e.stopPropagation(); update(i, { escala: Math.min(3, +(s.escala + 0.1).toFixed(2)) }) }} style={btn}><ZoomIn size={14} /></button>
                                <button type="button" aria-label="Girar" onClick={(e) => { e.stopPropagation(); update(i, { rot: s.rot >= 180 ? -180 : Math.min(180, s.rot + 15) }) }} style={btn}><RotateCw size={14} /></button>
                                <button type="button" aria-label="Tirar" onClick={(e) => { e.stopPropagation(); onChange?.(stickers.filter((_, k) => k !== i)); setSel(null) }} style={btn}><X size={14} /></button>
                            </div>
                        )}
                    </div>
                )
            })}
        </div>
    )
}

/** Bandeja para acrescentar figurinhas. Referências (menção, perfil, loja, produto) são escolhidas pela busca do iUser. */
export function StickerTray({ stickers, onAdd, disabled = false, inicial = null }: { stickers: Sticker[]; onAdd: (s: Sticker) => void; disabled?: boolean; inicial?: StickerKind | null }) {
    // inicial: a bandeja já abre no tipo que a pessoa tocou (ex.: "Menção" ou "Música" na câmera)
    const [mode, setMode] = useState<StickerKind | null>(inicial)
    const [text, setText] = useState('')
    // o link colado no texto: busca o título e a imagem enquanto a pessoa vê o carregando
    type Previa = { url: string; host: string; titulo: string | null; imagem: string | null; estado: 'buscando' | 'pronta' | 'falhou' }
    const [previa, setPrevia] = useState<Previa | null>(null)
    const trechoLink = mode === 'texto' ? quebrarLinks(text).find((t) => t.tipo === 'link') : undefined
    const urlLink = trechoLink && trechoLink.tipo === 'link' ? trechoLink.url : null
    const hostLink = trechoLink && trechoLink.tipo === 'link' ? trechoLink.host : ''
    useEffect(() => {
        if (!urlLink) { setPrevia(null); return }
        let vivo = true
        setPrevia((p) => (p && p.url === urlLink ? p : { url: urlLink, host: hostLink, titulo: null, imagem: null, estado: 'buscando' }))
        void (async () => {
            try {
                const r = await fetch(`/api/link-preview?url=${encodeURIComponent(urlLink)}`)
                const j = r.ok ? (((await r.json()) as { preview?: { domain?: string; title?: string | null; image?: string | null } }).preview ?? null) : null
                if (!vivo) return
                setPrevia({ url: urlLink, host: j?.domain || hostLink, titulo: j?.title ? String(j.title).slice(0, 120) : null, imagem: j?.image && /^https:\/\//.test(j.image) ? j.image : null, estado: 'pronta' })
            } catch {
                if (vivo) setPrevia({ url: urlLink, host: hostLink, titulo: null, imagem: null, estado: 'falhou' })
            }
        })()
        return () => { vivo = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [urlLink])
    const [term, setTerm] = useState('')
    const [hits, setHits] = useState<SearchHit[]>([])
    const full = stickers.length >= MAX_STICKERS
    const refKinds: StickerKind[] = ['mencao', 'perfil', 'loja', 'produto', 'musica']
    const kinds: StickerKind[] = ['mencao', 'musica', 'loja', 'produto', 'perfil', 'local', 'horario', 'texto']

    const pick = (kind: StickerKind) => { setMode(mode === kind ? null : kind); setTerm(''); setHits([]); setText('') }

    const search = async (t: string) => {
        setTerm(t)
        if (t.trim().length < 2) { setHits([]); return }
        const r = await searchEverything(t.trim(), 6)
        let achados = (r ?? []).filter((h) => pertenceAoTipo(mode, h.kind))
        // música: o banco só aceita produto com o tipo MÚSICA ou ÁLBUM escolhido pelo artista (digital_kind).
        // Curso, e-book ou arquivo não pode virar figurinha de música: some da busca em vez de dar erro ao postar.
        if (mode === 'musica' && achados.length) {
            const { data } = await supabase.from('products').select('id, digital_kind').in('id', achados.map((h) => h.id))
            const musicas = new Set(((data || []) as { id: string; digital_kind: string | null }[])
                .filter((p) => p.digital_kind === 'musica' || p.digital_kind === 'album').map((p) => p.id))
            achados = achados.filter((h) => musicas.has(h.id))
        }
        setHits(achados)
    }

    const addPlain = async (tipo: 'local' | 'horario' | 'texto') => {
        const rotulo = text.trim()
        if (!rotulo) return
        // texto com endereço vira figurinha de LINK: busca o título e a imagem da página (se o site tiver)
        const trecho = tipo === 'texto' ? quebrarLinks(rotulo).find((t) => t.tipo === 'link') : undefined
        if (trecho && trecho.tipo === 'link') {
            const p = previa && previa.url === trecho.url ? previa : null
            const titulo = p?.titulo ?? null
            const rotuloLink = (titulo || trecho.host).slice(0, 60)
            onAdd({ tipo: 'texto', rotulo: rotuloLink, link: { url: trecho.url, host: p?.host || trecho.host, titulo, imagem: p?.imagem ?? null }, x: 50, y: 50, escala: 1, rot: 0 })
            setText(''); setMode(null)
            return
        }
        onAdd({ tipo, rotulo: rotulo.slice(0, tipo === 'texto' ? MAX_STICKER_TEXT : 80), x: 50, y: 50, escala: 1, rot: 0 })
        setText(''); setMode(null)
    }

    const addRef = (h: SearchHit) => {
        if (!pertenceAoTipo(mode, h.kind)) return
        const tipo: StickerKind = mode === 'mencao' ? 'mencao' : mode === 'produto' ? 'produto' : mode === 'loja' ? 'loja' : mode === 'musica' ? 'musica' : 'perfil'
        const slug = h.href.replace(/^\//, '')
        onAdd({ tipo, ref: h.id, slug, rotulo: h.title.slice(0, 80), ...(hitImageUrl(h) ? { img: hitImageUrl(h) as string } : {}), x: 50, y: 50, escala: 1, rot: 0 })
        setMode(null); setTerm(''); setHits([])
    }

    return (
        <div className="flex flex-col gap-2">
            <div className="flex gap-2 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                {kinds.map((k) => {
                    const info = STICKER_KIND_INFO[k]
                    const on = mode === k
                    return (
                        <button key={k} type="button" disabled={disabled || full} onClick={() => pick(k)} aria-pressed={on}
                            className="flex-shrink-0 h-9 px-3 rounded-full text-[12px] font-black flex items-center gap-1.5 disabled:opacity-40"
                            style={{ background: on ? info.cor : 'transparent', color: on ? (k === 'texto' ? '#111' : '#fff') : 'currentColor', border: `1px solid ${on ? info.cor : 'rgba(128,128,128,0.4)'}` }}>
                            {k === 'texto' ? <Type size={13} /> : iconFor(k)} {info.label}
                        </button>
                    )
                })}
            </div>
            {mode && refKinds.includes(mode) && (
                <div className="flex flex-col gap-2">
                    <input value={term} onChange={(e) => search(e.target.value)} placeholder={`Buscar ${STICKER_KIND_INFO[mode].label.toLowerCase()} no iUser`}
                        className="h-10 rounded-xl px-3 text-[14px]" style={{ background: 'rgba(128,128,128,0.12)' }} />
                    {hits.length > 0 && (
                        <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
                            {hits.map((h) => {
                                const img = hitImageUrl(h)
                                return (
                                    <button key={`${h.kind}-${h.id}`} type="button" onClick={() => addRef(h)} className="flex items-center gap-2 p-2 rounded-xl text-left" style={{ background: 'rgba(128,128,128,0.1)' }}>
                                        {img ? <img src={img} alt="" className="w-8 h-8 rounded-full object-cover" /> : <span className="w-8 h-8 rounded-full bg-gray-300" />}
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[13px] font-black truncate">{h.title}</span>
                                            <span className="block text-[11px] opacity-70 truncate">{h.subtitle}</span>
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                    )}
                </div>
            )}
            {mode && !refKinds.includes(mode) && (
                <div className="flex flex-col gap-1.5">
                    <div className="flex gap-2 items-center">
                        {urlLink && (
                            <span className="flex-shrink-0 w-10 h-10 rounded-lg overflow-hidden flex items-center justify-center" style={{ background: 'rgba(37,99,235,0.85)' }} aria-label="Buscando o link">
                                {previa?.estado === 'buscando' && <Loader2 size={18} color="#fff" className="animate-spin" />}
                                {previa?.estado !== 'buscando' && previa?.imagem && <img src={previa.imagem} alt="" className="w-full h-full object-cover" />}
                                {previa?.estado !== 'buscando' && !previa?.imagem && <Link2 size={18} color="#fff" />}
                            </span>
                        )}
                        <input value={text} readOnly={!!urlLink} onChange={(e) => setText(e.target.value.slice(0, mode === 'texto' ? MAX_STICKER_TEXT : 80))}
                            placeholder={mode === 'texto' ? 'Ex.: Promoção de hoje' : mode === 'local' ? 'Ex.: Centro, Porto Velho' : 'Ex.: Sáb, 19h'}
                            className="flex-1 min-w-0 h-10 rounded-xl px-3 text-[14px]" style={{ background: 'rgba(128,128,128,0.12)' }} />
                        {urlLink && (
                            <button type="button" onClick={() => setText('')} aria-label="Tirar o link"
                                className="h-10 w-10 rounded-xl flex-shrink-0 flex items-center justify-center" style={{ background: 'rgba(128,128,128,0.2)' }}><X size={16} /></button>
                        )}
                        <button type="button" onClick={() => addPlain(mode as 'local' | 'horario' | 'texto')} disabled={!text.trim() || (!!urlLink && previa?.estado === 'buscando')}
                            className="h-10 px-4 rounded-xl text-[13px] font-black disabled:opacity-40 flex-shrink-0"
                            style={{ background: mode === 'texto' ? '#ffffff' : STICKER_KIND_INFO[mode].cor, color: mode === 'texto' ? '#111827' : '#ffffff' }}>Pôr</button>
                    </div>
                    {urlLink && <p className="text-[11px] font-bold opacity-80">Você colou um link ({hostLink}). Para escrever outro texto, tire o link.</p>}
                </div>
            )}
            {term.length > 0 && refKinds.includes(mode as StickerKind) && hits.length === 0 && <p className="text-[11px] opacity-70">Nada encontrado ainda.</p>}
            {full && <p className="text-[11px] opacity-70">Limite de {MAX_STICKERS} figurinhas.</p>}
        </div>
    )
}
