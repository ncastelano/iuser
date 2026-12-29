'use client'
// Serviços do perfil na v4 (painel do perfil → Serviços, /homepage/painel-perfil/servicos): a lista dos serviços que a pessoa oferece
// (products com listing_type='service_offer', sem loja), com as visitas e os compartilhamentos, abrir o serviço e apagar (com confirmação
// de um toque; só some se a linha realmente saiu). Criar continua na tela de serviços da v3 (/meus-servicos), que tem os campos de endereço e contato.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Plus, Trash2, Wrench } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
interface Servico { id: string; name: string; slug: string | null; service_type: string | null; view_count: number | null; share_count: number | null }

export default function PerfilServicosV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, profileSlug, loading } = useProfile()
    const [lista, setLista] = useState<Servico[] | null>(null)
    const [confirmar, setConfirmar] = useState<string | null>(null)
    const [apagando, setApagando] = useState<string | null>(null)

    useEffect(() => {
        if (!userId) return
        let vivo = true
        supabase.from('products').select('id, name, slug, service_type, view_count, share_count')
            .eq('owner_id', userId).eq('listing_type', 'service_offer').order('created_at', { ascending: false })
            .then(({ data }) => { if (vivo) setLista((data || []) as Servico[]) })
        return () => { vivo = false }
    }, [userId])

    const apagar = async (id: string) => {
        setApagando(id)
        try {
            // sem permissão o banco não dá erro: só apaga 0 linhas; por isso só confiamos se a linha volta no select
            const { data, error } = await supabase.from('products').delete().eq('id', id).select('id')
            if (error) { toast.error('Erro ao remover: ' + error.message); return }
            if (!data || data.length === 0) { toast.error('Não foi possível remover este serviço.'); return }
            setLista((ls) => (ls || []).filter((s) => s.id !== id))
            toast.success('Serviço removido')
        } finally {
            setApagando(null)
            setConfirmar(null)
        }
    }

    if (loading || (userId && lista === null)) return <Esqueleto className="h-[160px] w-full rounded-3xl" />
    if (!userId) return <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Entre na sua conta para ver seus serviços.</p></div>

    return (
        <div className="flex flex-col gap-3 mt-2">
            <div className="flex items-center gap-3 pr-14">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage/painel-perfil'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                <p className="text-[16px] font-black flex-1">Meus serviços</p>
                <button type="button" onClick={() => router.push('/homepage/painel-perfil/servicos/novo')} className="h-9 px-3.5 rounded-full text-[12.5px] font-black text-white flex items-center gap-1 flex-shrink-0" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                    <Plus size={14} /> Novo
                </button>
            </div>

            {(lista || []).length === 0 && (
                <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <Wrench size={26} style={{ color: LARANJA }} className="mx-auto" />
                    <p className="text-[13.5px] font-black mt-2">Você ainda não oferece serviços</p>
                    <p className="text-[12px] font-semibold mt-1" style={{ color: cor.sub }}>Publique o que você faz para quem procura um profissional.</p>
                </div>
            )}

            {(lista || []).map((s) => (
                <article key={s.id} className="rounded-3xl p-3.5 flex items-center gap-3" style={{ background: cor.cinza }}>
                    <button type="button" onClick={() => router.push(`/${profileSlug}/${s.slug || s.id}`)} className="min-w-0 flex-1 text-left">
                        <span className="block text-[14px] font-black truncate">{s.name}</span>
                        <span className="block text-[12px] font-bold" style={{ color: cor.sub }}>
                            {s.service_type ? `${s.service_type} · ` : ''}{s.view_count ?? 0} visitas · {s.share_count ?? 0} compartilhamentos
                        </span>
                    </button>
                    {confirmar === s.id ? (
                        <span className="flex flex-col gap-1.5 flex-shrink-0">
                            <button type="button" onClick={() => apagar(s.id)} disabled={apagando === s.id} className="h-9 px-3 rounded-full text-[12px] font-black text-white" style={{ background: '#dc2626' }}>{apagando === s.id ? '…' : 'Apagar'}</button>
                            <button type="button" onClick={() => setConfirmar(null)} className="h-9 px-3 rounded-full text-[12px] font-black" style={{ background: cor.borda, color: cor.texto }}>Não</button>
                        </span>
                    ) : (
                        <button type="button" onClick={() => setConfirmar(s.id)} aria-label="Apagar serviço" className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                            <Trash2 size={15} style={{ color: '#dc2626' }} />
                        </button>
                    )}
                </article>
            ))}
        </div>
    )
}
