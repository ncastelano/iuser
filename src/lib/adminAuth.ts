// lib/adminAuth.ts
// Server-only: helpers de autenticação/autorização pras rotas /api/admin/*.
// O administrador geral é uma linha da tabela platform_owners (banco), lida pela
// função is_platform_owner. Nenhum e-mail fica escrito no código. Never import this from a 'use client' file.
import { supabaseAdmin } from '@/lib/supabase/admin'
import type { User } from '@supabase/supabase-js'

export async function getAuthedUser(req: Request): Promise<User | null> {
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.replace('Bearer ', '')
    if (!token) return null

    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token)
    if (error || !user) return null
    return user
}

/** true se a conta é a do administrador geral (decidido no banco: tabela platform_owners) */
export async function isSuperAdminUser(user: User | null | undefined): Promise<boolean> {
    if (!user) return false
    const { data, error } = await supabaseAdmin.rpc('is_platform_owner', { p_user: user.id })
    return !error && data === true
}

export async function requireSuperAdmin(req: Request): Promise<User | null> {
    const user = await getAuthedUser(req)
    if (!user || !(await isSuperAdminUser(user))) return null
    return user
}
