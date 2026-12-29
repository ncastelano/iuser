'use client'
// Minhas corridas na v4 (/homepage/minhas-corridas). Mesma lógica da v3: lista as corridas aceitas pelo motorista, inicia cada uma e
// conclui só dentro de 100 m do destino (GPS), pela RPC complete_ride do servidor. Só o desenho muda.
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { CheckCircle2, ChevronLeft, MapPin, Navigation } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { getCurrentPosition as getNativeCurrentPosition } from '@/lib/nativeGeolocation'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { toast } from '@/lib/toast'
import { shortAddress } from '@/lib/serviceBoard'
import { notifyRideStatus } from '@/lib/notifyRideStatus'
import { getAvatarUrl } from '@/lib/avatar'
import { haversineKm } from '@/lib/mapboxRoute'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const RAIO_DESTINO_M = 100

interface CorridaAceita {
    id: string
    origin_address: string
    destination_address: string
    destination_lat: number | null
    destination_lng: number | null
    ride_started_at: string | null
    requesterId: string
    requesterName: string | null
    requesterSlug: string | null
    requesterAvatarUrl: string | undefined
}

export default function MinhasCorridasV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading: carregandoPerfil } = useProfile()
    const [carregando, setCarregando] = useState(true)
    const [corridas, setCorridas] = useState<CorridaAceita[]>([])
    const [iniciando, setIniciando] = useState<string | null>(null)
    const [finalizando, setFinalizando] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        setCarregando(true)
        if (!userId) { setCorridas([]); setCarregando(false); return }
        const { data: minhas } = await supabase
            .from('ride_requests')
            .select('id, requester_id, origin_address, destination_address, destination_lat, destination_lng, ride_started_at')
            .eq('driver_id', userId)
            .eq('status', 'accepted')
            .order('created_at', { ascending: false })
        if (!minhas || minhas.length === 0) { setCorridas([]); setCarregando(false); return }
        const ids = Array.from(new Set(minhas.map((r) => r.requester_id)))
        const { data: perfis } = await supabase.from('profiles').select('id, name, profileSlug, avatar_url').in('id', ids)
        const porId = new Map((perfis || []).map((p) => [p.id, p]))
        setCorridas(minhas.map((r) => {
            const p = porId.get(r.requester_id)
            return {
                id: r.id,
                origin_address: r.origin_address,
                destination_address: r.destination_address,
                destination_lat: r.destination_lat,
                destination_lng: r.destination_lng,
                ride_started_at: r.ride_started_at,
                requesterId: r.requester_id,
                requesterName: p?.name || null,
                requesterSlug: p?.profileSlug || null,
                requesterAvatarUrl: getAvatarUrl(supabase, p?.avatar_url),
            }
        }))
        setCarregando(false)
    }, [userId])

    useEffect(() => {
        if (carregandoPerfil) return
        carregar()
    }, [carregandoPerfil, carregar])

    const iniciar = async (c: CorridaAceita) => {
        setIniciando(c.id)
        try {
            const agora = new Date().toISOString()
            const { error } = await supabase.from('ride_requests').update({ ride_started_at: agora }).eq('id', c.id)
            if (error) throw error
            notifyRideStatus(c.id, 'started')
            setCorridas((prev) => prev.map((r) => (r.id === c.id ? { ...r, ride_started_at: agora } : r)))
        } catch (e: any) {
            toast.error('Erro ao iniciar corrida: ' + (e?.message || 'tente novamente'))
        } finally {
            setIniciando(null)
        }
    }

    const concluir = (c: CorridaAceita) => {
        if (!c.ride_started_at) { toast.error('Inicie a corrida antes de concluir.'); return }
        if (c.destination_lat == null || c.destination_lng == null) {
            toast.error('Não dá pra confirmar a chegada: esse pedido não tem coordenadas de destino.')
            return
        }
        setFinalizando(c.id)
        getNativeCurrentPosition(
            async (pos) => {
                const distanciaM = haversineKm(
                    [pos.coords.longitude, pos.coords.latitude],
                    [c.destination_lng as number, c.destination_lat as number],
                ) * 1000
                if (distanciaM > RAIO_DESTINO_M) {
                    toast.error(`Você está a ${Math.round(distanciaM)} m do destino. Chegue a até ${RAIO_DESTINO_M} m pra concluir.`)
                    setFinalizando(null)
                    return
                }
                const { data: { user } } = await supabase.auth.getUser()
                if (!user) { setFinalizando(null); return }
                try {
                    // concluir é do servidor: confere motorista, corrida iniciada e chegada ao destino
                    const { error } = await supabase.rpc('complete_ride', { p_ride: c.id, p_lat: pos.coords.latitude, p_lng: pos.coords.longitude })
                    if (error) throw error
                    toast.success('Corrida finalizada!')
                    notifyRideStatus(c.id, 'completed')
                    setCorridas((prev) => prev.filter((r) => r.id !== c.id))
                } catch (e: any) {
                    toast.error('Erro ao finalizar corrida: ' + (e?.message || 'tente novamente'))
                } finally {
                    setFinalizando(null)
                }
            },
            () => {
                toast.error('Não conseguimos confirmar sua localização. Ative o GPS pra concluir a corrida.')
                setFinalizando(null)
            },
            { enableHighAccuracy: true, timeout: 10000 },
        )
    }

    const topo = (
        <div className="flex items-center gap-3 pt-2">
            <button type="button" onClick={() => router.push('/homepage/procurar-servico')} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                <ChevronLeft size={20} />
            </button>
            <p className="text-[18px] font-black">Minhas corridas</p>
        </div>
    )

    if (!carregandoPerfil && !userId) {
        return (
            <div className="flex flex-col gap-4 pb-6">
                {topo}
                <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[14px] font-black">Entre na sua conta para ver suas corridas.</p>
                    <button type="button" onClick={() => router.push('/login?redirect=/homepage/minhas-corridas')} className="mt-3 h-11 px-6 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Entrar</button>
                </div>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-4 pb-6">
            {topo}

            {carregando && <Esqueleto className="h-[120px] w-full rounded-3xl" />}

            {!carregando && corridas.length === 0 && (
                <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[14px] font-semibold" style={{ color: cor.sub }}>Nenhuma corrida aceita no momento.</p>
                </div>
            )}

            {!carregando && corridas.map((c) => {
                const nome = c.requesterName || (c.requesterSlug ? `@${c.requesterSlug}` : 'Passageiro')
                const ocupadoIniciar = iniciando === c.id
                const ocupadoConcluir = finalizando === c.id
                return (
                    <article key={c.id} className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                        <div className="flex items-center gap-3">
                            <span className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                                {c.requesterAvatarUrl ? <img src={c.requesterAvatarUrl} alt="" className="w-full h-full object-cover" /> : null}
                            </span>
                            <p className="text-[14px] font-black truncate" style={{ color: cor.texto }}>{nome}</p>
                        </div>
                        <div className="flex items-start gap-2 text-[12.5px] font-semibold" style={{ color: cor.sub }}>
                            <MapPin size={14} className="flex-shrink-0 mt-0.5" />
                            <span>{shortAddress(c.origin_address)} → {shortAddress(c.destination_address)}</span>
                        </div>
                        {c.ride_started_at ? (
                            <button type="button" onClick={() => concluir(c)} disabled={ocupadoConcluir} className="h-12 rounded-full text-[13px] font-black text-white flex items-center justify-center gap-2 disabled:opacity-60" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                                <CheckCircle2 size={16} /> {ocupadoConcluir ? 'Confirmando...' : 'Cheguei ao destino'}
                            </button>
                        ) : (
                            <button type="button" onClick={() => iniciar(c)} disabled={ocupadoIniciar} className="h-12 rounded-full text-[13px] font-black text-white flex items-center justify-center gap-2 disabled:opacity-60" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                                <Navigation size={16} /> {ocupadoIniciar ? 'Iniciando...' : 'Iniciar corrida'}
                            </button>
                        )}
                    </article>
                )
            })}
        </div>
    )
}
