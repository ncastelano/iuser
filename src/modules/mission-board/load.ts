// src/modules/mission-board/load.ts — a tela de missões fala com o banco: confere as conquistas de agora (check_my_missions) e
// depois lê o quadro (my_missions). Só a própria pessoa; visitante não chega aqui (a tela pede login).
import { supabase } from '@/lib/supabase/client'
import { missionsFromRow, type MissionsData } from './domain'

export async function loadMyMissions(): Promise<MissionsData> {
    // primeiro confere (concede o que já foi cumprido); se falhar, mostra o quadro mesmo assim
    const { error: checkError } = await supabase.rpc('check_my_missions')
    if (checkError) console.warn('[missoes] check_my_missions falhou', checkError.message)
    const { data, error } = await supabase.rpc('my_missions')
    if (error) throw error
    const parsed = missionsFromRow(data)
    if (!parsed) throw new Error('Resposta de missões inválida')
    return parsed
}
