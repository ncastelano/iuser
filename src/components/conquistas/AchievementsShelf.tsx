// src/components/conquistas/AchievementsShelf.tsx
//
// Vitrine de conquistas do perfil (iUser Conquistas, etapa 6): medalhas, títulos e placas que a pessoa já ganhou.
// Quem é o dono pode escolher o título que aparece (equip_title). Só lê pelas funções do banco; não mostra data de envio de placa.
'use client'

import { useEffect, useState } from 'react'
import { Award, Store, Car, Briefcase, Users, Bike, ShoppingBag, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { shelfFromRow, titlesOf, type Achievement } from '@/modules/conquistas'
import type { ThemeColors } from '@/app/contexts/theme'

const ICONS: Record<string, typeof Award> = { award: Award, store: Store, car: Car, briefcase: Briefcase, users: Users, bike: Bike, bag: ShoppingBag }

export default function AchievementsShelf({ slug, colors, canEdit = false }: { slug: string | null | undefined; colors: ThemeColors; canEdit?: boolean }) {
    const [data, setData] = useState<{ equipped: string | null; items: Achievement[] } | null>(null)
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        if (!slug) return
        let alive = true
        supabase.rpc('get_profile_achievements', { p_slug: slug }).then(({ data: raw, error }) => {
            if (!alive) return
            setData(error ? null : shelfFromRow(raw))
        }, () => { if (alive) setData(null) })
        return () => { alive = false }
    }, [slug])

    if (!data || data.items.length === 0) return null

    const equip = async (code: string | null) => {
        setBusy(true)
        const { error } = await supabase.rpc('equip_title', { p_code: code })
        setBusy(false)
        if (error) { toast.error('Não deu para trocar o título.'); return }
        setData({ ...data, equipped: code })
        toast.success(code ? 'Título exibido no seu perfil.' : 'Título tirado do perfil.')
    }

    const titles = titlesOf(data.items)
    return (
        <section className="rounded-2xl p-4 flex flex-col gap-3" style={{ border: `1px solid ${colors.border}`, background: colors.surface }} aria-label="Conquistas">
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-black uppercase tracking-wider" style={{ color: colors.textSecondary }}>Conquistas</p>
                {data.equipped && <span className="text-[11px] font-black" style={{ color: '#f97316' }}>{data.items.find((i) => i.code === data.equipped)?.name}</span>}
            </div>
            <div className="flex flex-wrap gap-2">
                {data.items.map((a) => {
                    const Icon = ICONS[a.icon] || Award
                    return (
                        <span key={a.code} className="inline-flex items-center gap-1.5 rounded-full pl-1 pr-3 py-1" style={{ background: `${a.color}1f`, border: `1px solid ${a.color}55`, color: colors.textPrimary }} title={a.name}>
                            <span className="w-6 h-6 rounded-full flex items-center justify-center text-white" style={{ background: a.color }} data-keep-color><Icon size={13} /></span>
                            <span className="text-[12px] font-black">{a.name}</span>
                            {a.physical && <span className="text-[10px] font-bold opacity-70">placa</span>}
                        </span>
                    )
                })}
            </div>
            {canEdit && titles.length > 0 && (
                <div className="flex flex-col gap-1.5">
                    <p className="text-[11px]" style={{ color: colors.textSecondary }}>Escolha o título que aparece no seu perfil:</p>
                    <div className="flex flex-wrap gap-2">
                        {titles.map((t) => {
                            const on = data.equipped === t.code
                            return (
                                <button key={t.code} disabled={busy} onClick={() => equip(on ? null : t.code)}
                                    className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-black disabled:opacity-50"
                                    style={on ? { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' } : { background: colors.background, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                                    {on && <Check size={12} />}{t.name}
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}
        </section>
    )
}
