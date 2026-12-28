'use client'
// Informações de um flash: só o dono vê. Mostra as visualizações, algumas fotos de quem viu e deixa editar o texto.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Eye } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { authorAvatarUrl, mediaSrc, timeAgo } from '@/modules/flash'

const ORANGE = '#f97316'

type Quem = { id: string; name: string; slug: string | null; avatar: string | null }
type Flash = { id: string; content: string | null; created_at: string; media_url: string | null; media_type: string | null; author_id: string }

export default function FlashInfoV4({ id }: { id: string }) {
    const router = useRouter()
    const { userId } = useProfile()
    const [flash, setFlash] = useState<Flash | null | undefined>(undefined)
    const [visualizacoes, setVisualizacoes] = useState<number | null>(null)
    const [quem, setQuem] = useState<Quem[]>([])

    const carregar = async () => {
        const { data } = await supabase.from('flashes').select('id, content, created_at, media_url, media_type, author_id').eq('id', id).maybeSingle()
        setFlash((data as Flash | null) ?? null)
        return data as Flash | null
    }

    useEffect(() => {
        void (async () => {
            const f = await carregar()
            if (!f) return
            const { data: auth } = await supabase.auth.getUser()
            if (auth.user?.id !== f.author_id) return
            const { data, error } = await supabase.rpc('flash_owner_stats', { p_flash: id })
            if (error || !data) return
            const d = data as { views?: number; viewers?: Quem[] }
            setVisualizacoes(Number(d.views) || 0)
            setQuem(Array.isArray(d.viewers) ? d.viewers : [])
        })()
    }, [id])

    const souDono = !!flash && !!userId && flash.author_id === userId

    const midia = flash ? mediaSrc({ kind: 'flash', mediaUrl: flash.media_url, mediaType: flash.media_type } as never) : null

    return (
        <FrameV4>
            <div style={{ padding: '8px 16px 24px', color: '#111827' }}>
                <button type="button" onClick={() => router.back()} aria-label="Voltar"
                    style={{ display: 'flex', alignItems: 'center', gap: 6, border: 'none', background: 'none', padding: 0, fontWeight: 800, fontSize: 14, cursor: 'pointer', color: '#111827' }}>
                    <ArrowLeft size={18} /> Voltar
                </button>

                {flash === undefined && <p style={{ marginTop: 24, fontSize: 14, opacity: 0.7 }}>Carregando…</p>}
                {flash === null && <p style={{ marginTop: 24, fontSize: 14, opacity: 0.7 }}>Esse flash não existe mais.</p>}

                {flash && !souDono && (
                    <p style={{ marginTop: 24, fontSize: 14, opacity: 0.75 }}>Só quem postou o flash vê as informações dele.</p>
                )}

                {flash && souDono && (
                    <>
                        {midia && <img src={midia} alt="" style={{ marginTop: 14, width: '100%', maxHeight: 360, objectFit: 'cover', borderRadius: 16 }} />}
                        <p style={{ marginTop: 12, fontSize: 12, opacity: 0.6 }}>Postado {timeAgo(flash.created_at)}</p>
                        <div style={{ marginTop: 18, borderRadius: 16, border: '1px solid #e5e7eb', padding: 14 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Eye size={18} color={ORANGE} />
                                <span style={{ fontSize: 22, fontWeight: 900 }}>{visualizacoes ?? '…'}</span>
                                <span style={{ fontSize: 13, opacity: 0.7 }}>{visualizacoes === 1 ? 'visualização' : 'visualizações'}</span>
                            </div>
                            {quem.length > 0 && (
                                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    {quem.map((q) => (
                                        <button key={q.id} type="button" onClick={() => q.slug && router.push(`/${q.slug}`)}
                                            style={{ display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'none', padding: 0, cursor: q.slug ? 'pointer' : 'default', textAlign: 'left', color: '#111827' }}>
                                            <span style={{ width: 36, height: 36, borderRadius: '50%', overflow: 'hidden', background: ORANGE, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, flexShrink: 0 }}>
                                                {authorAvatarUrl(q.avatar) ? <img src={authorAvatarUrl(q.avatar) as string} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (q.name || '?').trim().charAt(0).toUpperCase()}
                                            </span>
                                            <span style={{ display: 'flex', flexDirection: 'column' }}>
                                                <span style={{ fontWeight: 800, fontSize: 14 }}>{q.name}</span>
                                                {q.slug && <span style={{ fontSize: 12, opacity: 0.6 }}>@{q.slug}</span>}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                    </>
                )}
            </div>
        </FrameV4>
    )
}
