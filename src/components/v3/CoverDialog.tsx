'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Camera, Check, ImagePlus, Loader2, RotateCcw, Trash2, Video, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { lockBodyScroll } from '@/lib/bodyScrollLock'

// A capa do perfil: um botão só ("Trocar capa") abre estas opções — imagem, banner ou vídeo.
// Cada envio fica salvo na galeria da própria pessoa (tabela profile_covers) para reusar depois.

export type CoverKind = 'imagem' | 'banner' | 'video'

const VIDEO_MAX_BYTES = 30 * 1024 * 1024
const VIDEO_MAX_SECONDS = 15

const KINDS: Record<CoverKind, { label: string; hint: string; accept: string; bucket: 'backgrounds' | 'cover-videos'; ratio: string }> = {
    imagem: { label: 'Imagem', hint: 'Foto alta, no formato do feed e dos reels. Ocupa mais espaço no perfil.', accept: 'image/*', bucket: 'backgrounds', ratio: 'aspect-[4/5]' },
    banner: { label: 'Banner', hint: 'Faixa estreita no topo do perfil, como antes.', accept: 'image/*', bucket: 'backgrounds', ratio: 'aspect-[3/1]' },
    video: { label: 'Vídeo', hint: 'Até 15 segundos e 30 MB, MP4 ou WebM. Começa parado e toca com som quando a pessoa toca nele.', accept: 'video/mp4,video/webm', bucket: 'cover-videos', ratio: 'aspect-[4/5]' },
}

interface SavedCover { id: string; kind: CoverKind; bucket: string; path: string; url: string }

interface CoverDialogProps {
    open: boolean
    onClose: () => void
    userId: string | null
    onApply: (kind: CoverKind, url: string) => Promise<void> | void
    /** cores do tema do perfil (fundo e texto da janela) */
    surface?: string
    text?: string
}

