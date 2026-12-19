// /homepage/painel-perfil/agenda — o horário de atendimento da pessoa, dentro do painel do perfil.
'use client'

import FrameV4 from '@/v4/screens/FrameV4'
import AgendaHorarioV4 from '@/v4/screens/AgendaHorarioV4'
import { useProfile } from '@/app/contexts/ProfileContext'

export default function V4AgendaPerfil() {
    const { userId } = useProfile()
    return <FrameV4>{userId ? <AgendaHorarioV4 alvo={{ tipo: 'pessoa', userId }} /> : null}</FrameV4>
}
