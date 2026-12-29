'use client'
// Bloco COMENTÁRIOS DO PERFIL na v4: o mesmo que a v3 mostra (comentários de quem visita, com a resposta de cada um),
// com o desenho da v4. A consulta e o insert são os mesmos da página v3 (comments com comment_type 'profile').
import { useCallback, useEffect, useState } from 'react'
import { MessageCircle, Send } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useCoresV4 } from '@/v4/paletaV4'
import { LARANJA, ChaveMostrar } from '../BlocoPerfilV4'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
interface Autor { id: string; name: string | null; avatar_url: string | null; profileSlug: string | null }
interface Comentario { id: string; content: string; created_at: string; profile_id: string; profiles: Autor | null; replies?: Comentario[] }

const tempo = (iso: string) => {
    const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
    if (min < 60) return `há ${min} min`
    if (min < 1440) return `há ${Math.round(min / 60)} h`
    return `há ${Math.round(min / 1440)} d`
}

export function BlocoComentariosV4({ ownerId, userId, dono }: { ownerId: string; userId: string | null; dono: boolean }) {
    const { colors } = useCoresV4()
    const [lista, setLista] = useState<Comentario[]>([])
    const [carregando, setCarregando] = useState(true)
    const [texto, setTexto] = useState('')
    const [enviando, setEnviando] = useState(false)

    const carregar = useCallback(async () => {
        const { data, error } = await supabase
            .from('comments')
            .select('*, profiles:profile_id (id, name, avatar_url, profileSlug), replies:comments!parent_comment_id (*, profiles:profile_id (id, name, avatar_url, profileSlug))')
            .eq('profile_target_id', ownerId)
            .is('parent_comment_id', null)
            .order('created_at', { ascending: false })
        if (!error) setLista((data as any[]) || [])
        setCarregando(false)
    }, [ownerId])

    useEffect(() => { setCarregando(true); carregar() }, [carregar])

    async function enviar() {
        const t = texto.trim()
        if (!userId || !t || enviando) return
        setEnviando(true)
        const { error } = await supabase.from('comments').insert({ content: t, profile_id: userId, comment_type: 'profile', profile_target_id: ownerId })
        setEnviando(false)
        if (error) { toast.error('Não deu para enviar o comentário'); return }
        setTexto('')
        carregar()
    }

    return (
        <section className="mt-7" id="bloco-comentarios">
            <div className="h-px mb-3" style={{ background: colors.border }} />
            <div className="flex items-center justify-center gap-2 mb-3">
                <MessageCircle size={15} style={{ color: LARANJA }} />
                <span className="text-[15px] font-black" style={{ color: colors.textPrimary }}>O que falam de mim!</span>
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: `${LARANJA}22`, color: LARANJA }}>{lista.length}</span>
            </div>

            {dono && <div className="flex justify-center -mt-2 mb-3"><ChaveMostrar /></div>}

            {userId ? (
                <div className="flex items-center gap-2 rounded-2xl p-2 mb-4" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                    <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva um comentário…" maxLength={500}
                        className="flex-1 min-w-0 h-9 px-3 bg-transparent text-[13.5px] outline-none" style={{ color: colors.textPrimary }} />
                    <button onClick={enviar} disabled={!texto.trim() || enviando} aria-label="Enviar comentário"
                        className="h-9 w-9 rounded-full flex items-center justify-center text-white disabled:opacity-40" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                        <Send size={15} />
                    </button>
                </div>
            ) : (
                <p className="text-center text-[12.5px] mb-4" style={{ color: colors.textSecondary }}>Entre na sua conta para comentar.</p>
            )}

            {carregando ? null : lista.length === 0 ? (
                <p className="text-center text-[13px]" style={{ color: colors.textSecondary }}>Ainda sem comentários.</p>
            ) : (
                <div className="flex flex-col gap-3">
                    {lista.map((c) => (
                        <div key={c.id} className="rounded-2xl p-3" style={{ background: colors.surface, border: `1px solid ${colors.border}` }}>
                            <div className="flex items-start gap-2.5">
                                <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center text-[12px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>
                                    {c.profiles?.avatar_url ? <img src={c.profiles.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (c.profiles?.name || '?').charAt(0).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-baseline gap-2 flex-wrap">
                                        <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>{c.profiles?.name || 'Alguém'}</span>
                                        <span className="text-[11px] font-semibold" style={{ color: colors.textSecondary }}>{tempo(c.created_at)}</span>
                                    </div>
                                    <p className="mt-1 text-[13.5px] leading-relaxed break-words" style={{ color: colors.textPrimary }}>{c.content}</p>
                                </div>
                            </div>
                            {(c.replies?.length ?? 0) > 0 && (
                                <div className="mt-2.5 ml-10 flex flex-col gap-2 border-l-2 pl-3" style={{ borderColor: colors.border }}>
                                    {c.replies!.map((r) => (
                                        <div key={r.id}>
                                            <span className="text-[12.5px] font-black" style={{ color: colors.textPrimary }}>{r.profiles?.name || 'Alguém'}</span>
                                            <p className="text-[13px] leading-relaxed break-words" style={{ color: colors.textPrimary }}>{r.content}</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </section>
    )
}