export default function CoverDialog({ open, onClose, userId, onApply, surface, text }: CoverDialogProps) {
    const [kind, setKind] = useState<CoverKind | null>(null)
    const [file, setFile] = useState<File | null>(null)
    const [previewUrl, setPreviewUrl] = useState<string | null>(null)
    const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
    const [errorText, setErrorText] = useState('')
    const [sentUrl, setSentUrl] = useState<string | null>(null)
    const [saved, setSaved] = useState<SavedCover[] | null>(null)
    const [busy, setBusy] = useState(false)
    const inputRef = useRef<HTMLInputElement>(null)

    // trava a rolagem da página e limpa tudo ao fechar
    useEffect(() => {
        if (!open) return
        const unlock = lockBodyScroll()
        return () => unlock()
    }, [open])

    useEffect(() => {
        if (!open) {
            setKind(null); setFile(null); setStatus('idle'); setErrorText(''); setSentUrl(null)
            if (previewUrl) URL.revokeObjectURL(previewUrl)
            setPreviewUrl(null)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

    const loadSaved = async (k: CoverKind) => {
        if (!userId) return
        const { data, error } = await supabase
            .from('profile_covers')
            .select('id, kind, bucket, path')
            .eq('profile_id', userId)
            .eq('kind', k)
            .order('created_at', { ascending: false })
        if (error) { setSaved([]); return }
        setSaved(((data as any[]) || []).map((r) => ({
            id: r.id, kind: r.kind, bucket: r.bucket, path: r.path,
            url: supabase.storage.from(r.bucket).getPublicUrl(r.path).data.publicUrl,
        })))
    }

    const openKind = (k: CoverKind) => {
        setKind(k)
        setFile(null); setStatus('idle'); setErrorText(''); setSentUrl(null)
        setSaved(null)
        void loadSaved(k)
    }

    const backToChoices = () => {
        setKind(null); setFile(null); setStatus('idle'); setErrorText(''); setSentUrl(null)
        if (previewUrl) URL.revokeObjectURL(previewUrl)
        setPreviewUrl(null)
    }

    const videoSeconds = (f: File) => new Promise<number>((resolve, reject) => {
        const v = document.createElement('video')
        v.preload = 'metadata'
        v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); resolve(v.duration) }
        v.onerror = () => reject(new Error('vídeo ilegível'))
        v.src = URL.createObjectURL(f)
    })

    const validate = async (k: CoverKind, f: File): Promise<string | null> => {
        if (k === 'video') {
            if (!['video/mp4', 'video/webm'].includes(f.type)) return 'Use um vídeo MP4 ou WebM.'
            if (f.size > VIDEO_MAX_BYTES) return 'O vídeo passa de 30 MB.'
            const secs = await videoSeconds(f).catch(() => NaN)
            if (!Number.isFinite(secs)) return 'Não foi possível ler o vídeo.'
            if (secs > VIDEO_MAX_SECONDS) return 'O vídeo tem mais de 15 segundos.'
            return null
        }
        if (!f.type.startsWith('image/')) return 'Escolha uma imagem.'
        return null
    }

    const send = async (k: CoverKind, f: File) => {
        if (!userId) return
        setStatus('sending'); setErrorText(''); setSentUrl(null)
        try {
            const cfg = KINDS[k]
            const ext = (f.name.split('.').pop() || (k === 'video' ? 'mp4' : 'jpg')).toLowerCase()
            // imagens ficam na pasta plana do bucket (começam com o id da pessoa); vídeos em <id>/...
            const path = k === 'video' ? `${userId}/${Date.now()}.${ext}` : `${userId}-capa-${Date.now()}.${ext}`
            const { data: up, error: upErr } = await supabase.storage.from(cfg.bucket).upload(path, f, { contentType: f.type || undefined })
            if (upErr || !up) throw upErr || new Error('Não foi possível enviar')
            const { error: rowErr } = await supabase.from('profile_covers').insert({ profile_id: userId, kind: k, bucket: cfg.bucket, path: up.path })
            if (rowErr) throw rowErr
            setSentUrl(supabase.storage.from(cfg.bucket).getPublicUrl(up.path).data.publicUrl)
            setStatus('sent')
            void loadSaved(k)
        } catch (err: any) {
            setStatus('error')
            setErrorText(err?.message || 'Não foi possível enviar agora.')
        }
    }

    const chooseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f || !kind) return
        const problem = await validate(kind, f)
        if (problem) { toast.error(problem); return }
        if (previewUrl) URL.revokeObjectURL(previewUrl)
        setPreviewUrl(URL.createObjectURL(f))
        setFile(f)
        void send(kind, f)
    }

    const useCover = async (k: CoverKind, url: string) => {
        setBusy(true)
        try {
            await onApply(k, url)
            onClose()
        } finally {
            setBusy(false)
        }
    }

    const removeSaved = async (c: SavedCover) => {
        if (!window.confirm('Apagar esta capa da sua galeria? Ela deixa de aparecer para você aqui.')) return
        const { error } = await supabase.from('profile_covers').delete().eq('id', c.id)
        if (error) { toast.error('Não foi possível apagar agora.'); return }
        setSaved((list) => (list || []).filter((x) => x.id !== c.id))
    }

    if (!open || typeof document === 'undefined') return null

    const cfg = kind ? KINDS[kind] : null

    return createPortal(
        <div className="fixed inset-0 z-[96] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Capa do perfil">
            <div className="absolute inset-0 bg-black/50" onClick={onClose} />
            <div className="relative w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] p-5" style={{ background: surface || '#ffffff', color: text || '#111827' }}>
                <div className="flex items-center gap-2 mb-4">
                    {kind && (
                        <button onClick={backToChoices} aria-label="Voltar às opções" className="w-9 h-9 rounded-full flex items-center justify-center bg-black/5">
                            <ArrowLeft size={18} />
                        </button>
                    )}
                    <h2 className="flex-1 text-[17px] font-black">{kind ? `Capa: ${cfg!.label.toLowerCase()}` : 'Trocar capa'}</h2>
                    <button onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center bg-black/5">
                        <X size={18} />
                    </button>
                </div>

                {!kind && (
                    <div className="grid gap-2.5">
                        {(Object.keys(KINDS) as CoverKind[]).map((k) => {
                            const Icon = k === 'video' ? Video : k === 'imagem' ? ImagePlus : Camera
                            return (
                                <button key={k} onClick={() => openKind(k)} className="w-full text-left rounded-2xl p-4 flex items-center gap-3 bg-black/[0.04] active:scale-[0.99] transition">
                                    <span className="w-11 h-11 rounded-full flex items-center justify-center bg-black/5"><Icon size={20} /></span>
                                    <span className="flex-1 min-w-0">
                                        <span className="block text-[15px] font-black">{KINDS[k].label}</span>
                                        <span className="block text-[12.5px] opacity-70">{KINDS[k].hint}</span>
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                )}

                {kind && cfg && (
                    <div className="grid gap-4">
                        {/* envio: escolher o arquivo, ver a prévia e o status */}
                        {!file ? (
                            <button onClick={() => inputRef.current?.click()} className="w-full rounded-2xl border-2 border-dashed border-black/15 p-6 text-center active:scale-[0.99] transition">
                                <span className="block text-[15px] font-black">Enviar {kind === 'video' ? 'um vídeo' : kind === 'imagem' ? 'uma imagem' : 'um banner'}</span>
                                <span className="block text-[12.5px] opacity-70 mt-1">{cfg.hint}</span>
                            </button>
                        ) : (
                            <div className="grid gap-3">
                                <div className={`relative w-full ${cfg.ratio} rounded-2xl overflow-hidden bg-black/5`}>
                                    {kind === 'video'
                                        ? <video src={previewUrl || undefined} controls playsInline className="w-full h-full object-cover" />
                                        : <img src={previewUrl || undefined} alt="" className="w-full h-full object-cover" />}
                                    {status === 'sending' && (
                                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 text-white">
                                            <Loader2 size={26} className="animate-spin" />
                                            <span className="text-[13px] font-black">Enviando…</span>
                                        </div>
                                    )}
                                </div>
                                <div className="flex items-center gap-2 text-[13px]">
                                    <span className="flex-1 min-w-0 truncate font-bold">{file.name}</span>
                                    <span className="opacity-60">{file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`}</span>
                                </div>
                                {status === 'sending' && <p className="text-[13px] font-bold opacity-80">Enviando o arquivo…</p>}
                                {status === 'sent' && (
                                    <p className="text-[13px] font-black flex items-center gap-1.5" style={{ color: '#16a34a' }}>
                                        <Check size={16} /> Enviado e salvo na sua galeria
                                    </p>
                                )}
                                {status === 'error' && (
                                    <div className="grid gap-2">
                                        <p className="text-[13px] font-bold" style={{ color: '#dc2626' }}>{errorText}</p>
                                        <button onClick={() => file && void send(kind, file)} className="h-11 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5 bg-black/5">
                                            <RotateCcw size={15} /> Tentar de novo
                                        </button>
                                    </div>
                                )}
                                {status === 'sent' && sentUrl && (
                                    <div className="grid grid-cols-2 gap-2">
                                        <button onClick={() => useCover(kind, sentUrl)} disabled={busy} className="h-11 rounded-full text-[13px] font-black text-white disabled:opacity-60" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>
                                            Usar como capa
                                        </button>
                                        <button onClick={onClose} className="h-11 rounded-full text-[13px] font-black bg-black/5">Fechar</button>
                                    </div>
                                )}
                                {status !== 'sending' && (
                                    <button onClick={() => inputRef.current?.click()} className="text-[12.5px] font-black opacity-70 justify-self-start underline">Escolher outro arquivo</button>
                                )}
                            </div>
                        )}

                        {/* galeria: as capas que a pessoa já enviou, para reusar */}
                        <div>
                            <p className="text-[12px] font-black uppercase tracking-wide opacity-60 mb-2">Suas capas salvas</p>
                            {saved === null && <p className="text-[13px] opacity-60">Carregando…</p>}
                            {saved && saved.length === 0 && <p className="text-[13px] opacity-60">Nada salvo ainda. O que você enviar aparece aqui.</p>}
                            {saved && saved.length > 0 && (
                                <div className="grid grid-cols-3 gap-2">
                                    {saved.map((c) => (
                                        <div key={c.id} className="relative">
                                            <button onClick={() => useCover(c.kind, c.url)} disabled={busy} className={`w-full ${cfg.ratio} rounded-xl overflow-hidden bg-black/5 block disabled:opacity-60`} aria-label="Usar esta capa">
                                                {c.kind === 'video'
                                                    ? <video src={c.url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                                                    : <img src={c.url} alt="" loading="lazy" className="w-full h-full object-cover" />}
                                            </button>
                                            <button onClick={() => removeSaved(c)} aria-label="Apagar da galeria" className="absolute top-1 right-1 w-7 h-7 rounded-full flex items-center justify-center bg-black/60 text-white">
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <input ref={inputRef} type="file" accept={cfg.accept} onChange={chooseFile} className="hidden" />
                    </div>
                )}
            </div>
        </div>,
        document.body,
    )
}
