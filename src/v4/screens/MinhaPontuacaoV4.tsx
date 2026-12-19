'use client'
// "Minha pontuação" na v4 (topo do Outdoor de pessoas): recolhido numa linha; ao abrir mostra o total, o bônus de diversidade e quanto
// cada área rendeu. Mesma leitura da v3 (loadScoreboard → get_profile_scoreboard); a conta do bônus vem do banco, não daqui.
import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { AREA_INFO, areaShares, bonusLabel, loadScoreboard, type Scoreboard } from '@/modules/points'
import { Esqueleto } from '@/v4/Esqueleto'

export default function MinhaPontuacaoV4() {
    const { userId } = useProfile()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [aberto, setAberto] = useState(false)
    const [placar, setPlacar] = useState<Scoreboard | null | undefined>(undefined)

    useEffect(() => {
        if (!userId) return
        let vivo = true
        loadScoreboard().then((p) => { if (vivo) setPlacar(p) }).catch(() => { if (vivo) setPlacar(null) })
        return () => { vivo = false }
    }, [userId])

    if (!userId || placar === null) return null
    const bonus = placar ? bonusLabel(placar.bonusPct) : null

    return (
        <div className="mb-3">
            <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
                className="w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left" style={{ background: cor.cinza }}>
                <span className="text-[14px] font-black">Minha pontuação{placar ? ` · ${Math.round(placar.total)} pts` : ''}</span>
                {aberto ? <ChevronUp size={18} style={{ color: cor.sub }} /> : <ChevronDown size={18} style={{ color: cor.sub }} />}
            </button>
            {aberto && (
                <div className="mt-2 rounded-2xl p-4" style={{ background: cor.cinza }}>
                    {placar === undefined ? <Esqueleto className="h-[90px] w-full rounded-xl" /> : (
                        <>
                            <p className="text-[24px] font-black">{Math.round(placar.total)} pts</p>
                            {bonus && <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Bônus de diversidade {bonus}: você pontua em mais de uma área.</p>}
                            <div className="flex flex-col gap-2.5 mt-3">
                                {areaShares(placar.areas).map((a) => (
                                    <div key={a.area}>
                                        <div className="flex items-center justify-between text-[12px] font-black">
                                            <span style={{ color: AREA_INFO[a.area].color }}>{AREA_INFO[a.area].label}</span>
                                            <span style={{ color: cor.texto }}>{Math.round(a.points)} pts</span>
                                        </div>
                                        <div className="h-2 rounded-full overflow-hidden mt-1" style={{ background: cor.borda }}>
                                            <span className="block h-full rounded-full" style={{ width: `${a.share * 100}%`, background: AREA_INFO[a.area].color }} />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
    )
}
