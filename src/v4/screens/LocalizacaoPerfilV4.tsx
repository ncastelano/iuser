'use client'
// Localização do perfil na v4 (painel do perfil → Localização, /homepage/painel-perfil/localizacao): o endereço da pessoa (com o seletor
// compartilhado, que também pergunta sobre o Radar), remover o local, e os interruptores "Mostrar no meu perfil" (chave geral),
// "Mostrar no Social" e "Localização em tempo real". Grava por saveOwnProfile, como manda o CLAUDE.md.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, MapPin } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { saveOwnProfile } from '@/lib/saveOwnProfile'
import LocationPicker from '@/components/LocationPicker'
import { Esqueleto } from '@/v4/Esqueleto'

const LARANJA = '#f97316'
type Chave = 'show_location' | 'show_in_social' | 'live_location'

interface Local {
    address: string | null; address_number: string | null; address_complement: string | null
    store_lat: number | null; store_lng: number | null
    show_location: boolean | null; show_on_map: boolean | null; show_in_social: boolean | null; live_location: boolean | null
}

export default function LocalizacaoPerfilV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()

    const [local, setLocal] = useState<Local | null | undefined>(undefined)
    const [escolhendo, setEscolhendo] = useState(false)
    const [ocupado, setOcupado] = useState(false)

    const carregar = () => {
        if (!userId) { setLocal(null); return }
        supabase.from('my_profile').select('address, address_number, address_complement, store_lat, store_lng, show_location, show_on_map, show_in_social, live_location').eq('id', userId).maybeSingle()
            .then(({ data }) => setLocal((data as Local | null) ?? null))
    }
    useEffect(() => { if (!loading) carregar() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [userId, loading])

    if (local === undefined) return <Esqueleto className="h-[240px] w-full rounded-3xl" />
    if (!userId || local === null) return <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Entre na sua conta para definir sua localização.</p></div>

    const temLocal = local.store_lat != null && local.store_lng != null && !!local.address
    const linhaEndereco = temLocal ? [local.address, local.address_number].filter(Boolean).join(', ') : 'Sem localização definida'
    const geral = local.show_location !== false

    const salvarLocal = async (loc: { lat: number; lng: number; address: string; addressNumber: string; addressComplement: string }) => {
        setOcupado(true)
        const { error } = await saveOwnProfile(supabase, userId, {
            address: loc.address, address_number: loc.addressNumber || null, address_complement: loc.addressComplement || null,
            store_lat: loc.lat, store_lng: loc.lng,
        })
        setOcupado(false)
        setEscolhendo(false)
        if (error) { toast.error('Erro ao salvar a localização: ' + error.message); return }
        toast.success('Localização salva')
        carregar()
    }

    const removerLocal = async () => {
        setOcupado(true)
        const { error } = await saveOwnProfile(supabase, userId, { address: null, address_number: null, address_complement: null, store_lat: null, store_lng: null })
        setOcupado(false)
        setEscolhendo(false)
        if (error) { toast.error(error.message); return }
        toast.success('Localização removida')
        carregar()
    }

    const alternar = async (k: Chave) => {
        const atual = k === 'show_location' ? geral : !!local[k]
        const proximo = !atual
        setOcupado(true)
        const { error } = await saveOwnProfile(supabase, userId, { [k]: proximo })
        setOcupado(false)
        if (error) { toast.error('Não deu para mudar agora', { description: error.message }); return }
        setLocal({ ...local, [k]: proximo })
    }

    const linhas: { k: Chave; t: string; sub: string; desligado?: boolean }[] = [
        { k: 'show_location', t: 'Mostrar no meu perfil', sub: 'Chave geral. Desligada, a localização não aparece em lugar nenhum.' },
        { k: 'show_in_social', t: 'Mostrar no Social', sub: 'O endereço aparece no seu cartão do Social.', desligado: !geral },
        { k: 'live_location', t: 'Localização em tempo real', sub: 'Mostra a sua posição de agora (aproximada) enquanto o app estiver aberto.', desligado: !geral },
    ]

    return (
        <div className="flex flex-col gap-3 mt-2">
            <div className="flex items-center gap-3 pr-14">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage/painel-perfil'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                <p className="text-[16px] font-black">Localização</p>
            </div>

            <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${LARANJA}22`, color: LARANJA }}><MapPin size={18} /></span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Onde você está</span>
                        <span className="block text-[13.5px] font-bold">{linhaEndereco}</span>
                    </span>
                </div>
                <button type="button" onClick={() => setEscolhendo(true)} disabled={ocupado} className="h-10 rounded-xl text-[13px] font-black disabled:opacity-50" style={{ background: cor.borda, color: cor.texto }}>
                    {temLocal ? 'Mudar localização' : 'Definir localização'}
                </button>
            </section>

            <section className="rounded-3xl overflow-hidden" style={{ background: cor.cinza }}>
                {linhas.map((l, i) => {
                    const on = l.k === 'show_location' ? geral : !!local[l.k]
                    return (
                        <div key={l.k} className="flex items-center gap-3 px-4 py-3" style={{ borderTop: i ? `1px solid ${cor.borda}` : undefined, opacity: l.desligado ? 0.5 : 1 }}>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[13.5px] font-black leading-tight">{l.t}</span>
                                <span className="block text-[11.5px] font-semibold leading-tight mt-0.5" style={{ color: cor.sub }}>{l.sub}</span>
                            </span>
                            <button type="button" role="switch" aria-checked={on} aria-label={l.t} disabled={ocupado || !!l.desligado} onClick={() => alternar(l.k)}
                                className="relative inline-flex flex-shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed" style={{ width: 44, height: 24, background: on ? LARANJA : cor.borda }}>
                                <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${on ? 'translate-x-5' : 'translate-x-0'}`} />
                            </button>
                        </div>
                    )
                })}
            </section>
            {!geral && <p className="text-[11.5px] font-semibold px-1" style={{ color: cor.sub }}>Ligue &quot;Mostrar no meu perfil&quot; para usar as outras opções.</p>}

            {escolhendo && createPortal(
                <LocationPicker
                    initialLocation={temLocal ? { lat: local.store_lat as number, lng: local.store_lng as number, address: local.address || 'Local salvo', addressNumber: local.address_number || '', addressComplement: local.address_complement || '' } : null}
                    onSave={salvarLocal}
                    onClose={() => setEscolhendo(false)}
                    allowDriverSync={false}
                    askRadarVisibility
                    onClear={temLocal ? removerLocal : undefined}
                />,
                document.body,
            )}
        </div>
    )
}
