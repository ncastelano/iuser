'use client'
// Definir a localização da PESSOA, na v4: 1) onde fica (buscar, usar a localização do aparelho ou marcar no mapa),
// 2) número e complemento, 3) aparecer no Radar ou só guardar o endereço. Salva direto. Remover o local é opcional.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MapPin, Navigation, Search, X, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { getCurrentPosition } from '@/lib/nativeGeolocation'
import { fetchPlaceSuggestions, retrievePlace, newSearchSession, type PlaceSuggestion } from '@/lib/placeSearch'
import { addLeafletCredits } from '@/lib/mapCredits'

export interface LocalSalvo { lat: number; lng: number; address: string; addressNumber: string; addressComplement: string }

interface Props {
    initialLocation: LocalSalvo | null
    onSave: (local: LocalSalvo) => void
    onClose: () => void
    onClear?: () => void | Promise<void>
    askRadarVisibility?: boolean
}

const LARANJA = '#f97316'
const GRADIENTE = 'linear-gradient(135deg, #f97316, #dc2626)'

export default function LocalPerfilPickerV4({ initialLocation, onSave, onClose, onClear, askRadarVisibility = true }: Props) {
    const { colors } = useTheme()
    const { userId } = useProfile()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7', fundo: '#ffffff' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c', fundo: '#0b0d10' }

    const [etapa, setEtapa] = useState<'onde' | 'detalhes'>('onde')
    const [modo, setModo] = useState<'busca' | 'mapa'>('busca')
    const [posicao, setPosicao] = useState<{ lat: number; lng: number } | null>(initialLocation ? { lat: initialLocation.lat, lng: initialLocation.lng } : null)
    const [endereco, setEndereco] = useState(initialLocation?.address || '')
    const [numero, setNumero] = useState(initialLocation?.addressNumber || '')
    const [complemento, setComplemento] = useState(initialLocation?.addressComplement || '')
    const [texto, setTexto] = useState('')
    const [sugestoes, setSugestoes] = useState<PlaceSuggestion[]>([])
    const [aparecer, setAparecer] = useState<boolean | null>(null)
    const [ocupado, setOcupado] = useState(false)
    const [confirmaLimpar, setConfirmaLimpar] = useState(false)
    const sessao = useRef(newSearchSession())
    const mapaEl = useRef<HTMLDivElement>(null)
    const mapa = useRef<any>(null)
    const marcador = useRef<any>(null)

    // quem já tem local salvo: já vem com a escolha de aparecer no Radar
    useEffect(() => {
        if (!askRadarVisibility || !userId || !initialLocation) return
        void supabase.from('profiles').select('show_on_map').eq('id', userId).maybeSingle().then(({ data }) => {
            if (data) setAparecer(!!(data as any).show_on_map)
        })
    }, [askRadarVisibility, userId, initialLocation])

    // sugestões enquanto digita (a partir de 3 letras)
    useEffect(() => {
        if (texto.trim().length < 3) { setSugestoes([]); return }
        const t = setTimeout(() => { void fetchPlaceSuggestions(texto, posicao, sessao.current).then(setSugestoes).catch(() => setSugestoes([])) }, 300)
        return () => clearTimeout(t)
    }, [texto, posicao])

    const escolherSugestao = async (s: PlaceSuggestion) => {
        const lugar = await retrievePlace(s, sessao.current)
        if (!lugar) { toast.error('Não consegui usar esse endereço. Tente outro.'); return }
        setPosicao({ lat: lugar.lat, lng: lugar.lng })
        setEndereco(lugar.label)
        setTexto('')
        setSugestoes([])
        setEtapa('detalhes')
    }

    const usarGps = async () => {
        setOcupado(true)
        try {
            const p = await new Promise<GeolocationPosition>((ok, falha) => getCurrentPosition(ok, falha, { timeout: 12000, enableHighAccuracy: true }))
            setPosicao({ lat: p.coords.latitude, lng: p.coords.longitude })
            setEndereco(endereco || 'Minha localização')
            setEtapa('detalhes')
        } catch {
            toast.error('Não consegui sua localização. Digite o endereço ou marque no mapa.')
        } finally { setOcupado(false) }
    }

    // mapa (Leaflet, como no resto do app): toque marca o ponto
    useEffect(() => {
        if (modo !== 'mapa' || !mapaEl.current || mapa.current) return
        let vivo = true
        void (async () => {
            const L = (await import('leaflet')).default
            if (!vivo || !mapaEl.current) return
            const centro = posicao || { lat: -8.7619, lng: -63.9039 }
            const m = L.map(mapaEl.current, { zoomControl: true, attributionControl: false }).setView([centro.lat, centro.lng], posicao ? 16 : 13)
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(m)
            addLeafletCredits(L, m)
            if (posicao) marcador.current = L.marker([posicao.lat, posicao.lng], { draggable: true }).addTo(m)
            m.on('click', (e: any) => {
                const { lat, lng } = e.latlng
                setPosicao({ lat, lng })
                if (marcador.current) marcador.current.setLatLng([lat, lng])
                else marcador.current = L.marker([lat, lng], { draggable: true }).addTo(m)
            })
            mapa.current = m
        })()
        return () => { vivo = false }
    }, [modo])

    useEffect(() => () => { mapa.current?.remove(); mapa.current = null; marcador.current = null }, [])

    const confirmarMapa = async () => {
        if (!posicao) { toast.error('Toque no mapa para marcar o lugar'); return }
        // endereço aproximado a partir do ponto marcado (quem quiser pode corrigir no campo)
        let rotulo = endereco
        try {
            const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${posicao.lat}&lon=${posicao.lng}&zoom=18&addressdetails=0`, { headers: { 'Accept-Language': 'pt-BR' } })
            const j = await r.json()
            if (j?.display_name) rotulo = String(j.display_name).split(',').slice(0, 3).join(',')
        } catch { /* sem resposta: segue com o que já havia */ }
        setEndereco(rotulo || 'Local marcado no mapa')
        setEtapa('detalhes')
    }

    const salvar = async () => {
        if (!posicao) return
        if (askRadarVisibility && aparecer === null) { toast.error('Escolha se você aparece no Radar'); return }
        setOcupado(true)
        const dados = { address: endereco || 'Local marcado', address_number: numero || null, address_complement: complemento || null, store_lat: posicao.lat, store_lng: posicao.lng }
        const extra = askRadarVisibility ? { show_on_map: !!aparecer, show_location: true } : {}
        const { error } = await supabase.from('profiles').update({ ...dados, ...extra }).eq('id', userId as string)
        setOcupado(false)
        if (error) { toast.error('Não foi possível salvar: ' + error.message); return }
        onSave({ lat: posicao.lat, lng: posicao.lng, address: endereco || 'Local marcado', addressNumber: numero, addressComplement: complemento })
    }

    const limpar = async () => {
        if (!onClear) return
        setOcupado(true)
        await onClear()
        setOcupado(false)
        onClose()
    }

    const conteudo = (
        <div className="fixed inset-0 z-[95] flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onClose}>
            <div className="w-full max-w-md rounded-t-3xl p-5 flex flex-col gap-4 max-h-[92vh] overflow-y-auto" style={{ background: cor.fundo, color: cor.texto }} onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between">
                    <p className="text-[17px] font-black">{etapa === 'onde' ? 'Onde você está?' : 'Falta pouco'}</p>
                    <button onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: cor.cinza }}><X size={16} /></button>
                </div>

                {etapa === 'onde' && (
                    <>
                        <div className="flex gap-2">
                            <button onClick={usarGps} disabled={ocupado} className="flex-1 py-3 rounded-full text-[13px] font-black text-white flex items-center justify-center gap-1.5 disabled:opacity-60" style={{ background: GRADIENTE }}>
                                <Navigation size={14} /> Usar minha localização
                            </button>
                            <button onClick={() => setModo(modo === 'busca' ? 'mapa' : 'busca')} className="flex-1 py-3 rounded-full text-[13px] font-black flex items-center justify-center gap-1.5" style={{ background: cor.cinza, color: cor.texto }}>
                                <MapPin size={14} /> {modo === 'busca' ? 'Marcar no mapa' : 'Buscar endereço'}
                            </button>
                        </div>

                        {modo === 'busca' ? (
                            <div className="flex flex-col gap-2">
                                <div className="flex items-center gap-2 rounded-full px-4 py-2.5" style={{ background: cor.cinza }}>
                                    <Search size={15} style={{ color: cor.sub }} />
                                    <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Rua, bairro ou lugar" className="flex-1 bg-transparent outline-none text-[14px]" style={{ color: cor.texto }} />
                                </div>
                                {sugestoes.map((s, i) => (
                                    <button key={i} onClick={() => escolherSugestao(s)} className="text-left rounded-2xl px-4 py-2.5" style={{ background: cor.cinza }}>
                                        <span className="block text-[13px] font-black truncate">{s.title || s.label}</span>
                                        {s.sub && <span className="block text-[11px] truncate" style={{ color: cor.sub }}>{s.sub}</span>}
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                <div ref={mapaEl} className="w-full rounded-2xl overflow-hidden" style={{ height: 300 }} />
                                <p className="text-[11px]" style={{ color: cor.sub }}>Toque no mapa no lugar onde você está.</p>
                                <button onClick={confirmarMapa} className="py-2.5 rounded-full text-[13px] font-black text-white" style={{ background: GRADIENTE }}>Usar este ponto</button>
                            </div>
                        )}
                    </>
                )}

                {etapa === 'detalhes' && (
                    <>
                        <div className="rounded-2xl px-4 py-3" style={{ background: cor.cinza }}>
                            <p className="text-[12px] font-black" style={{ color: cor.sub }}>Endereço</p>
                            <input value={endereco} onChange={(e) => setEndereco(e.target.value)} className="w-full bg-transparent outline-none text-[14px] font-bold" style={{ color: cor.texto }} />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <label className="rounded-2xl px-4 py-2.5 flex flex-col" style={{ background: cor.cinza }}>
                                <span className="text-[11px] font-black" style={{ color: cor.sub }}>Número</span>
                                <input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Sem número" className="bg-transparent outline-none text-[14px]" style={{ color: cor.texto }} />
                            </label>
                            <label className="rounded-2xl px-4 py-2.5 flex flex-col" style={{ background: cor.cinza }}>
                                <span className="text-[11px] font-black" style={{ color: cor.sub }}>Complemento</span>
                                <input value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="Opcional" className="bg-transparent outline-none text-[14px]" style={{ color: cor.texto }} />
                            </label>
                        </div>
                        {askRadarVisibility && (
                            <div className="flex flex-col gap-2">
                                <p className="text-[12px] font-black" style={{ color: cor.sub }}>Você quer aparecer no Radar?</p>
                                <button onClick={() => setAparecer(true)} aria-pressed={aparecer === true} className="rounded-2xl p-3 text-left" style={{ background: aparecer === true ? '#16a34a22' : cor.cinza, border: `1px solid ${aparecer === true ? '#16a34a' : cor.borda}` }}>
                                    <span className="block text-[13px] font-black">Aparecer no Radar</span>
                                    <span className="block text-[11px]" style={{ color: cor.sub }}>Quem está perto pode te achar. A posição mostrada é aproximada.</span>
                                </button>
                                <button onClick={() => setAparecer(false)} aria-pressed={aparecer === false} className="rounded-2xl p-3 text-left" style={{ background: aparecer === false ? `${LARANJA}22` : cor.cinza, border: `1px solid ${aparecer === false ? LARANJA : cor.borda}` }}>
                                    <span className="block text-[13px] font-black">Só guardar o endereço</span>
                                    <span className="block text-[11px]" style={{ color: cor.sub }}>Usado nos pedidos das lojas. Você não aparece no mapa.</span>
                                </button>
                            </div>
                        )}
                        <button onClick={salvar} disabled={ocupado} className="py-3 rounded-full text-[14px] font-black text-white disabled:opacity-60" style={{ background: GRADIENTE }}>{ocupado ? 'Salvando…' : 'Salvar localização'}</button>
                        <button onClick={() => setEtapa('onde')} className="text-[12px] font-bold" style={{ color: cor.sub }}>Trocar o lugar</button>
                    </>
                )}

                {onClear && initialLocation && etapa === 'onde' && (
                    confirmaLimpar ? (
                        <div className="flex gap-2">
                            <button onClick={() => setConfirmaLimpar(false)} className="flex-1 py-2.5 rounded-full text-[12px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Cancelar</button>
                            <button onClick={limpar} disabled={ocupado} className="flex-1 py-2.5 rounded-full text-[12px] font-black text-white" style={{ background: '#ef4444' }}>Remover</button>
                        </div>
                    ) : (
                        <button onClick={() => setConfirmaLimpar(true)} className="flex items-center justify-center gap-1.5 text-[12px] font-bold" style={{ color: '#ef4444' }}><Trash2 size={13} /> Remover localização</button>
                    )
                )}
            </div>
        </div>
    )

    return typeof document !== 'undefined' ? createPortal(conteudo, document.body) : null
}
