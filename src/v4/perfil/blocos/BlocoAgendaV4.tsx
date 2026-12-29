'use client'
// Bloco AGENDA: a pessoa aceita marcar horário. O dono liga e desliga aqui (profiles.allow_scheduling, pelo saveOwnProfile).
import { useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { supabase } from '@/lib/supabase/client'
import { saveOwnProfile } from '@/lib/saveOwnProfile'
import { toast } from '@/lib/toast'
import { useCoresV4 } from '@/v4/paletaV4'
import { BlocoPerfilV4, LARANJA } from '../BlocoPerfilV4'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
export function BlocoAgendaV4({ ativa, dono, userId, recarregar }: { ativa: boolean; dono: boolean; userId: string | null; recarregar: () => void }) {
    const router = useRouter()
    const { colors } = useCoresV4()
    const [salvando, setSalvando] = useState(false)

    async function alternar(ligar: boolean) {
        if (!userId || salvando) return
        setSalvando(true)
        const { error } = await saveOwnProfile(supabase, userId, { allow_scheduling: ligar })
        setSalvando(false)
        if (error) { toast.error('Não foi possível mudar a agenda'); return }
        toast.success(ligar ? 'Agenda ativada: as pessoas já podem marcar horário com você' : 'Agenda desativada')
        recarregar()
    }

    const pilula = (cor: string, fundo: string) => ({ background: fundo, color: cor })

    return (
        <BlocoPerfilV4
            titulo="Agenda"
            sub={ativa ? 'Marcam horário com você' : undefined}
            ativo={ativa}
            temConteudo={ativa}
            dono={dono}
            convite="Ative a agenda para as pessoas marcarem horário direto com você, sem precisar trocar mensagem."
            acao={ativa ? undefined : { label: salvando ? 'Ativando…' : 'Ativar agenda', onClick: () => alternar(true) }}
        >
            <div className="-mx-4 px-4 flex gap-2 overflow-x-auto pb-1 v4-rail">
                {dono ? (
                    <>
                        <button onClick={() => router.push('/compromissos?tab=agenda-perfil')} className="flex-shrink-0 h-9 px-4 rounded-full text-[12.5px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Ver minha agenda</button>
                        <button onClick={() => alternar(false)} disabled={salvando} className="flex-shrink-0 h-9 px-4 rounded-full text-[12.5px] font-black disabled:opacity-50" style={pilula(colors.textPrimary, colors.border)}>Desativar</button>
                    </>
                ) : (
                    <span className="flex-shrink-0 h-9 px-4 rounded-full text-[12.5px] font-black flex items-center" style={pilula(colors.textPrimary, colors.border)}>Escolha um horário livre</span>
                )}
            </div>
        </BlocoPerfilV4>
    )
}
