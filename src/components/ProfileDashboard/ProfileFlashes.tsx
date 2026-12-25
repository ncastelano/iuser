// components/ProfileDashboard/ProfileFlashes.tsx
//
// "Meus flashes" no painel do perfil: os flashes que a pessoa postou, com a miniatura, o texto,
// quando foi e os números (curtidas, comentários, compartilhamentos). Tocar abre o flash no feed.
// Os flashes são públicos (a leitura é a mesma do feed), então a lista sai direto da tabela.
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Zap, Heart, MessageCircle, Share2, Plus } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { mediaSrc } from '@/modules/flash/load'
import V3Section, { V3_GRADIENT } from '@/components/StoreDashboard/V3Section'

interface Row {
    id: string
    content: string
    media_url: string | null
    media_type: 'image' | 'video' | null
    created_at: string
    like_count: number | null
    comment_count: number | null
    share_count: number | null
}

const LIMITE = 30

function quando(iso: string): string {
    const d = new Date(iso)
    const min = Math.round((Date.now() - d.getTime()) / 60000)
    if (min < 1) return 'agora'
    if (min < 60) return `há ${min} min`
    const h = Math.round(min / 60)
    if (h < 24) return `há ${h} h`
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

export default function ProfileFlashes({ profileId }: { profileId: string }) {
    const { colors } = useTheme()
    const router = useRouter()
    const [rows, setRows] = useState<Row[] | null>(null)
    const [expanded, setExpanded] = useState(true)

    useEffect(() => {
        let vivo = true
        ;(async () => {
            const { data, error } = await supabase
                .from('flashes')
                .select('id, content, media_url, media_type, created_at, like_count, comment_count, share_count')
                .eq('author_id', profileId)
                .order('created_at', { ascending: false })
                .limit(LIMITE)
            if (!vivo) return
            if (error) { setRows([]); return }
            setRows((data ?? []) as Row[])
        })()
        return () => { vivo = false }
    }, [profileId])

    const total = rows?.length ?? 0

    const body = rows === null ? (
        <div className="h-24 rounded-2xl animate-pulse" style={{ background: colors.border + '55' }} />
    ) : rows.length === 0 ? (
        <button type="button" onClick={() => router.push('/flash?novo=1')}
            className="w-full rounded-2xl p-4 flex items-center gap-3 text-left"
            style={{ background: colors.surface, border: `1px dashed ${colors.border}` }}>
            <span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: V3_GRADIENT }}>
                <Zap size={18} color="#fff" />
            </span>
            <span className="flex-1 min-w-0">
                <span className="block text-sm font-black" style={{ color: colors.textPrimary }}>Você ainda não postou um flash</span>
                <span className="block text-xs" style={{ color: colors.textSecondary }}>Fotos, vídeos ou um texto rápido para quem segue você</span>
            </span>
            <Plus size={18} style={{ color: colors.textSecondary }} />
        </button>
    ) : (
        <div className="flex gap-3 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
            {rows.map((r) => {
                const src = mediaSrc({ kind: 'flash', mediaUrl: r.media_url, mediaType: r.media_type })
                return (
                    <button key={r.id} type="button" onClick={() => router.push(`/flash?de=${r.id}`)}
                        className="flex-shrink-0 w-[128px] rounded-2xl overflow-hidden text-left active:scale-[0.98] transition"
                        style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                        <div className="relative w-full h-[170px] flex items-center justify-center overflow-hidden" style={{ background: colors.border + '55' }}>
                            {src && r.media_type === 'image' ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />
                            ) : src && r.media_type === 'video' ? (
                                <video src={src} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                            ) : (
                                <p className="px-2 text-center text-[12px] font-black leading-snug line-clamp-6" style={{ color: colors.textPrimary }}>{r.content}</p>
                            )}
                        </div>
                        <div className="p-2">
                            <span className="block text-[11px] font-bold" style={{ color: colors.textSecondary }}>{quando(r.created_at)}</span>
                            <span className="flex items-center gap-2 mt-1 text-[11px] font-black" style={{ color: colors.textPrimary }}>
                                <span className="inline-flex items-center gap-0.5"><Heart size={11} />{r.like_count ?? 0}</span>
                                <span className="inline-flex items-center gap-0.5"><MessageCircle size={11} />{r.comment_count ?? 0}</span>
                                <span className="inline-flex items-center gap-0.5"><Share2 size={11} />{r.share_count ?? 0}</span>
                            </span>
                        </div>
                    </button>
                )
            })}
        </div>
    )

    return (
        <V3Section
            title="Meus flashes"
            subtitle={total > 0 ? `${total} ${total === 1 ? 'flash postado' : 'flashes postados'}` : 'Os seus flashes aparecem aqui'}
            badge={total > 0 ? <span className="text-xs font-black px-2.5 py-1 rounded-full text-white flex-shrink-0" style={{ background: V3_GRADIENT }}>{total}</span> : undefined}
            expanded={expanded}
            onToggle={() => setExpanded((v) => !v)}
            className=""
        >
            {body}
        </V3Section>
    )
}
