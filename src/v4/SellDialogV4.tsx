'use client'
// "O que você quer vender?" da v4: cópia do SellDialog da home v3, com as cores da v4 (mesma lógica de loja, produto e serviço).
import { useEffect, useState, type ReactNode } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Briefcase, ChevronRight, MessageCircle, Package, Plus, Recycle, Store as StoreIcon, User, Users, Wrench, X, ShoppingBag, type LucideIcon } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useCoresV4 } from './paletaV4'

type SellView = 'root' | 'service' | 'desapego' | 'pickStore'
const TYPE: Record<'loja' | 'produto' | 'servico' | 'pedido' | 'pessoa' | 'comunidade', { label: string; color: string; icon: LucideIcon }> = {
    loja: { label: 'Loja', color: '#2563eb', icon: StoreIcon },
    produto: { label: 'Produto', color: '#059669', icon: ShoppingBag },
    servico: { label: 'Serviço', color: '#7c3aed', icon: Wrench },
    pedido: { label: 'Pedido', color: '#ea580c', icon: Briefcase },
    pessoa: { label: 'Pessoa', color: '#db2777', icon: Users },
    comunidade: { label: 'Comunidade', color: '#0d9488', icon: MessageCircle },
}
type TypeKey = keyof typeof TYPE

export default function SellDialogV4({ open, onClose, userId, mode = 'all' }: { open: boolean; onClose: () => void; userId: string | null; mode?: 'all' | 'product' }) {
    const router = useRouter()
    const go = (p: string) => router.push(p)
    const { colors } = useCoresV4()
    const [myStores, setMyStores] = useState<{ id: string; name: string; storeSlug: string }[] | null>(null)
    const [view, setView] = useState<SellView>('root')
    // O que a escolha de loja vai criar: um produto ou um serviço
    const [pickFor, setPickFor] = useState<'product' | 'service' | 'desapego'>('product')

    useEffect(() => {
        if (!open) { setView('root'); setPickFor('product'); return }
        if (!userId) { setMyStores([]); return }
        let cancelled = false
        supabase.from('stores').select('id, name, "storeSlug"').eq('owner_id', userId).then(({ data }) => {
            if (!cancelled) setMyStores((data as any[]) || [])
        })
        return () => { cancelled = true }
    }, [open, userId])

    // Vindo do "Vender produto": quem já tem loja cai direto na escolha (uma loja sua ou criar outra)
    useEffect(() => {
        if (open && mode === 'product' && myStores && myStores.length > 0) { setPickFor('product'); setView('pickStore') }
    }, [open, mode, myStores])

    if (!open) return null
    const option = (key: string, icon: ReactNode, color: string, title: string, desc: string, onClick: () => void) => (
        <button key={key} onClick={onClick} className="w-full flex items-center gap-3 p-3.5 rounded-2xl text-left border transition hover:-translate-y-0.5 active:scale-[0.98]" style={{ background: colors.surface, borderColor: colors.border }}>
            <span className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${color}1f`, color }}>{icon}</span>
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-black" style={{ color: colors.textPrimary }}>{title}</span>
                <span className="block text-xs leading-snug" style={{ color: colors.textSecondary }}>{desc}</span>
            </span>
            <ChevronRight size={16} style={{ color: colors.textSecondary }} />
        </button>
    )

    const createPath = (slug: string, kind: 'product' | 'service' | 'desapego') => `/${slug}/criar-produto${kind === 'service' ? '?type=service' : kind === 'desapego' ? '?desapego=1' : ''}`
    const createStore = () => go(userId ? '/criar-loja' : '/criar-loja-com-cadastro')

    // Quem já tem loja escolhe: publicar numa loja sua ou criar outra (sem loja, vai direto criar)
    const product = () => {
        if (!userId) return go('/criar-loja-com-cadastro')
        if (!myStores || myStores.length === 0) return go('/criar-loja')
        setPickFor('product')
        setView('pickStore')
    }

    const serviceByStore = () => {
        if (!myStores || myStores.length === 0) return createStore()
        setPickFor('service')
        setView('pickStore')
    }

    const hasStores = !!myStores && myStores.length > 0
    const title = view === 'pickStore' ? 'Em qual loja?' : view === 'service' ? 'Onde publicar o serviço?' : view === 'desapego' ? 'Onde está o item usado?' : 'O que você quer vender?'
    const subtitle = view === 'pickStore'
        ? (pickFor === 'service' ? 'Use uma loja que você já tem ou crie outra para o serviço.' : pickFor === 'desapego' ? 'Use uma loja que você já tem ou crie outra para o item usado.' : 'Use uma loja que você já tem ou crie outra para o produto.')
        : view === 'service' || view === 'desapego' ? 'Pelo seu perfil ou por uma loja.' : 'Escolha o que quer mostrar no iUser.'
    const back = view === 'root' ? null : () => setView(view === 'pickStore' && pickFor === 'service' ? 'service' : view === 'pickStore' && pickFor === 'desapego' ? 'desapego' : 'root')

    return (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-3" style={{ background: 'rgba(0,0,0,0.55)' }} onClick={onClose}>
            <div className="w-full max-w-md rounded-3xl p-5" style={{ background: colors.background }} onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                        <h3 className="text-lg font-black" style={{ color: colors.textPrimary }}>{title}</h3>
                        <p className="text-xs" style={{ color: colors.textSecondary }}>{subtitle}</p>
                    </div>
                    <button onClick={onClose} aria-label="Fechar" className="p-1" style={{ color: colors.textSecondary }}><X size={20} /></button>
                </div>
                <div className="flex flex-col gap-2.5">
                    {view === 'pickStore' && (
                        <>
                            {(myStores || []).map((st) => option(st.id, <StoreIcon size={20} />, TYPE.loja.color, st.name, `Publicar ${pickFor === 'service' ? 'o serviço' : pickFor === 'desapego' ? 'o item usado' : 'o produto'} nesta loja · /${st.storeSlug}`, () => go(createPath(st.storeSlug, pickFor))))}
                            {option('nova-loja', <Plus size={20} />, TYPE.produto.color, 'Criar outra loja', `Uma loja nova para ${pickFor === 'service' ? 'este serviço' : 'este produto'}`, createStore)}
                        </>
                    )}
                    {view === 'desapego' && (
                        <>
                            {option('desapego-perfil', <User size={20} />, TYPE.pessoa.color, 'Pelo meu perfil', 'Venda algo usado sem loja: quem quiser conversa com você', () => go(userId ? '/criar-desapego' : '/login?redirect=%2Fcriar-desapego'))}
                            {option('desapego-loja', <StoreIcon size={20} />, TYPE.loja.color, hasStores ? 'Por uma loja' : 'Criar uma loja', hasStores ? 'Um item usado da sua loja' : 'Crie uma loja para vender o item', () => { if (!hasStores) return createStore(); setPickFor('desapego'); setView('pickStore') })}
                        </>
                    )}
                    {view === 'service' && (
                        <>
                            {option('perfil', <User size={20} />, TYPE.servico.color, 'Pelo meu perfil', 'Aparece no seu perfil, sem precisar de loja', () => go(userId ? '/meus-servicos' : '/login'))}
                            {option('loja', <StoreIcon size={20} />, TYPE.loja.color, hasStores ? 'Por uma loja' : 'Criar uma loja', hasStores ? 'Em uma loja sua ou em uma loja nova' : 'Crie uma loja para publicar o serviço', serviceByStore)}
                        </>
                    )}
                    {view === 'root' && (
                        <>
                            {option('produto', <Package size={20} />, TYPE.produto.color, 'Produto', hasStores ? 'Em uma loja sua ou em uma loja nova' : myStores === null ? 'Publique na sua loja' : 'Precisa de uma loja — a gente leva você pra criar', product)}
                            {option('servico', <Wrench size={20} />, TYPE.servico.color, 'Serviço', 'Divulgue o que você faz e seja encontrado', () => setView('service'))}
                            {option('desapego', <Recycle size={20} />, TYPE.pedido.color, 'Desapego', 'Venda algo usado: do seu perfil ou de uma loja', () => setView('desapego'))}
                        </>
                    )}
                </div>
                {back && (
                    <button onClick={back} className="mt-3 w-full py-2 text-xs font-black rounded-full" style={{ color: colors.textSecondary }}>Voltar</button>
                )}
            </div>
        </div>
    )
}

// Cada tipo de coisa tem uma cor e um rótulo só seus — é o que deixa a página "legível" de relance.
