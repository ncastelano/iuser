'use client'
// Painel do Flash (/homepage/painel-perfil/flash): os flashes que a pessoa publica e o que aparece no SEU Flash.
// Cada categoria do ciclo (ações que aparecem no feed) tem um interruptor; desligada, não entra mais para ela.
import { useEffect, useState } from 'react'
import { ChevronLeft, Lock, Plus, Unlock } from 'lucide-react'
import { useRouter } from '@/v4/useRouterV4'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { Esqueleto } from '../Esqueleto'
import FrameV4 from './FrameV4'

const LARANJA = '#f97316'

type FlashMeu = { id: string; content: string | null; media_url: string | null; media_type: string | null; like_count: number; comment_count: number; created_at: string; private_chat: boolean }
type Categoria = { kind: string; title: string; reason: string; position: number }

function midia(m: string | null, tipo: string | null): string | null {
    if (!m || tipo === 'video') return null
    if (/^https?:\/\//.test(m)) return m
    if (m.startsWith('product-images:')) return supabase.storage.from('product-images').getPublicUrl(m.slice('product-images:'.length)).data.publicUrl || null
    return supabase.storage.from('flash-media').getPublicUrl(m).data.publicUrl || null
}

export default function PainelFlashV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()
    const [flashes, setFlashes] = useState<FlashMeu[] | null>(null)
    const [categorias, setCategorias] = useState<Categoria[] | null>(null)
    const [desligadas, setDesligadas] = useState<Set<string>>(new Set())
    const [salvando, setSalvando] = useState<string | null>(null)

    useEffect(() => {
        if (!userId) return
        let vivo = true
        void (async () => {
            const [f, c, p] = await Promise.all([
                supabase.from('flashes').select('id, content, media_url, media_type, like_count, comment_count, created_at, private_chat')
                    .eq('author_id', userId).order('created_at', { ascending: false }).limit(60),
                supabase.from('flash_cycle_slots').select('slot_key, title, reason, kind, position').eq('enabled', true).order('position'),
                supabase.from('flash_feed_prefs').select('kind, enabled').eq('profile_id', userId),
            ])
            if (!vivo) return
            setFlashes((f.data || []) as FlashMeu[])
            setCategorias(((c.data || []) as { slot_key: string; title: string; reason: string; kind: string; position: number }[])
                .map((x) => ({ kind: x.kind, title: x.title, reason: x.reason, position: x.position })))
            setDesligadas(new Set(((p.data || []) as { kind: string; enabled: boolean }[]).filter((x) => !x.enabled).map((x) => x.kind)))
        })()
        return () => { vivo = false }
    }, [userId])

    // o dono abre ou fecha o chat privado de cada flash
    async function alternarChat(f: FlashMeu) {
        const novo = !f.private_chat
        const { error } = await supabase.from('flashes').update({ private_chat: novo }).eq('id', f.id)
        if (error) { toast.error('Não consegui mudar o chat deste flash.'); return }
        setFlashes((prev) => (prev || []).map((x) => (x.id === f.id ? { ...x, private_chat: novo } : x)))
        toast.success(novo ? 'Chat privado aberto' : 'Chat privado fechado')
    }

    async function alternar(kind: string) {
        if (!userId) return
        const ligada = desligadas.has(kind)
        setSalvando(kind)
        // ligar = a linha volta a "enabled: true"; desligar = "enabled: false"
        const { error } = await supabase.from('flash_feed_prefs')
            .upsert({ profile_id: userId, kind, enabled: ligada, updated_at: new Date().toISOString() }, { onConflict: 'profile_id,kind' })
        setSalvando(null)
        if (error) { toast.error('Não consegui salvar. Tente de novo.'); return }
        setDesligadas((prev) => {
            const n = new Set(prev)
            if (ligada) n.delete(kind); else n.add(kind)
            return n
        })
    }

    return (
        <FrameV4>
            <div className="flex items-center gap-2 mb-3">
                <button onClick={() => router.back()} aria-label="Voltar" className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: cor.cinza }}>
                    <ChevronLeft size={18} />
                </button>
                <h1 className="text-[20px] font-black" style={{ color: cor.texto }}>Meu Flash</h1>
            </div>

            {loading || !userId ? (
                <div className="flex flex-col gap-3">
                    <Esqueleto className="h-[80px] w-full rounded-3xl" />
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                </div>
            ) : (
                <div className="flex flex-col gap-6">
                    {/* os flashes que eu publico */}
                    <section>
                        <div className="flex items-center justify-between mb-2 px-1">
                            <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Meus flashes</p>
                            <button onClick={() => router.push('/flash?novo=1')} className="flex items-center gap-1 px-3 py-1.5 rounded-full text-[12px] font-black text-white" style={{ background: LARANJA }}>
                                <Plus size={14} /> Postar
                            </button>
                        </div>
                        {flashes === null ? (
                            <Esqueleto className="h-[72px] w-full rounded-2xl" />
                        ) : flashes.length === 0 ? (
                            <div className="rounded-2xl p-4 text-center text-[13px] font-semibold" style={{ background: cor.cinza, color: cor.sub }}>
                                Você ainda não publicou flashes. Poste o primeiro.
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                {flashes.map((f) => {
                                    const img = midia(f.media_url, f.media_type)
                                    return (
                                        <div key={f.id} className="flex items-center gap-2 rounded-2xl p-2.5" style={{ background: cor.cinza }}>
                                        <button onClick={() => router.push(`/flash?de=${f.id}`)} className="flex items-center gap-3 text-left min-w-0 flex-1">
                                            <span className="w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center text-[10px] font-black" style={{ background: cor.borda, color: cor.sub }}>
                                                {img ? <img src={img} alt="" className="w-full h-full object-cover" /> : (f.media_type === 'video' ? 'VÍDEO' : 'TEXTO')}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[13.5px] font-black truncate" style={{ color: cor.texto }}>{f.content || 'Flash sem texto'}</span>
                                                <span className="block text-[11.5px] font-semibold mt-0.5" style={{ color: cor.sub }}>
                                                    {new Date(f.created_at).toLocaleDateString('pt-BR')} · {f.like_count} curtidas · {f.comment_count} comentários
                                                </span>
                                            </span>
                                        </button>
                                        {/* o cadeado mostra se o chat privado desta postagem está aberto (verde) ou fechado (vermelho) */}
                                        <button type="button" onClick={() => void alternarChat(f)} aria-label={f.private_chat ? 'Chat privado aberto' : 'Chat privado fechado'}
                                            title={f.private_chat ? 'Chat privado aberto: toque para fechar' : 'Chat privado fechado: toque para abrir'}
                                            className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 text-white"
                                            style={{ background: f.private_chat ? '#16a34a' : '#dc2626' }}>
                                            {f.private_chat ? <Unlock size={17} /> : <Lock size={17} />}
                                        </button>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </section>

                    {/* o que aparece no meu Flash */}
                    <section>
                        <p className="text-[11px] font-black uppercase tracking-wider mb-1 px-1" style={{ color: cor.sub }}>O que aparece no meu Flash</p>
                        <p className="text-[12.5px] font-semibold mb-3 px-1" style={{ color: cor.sub }}>
                            Desligue o que você não quer ver no Flash. A mudança vale na hora.
                        </p>
                        {categorias === null ? (
                            <Esqueleto className="h-[260px] w-full rounded-2xl" />
                        ) : (
                            <div className="flex flex-col gap-2">
                                {categorias.map((c) => {
                                    const ligada = !desligadas.has(c.kind)
                                    return (
                                        <div key={c.kind} className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.cinza }}>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[13.5px] font-black" style={{ color: cor.texto }}>{c.title}</span>
                                                <span className="block text-[11.5px] font-semibold mt-0.5" style={{ color: cor.sub }}>{c.reason}</span>
                                            </span>
                                            <button role="switch" aria-checked={ligada} aria-label={`Mostrar ${c.title} no meu Flash`}
                                                disabled={salvando === c.kind} onClick={() => void alternar(c.kind)}
                                                className="relative w-12 h-7 rounded-full flex-shrink-0 transition"
                                                style={{ background: ligada ? LARANJA : cor.borda, opacity: salvando === c.kind ? 0.6 : 1 }}>
                                                <span className="absolute top-0.5 w-6 h-6 rounded-full bg-white transition-all" style={{ left: ligada ? 22 : 2 }} />
                                            </button>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </section>
                </div>
            )}
        </FrameV4>
    )
}
