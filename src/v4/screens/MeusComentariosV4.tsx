'use client'
// "Meus comentários" da v4: os comentários que a pessoa fez nas publicações, com a opção de apagar cada um.
// Só mexe nos dela (o banco só deixa apagar o próprio comentário).
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Trash2, MessageSquare } from 'lucide-react'
import { toast } from '@/lib/toast'
import { formatDistanceToNow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '../Esqueleto'

interface MeuComentario { id: string; content: string; created_at: string; isReply: boolean; pubName: string; href: string | null }

const LIMITE = 100
// Guarda de onde a pessoa saiu: ao voltar, a lista leva até o comentário e o destaca um instante
export const CHAVE_VOLTA_COMENTARIO = 'iuser_comments_return'

export default function MeusComentariosV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7', acento: '#f97316' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c', acento: '#f97316' }
    const { userId } = useProfile()
    const [itens, setItens] = useState<MeuComentario[] | null>(null)
    const [confirmId, setConfirmId] = useState<string | null>(null)
    const [ocupado, setOcupado] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        if (!userId) return
        const { data: linhas } = await supabase
            .from('comments')
            .select('id, content, created_at, publication_id, parent_comment_id')
            .eq('profile_id', userId)
            .not('publication_id', 'is', null)
            .order('created_at', { ascending: false })
            .limit(LIMITE)
        const lista = (linhas || []) as { id: string; content: string; created_at: string; publication_id: string; parent_comment_id: string | null }[]
        if (lista.length === 0) { setItens([]); return }

        const pubIds = Array.from(new Set(lista.map((r) => r.publication_id)))
        const { data: pubs } = await supabase.from('products').select('id, name, slug, store_id, owner_id').in('id', pubIds)
        const publicacoes = (pubs || []) as { id: string; name: string | null; slug: string | null; store_id: string | null; owner_id: string | null }[]
        const lojaIds = Array.from(new Set(publicacoes.map((p) => p.store_id).filter(Boolean))) as string[]
        const donoIds = Array.from(new Set(publicacoes.filter((p) => !p.store_id).map((p) => p.owner_id).filter(Boolean))) as string[]
        const [lojasRes, perfisRes] = await Promise.all([
            lojaIds.length ? supabase.from('stores').select('id, storeSlug').in('id', lojaIds) : Promise.resolve({ data: [] as any[] }),
            donoIds.length ? supabase.from('profiles').select('id, profileSlug').in('id', donoIds) : Promise.resolve({ data: [] as any[] }),
        ])
        const slugLoja = new Map<string, string>(((lojasRes.data as any[]) || []).map((s) => [s.id, s.storeSlug]))
        const slugPerfil = new Map<string, string>(((perfisRes.data as any[]) || []).map((p) => [p.id, p.profileSlug]))
        const porId = new Map(publicacoes.map((p) => [p.id, p]))

        setItens(lista.map((r) => {
            const pub = porId.get(r.publication_id)
            const dono = pub ? (pub.store_id ? slugLoja.get(pub.store_id) : pub.owner_id ? slugPerfil.get(pub.owner_id) : null) : null
            return {
                id: r.id,
                content: r.content,
                created_at: r.created_at,
                isReply: !!r.parent_comment_id,
                pubName: pub?.name || 'Publicação',
                href: dono && pub?.slug ? `/${dono}/${pub.slug}` : null,
            }
        }))
    }, [userId])

    useEffect(() => { void carregar() }, [carregar])

    // Voltou da página do comentário: leva até ele na lista e o destaca
    useEffect(() => {
        if (!itens || itens.length === 0) return
        let id: string | null = null
        try { id = sessionStorage.getItem(CHAVE_VOLTA_COMENTARIO); sessionStorage.removeItem(CHAVE_VOLTA_COMENTARIO) } catch { /* sem storage */ }
        if (!id) return
        const t = setTimeout(() => {
            const el = document.getElementById(`meu-comentario-${id}`)
            if (!el) return
            el.scrollIntoView({ behavior: 'smooth', block: 'center' })
            el.style.transition = 'box-shadow .4s ease'
            el.style.boxShadow = '0 0 0 2px #f97316aa'
            setTimeout(() => { el.style.boxShadow = '' }, 2200)
        }, 400)
        return () => clearTimeout(t)
    }, [itens])

    const abrir = (c: MeuComentario) => {
        if (!c.href) return
        try { sessionStorage.setItem(CHAVE_VOLTA_COMENTARIO, c.id) } catch { /* sem storage */ }
        router.push(`${c.href}?comentario=${c.id}&de=meus-comentarios`)
    }

    const apagar = async (id: string) => {
        setOcupado(id)
        const { error } = await supabase.from('comments').delete().eq('id', id)
        setOcupado(null)
        setConfirmId(null)
        if (error) { toast.error('Não foi possível excluir: ' + error.message); return }
        setItens((prev) => (prev || []).filter((c) => c.id !== id))
        toast.success('Comentário excluído')
    }

    const total = itens?.length ?? 0

    return (
        <div className="flex flex-col gap-3">
            <p className="text-[12.5px]" style={{ color: cor.sub }}>
                {itens === null ? 'Carregando…' : `${total} ${total === 1 ? 'comentário' : 'comentários'} em publicações`}
            </p>

            {itens === null ? (
                <div className="flex flex-col gap-2"><Esqueleto className="h-20 w-full rounded-2xl" /><Esqueleto className="h-20 w-full rounded-2xl" /></div>
            ) : itens.length === 0 ? (
                <div className="py-10 flex flex-col items-center gap-2 text-center rounded-3xl" style={{ background: cor.cinza }}>
                    <MessageSquare size={26} style={{ color: cor.sub }} />
                    <p className="text-sm font-black" style={{ color: cor.texto }}>Você ainda não comentou em publicações</p>
                </div>
            ) : (
                <ul className="flex flex-col gap-2">
                    {itens.map((c) => (
                        <li key={c.id} id={`meu-comentario-${c.id}`} className="rounded-2xl p-3 flex items-start gap-3" style={{ background: cor.cinza }}>
                            <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-bold leading-snug break-words" style={{ color: cor.sub }}>
                                    {c.isReply ? 'Resposta em ' : 'Em '}
                                    {c.href ? <button type="button" onClick={() => abrir(c)} className="underline text-left" style={{ color: cor.acento }}>{c.pubName}</button> : c.pubName}
                                    {' · '}{formatDistanceToNow(new Date(c.created_at), { addSuffix: true, locale: ptBR })}
                                </p>
                                <p className={`text-sm mt-1 break-words ${c.href ? 'cursor-pointer' : ''}`} style={{ color: cor.texto }} onClick={() => abrir(c)}>{c.content}</p>
                            </div>
                            {confirmId === c.id ? (
                                <div className="flex flex-col gap-1.5 flex-shrink-0">
                                    <button onClick={() => apagar(c.id)} disabled={ocupado === c.id} className="px-3 py-1.5 rounded-full text-xs font-black text-white disabled:opacity-60" style={{ background: '#ef4444' }}>
                                        {ocupado === c.id ? '...' : 'Excluir'}
                                    </button>
                                    <button onClick={() => setConfirmId(null)} className="px-3 py-1 rounded-full text-xs font-bold" style={{ color: cor.sub, border: `1px solid ${cor.borda}` }}>Cancelar</button>
                                </div>
                            ) : (
                                <button onClick={() => setConfirmId(c.id)} aria-label="Excluir comentário" title="Excluir comentário" className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ color: '#ef4444', background: '#ef444414' }}>
                                    <Trash2 size={16} />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
