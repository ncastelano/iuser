'use client'

// Figurinhas sobre a imagem da publicação. O mesmo desenho serve para o editor (arrastar, girar, aumentar)
// e para o feed (só toca). A regra e os limites estão em src/modules/stickers/domain.ts.
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AtSign, Clock, MapPin, Music, Package, Store, Type, UserRound, X, ZoomIn, ZoomOut, RotateCw } from 'lucide-react'
import { STICKER_KIND_INFO, MAX_STICKERS, MAX_STICKER_TEXT, stickerHref, type Sticker, type StickerKind } from '@/modules/stickers/domain'
import { searchEverything, hitImageUrl } from '@/modules/search'
import type { SearchHit } from '@/modules/search/domain'

const ICON: Record<StickerKind, typeof AtSign> = { mencao: AtSign, perfil: UserRound, loja: Store, produto: Package, musica: Music, local: MapPin, horario: Clock, texto: Type }

function iconFor(tipo: StickerKind) {
    const Icon = ICON[tipo]
    return <Icon size={13} />
}

/** Uma figurinha, sem posicionamento (quem posiciona é o container). */
function StickerChip({ s, selected = false }: { s: Sticker; selected?: boolean }) {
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

    const update = (i: number, patch: Partial<Sticker>) => onChange?.(stickers.map((s, k) => (k === i ? { ...s, ...patch } : s)))

    const drag = (i: number, e: React.PointerEvent) => {
        if (!editable || !box.current) return
        e.stopPropagation()
        setSel(i)
        const rect = box.current.getBoundingClientRect()
        const move = (ev: PointerEvent) => {
            const x = Math.min(100, Math.max(0, ((ev.clientX - rect.left) / rect.width) * 100))
            const y = Math.min(100, Math.max(0, ((ev.clientY - rect.top) / rect.height) * 100))
            update(i, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })
        }
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
    }

    return (
        <div ref={box} className={`overflow-hidden ${className}`} style={{ position: className.includes('absolute') ? undefined : 'relative', ...style, pointerEvents: editable ? undefined : 'none' }} onClick={() => setSel(null)}>
            {stickers.map((s, i) => {
                const href = !editable ? stickerHref(s) : null
                const selected = sel === i
                return (
                    <div
                        key={i}
                        onPointerDown={(e) => drag(i, e)}
                        onClick={(e) => {
                            e.stopPropagation()
                            if (editable) { setSel(i); return }
                            if (href) router.push(href)
                        }}
                        style={{
                            position: 'absolute', left: `${s.x}%`, top: `${s.y}%`,
                            transform: `translate(-50%, -50%) rotate(${s.rot}deg) scale(${s.escala})`,
                            cursor: editable ? 'grab' : href ? 'pointer' : 'default', touchAction: 'none', zIndex: selected ? 3 : 2, pointerEvents: editable || href ? 'auto' : 'none',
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
        // música: só os digitais (a regra do banco confere se é música ou álbum)
        setHits(mode === 'musica' ? (r ?? []).filter((h) => h.kind === 'digital') : (r ?? []))
    }

    const addPlain = (tipo: 'local' | 'horario' | 'texto') => {
        const rotulo = text.trim()
        if (!rotulo) return
        onAdd({ tipo, rotulo: rotulo.slice(0, tipo === 'texto' ? MAX_STICKER_TEXT : 80), x: 50, y: 50, escala: 1, rot: 0 })
        setText(''); setMode(null)
    }

    const addRef = (h: SearchHit) => {
        const tipo: StickerKind = mode === 'mencao' ? 'mencao' : mode === 'produto' ? 'produto' : mode === 'loja' ? 'loja' : mode === 'musica' ? 'musica' : 'perfil'
        const slug = h.href.replace(/^\//, '')
        onAdd({ tipo, ref: h.id, slug, rotulo: h.title.slice(0, 80), x: 50, y: 50, escala: 1, rot: 0 })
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
                <div className="flex gap-2">
                    <input value={text} onChange={(e) => setText(e.target.value.slice(0, mode === 'texto' ? MAX_STICKER_TEXT : 80))}
                        placeholder={mode === 'texto' ? 'Ex.: Promoção de hoje' : mode === 'local' ? 'Ex.: Centro, Porto Velho' : 'Ex.: Sáb, 19h'}
                        className="flex-1 h-10 rounded-xl px-3 text-[14px]" style={{ background: 'rgba(128,128,128,0.12)' }} />
                    <button type="button" onClick={() => addPlain(mode as 'local' | 'horario' | 'texto')} disabled={!text.trim()}
                        className="h-10 px-4 rounded-xl text-[13px] font-black text-white disabled:opacity-40" style={{ background: STICKER_KIND_INFO[mode].cor }}>Pôr</button>
                </div>
            )}
            {term.length > 0 && refKinds.includes(mode as StickerKind) && hits.length === 0 && <p className="text-[11px] opacity-70">Nada encontrado ainda.</p>}
            {full && <p className="text-[11px] opacity-70">Limite de {MAX_STICKERS} figurinhas.</p>}
        </div>
    )
}
