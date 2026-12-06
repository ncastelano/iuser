// src/lib/accountPause.ts — pausar e despausar a PRÓPRIA conta. A regra mora no banco (função set_account_paused,
// migration 20261130000220): aqui só chamamos e traduzimos o erro para a pessoa.
import { supabase } from '@/lib/supabase/client'

export async function setAccountPaused(paused: boolean): Promise<void> {
    const { error } = await supabase.rpc('set_account_paused', { p_paused: paused })
    if (!error) return
    if (error.hint === 'account_deactivated') {
        throw new Error('Sua conta foi desativada pelo iUser. Fale com o suporte para reativá-la.')
    }
    throw new Error(error.message || 'Não foi possível atualizar sua conta.')
}
