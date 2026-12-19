'use client'
// Apoios e clubes (v4, /homepage/apoios): os clubes de loja de que você faz parte e os apoios (gorjetas) que você enviou.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import FrameV4 from './FrameV4'
import { CabecalhoV4, CartaoV4, TituloSecaoV4 } from './V4Comum'
import { useCoresV4 } from '../paletaV4'

type Clube = { store_id: string; status: string; current_period_end: string | null; stores: { name: string; storeSlug: string } | null }
type Apoio = { id: string; store_name: string; store_slug: string; amount_cents: number; message: string | null; status: string; created_at: string }

const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`
const STATUS_APOIO: Record<string, string> = { awaiting: 'Aguardando Pix', reported: 'Pix avisado', confirmed: 'Confirmado pela loja', refused: 'Não confirmado' }

export default function ApoiosV4() {
    const router = useRouter()
    const { userId, loading } = useProfile()
    const { colors } = useCoresV4()
    const [clubes, setClubes] = useState<Clube[] | null>(null)
    const [apoios, setApoios] = useState<Apoio[] | null>(null)

    useEffect(() => {
        if (!userId) return
        supabase.from('store_vip_members').select('store_id, status, current_period_end, stores(name, storeSlug)').eq('profile_id', userId).order('joined_at', { ascending: false })
            .then(({ data }) => setClubes((data as unknown as Clube[]) ?? []))
        supabase.rpc('get_my_store_tips', { p_limit: 50 }).then(({ data }) => setApoios((data as Apoio[]) ?? []))
    }, [userId])

    const ativo = (c: Clube) => c.status === 'active' && (!c.current_period_end || new Date(c.current_period_end) > new Date())

    return (
        <FrameV4>
            <CabecalhoV4 titulo="Apoios e clubes" sub="Os clubes das lojas de que você faz parte e os apoios que você enviou." />
            {loading ? null : !userId ? (
                <CartaoV4><p className="text-[13px] font-bold" style={{ color: colors.textPrimary }}>Entre na sua conta para ver seus clubes e apoios.</p></CartaoV4>
            ) : (
                <>
                    <TituloSecaoV4>Clubes</TituloSecaoV4>
                    {clubes === null ? <CartaoV4><p className="text-[13px]" style={{ color: colors.textSecondary }}>Carregando…</p></CartaoV4>
                        : clubes.length === 0 ? <CartaoV4><p className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>Você ainda não faz parte de nenhum clube de loja.</p></CartaoV4>
                        : clubes.map((c) => (
                            <button key={c.store_id} onClick={() => c.stores && router.push(`/${c.stores.storeSlug}`)} className="w-full text-left" >
                                <CartaoV4>
                                    <p className="text-[14px] font-black" style={{ color: colors.textPrimary }}>{c.stores?.name ?? 'Loja'}</p>
                                    <p className="text-[12.5px] font-bold mt-1" style={{ color: ativo(c) ? '#16a34a' : colors.textSecondary }}>
                                        {ativo(c) ? `Clube ativo${c.current_period_end ? ` até ${new Date(c.current_period_end).toLocaleDateString('pt-BR')}` : ''}` : 'Clube inativo'}
                                    </p>
                                </CartaoV4>
                            </button>
                        ))}

                    <TituloSecaoV4>Apoios enviados</TituloSecaoV4>
                    {apoios === null ? <CartaoV4><p className="text-[13px]" style={{ color: colors.textSecondary }}>Carregando…</p></CartaoV4>
                        : apoios.length === 0 ? <CartaoV4><p className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>Você ainda não apoiou nenhuma loja.</p></CartaoV4>
                        : apoios.map((a) => (
                            <CartaoV4 key={a.id}>
                                <div className="flex items-center justify-between gap-3">
                                    <p className="text-[14px] font-black truncate" style={{ color: colors.textPrimary }}>{a.store_name}</p>
                                    <p className="text-[14px] font-black flex-shrink-0" style={{ color: '#f97316' }}>{reais(a.amount_cents)}</p>
                                </div>
                                <p className="text-[12px] font-bold mt-1" style={{ color: colors.textSecondary }}>{STATUS_APOIO[a.status] ?? a.status} · {new Date(a.created_at).toLocaleDateString('pt-BR')}</p>
                                {a.message && <p className="text-[12.5px] mt-2" style={{ color: colors.textPrimary }}>“{a.message}”</p>}
                            </CartaoV4>
                        ))}
                </>
            )}
        </FrameV4>
    )
}
