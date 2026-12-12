'use client'
// versions/v3/screens/ConvidadosScreen.tsx — SALDO iUser (/saldo; antes Comissões e Convidados).
// Abas embaixo do saldo: Missões (missões por nível), Extrato (lançamentos e pedidos de saque) e Rede (as
// pessoas que a conta trouxe, o plano de cada uma e o quanto já ganhou). As regras moram no banco; aqui só se mostra.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import Commission from '@/components/ProfileDashboard/Commission'
import MyCreditCard from '@/components/credit/MyCreditCard'
import MissoesMarcos from '@/components/credit/MissoesMarcos'
import RedeIndicados from '@/components/credit/RedeIndicados'
import { ForceExpandedContext } from '@/hooks/usePersistedExpanded'
import { supabase } from '@/lib/supabase/client'

type AbaSaldo = 'missoes' | 'extrato' | 'rede'
const ABAS: { id: AbaSaldo; label: string }[] = [
    { id: 'missoes', label: 'Missões' },
    { id: 'extrato', label: 'Extrato' },
    { id: 'rede', label: 'Convidados' },
]

export default function ConvidadosScreen() {
    const [aba, setAba] = useState<AbaSaldo>('missoes')
    const router = useRouter()
    const { colors } = useTheme()
    const { userId, loading } = useProfile()

    // Loja ativa da pessoa (se ela tiver uma): mantida para não perder o que a tela já lia
    const [, setStoreSlug] = useState<string | null>(null)
    useEffect(() => {
        if (!userId) return
        let alive = true
        void supabase.from('my_stores').select('storeSlug, is_active').eq('is_active', true).order('created_at', { ascending: true }).limit(1).maybeSingle().then(({ data }) => {
            if (alive && data?.storeSlug) setStoreSlug(String(data.storeSlug))
        })
        return () => { alive = false }
    }, [userId])

    const goBack = () => { if (typeof window !== 'undefined' && window.history.length > 1) router.back(); else router.push('/') }

    return (
        <div className="pb-12 flex flex-col gap-5">
            {/* Topo: voltar + o título da página (no lugar das abas) */}
            <div className="flex items-center gap-2 -mt-1">
                <button onClick={goBack} aria-label="Voltar" className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-95" style={{ background: `${colors.border}50` }}>
                    <ArrowLeft size={18} color={colors.textPrimary} />
                </button>
                <h1 className="text-[18px] font-black" style={{ color: colors.textPrimary }}>Saldo iUser</h1>
            </div>

            {userId && <MyCreditCard variant="hero" />}

            <div className="flex gap-2 overflow-x-auto">
                {ABAS.map((a) => {
                    const ativa = aba === a.id
                    return (
                        <button key={a.id} type="button" onClick={() => setAba(a.id)} className="h-9 px-4 rounded-full text-[13px] font-black flex-shrink-0 transition active:scale-95"
                            style={{ background: ativa ? '#f97316' : colors.surface, color: ativa ? '#fff' : colors.textPrimary, border: `1px solid ${ativa ? '#f97316' : colors.border}` }}>
                            {a.label}
                        </button>
                    )
                })}
            </div>

            {aba === 'missoes' && <MissoesMarcos colors={colors} onVerConvidados={() => setAba('rede')} />}

            {aba === 'extrato' && userId && !loading && (
                <ForceExpandedContext.Provider value>
                    <section id="detalhes-da-rede">
                        <Commission userId={userId} view="rede" redeOnly redeSections={['saques', 'extrato']} />
                    </section>
                </ForceExpandedContext.Provider>
            )}

            {aba === 'rede' && userId && !loading && <RedeIndicados />}
        </div>
    )
}
