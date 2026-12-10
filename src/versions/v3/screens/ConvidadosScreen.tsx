'use client'
// versions/v3/screens/ConvidadosScreen.tsx — SALDO iUser (/saldo; antes Comissões e Convidados).
// Sem abas: o topo tem o título "Saldo iUser" e a página segue em ordem: o saldo (com o saque), as missões
// por nível e o extrato/pedidos de saque. As regras moram no banco; aqui só se mostra.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import Commission from '@/components/ProfileDashboard/Commission'
import MyCreditCard from '@/components/credit/MyCreditCard'
import MissoesMarcos from '@/components/credit/MissoesMarcos'
import { ForceExpandedContext } from '@/hooks/usePersistedExpanded'
import { supabase } from '@/lib/supabase/client'

export default function ConvidadosScreen() {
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
            <MissoesMarcos colors={colors} />

            {userId && !loading && (
                <ForceExpandedContext.Provider value>
                    <section id="detalhes-da-rede">
                        <Commission userId={userId} view="rede" redeOnly redeSections={['saques', 'extrato']} />
                    </section>
                </ForceExpandedContext.Provider>
            )}
        </div>
    )
}
