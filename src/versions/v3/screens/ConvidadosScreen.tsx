'use client'
// versions/v3/screens/ConvidadosScreen.tsx — COMISSÕES (/comissoes; antes Convidados iUser em /convidados).
// Ordem: 1) SALDO (card de destaque, com o saque); 2) COMO VOCÊ GANHA: todas as missões numa lista só, do que mais
// paga para o que menos paga, com "Venda um plano" no topo (botão Convidar); 3) a rede (graduação, saldo e extrato).
// As regras moram no banco (ver CLAUDE.md): aqui só se mostra. Visitante vê como funciona e o convite para entrar.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Users } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import Header from '@/components/Header'
import Commission from '@/components/ProfileDashboard/Commission'
import MyCreditCard from '@/components/credit/MyCreditCard'
import CreditProgramBoard from '@/components/credit/CreditProgramBoard'
import { ForceExpandedContext } from '@/hooks/usePersistedExpanded'
import { handleShareLink } from '@/lib/share'
import { supabase } from '@/lib/supabase/client'

const PURPLE = '#7c3aed'

export default function ConvidadosScreen() {
    const router = useRouter()
    const { colors } = useTheme()
    const { userId, profileSlug, loading } = useProfile()

    // Loja ativa da pessoa (se ela tiver uma): o botão de compartilhar vira o catálogo da loja
    const [storeSlug, setStoreSlug] = useState<string | null>(null)
    useEffect(() => {
        if (!userId) return
        let alive = true
        void supabase.from('my_stores').select('storeSlug, is_active').eq('is_active', true).order('created_at', { ascending: true }).limit(1).maybeSingle().then(({ data }) => {
            if (alive && data?.storeSlug) setStoreSlug(String(data.storeSlug))
        })
        return () => { alive = false }
    }, [userId])

    const link = typeof window !== 'undefined' && profileSlug ? `${window.location.origin}/convite?ref=${profileSlug}` : ''
    const goBack = () => { if (typeof window !== 'undefined' && window.history.length > 1) router.back(); else router.push('/') }

    // "Convidar" abre o mesmo diálogo do Compartilhar; sem login, leva para entrar.
    const convidar = () => {
        if (userId && link) void handleShareLink({ url: link, title: 'Convidar para o iUser', text: 'Entra no iUser pelo meu link: compre, venda, peça motorista e ofereça serviços na sua cidade.' })
        else router.push('/login?redirect=/comissoes')
    }

    return (
        <div className="pb-12 flex flex-col gap-5">
            <Header title="Comissões" showBack onBack={goBack} />

            {/* 1. SALDO: o destaque do topo */}
            {userId && <MyCreditCard variant="hero" />}

            {/* 3. COMO VOCÊ GANHA: o valor de cada ação, vindo do banco */}
            <CreditProgramBoard colors={colors} catalogHref={storeSlug ? `/${storeSlug}/catalogo` : undefined} onConvidar={convidar} />

            {/* 4. A REDE: graduação, saldo e extrato (os blocos de sempre, abertos) */}
            {userId && (
                <ForceExpandedContext.Provider value>
                    <section>
                        <h3 className="text-[13px] font-black uppercase tracking-wide mb-1 flex items-center gap-1.5" style={{ color: colors.textSecondary }}><Users size={14} /> A sua rede</h3>
                        <Commission userId={userId} profileSlug={profileSlug || undefined} view="graduacao" />
                        <div id="detalhes-da-rede">
                            <Commission userId={userId} profileSlug={profileSlug || undefined} view="rede" />
                        </div>
                    </section>
                </ForceExpandedContext.Provider>
            )}
        </div>
    )
}
