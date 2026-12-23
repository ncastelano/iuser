'use client'
// Bloco CONQUISTAS na v4: a mesma vitrine da v3 (medalhas, títulos e placas), no desenho da v4 e com as cores do tema.
// Usa as mesmas funções do banco (get_profile_achievements, equip_title) e as mesmas regras de modules/conquistas.
// Aparece só quando a pessoa tem alguma conquista; o dono escolhe o título que aparece no perfil.
import { useEffect, useState } from 'react'
import { Award, Store, Car, Briefcase, Users, Bike, ShoppingBag, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useCoresV4 } from '@/v4/paletaV4'
import { shelfFromRow, titlesOf, type Achievement } from '@/modules/conquistas'
import { LARANJA, ChaveMostrar } from '../BlocoPerfilV4'

const ICONS: Record<string, typeof Award> = { award: Award, store: Store, car: Car, briefcase: Briefcase, users: Users, bike: Bike, bag: ShoppingBag }

export function BlocoConquistasV4({ slug, dono }: { slug: string | null | undefined; dono: boolean }) {
    const { colors } = useCoresV4()
    const [data, setData] = useState<{ equipped: string | null; items: Achievement[] } | null>(null)
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        if (!slug) return
        let vivo = true
        supabase.rpc('get_profile_achievements', { p_slug: slug }).then(({ data: raw, error }) => {
            if (vivo) setData(error ? null : shelfFromRow(raw))
        }, () => { if (vivo) setData(null) })
        return () => { vivo = false }
    }, [slug])

    if (!data || data.items.length === 0) return null

    async function equipar(code: string | null) {
        if (!data) return
        setBusy(true)
        const { error } = await supabase.rpc('equip_title', { p_code: code })
        setBusy(false)
        if (error) { toast.error('Não deu para trocar o título.'); return }
        setData({ ...data, equipped: code })
        toast.success(code ? 'Título exibido no seu perfil.' : 'Título tirado do perfil.')
    }

    const titulos = titlesOf(data.items)
    const titulo = data.equipped ? data.items.find((i) => i.code === data.equipped)?.name : null

    return (
        <section className="mt-7" aria-label="Conquistas">
            <div className="h-px mb-3" style={{ background: colors.border }} />
            <div className="flex items-center justify-center gap-2 mb-3 flex-wrap">
                <Award size={15} style={{ color: LARANJA }} />
                <span className="text-[15px] font-black" style={{ color: colors.textPrimary }}>Conquistas</span>
                {titulo && <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: `${LARANJA}22`, color: LARANJA }}>{titulo}</span>}
            </div>

            {dono && <div className="flex justify-center -mt-1 mb-3"><ChaveMostrar /></div>}

            <div className="flex flex-wrap justify-center gap-2">
                {data.items.map((a) => {
                    const Icon = ICONS[a.icon] || Award
                    return (
                        <span key={a.code} className="inline-flex items-center gap-1.5 rounded-full pl-1 pr-3 py-1"
                            style={{ background: `${a.color}1f`, border: `1px solid ${a.color}55`, color: colors.textPrimary }}>
                            <span className="w-6 h-6 rounded-full flex items-center justify-center text-white" style={{ background: a.color }} data-keep-color><Icon size={13} /></span>
                            <span className="text-[12px] font-black">{a.name}</span>
                            {a.physical && <span className="text-[10px] font-bold opacity-70">placa</span>}
                        </span>
                    )
                })}
            </div>

            {dono && titulos.length > 0 && (
                <div className="mt-4 flex flex-col items-center gap-2">
                    <p className="text-[11.5px]" style={{ color: colors.textSecondary }}>Escolha o título que aparece no seu perfil:</p>
                    <div className="flex flex-wrap justify-center gap-2">
                        {titulos.map((t) => {
                            const on = data.equipped === t.code
                            return (
                                <button key={t.code} disabled={busy} onClick={() => equipar(on ? null : t.code)}
                                    className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-black disabled:opacity-50"
                                    style={on ? { background: `linear-gradient(135deg, ${LARANJA}, #dc2626)`, color: '#fff' } : { background: colors.surface, color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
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
