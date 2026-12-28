'use client'
// Preferências do Radar (v4, /homepage/radar-preferencias): escolher se você aparece no Radar e o que mostrar. Usa a mesma regra salva no perfil.
import { useProfile } from '@/app/contexts/ProfileContext'
import VisibilidadeRadarV4 from './VisibilidadeRadarV4'
import FrameV4 from './FrameV4'
import { CabecalhoV4, CartaoV4 } from './V4Comum'
import { useCoresV4 } from '../paletaV4'

export default function RadarPreferenciasV4() {
    const { userId, loading } = useProfile()
    const { colors } = useCoresV4()
    return (
        <FrameV4>
            <CabecalhoV4 titulo="Visível no Radar" sub="Quem está perto pode te achar no mapa do Radar." />
            {loading ? null : !userId ? (
                <CartaoV4><p className="text-[13px] font-bold" style={{ color: colors.textPrimary }}>Entre na sua conta para escolher suas preferências do Radar.</p></CartaoV4>
            ) : (
                <VisibilidadeRadarV4 profileId={userId} />
            )}
        </FrameV4>
    )
}
