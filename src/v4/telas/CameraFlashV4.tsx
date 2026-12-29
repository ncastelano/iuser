'use client'
// Postar um flash com a CÂMERA, do jeito que o WhatsApp faz: abre direto na câmera.
// Toque no botão = foto · segurar = vídeo (solta para parar, até 60 s) · galeria · virar a câmera.
// Depois de capturar: texto, figurinhas (menções, lojas, produtos, horário), local e Postar. Sem câmera, a galeria e só texto continuam valendo.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, AtSign, ImagePlus, MapPin, Music, RefreshCw, Smile, X } from 'lucide-react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import LocationPicker from '@/components/LocationPicker'
import { StickerCanvas, StickerTray } from '@/components/stickers/Stickers'
import type { Sticker, StickerKind } from '@/modules/stickers/domain'
import { flashGradient, FLASH_MAX_CHARS, placeLabelOf, postFlash, validateFlash, type FlashPlace } from '@/modules/flash'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const SEGUNDOS_MAX = 60
const SEGURAR_MS = 220

type Captura = { file: File; url: string; tipo: 'image' | 'video' }

/** Escolhe o formato de vídeo que o aparelho grava (Safari grava mp4; a maioria grava webm). */
function formatoVideo(): string | undefined {
    if (typeof MediaRecorder === 'undefined') return undefined
    const opcoes = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
    return opcoes.find((o) => MediaRecorder.isTypeSupported(o))
}

/** Editar um flash que já existe: o mesmo desenho de criar, com o texto preenchido e sem câmera nem figurinhas (só o texto muda). */
export type FlashParaEditar = { id: string; texto: string; midia: string | null; stickers: Sticker[] }

