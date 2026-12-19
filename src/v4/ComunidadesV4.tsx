'use client'
// "Comunidades" da home v4: cópia da faixa da home v3 (as salas listadas, com as últimas conversas de cada uma),
// com o desenho da v4. A busca e a ordenação são as mesmas: as salas com conversa mais recente vêm primeiro.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, MessageCircle, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { getAvatarUrl } from '@/lib/avatar'
import { fetchCommunitiesActivity, type CommunityActivity } from '@/lib/communityActivity'
import { lookupProfiles } from '@/lib/profileLookup'
import { useCoresV4 } from './paletaV4'
import { TituloV4 } from './BlocoV4'

interface Talk { id: string; author: string; avatar: string | null; text: string; at: number }
interface Item {
    id: string; slug: string; name: string; city: string; members: number; image: string | null
    activity: CommunityActivity | null; talk: Talk[]; talkers: number
}
const COR = '#0d9488'

function ago(at: number) {
    const m = Math.max(1, Math.round((Date.now() - at) / 60000))
    if (m < 60) return `${m} min`
    const h = Math.round(m / 60)
    return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`
}

async function carregarComunidades(): Promise<Item[]> {
    const { data } = await supabase
        .from('communities')
        .select('id, slug, name, city, image_url, is_listed, requires_password')
        .eq('is_listed', true)
        .eq('requires_password', false)
        .limit(8)
    const list = data || []
    if (list.length === 0) return []
    const ids = list.map((c: any) => c.id)
    const [{ data: mem }, act] = await Promise.all([
        supabase.from('community_members').select('community_id').in('community_id', ids),
        fetchCommunitiesActivity(ids),
    ])
    const counts = new Map<string, number>()
    ;(mem || []).forEach((m: any) => counts.set(m.community_id, (counts.get(m.community_id) || 0) + 1))
    const { data: msgs } = await supabase.from('community_messages').select('id, community_id, profile_id, content, created_at').in('community_id', ids).order('created_at', { ascending: false }).limit(160)
    const byRoom = new Map<string, any[]>()
    ;(msgs || []).forEach((m: any) => { const l = byRoom.get(m.community_id) || []; if (l.length < 3) { l.push(m); byRoom.set(m.community_id, l) } })
    const authorIds = [...new Set([...byRoom.values()].flat().map((m: any) => m.profile_id))]
    const { data: authors } = authorIds.length ? await lookupProfiles(authorIds) : { data: [] as any[] }
    const authorById = new Map((authors || []).map((a: any) => [a.id, a]))
    const nameOf = (a: any) => (a?.profileSlug ? `@${a.profileSlug}` : (a?.name || 'Alguém'))
    // links viram palavra: o endereço inteiro não cabe no cartão
    const say = (t: string) => (t || '').replace(/(https?:\/\/[^\s<>"']+)/gi, (u) => (/\.(png|jpe?g|gif|webp|avif)(\?|$)/i.test(u) ? '📷 imagem' : '🔗 link do iUser')).trim()
    return list.map((c: any) => {
        const recent = (byRoom.get(c.id) || []).slice().reverse()
        const talk: Talk[] = recent.map((m: any) => {
            const a = authorById.get(m.profile_id)
            return { id: m.id, author: nameOf(a), avatar: getAvatarUrl(supabase, a?.avatar_url) || null, text: say(m.content), at: new Date(m.created_at).getTime() }
        })
        return {
            id: c.id, slug: c.slug, name: c.name, city: c.city, members: counts.get(c.id) || 0,
            image: c.image_url || null, activity: act[c.id] || null, talk, talkers: new Set(recent.map((m: any) => m.profile_id)).size,
        }
    }).sort((a: Item, b: Item) => (b.activity?.activityAt || 0) - (a.activity?.activityAt || 0))
}

export default function ComunidadesV4() {
    const router = useRouter()
    const { colors } = useCoresV4()
    const [items, setItems] = useState<Item[] | null>(null)

    useEffect(() => {
        let vivo = true
        carregarComunidades().then((r) => vivo && setItems(r)).catch(() => vivo && setItems([]))
        return () => { vivo = false }
    }, [])

    if (items !== null && items.length === 0) return null

    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="comunidade" sub="Veja o que estão falando na sua região" acao={{ label: 'Ver todas', onClick: () => router.push('/comunidade') }}>Comunidades</TituloV4>
            {items === null ? (
                <div className="flex gap-2.5 overflow-hidden">{[0, 1].map((i) => <div key={i} className="flex-shrink-0 rounded-2xl" style={{ width: 280, height: 190, background: colors.surface }} />)}</div>
            ) : (
                <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto snap-x pb-2 v4-rail">
                    {items.map((c) => {
                        const lastAt = c.talk.length ? c.talk[c.talk.length - 1].at : 0
                        const live = lastAt > 0 && Date.now() - lastAt < 15 * 60 * 1000
                        return (
                            <div key={c.id} role="button" tabIndex={0} onClick={() => router.push(`/comunidade/${c.slug}`)}
                                className="snap-start flex-shrink-0 rounded-2xl border p-3 flex flex-col gap-2 text-left cursor-pointer transition active:scale-[0.98]"
                                style={{ width: 280, background: colors.surface, borderColor: colors.border }}>
                                <span className="flex items-center gap-2.5 min-w-0">
                                    <span className="w-10 h-10 rounded-2xl overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: `${COR}22`, color: COR }}>
                                        {c.image ? <img src={c.image} alt="" className="w-full h-full object-cover" loading="lazy" /> : <MessageCircle size={20} />}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[15px] font-black leading-tight truncate" style={{ color: colors.textPrimary }}>{c.name}</span>
                                        <span className="flex items-center gap-1 text-[11px] mt-0.5 min-w-0" style={{ color: colors.textSecondary }}>
                                            <Users size={11} className="flex-shrink-0" /> <span className="truncate">{c.members} {c.members === 1 ? 'membro' : 'membros'}{c.talkers > 1 ? ` · ${c.talkers} falando` : ''}</span>
                                        </span>
                                    </span>
                                    {c.talk.length > 0 && (
                                        <span className="flex-shrink-0 flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full"
                                            style={live ? { background: '#16a34a1f', color: '#16a34a' } : { background: `${colors.border}66`, color: colors.textSecondary }}>
                                            {live && <span className="w-1.5 h-1.5 rounded-full bg-[#16a34a]" />}
                                            {live ? 'ao vivo' : `há ${ago(lastAt)}`}
                                        </span>
                                    )}
                                </span>
                                <span className="flex flex-col gap-1">
                                    {c.talk.length === 0 ? (
                                        <span className="rounded-2xl py-3 flex items-center justify-center text-center px-3 text-xs" style={{ background: `${colors.border}4d`, color: colors.textSecondary }}>
                                            Ninguém falou ainda. Comece a conversa!
                                        </span>
                                    ) : c.talk.map((m, i) => (
                                        <span key={m.id} className="flex items-start gap-2" style={{ opacity: 0.55 + (i + 1) * (0.45 / c.talk.length) }}>
                                            <span className="w-6 h-6 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center text-[10px] font-black text-white" style={{ background: COR }}>
                                                {m.avatar ? <img src={m.avatar} alt="" className="w-full h-full object-cover" loading="lazy" /> : m.author.replace('@', '').charAt(0).toUpperCase()}
                                            </span>
                                            <span className="min-w-0 flex-1 rounded-2xl rounded-tl-md px-2.5 py-1" style={{ background: `${colors.border}4d` }}>
                                                <span className="block text-[10px] font-black truncate" style={{ color: COR }}>{m.author}</span>
                                                <span className="block text-[12px] leading-snug truncate" style={{ color: colors.textPrimary }}>{m.text}</span>
                                            </span>
                                        </span>
                                    ))}
                                </span>
                            </div>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
