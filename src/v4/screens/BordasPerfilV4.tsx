'use client'
// Bordas da foto de perfil na v4 (painel do perfil → Bordas, /homepage/painel-perfil/bordas): as que a pessoa tem (e qual usa),
// as que pode resgatar agora e as indisponíveis (o motivo vem do banco, a mesma regra do resgate). Usar/tirar/resgatar pelas
// mesmas funções RPC da v3 (equip_avatar_border, claim_avatar_border, get_my_border_claim_status).
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Check } from 'lucide-react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import PlanRingFrameV4 from '@/v4/perfil/PlanRingFrameV4'
import { resetPlanRingCache } from '@/lib/planRing'
import { Esqueleto } from '@/v4/Esqueleto'

const LARANJA = '#f97316'
const GRADIENTE = 'linear-gradient(135deg, #f97316, #dc2626)'

interface Borda {
    id: string; slug: string; name: string; description: string | null; colors: string[]
    available_until: string | null
}
const fmtData = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

export default function BordasPerfilV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, profileSlug, avatarUrl, profileName, loading } = useProfile()

    const [carregando, setCarregando] = useState(true)
    const [todas, setTodas] = useState<Borda[]>([])
    const [donas, setDonas] = useState<Set<string>>(new Set())
    const [emUso, setEmUso] = useState<string | null>(null)
    const [motivos, setMotivos] = useState<Record<string, string | null>>({})
    const [ocupado, setOcupado] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        if (!userId) return
        const [{ data: all }, { data: mine }, { data: prof }, { data: status }] = await Promise.all([
            supabase.from('avatar_borders').select('id, slug, name, description, colors, available_until').eq('is_active', true).order('sort_order'),
            supabase.from('user_avatar_borders').select('border_id').eq('profile_id', userId),
            supabase.from('profiles').select('avatar_border_id').eq('id', userId).maybeSingle(),
            supabase.rpc('get_my_border_claim_status'),
        ])
        setMotivos(Object.fromEntries(((status as any[]) || []).map((r) => [r.border_id, r.block_reason])))
        setTodas((all as Borda[]) || [])
        setDonas(new Set((mine || []).map((r: any) => r.border_id)))
        setEmUso((prof as any)?.avatar_border_id || null)
        setCarregando(false)
    }, [userId])

    useEffect(() => { if (!loading) carregar() }, [loading, carregar])

    const depois = async () => {
        if (userId) resetPlanRingCache(userId)
        await carregar()
    }

    const usar = async (id: string | null) => {
        setOcupado(id || 'nenhuma')
        const { error } = await supabase.rpc('equip_avatar_border', { p_border_id: id })
        setOcupado(null)
        if (error) { toast.error(error.message); return }
        toast.success(id ? 'Borda em uso' : 'Borda removida')
        await depois()
    }

    const resgatar = async (b: Borda) => {
        setOcupado(b.id)
        const { error } = await supabase.rpc('claim_avatar_border', { p_slug: b.slug })
        setOcupado(null)
        if (error) { toast.error(error.message); return }
        toast.success(`Você resgatou "${b.name}"`)
        await depois()
    }

    if (loading || carregando) return <Esqueleto className="h-[300px] w-full rounded-3xl" />
    if (!userId) return <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Entre na sua conta para ver suas bordas.</p></div>

    const avatar = (
        <span className="w-14 h-14 rounded-full overflow-hidden flex items-center justify-center font-black text-lg" style={{ background: '#e5e7eb', color: '#6b7280' }}>
            {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : (profileName || profileSlug || '?').charAt(0).toUpperCase()}
        </span>
    )

    const cartao = (b: Borda, minha: boolean) => {
        const ativa = emUso === b.id
        const motivo = motivos[b.id]
        const pode = motivo === null
        return (
            <div key={b.id} className="rounded-2xl p-3 flex items-center gap-3" style={{ background: cor.cinza, border: `1px solid ${ativa ? '#22c55e' : cor.borda}` }}>
                <div className="flex-shrink-0 p-1.5"><PlanRingFrameV4 colors={b.colors} width={3}>{avatar}</PlanRingFrameV4></div>
                <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-black truncate">
                        {b.name}
                        {ativa && <span className="ml-2 text-[9px] font-black uppercase px-2 py-0.5 rounded-full text-white align-middle" style={{ background: '#16a34a' }}>em uso</span>}
                    </p>
                    {b.description && <p className="text-[11.5px] leading-snug mt-0.5" style={{ color: cor.sub }}>{b.description}</p>}
                    {!minha && motivo && <p className="text-[11.5px] mt-1 font-bold" style={{ color: '#ea580c' }}>{motivo}</p>}
                    {!minha && pode && b.available_until && <p className="text-[10.5px] mt-1" style={{ color: cor.sub }}>Resgate até {fmtData(b.available_until)}</p>}
                </div>
                <div className="flex-shrink-0">
                    {minha ? (
                        ativa ? (
                            <button type="button" onClick={() => usar(null)} disabled={ocupado !== null} className="h-9 px-3 rounded-full text-[12px] font-black" style={{ background: cor.borda, color: cor.texto }}>Tirar</button>
                        ) : (
                            <button type="button" onClick={() => usar(b.id)} disabled={ocupado !== null} className="h-9 px-4 rounded-full text-[12px] font-black text-white" style={{ background: GRADIENTE }}>Usar</button>
                        )
                    ) : pode ? (
                        <button type="button" onClick={() => resgatar(b)} disabled={ocupado !== null} className="h-9 px-4 rounded-full text-[12px] font-black text-white flex items-center gap-1" style={{ background: GRADIENTE }}><Check size={12} /> Resgatar</button>
                    ) : null}
                </div>
            </div>
        )
    }

    const minhas = todas.filter((b) => donas.has(b.id))
    const outras = todas.filter((b) => !donas.has(b.id))

    return (
        <div className="flex flex-col gap-4 mt-2">
            <div className="flex items-center gap-3 pr-14">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage/painel-perfil'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                <div className="min-w-0">
                    <p className="text-[16px] font-black">Bordas da foto</p>
                    <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Você escolhe qual usar.</p>
                </div>
            </div>

            <div className="flex flex-col gap-2">
                <p className="text-[10.5px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Minhas bordas</p>
                {minhas.length === 0 ? <p className="text-[12.5px]" style={{ color: cor.sub }}>Você ainda não tem nenhuma borda.</p> : minhas.map((b) => cartao(b, true))}
                {emUso && <button type="button" onClick={() => usar(null)} disabled={ocupado !== null} className="self-start text-[12px] font-black underline" style={{ color: LARANJA }}>Não usar borda nenhuma</button>}
            </div>

            {outras.length > 0 && (
                <div className="flex flex-col gap-2">
                    <p className="text-[10.5px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Outras bordas</p>
                    {outras.map((b) => cartao(b, false))}
                </div>
            )}
        </div>
    )
}
