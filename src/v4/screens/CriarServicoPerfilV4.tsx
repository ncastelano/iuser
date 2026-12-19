'use client'
// Criar um serviço do perfil na v4 (/homepage/painel-perfil/servicos/novo): nome, descrição, foto, valor (opcional: vazio = a combinar),
// tipo de serviço, área de atendimento (endereço digitado ou a localização do aparelho, com o endereço achado pelo Mapbox) e como
// falar com quem contrata (WhatsApp e/ou conversa do iUser). Grava como a v3: products com listing_type='service_offer' e owner_id.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Camera, MapPin, Navigation, MessagesSquare, Phone } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { generateUniqueGlobalSlug } from '@/lib/slugUtils'
import { parsePriceText } from '@/lib/priceText'
import { SERVICE_TYPES, type ServiceType } from '@/lib/serviceTypes'
import { getCurrentPosition } from '@/lib/nativeGeolocation'

const LARANJA = '#f97316'
const MAX_NOME = 60
const MAX_DESCRICAO = 500

async function enderecoDe(lng: number, lat: number): Promise<string | null> {
    try {
        const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN
        const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${token}&language=pt&types=address,place,locality`)
        const d = await r.json()
        return d.features?.[0]?.place_name || null
    } catch { return null }
}

export default function CriarServicoPerfilV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()

    const [nome, setNome] = useState('')
    const [descricao, setDescricao] = useState('')
    const [valor, setValor] = useState('')
    const [tipo, setTipo] = useState<ServiceType | ''>('')
    const [endereco, setEndereco] = useState('')
    const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
    const [localizando, setLocalizando] = useState(false)
    const [whats, setWhats] = useState(true)
    const [chat, setChat] = useState(false)
    const [arquivo, setArquivo] = useState<File | null>(null)
    const [previa, setPrevia] = useState<string | null>(null)
    const [salvando, setSalvando] = useState(false)
    const inputFoto = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (!arquivo) { setPrevia(null); return }
        const u = URL.createObjectURL(arquivo)
        setPrevia(u)
        return () => URL.revokeObjectURL(u)
    }, [arquivo])

    const usarMinhaLocalizacao = () => {
        setLocalizando(true)
        getCurrentPosition(async (pos) => {
            const lat = pos.coords.latitude, lng = pos.coords.longitude
            const lugar = await enderecoDe(lng, lat)
            setCoords({ lat, lng })
            setEndereco(lugar || `${lat.toFixed(4)}, ${lng.toFixed(4)}`)
            setLocalizando(false)
        }, () => { setLocalizando(false); toast.error('Não conseguimos acessar sua localização') }, { timeout: 10000 })
    }

    const pronto = nome.trim().length >= 2 && !!tipo && !salvando

    const publicar = async () => {
        if (!userId) return
        if (!nome.trim()) { toast.error('Dê um nome ao serviço'); return }
        if (!tipo) { toast.error('Escolha o tipo de serviço'); return }
        setSalvando(true)
        try {
            let caminho: string | null = null
            if (arquivo) {
                const ext = arquivo.name.split('.').pop()
                const { data, error } = await supabase.storage.from('product-images').upload(`${Date.now()}.${ext}`, arquivo)
                if (error) throw error
                caminho = data?.path ?? null
            }
            const slug = await generateUniqueGlobalSlug(nome)
            const { error } = await supabase.from('products').insert({
                name: nome.trim(), slug, description: descricao.trim() || null, price: parsePriceText(valor), type: 'service', price_type: 'fixed',
                listing_type: 'service_offer', service_type: tipo, image_url: caminho, address: endereco.trim() || null,
                lat: coords?.lat ?? null, lng: coords?.lng ?? null, owner_id: userId, store_id: null, show_whatsapp: whats, show_chat: chat,
            })
            if (error) throw error
            toast.success('Serviço publicado')
            router.replace('/homepage/painel-perfil/servicos')
        } catch (e: any) {
            toast.error('Erro ao publicar: ' + (e?.message || 'tente de novo'))
        } finally {
            setSalvando(false)
        }
    }

    if (loading) return null
    if (!userId) return <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Entre na sua conta para publicar um serviço.</p></div>

    const campo = { background: cor.borda, color: cor.texto }
    const opcao = (ativo: boolean) => (ativo ? { background: `linear-gradient(135deg, ${LARANJA}, #dc2626)`, color: '#ffffff' } : campo)

    return (
        <div className="flex flex-col gap-3 mt-2">
            <div className="flex items-center gap-3 pr-14">
                <button type="button" onClick={() => router.back()} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                <p className="text-[16px] font-black">Novo serviço</p>
            </div>

            <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <button type="button" onClick={() => inputFoto.current?.click()} className="h-36 rounded-2xl overflow-hidden flex flex-col items-center justify-center gap-1 text-[12.5px] font-black" style={campo}>
                    {previa ? <img src={previa} alt="" className="w-full h-full object-cover" /> : <><Camera size={22} /> Foto do serviço (opcional)</>}
                </button>
                <input ref={inputFoto} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setArquivo(f); e.target.value = '' }} />
                <input value={nome} onChange={(e) => setNome(e.target.value.slice(0, MAX_NOME))} placeholder="Nome do serviço (ex.: Aulas de violão)" className="h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
                <textarea value={descricao} onChange={(e) => setDescricao(e.target.value.slice(0, MAX_DESCRICAO))} rows={4} placeholder="Descreva o que você faz" className="rounded-xl px-3 py-2 text-[13.5px] font-semibold outline-none resize-none" style={campo} />
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Tipo de serviço</p>
                <div className="grid grid-cols-3 gap-2">
                    {SERVICE_TYPES.map((t) => {
                        const Icone = t.icon
                        const on = tipo === t.id
                        return (
                            <button key={t.id} type="button" aria-pressed={on} onClick={() => setTipo(t.id)} className="h-16 rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-black" style={opcao(on)}>
                                <Icone size={16} />{t.label}
                            </button>
                        )
                    })}
                </div>
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Valor</p>
                <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Valor em R$ (vazio = a combinar)" className="h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Área de atendimento</p>
                <div className="flex items-center gap-2">
                    <input value={endereco} onChange={(e) => { setEndereco(e.target.value); setCoords(null) }} placeholder="Endereço ou região" className="min-w-0 flex-1 h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
                    <button type="button" onClick={usarMinhaLocalizacao} aria-label="Usar minha localização" className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={campo}>
                        {localizando ? <Navigation size={16} className="animate-pulse" /> : <MapPin size={16} />}
                    </button>
                </div>
                {coords && <p className="text-[11.5px] font-bold" style={{ color: '#16a34a' }}>Localização marcada no mapa</p>}
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Como falar com você</p>
                <div className="grid grid-cols-2 gap-2">
                    <button type="button" aria-pressed={whats} onClick={() => setWhats((v) => !v)} className="h-11 rounded-xl flex items-center justify-center gap-1.5 text-[12.5px] font-black" style={opcao(whats)}><Phone size={14} /> WhatsApp</button>
                    <button type="button" aria-pressed={chat} onClick={() => setChat((v) => !v)} className="h-11 rounded-xl flex items-center justify-center gap-1.5 text-[12.5px] font-black" style={opcao(chat)}><MessagesSquare size={14} /> Conversa do iUser</button>
                </div>
            </section>

            <button type="button" disabled={!pronto} onClick={publicar} className="h-12 rounded-full text-[14px] font-black text-white disabled:opacity-40" style={{ background: `linear-gradient(135deg, ${LARANJA}, #dc2626)` }}>
                {salvando ? 'Publicando…' : 'Publicar serviço'}
            </button>
            <p className="text-[11px] font-semibold text-center" style={{ color: cor.sub }}>Sem valor, o serviço aparece como &quot;a combinar&quot;.</p>
        </div>
    )
}
