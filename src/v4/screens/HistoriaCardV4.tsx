'use client'
// Cartão de uma história do iUser no feed do Flash (tela cheia, como os outros cartões do feed).
// Cor pelo tipo, o que aconteceu em texto grande, quem fez e, para o autor, esconder ou apagar.
import { useMemo, useState } from 'react'
import { Eye, EyeOff, Trash2 } from 'lucide-react'
import { flashGradient, timeAgo } from '@/modules/flash'
import { STORY_TONE, storyLink, type StoryItem } from '@/modules/stories'

interface Props {
    item: StoryItem
    onAbrir: (caminho: string) => void
    onEsconder: (item: StoryItem) => void
    onApagar: (item: StoryItem) => void
}

export function HistoriaCardV4({ item, onAbrir, onEsconder, onApagar }: Props) {
    const tom = STORY_TONE[item.kind]
    const [, c2] = useMemo(() => flashGradient(item.id), [item.id])
    const [conf, setConf] = useState(false)
    const link = storyLink(item)
    const quem = item.storeName || item.actorName
    const foto = item.storeLogo || item.actorAvatar

    return (
        <section style={{ position: 'relative', height: '100%', scrollSnapAlign: 'start', scrollSnapStop: 'always', overflow: 'hidden', background: `linear-gradient(160deg, ${tom.color}, ${c2})`, color: '#fff' }}>
            <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 80% 20%, rgba(255,255,255,0.18), transparent 55%), linear-gradient(to top, rgba(0,0,0,0.55) 10%, rgba(0,0,0,0) 60%)' }} />
            <span style={{ position: 'absolute', top: 62, left: 16, height: 28, padding: '0 12px', borderRadius: 999, background: 'rgba(0,0,0,0.35)', display: 'inline-flex', alignItems: 'center', fontSize: 12, fontWeight: 900 }}>
                {tom.label.toUpperCase()}
            </span>

            <div style={{ position: 'absolute', left: 18, right: 18, bottom: 26 }}>
                <p style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.15, textShadow: '0 2px 10px rgba(0,0,0,0.35)' }}>{item.text}</p>
                <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 40, height: 40, borderRadius: '50%', overflow: 'hidden', background: 'rgba(255,255,255,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, flexShrink: 0 }}>
                        {foto ? <img src={foto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : quem.charAt(0).toUpperCase()}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                        <p style={{ fontSize: 14, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{quem}</p>
                        <p style={{ fontSize: 12, opacity: 0.85 }}>{timeAgo(item.createdAt)}</p>
                    </div>
                    {link && (
                        <button type="button" onClick={() => onAbrir(link)}
                            style={{ height: 36, padding: '0 14px', borderRadius: 999, border: 'none', cursor: 'pointer', background: '#fff', color: '#111827', fontSize: 13, fontWeight: 900 }}>
                            Ver
                        </button>
                    )}
                </div>

                {item.mine ? (
                    <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => onEsconder(item)}
                            style={{ height: 34, padding: '0 12px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.6)', cursor: 'pointer', background: 'transparent', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800 }}>
                            <EyeOff size={14} /> Esconder de todos
                        </button>
                        {conf ? (
                            <button type="button" onClick={() => onApagar(item)}
                                style={{ height: 34, padding: '0 12px', borderRadius: 999, border: 'none', cursor: 'pointer', background: '#dc2626', color: '#fff', fontSize: 12, fontWeight: 900 }}>
                                Confirmar apagar
                            </button>
                        ) : (
                            <button type="button" onClick={() => setConf(true)}
                                style={{ height: 34, padding: '0 12px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.6)', cursor: 'pointer', background: 'transparent', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800 }}>
                                <Trash2 size={14} /> Apagar
                            </button>
                        )}
                    </div>
                ) : (
                    <p style={{ marginTop: 14, fontSize: 11, opacity: 0.6, display: 'inline-flex', alignItems: 'center', gap: 6 }}><Eye size={12} /> História do iUser</p>
                )}
            </div>
        </section>
    )
}
