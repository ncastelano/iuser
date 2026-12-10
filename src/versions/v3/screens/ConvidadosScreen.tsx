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

type Aba = 'visao' | 'rede' | 'carteira'
const ABAS: { id: Aba; label: string }[] = [
    { id: 'visao', label: 'Visão geral' },
    { id: 'rede', label: 'Rede' },
    { id: 'carteira', label: 'Carteira e extrato' },
]
// Endereço: ?aba=visao|rede|carteira (e ?secao=rede, que o link antigo "Detalhes da rede" usa, abre a carteira)
function abaDaUrl(): Aba {
    if (typeof window === 'undefined') return 'visao'
    const p = new URLSearchParams(window.location.search)
    const a = p.get('aba')
    if (a === 'rede' || a === 'carteira' || a === 'visao') return a
    if (p.get('secao') === 'rede') return 'carteira'
    return 'visao'
}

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

    // Aba atual: começa pelo endereço (depois de montar, para não quebrar a hidratação) e acompanha a URL
    const [aba, setAba] = useState<Aba>('visao')
    useEffect(() => {
        // lido só depois de montar: ler o endereço no estado inicial faria o servidor e o navegador divergirem
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setAba(abaDaUrl())
        const ouvir = () => setAba(abaDaUrl())
        window.addEventListener('popstate', ouvir)
        return () => window.removeEventListener('popstate', ouvir)
    }, [])
    const trocarAba = (a: Aba) => {
        setAba(a)
        const url = new URL(window.location.href)
        url.searchParams.set('aba', a)
        url.searchParams.delete('secao')
        window.history.replaceState(null, '', url.pathname + url.search + url.hash)
    }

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

            {/* ABAS: cada parte da página fica numa aba. Todas as funções continuam as mesmas; só muda onde cada coisa aparece. */}
            <div role="tablist" aria-label="Seções de comissões" className="flex gap-1.5 p-1 rounded-2xl overflow-x-auto" style={{ background: `${colors.border}40` }}>
                {ABAS.map((a) => {
                    const ativa = aba === a.id
                    return (
                        <button key={a.id} role="tab" aria-selected={ativa} onClick={() => trocarAba(a.id)}
                            className="flex-1 min-w-[104px] h-10 rounded-xl text-[12px] font-black transition-colors"
                            style={ativa ? { background: colors.surface ?? '#fff', color: colors.textPrimary, boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : { color: colors.textSecondary }}>
                            {a.label}
                        </button>
                    )
                })}
            </div>

            {aba === 'visao' && (
                <>
                    {/* SALDO: o destaque do topo */}
                    {userId && <MyCreditCard variant="hero" />}
                    {/* COMO VOCÊ GANHA: o valor de cada ação, vindo do banco */}
                    <CreditProgramBoard colors={colors} catalogHref={storeSlug ? `/${storeSlug}/catalogo` : undefined} onConvidar={convidar} />
                </>
            )}

            {aba === 'rede' && userId && (
                <ForceExpandedContext.Provider value>
                    <section>
                        <h3 className="text-[13px] font-black uppercase tracking-wide mb-1 flex items-center gap-1.5" style={{ color: colors.textSecondary }}><Users size={14} /> A sua rede</h3>
                        <Commission userId={userId} profileSlug={profileSlug || undefined} view="graduacao" />
                    </section>
                </ForceExpandedContext.Provider>
            )}

            {aba === 'carteira' && userId && (
                <ForceExpandedContext.Provider value>
                    <section id="detalhes-da-rede">
                        <Commission userId={userId} profileSlug={profileSlug || undefined} view="rede" />
                    </section>
                </ForceExpandedContext.Provider>
            )}
        </div>
    )
}
