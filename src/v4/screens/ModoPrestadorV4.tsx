'use client'
// Modo prestador na v4 (/homepage/modoprestador): os serviços que a própria pessoa publicou (products.listing_type = 'service_offer'),
// em linhas de cartão cinza (o desenho do painel v4), com o estado, o valor e as visualizações. Mesma consulta da v3.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, Eye, Plus } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '@/v4/Esqueleto'
import { getServiceIcon, getServiceLabel } from '@/lib/serviceTypes'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const ROXO = '#7c3aed'

interface MeuServico { id: string; name: string; slug: string | null; image: string | null; price: number | null; active: boolean; views: number; createdAt: string; serviceType: string | null }
const dinheiro = (v: number | null) => (v != null && v > 0 ? `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : null)

export default function ModoPrestadorV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, profileSlug, loading: perfilCarregando } = useProfile()
    const [servicos, setServicos] = useState<MeuServico[] | null>(null)

    useEffect(() => {
        if (perfilCarregando) return
        if (!userId) { setServicos([]); return }
        let vivo = true
        supabase.from('products')
            .select('id, name, slug, image_url, price, is_active, view_count, created_at, service_type')
            .eq('owner_id', userId).eq('listing_type', 'service_offer').order('created_at', { ascending: false })
            .then(({ data }) => {
                if (!vivo) return
                setServicos((data || []).map((r: any) => ({
                    id: r.id, name: r.name, slug: r.slug,
                    image: r.image_url ? (r.image_url.startsWith('http') ? r.image_url : supabase.storage.from('product-images').getPublicUrl(r.image_url).data.publicUrl) : null,
                    price: r.price != null ? Number(r.price) : null,
                    active: r.is_active !== false,
                    views: r.view_count || 0,
                    createdAt: r.created_at,
                    serviceType: r.service_type || null,
                })))
            })
        return () => { vivo = false }
    }, [userId, perfilCarregando])

    const cartao = { background: cor.cinza }

    return (
        <FrameV4>
            <div className="flex items-center gap-3 mt-2 mb-3 pr-14">
                <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-black leading-tight">Meus serviços</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Os serviços que você publicou</p>
                </div>
                {userId && (
                    <button type="button" onClick={() => router.push('/meus-servicos')} className="h-10 px-4 rounded-full text-[13px] font-black text-white flex items-center gap-1.5 flex-shrink-0" style={{ background: GRADIENT }}>
                        <Plus size={16} /> Publicar
                    </button>
                )}
            </div>

            {perfilCarregando || servicos === null ? (
                <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-[72px] w-full rounded-2xl" />)}</div>
            ) : !userId ? (
                <div className="rounded-3xl p-6 text-center" style={cartao}>
                    <p className="text-[14px] font-black mb-3">Entre na sua conta para ver os serviços que você publicou.</p>
                    <button type="button" onClick={() => router.push('/login')} className="px-5 py-2.5 rounded-full text-[13px] font-black text-white" style={{ background: GRADIENT }}>Entrar</button>
                </div>
            ) : servicos.length === 0 ? (
                <div className="rounded-3xl p-6 text-center" style={cartao}>
                    <p className="text-[14px] font-black">Você ainda não publicou nenhum serviço.</p>
                    <p className="text-[12px] mt-1 mb-3" style={{ color: cor.sub }}>Divulgue o que você faz e seja encontrado por quem está perto.</p>
                    <button type="button" onClick={() => router.push('/meus-servicos')} className="px-5 py-2.5 rounded-full text-[13px] font-black text-white" style={{ background: GRADIENT }}>Publicar serviço</button>
                </div>
            ) : (
                <div className="flex flex-col gap-2">
                    {servicos.map((s) => {
                        const Icone = getServiceIcon(s.serviceType || 'outro')
                        const preco = dinheiro(s.price)
                        return (
                            <button key={s.id} type="button" onClick={() => router.push(`/${profileSlug}/${s.slug || s.id}`)}
                                className="flex items-center gap-3 rounded-2xl p-3 text-left w-full transition active:scale-[0.99]" style={cartao}>
                                <span className="relative w-14 h-14 rounded-2xl overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: `${ROXO}26`, color: ROXO }}>
                                    {s.image ? <img src={s.image} alt="" className="w-full h-full object-cover" loading="lazy" /> : <Icone size={22} />}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[14px] font-black leading-tight truncate">{s.name}</span>
                                    <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>
                                        {s.serviceType ? getServiceLabel(s.serviceType) : 'Serviço'} · publicado {formatDistanceToNow(new Date(s.createdAt), { addSuffix: true, locale: ptBR })}
                                    </span>
                                    <span className="flex items-center gap-3 mt-1 text-[11.5px] font-semibold" style={{ color: cor.sub }}>
                                        <span className="flex items-center gap-1"><Eye size={12} /> {s.views}</span>
                                        {preco && <span className="font-black" style={{ color: ROXO }}>{preco}</span>}
                                    </span>
                                </span>
                                <span className="text-[10.5px] font-black uppercase tracking-wide px-2 py-0.5 rounded-full text-white flex-shrink-0" style={{ background: s.active ? '#16a34a' : '#6b7280' }}>
                                    {s.active ? 'Ativo' : 'Pausado'}
                                </span>
                                <ChevronRight size={16} style={{ color: cor.sub }} />
                            </button>
                        )
                    })}
                </div>
            )}
        </FrameV4>
    )
}
