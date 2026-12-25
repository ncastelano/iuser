// src/lib/avatarPublico.ts
// A foto de perfil guarda só o nome do arquivo no bucket `avatars`; isto devolve o endereço público (ou null).
import { supabase } from '@/lib/supabase/client'

export function avatarPublico(valor: string | null | undefined): string | null {
    if (!valor) return null
    if (valor.startsWith('http')) return valor
    return supabase.storage.from('avatars').getPublicUrl(valor).data.publicUrl || null
}
