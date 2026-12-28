'use client'
// "Visível no Radar" da v4: mostra se a pessoa aparece no mapa do Radar, deixa ligar/desligar e definir a localização.
// Começa DESLIGADO (profiles.show_on_map nasce false): só aparece quem define a localização e escolhe aparecer.
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Eye, EyeOff, MapPin, Radar } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useTheme } from '@/app/contexts/theme'
import LocalPerfilPickerV4, { type LocalSalvo } from './LocalPerfilPickerV4'
import { Esqueleto } from '../Esqueleto'

const GRADIENTE = 'linear-gradient(135deg, #f97316, #dc2626)'

interface Linha {
    address: string | null
    address_number: string | null
    address_complement: string | null
    store_lat: number | null
    store_lng: number | null
    show_location: boolean | null
    show_on_map: boolean | null
}

export default function VisibilidadeRadarV4({ profileId }: { profileId: string }) {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [linha, setLinha] = useState<Linha | null | undefined>(undefined)
    const [ocupado, setOcupado] = useState(false)
    const [escolhendo, setEscolhendo] = useState(false)

    const carregar = useCallback(async () => {
        const { data } = await supabase
            .from('my_profile')
            .select('address, address_number, address_complement, store_lat, store_lng, show_location, show_on_map')
            .eq('id', profileId)
            .maybeSingle()
        setLinha((data as Linha) || null)
    }, [profileId])
    useEffect(() => { void carregar() }, [carregar])

    if (linha === undefined) return <Esqueleto className="h-32 w-full rounded-3xl" />
    const tem = linha?.store_lat != null && linha?.store_lng != null
    const perfilMostra = linha?.show_location ?? true
    const quer = linha?.show_on_map ?? false
    const visivel = tem && perfilMostra && quer

    const alternar = async () => {
        if (!linha || ocupado) return
        setOcupado(true)
        const { error } = await supabase.from('profiles').update({ show_on_map: !quer }).eq('id', profileId)
        setOcupado(false)
        if (error) { toast.error('Não foi possível salvar: ' + error.message); return }
        setLinha({ ...linha, show_on_map: !quer })
        toast.success(!quer ? 'Você agora está visível no Radar' : 'Você saiu do Radar')
    }

    const salvarLocal = async (_local: LocalSalvo) => {
        setEscolhendo(false)
        toast.success('Localização salva')
        void carregar()
    }

    const removerLocal = async () => {
        const { error } = await supabase.from('profiles').update({ address: null, address_number: null, address_complement: null, store_lat: null, store_lng: null, show_on_map: false }).eq('id', profileId)
        if (error) { toast.error('Não foi possível remover: ' + error.message); return }
        toast.success('Localização removida')
        void carregar()
    }

    const motivo = !tem
        ? 'Defina sua localização para poder aparecer no Radar.'
        : !perfilMostra
            ? 'Seu perfil está escondendo a localização (em "Mostrar no meu perfil").'
            : null
    const endereco = linha?.address ? [linha.address.split(',').slice(0, 2).join(','), linha.address_number].filter(Boolean).join(', ') : null

    return (
        <div className="flex flex-col gap-3">
            <div className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza, border: `1px solid ${visivel ? '#16a34a66' : 'transparent'}` }}>
                <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-full flex items-center justify-center text-white flex-shrink-0" style={{ background: visivel ? '#16a34a' : 'rgba(120,120,120,0.55)' }}>
                        {visivel ? <Eye size={18} /> : <EyeOff size={18} />}
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-black" style={{ color: visivel ? '#16a34a' : cor.texto }}>{visivel ? 'Você está visível no Radar' : 'Você não aparece no Radar'}</p>
                        <p className="text-[11.5px] leading-snug" style={{ color: cor.sub }}>
                            {visivel ? 'Você aparece na aba Pessoas do mapa. A posição mostrada é aproximada.' : motivo || 'Sua localização fica guardada só como endereço para os pedidos nas lojas.'}
                        </p>
                    </div>
                    <button onClick={alternar} disabled={ocupado || !tem || !perfilMostra} role="switch" aria-checked={quer && tem && perfilMostra} aria-label="Visível no Radar"
                        className="relative w-11 h-6 rounded-full transition-colors flex-shrink-0 disabled:opacity-50"
                        style={{ background: quer && tem && perfilMostra ? '#f97316' : '#6b7280' }}>
                        <span className="absolute top-1 w-4 h-4 bg-white rounded-full transition-all" style={{ left: quer && tem && perfilMostra ? 'calc(100% - 20px)' : 4 }} />
                    </button>
                </div>
            </div>

            <div className="rounded-3xl p-4 flex items-center gap-3" style={{ background: cor.cinza }}>
                <span className="w-10 h-10 rounded-full flex items-center justify-center text-white flex-shrink-0" style={{ background: GRADIENTE }}><MapPin size={18} /></span>
                <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-black truncate" style={{ color: cor.texto }}>{endereco || 'Sem localização definida'}</p>
                    <p className="text-[11px]" style={{ color: cor.sub }}>{tem ? 'Localização definida' : 'Ao definir, você escolhe se aparece no Radar ou só guarda o endereço'}</p>
                </div>
                <button onClick={() => setEscolhendo(true)} className="px-4 py-2 rounded-full text-[12px] font-black text-white flex-shrink-0" style={{ background: GRADIENTE }}>{tem ? 'Alterar' : 'Definir'}</button>
            </div>

            {visivel && (
                <button onClick={() => router.push('/radar')} className="flex items-center justify-center gap-2 py-3 rounded-full text-[12px] font-black" style={{ background: cor.cinza, color: cor.texto }}>
                    <Radar size={14} style={{ color: '#f97316' }} /> Ver no Radar
                </button>
            )}

            {escolhendo && (
                <LocalPerfilPickerV4
                    initialLocation={tem && linha ? { lat: linha.store_lat as number, lng: linha.store_lng as number, address: linha.address || 'Local salvo', addressNumber: linha.address_number || '', addressComplement: linha.address_complement || '' } : null}
                    onSave={salvarLocal}
                    onClose={() => setEscolhendo(false)}
                    askRadarVisibility
                    onClear={tem ? removerLocal : undefined}
                />
            )}
        </div>
    )
}