export default function CameraFlashV4({ me, onClose, onPosted, editar }: { me: string; onClose: () => void; onPosted: (id: string) => void; editar?: FlashParaEditar }) {
    const videoRef = useRef<HTMLVideoElement | null>(null)
    const streamRef = useRef<MediaStream | null>(null)
    const gravador = useRef<MediaRecorder | null>(null)
    const pedacos = useRef<Blob[]>([])
    const segurarTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const gravouComSegurar = useRef(false)
    const contador = useRef<ReturnType<typeof setInterval> | null>(null)

    const [facing, setFacing] = useState<'environment' | 'user'>('environment')
    const [camera, setCamera] = useState<'iniciando' | 'ligada' | 'sem'>('iniciando')
    const [gravando, setGravando] = useState(false)
    const [segundos, setSegundos] = useState(0)
    const [captura, setCaptura] = useState<Captura | null>(null)
    const [texto, setTexto] = useState(editar?.texto ?? '')
    const [stickers, setStickers] = useState<Sticker[]>(editar?.stickers ?? [])
    // bandeja de figurinhas: aberta a partir da câmera (menção, música) ou da revisão (Figurinhas)
    const [bandeja, setBandeja] = useState<{ inicial: StickerKind | null } | null>(null)
    const [privateChat, setPrivateChat] = useState(true)
    const [place, setPlace] = useState<FlashPlace | null>(null)
    const [pickingPlace, setPickingPlace] = useState(false)
    const [busy, setBusy] = useState(false)
    const [etapa, setEtapa] = useState<string | null>(null)
    // postar como: a pessoa, ou uma das lojas dela (?loja=<id> já escolhe a loja)
    const [lojas, setLojas] = useState<{ id: string; name: string; storeSlug: string | null; logo_url: string | null }[]>([])
    const [postarComo, setPostarComo] = useState<string | null>(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('loja')))
    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data } = await supabase.from('my_stores').select('id, name, storeSlug, logo_url, is_active').eq('owner_id', me)
            if (!vivo) return
            setLojas(((data || []) as any[]).filter((l) => l.is_active !== false))
        })()
        return () => { vivo = false }
    }, [me])
    const [semMidia, setSemMidia] = useState(!!editar)   // "só texto": post sem foto nem vídeo (no editar, a tela de revisão já abre)

    const pararCamera = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null }

    const ligarCamera = async (lado: 'environment' | 'user') => {
        pararCamera()
        setCamera('iniciando')
        if (!navigator.mediaDevices?.getUserMedia) { setCamera('sem'); return }
        const video = { facingMode: lado, width: { ideal: 1080 }, height: { ideal: 1920 } } as MediaTrackConstraints
        try {
            streamRef.current = await navigator.mediaDevices.getUserMedia({ video, audio: true })
        } catch {
            try { streamRef.current = await navigator.mediaDevices.getUserMedia({ video }) }   // sem microfone: segue só com a imagem
            catch { setCamera('sem'); return }
        }
        setCamera('ligada')
    }

    // o <video> só existe quando a câmera está 'ligada': o stream entra nele DEPOIS da renderização (antes ficava preto)
    useEffect(() => {
        if (camera !== 'ligada') return
        const v = videoRef.current
        const s = streamRef.current
        if (v && s) { v.srcObject = s; void v.play().catch(() => {}) }
    }, [camera])

    // a câmera liga ao abrir e enquanto não há foto/vídeo capturado; ao capturar ela desliga
    useEffect(() => {
        if (!captura && !semMidia) void ligarCamera(facing)
        return () => { if (!captura && !semMidia) pararCamera() }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [captura, semMidia])

    useEffect(() => () => {
        pararCamera()
        if (contador.current) clearInterval(contador.current)
        if (segurarTimer.current) clearTimeout(segurarTimer.current)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const guardar = (file: File, tipo: 'image' | 'video') => {
        pararCamera()
        setCaptura((antiga) => { if (antiga) URL.revokeObjectURL(antiga.url); return { file, url: URL.createObjectURL(file), tipo } })
    }

    const tirarFoto = () => {
        const v = videoRef.current
        if (!v || !v.videoWidth) { toast.error('A câmera ainda está abrindo. Tente de novo.'); return }
        const c = document.createElement('canvas')
        c.width = v.videoWidth; c.height = v.videoHeight
        const ctx = c.getContext('2d')
        if (!ctx) return
        if (facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1) }   // a selfie sai como aparece na tela
        ctx.drawImage(v, 0, 0, c.width, c.height)
        c.toBlob((blob) => {
            if (!blob) { toast.error('Não foi possível tirar a foto.'); return }
            guardar(new File([blob], `foto-${Date.now()}.jpg`, { type: 'image/jpeg' }), 'image')
        }, 'image/jpeg', 0.92)
    }

    const comecarVideo = () => {
        const stream = streamRef.current
        if (!stream || typeof MediaRecorder === 'undefined') { toast.error('Este aparelho não grava vídeo aqui. Escolha da galeria.'); return }
        pedacos.current = []
        const tipo = formatoVideo()
        const g = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined)
        g.ondataavailable = (e) => { if (e.data.size) pedacos.current.push(e.data) }
        g.onstop = () => {
            if (contador.current) { clearInterval(contador.current); contador.current = null }
            setGravando(false)
            const base = (g.mimeType || tipo || 'video/webm').split(';')[0]
            const blob = new Blob(pedacos.current, { type: base })
            if (!blob.size) { toast.error('O vídeo saiu vazio. Tente de novo.'); return }
            const ext = base === 'video/mp4' ? 'mp4' : 'webm'
            guardar(new File([blob], `video-${Date.now()}.${ext}`, { type: base }), 'video')
        }
        g.start(500)
        gravador.current = g
        setSegundos(0)
        setGravando(true)
        contador.current = setInterval(() => {
            setSegundos((s) => {
                if (s + 1 >= SEGUNDOS_MAX && gravador.current?.state === 'recording') gravador.current.stop()
                return s + 1
            })
        }, 1000)
    }

    const pararVideo = () => { if (gravador.current?.state === 'recording') gravador.current.stop() }

    // um toque = foto · segurar = vídeo (solta para parar)
    const apertou = () => {
        gravouComSegurar.current = false
        segurarTimer.current = setTimeout(() => { gravouComSegurar.current = true; comecarVideo() }, SEGURAR_MS)
    }
    const soltou = () => {
        if (segurarTimer.current) { clearTimeout(segurarTimer.current); segurarTimer.current = null }
        if (gravouComSegurar.current) pararVideo()
        else if (!gravando) tirarFoto()
    }
    const saiuDoBotao = () => {
        if (segurarTimer.current) { clearTimeout(segurarTimer.current); segurarTimer.current = null }
        if (gravouComSegurar.current) pararVideo()
    }

    const escolherGaleria = (f: File | null) => {
        if (!f) return
        guardar(f, f.type.startsWith('video') ? 'video' : 'image')
    }

    const recomecar = () => {
        setCaptura((antiga) => { if (antiga) URL.revokeObjectURL(antiga.url); return null })
        setStickers([]); setBandeja(null)
    }

    const problema = validateFlash({ content: texto, file: captura?.file ?? null })
    const postar = async () => {
        if (busy) return
        if (editar) {
            const t = texto.trim()
            if (!t) return
            setBusy(true)
            try {
                const { error } = await supabase.from('flashes').update({ content: t, stickers }).eq('id', editar.id)
                if (error) throw error
                toast.success('Flash atualizado')
                onPosted(editar.id)
            } catch (e: any) {
                toast.error(e?.message || 'Não foi possível salvar.')
            } finally { setBusy(false) }
            return
        }
        if (problema) { toast.error(problema); return }
        setBusy(true)
        setEtapa(captura ? 'Enviando' : 'Preparando')
        try {
            const id = await postFlash(me, texto, captura?.file ?? null, {
                onProgress: (p) => setEtapa(`Enviando · ${p}%`),
                onStage: setEtapa,
                place,
                stickers,
                privateChat,
                storeId: postarComo,
            })
            toast.success('Flash no ar!')
            onPosted(id)
        } catch (e: any) {
            setEtapa(null)
            toast.error(e?.message || 'Não foi possível postar.')
        } finally { setBusy(false) }
    }

    const botao = { background: 'rgba(0,0,0,0.45)', color: '#fff', backdropFilter: 'blur(6px)' } as const

    // ===== tela da câmera (ainda sem foto) =====
    const telaCamera = (
        <>
            {camera === 'ligada' && (
                <video ref={videoRef} muted playsInline autoPlay className="absolute inset-0 w-full h-full object-cover" style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined }} />
            )}
            {camera === 'iniciando' && <div className="absolute inset-0 flex items-center justify-center text-white text-[14px] font-bold">Abrindo a câmera…</div>}
            {camera === 'sem' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-8 text-center text-white">
                    <p className="text-[16px] font-black">Não deu para abrir a câmera</p>
                    <p className="text-[13px] opacity-80">Dê permissão para a câmera no navegador, ou escolha uma foto ou vídeo da galeria. Também dá para postar só texto.</p>
                    <button type="button" onClick={() => void ligarCamera(facing)} className="h-11 px-5 rounded-full text-[13px] font-black" style={{ background: DEGRADE_LARANJA_VERMELHO, color: '#fff' }}>Tentar de novo</button>
                </div>
            )}

            {/* topo: fechar e virar a câmera */}
            <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12px)' }}>
                <button type="button" onClick={onClose} aria-label="Fechar" className="w-11 h-11 rounded-full flex items-center justify-center" style={botao}><X size={22} /></button>
                <button type="button" onClick={() => { const novo = facing === 'environment' ? 'user' : 'environment'; setFacing(novo); void ligarCamera(novo) }} aria-label="Virar a câmera" className="w-11 h-11 rounded-full flex items-center justify-center" style={botao} disabled={camera !== 'ligada' || gravando}><RefreshCw size={20} /></button>
            </div>

            {/* contador do vídeo */}
            {gravando && (
                <div className="absolute left-1/2 -translate-x-1/2 px-3 h-7 rounded-full flex items-center gap-2 text-[13px] font-black text-white" style={{ top: 'calc(env(safe-area-inset-top) + 64px)', background: 'rgba(220,38,38,0.95)' }}>
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" /> {String(Math.floor(segundos / 60)).padStart(2, '0')}:{String(segundos % 60).padStart(2, '0')}
                </div>
            )}

            {/* base: galeria · obturador · só texto */}
            <div className="absolute bottom-0 left-0 right-0 flex flex-col items-center gap-4" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + var(--staging-banner-h, 0px) + 22px)' }}>
                {!gravando && lojas.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto px-4" style={{ scrollbarWidth: 'none' }}>
                        <span className="text-[12px] font-black text-white/85 flex-shrink-0">Postar como</span>
                        <button type="button" onClick={() => setPostarComo(null)} className="h-9 px-3.5 rounded-full text-[13px] font-black flex-shrink-0" style={postarComo === null ? { background: '#f97316', color: '#fff' } : botao}>Eu</button>
                        {lojas.map((l) => (
                            <button key={l.id} type="button" onClick={() => setPostarComo(l.id)} className="h-9 px-3.5 rounded-full text-[13px] font-black flex-shrink-0" style={postarComo === l.id ? { background: '#f97316', color: '#fff' } : botao}>{l.name}</button>
                        ))}
                    </div>
                )}
                {/* figurinhas já na câmera: menção, música e local entram na foto quando ela sair */}
                {!gravando && (
                    <div className="flex items-center gap-2 overflow-x-auto px-4" style={{ scrollbarWidth: 'none' }}>
                        <button type="button" onClick={() => setBandeja({ inicial: 'mencao' })} className="h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[13px] font-black flex-shrink-0" style={botao}><AtSign size={15} /> Menção</button>
                        <button type="button" onClick={() => setBandeja({ inicial: 'musica' })} className="h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[13px] font-black flex-shrink-0" style={botao}><Music size={15} /> Música</button>
                        <button type="button" onClick={() => setPickingPlace(true)} className="h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[13px] font-black flex-shrink-0" style={botao}><MapPin size={15} /> {place ? (placeLabelOf(place.label) || 'Local') : 'Local'}</button>
                    </div>
                )}
                <p className="text-[12px] font-bold text-white/85" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.6)' }}>{gravando ? 'Solte para parar' : 'Toque para foto · segure para vídeo'}</p>
                <div className="w-full flex items-center justify-around px-6">
                    <label aria-label="Escolher da galeria" className="w-12 h-12 rounded-2xl flex items-center justify-center cursor-pointer" style={{ ...botao, border: '2px solid rgba(255,255,255,0.8)' }}>
                        <ImagePlus size={22} />
                        <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { escolherGaleria(e.target.files?.[0] || null); e.target.value = '' }} />
                    </label>
                    <button
                        type="button"
                        aria-label="Tirar foto ou gravar vídeo"
                        onPointerDown={apertou}
                        onPointerUp={soltou}
                        onPointerLeave={saiuDoBotao}
                        onContextMenu={(e) => e.preventDefault()}
                        disabled={camera !== 'ligada'}
                        className="flex items-center justify-center transition-transform active:scale-95 disabled:opacity-40"
                        style={{ width: 78, height: 78, borderRadius: 999, background: 'transparent', border: '4px solid #fff', touchAction: 'none' }}
                    >
                        <span className="transition-all" style={{ width: gravando ? 30 : 62, height: gravando ? 30 : 62, background: gravando ? '#dc2626' : '#fff', borderRadius: gravando ? 8 : 999 }} />
                    </button>
                    <button type="button" onClick={() => setSemMidia(true)} aria-label="Postar só texto" className="w-12 h-12 rounded-2xl flex items-center justify-center text-[13px] font-black" style={{ ...botao, border: '2px solid rgba(255,255,255,0.8)' }}>Aa</button>
                </div>
            </div>
        </>
    )

    // ===== tela de revisão (com foto, vídeo ou só texto) =====
    const telaRevisao = (
        <>
            {captura ? (
                captura.tipo === 'video'
                    ? <video src={captura.url} autoPlay loop muted playsInline className="absolute inset-0 w-full h-full object-contain" style={{ background: '#000' }} />
                    : <img src={captura.url} alt="" className="absolute inset-0 w-full h-full object-contain" style={{ background: '#000' }} />
            ) : editar?.midia ? (
                <img src={editar.midia} alt="" className="absolute inset-0 w-full h-full object-contain" style={{ background: '#000' }} />
            ) : (
                <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${flashGradient(me)[0]}, ${flashGradient(me)[1]})` }} />
            )}
            {/* figurinhas aparecem em cima da foto, onde a pessoa arrastar (no editar, as figurinhas não mudam) */}
            <StickerCanvas stickers={stickers} onChange={setStickers} className="absolute inset-0" />

            <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12px)' }}>
                <button type="button" onClick={editar ? onClose : captura ? recomecar : () => setSemMidia(false)} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center" style={botao}><ArrowLeft size={22} /></button>
                <div className="flex gap-2">
                </div>
            </div>

            {/* legenda e Postar */}
            <div className="absolute bottom-0 left-0 right-0 px-3 pt-3 flex flex-col gap-2" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + var(--staging-banner-h, 0px) + 12px)', background: 'linear-gradient(to top, rgba(0,0,0,0.75), rgba(0,0,0,0))' }}>
                {!editar && <div className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2" style={{ background: 'rgba(0,0,0,0.5)', color: '#fff' }}>
                    <div className="min-w-0">
                        <p className="text-[13px] font-black">Chat privado</p>
                        <p className="text-[11px] font-bold text-white/75 truncate">{privateChat ? 'Aberto: quem quiser pode conversar com você' : 'Fechado: só os comentários'}</p>
                    </div>
                    <button type="button" role="switch" aria-checked={privateChat} aria-label="Chat privado aberto"
                        onClick={() => setPrivateChat((v) => !v)}
                        className="relative inline-block w-12 h-7 rounded-full flex-shrink-0 transition-colors" style={{ background: privateChat ? '#16a34a' : 'rgba(255,255,255,0.3)' }}>
                        <span className="absolute top-[3px] w-[22px] h-[22px] rounded-full bg-white shadow transition-all" style={{ left: privateChat ? 23 : 3 }} />
                    </button>
                </div>}
                {!editar && <div className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2" style={{ background: 'rgba(0,0,0,0.5)', color: '#fff' }}>
                    <div className="min-w-0">
                        <p className="text-[13px] font-black">Mostrar no mapa</p>
                        <p className="text-[11px] font-bold text-white/75 truncate">{place ? (place.label || 'Local escolhido') : 'Desligado: o flash não aparece no mapa'}</p>
                    </div>
                    <button type="button" role="switch" aria-checked={!!place} aria-label="Mostrar no mapa"
                        onClick={() => { if (place) setPlace(null); else setPickingPlace(true) }}
                        className="relative inline-block w-12 h-7 rounded-full flex-shrink-0 transition-colors" style={{ background: place ? '#16a34a' : 'rgba(255,255,255,0.3)' }}>
                        <span className="absolute top-[3px] w-[22px] h-[22px] rounded-full bg-white shadow transition-all" style={{ left: place ? 23 : 3 }} />
                    </button>
                </div>}
                <div className="relative">
                    <textarea
                        value={texto}
                        onChange={(e) => setTexto(e.target.value.slice(0, FLASH_MAX_CHARS))}
                        rows={2}
                        placeholder={captura ? 'Escreva uma legenda…' : 'O que está acontecendo?'}
                        className="w-full rounded-2xl px-3 py-2 pr-16 text-[15px] resize-none focus:outline-none"
                        style={{ background: 'rgba(0,0,0,0.5)', color: '#fff' }}
                    />
                    <span className="pointer-events-none absolute top-2 right-3 text-[11px] font-bold text-white/80">{texto.length}/{FLASH_MAX_CHARS}</span>
                </div>
                <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setBandeja({ inicial: null })} aria-label="Figurinhas" className="h-12 px-4 rounded-full flex items-center gap-1.5 text-[13px] font-black" style={botao}><Smile size={17} /> Figurinhas</button>
                    <button type="button" onClick={postar} disabled={busy || !!problema} className="ml-auto h-12 px-7 rounded-full text-[15px] font-black text-white disabled:opacity-50 transition active:scale-95" style={{ background: `linear-gradient(135deg, ${LARANJA}, #dc2626)` }}>
                        {busy ? (editar ? 'Salvando…' : (etapa || 'Postando…')) : (editar ? 'Salvar' : 'Postar')}
                    </button>
                </div>
            </div>

        </>
    )

    // bandeja de figurinhas: painel de baixo com menção, música, loja, produto, local, horário e texto
    const painelFigurinhas = bandeja && (
        <div className="absolute left-0 right-0 top-0 z-[5] px-3 pt-3 rounded-b-3xl" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12px)', paddingBottom: 16, background: 'rgba(11,13,16,0.94)', color: '#fff', maxHeight: '62%', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
                <p className="text-[14px] font-black">Figurinhas</p>
                <button type="button" onClick={() => setBandeja(null)} aria-label="Fechar as figurinhas" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.12)' }}><X size={17} /></button>
            </div>
            <StickerTray stickers={stickers} onAdd={(s) => setStickers((cur) => [...cur, s])} disabled={busy} inicial={bandeja.inicial} />
        </div>
    )

    return createPortal(
        <div className="fixed inset-0 bg-black overflow-hidden" style={{ zIndex: pickingPlace ? 90 : 120 }} role="dialog" aria-modal="true" aria-label="Postar um flash">
            {captura || semMidia ? telaRevisao : telaCamera}
            {painelFigurinhas}
            {pickingPlace && (
                <div onClick={(e) => e.stopPropagation()}>
                    <LocationPicker initialLocation={null} allowDriverSync={false}
                        onSave={(loc) => { setPlace({ lat: loc.lat, lng: loc.lng, label: loc.address }); setPickingPlace(false) }}
                        onClose={() => setPickingPlace(false)} />
                </div>
            )}
        </div>,
        document.body,
    )
}
