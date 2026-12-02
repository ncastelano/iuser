// app/api/admin/conquistas/route.ts
//
// Admin → Conquistas (iUser Conquistas; docs/conquistas/ARQUITETURA.md). Só o administrador geral; o id do admin vem do login.
//   action 'load'          → { tracks: [{ code, name, description, color, icon, isActive, people, xp }], devices: { enabled, maxAccounts, devices, sharedDevices } }
//   action 'device'        → { enabled?: boolean, maxAccounts?: number }   (uma conta por aparelho; auditado)
//   action 'track'         → { code, isActive }                            (liga/desliga uma trilha; auditado)
// As tabelas não têm acesso do app (RLS + REVOKE): só esta rota, com a chave de serviço, lê e grava.
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { requireSuperAdmin } from '@/lib/adminAuth'

const CODE = /^[a-z_]{3,30}$/

async function audit(setting: string, oldValue: unknown, newValue: unknown, adminId: string) {
    await supabaseAdmin.from('admin_config_audit').insert({ scope: 'conquistas', setting, old_value: oldValue ?? null, new_value: newValue ?? null, changed_by: adminId })
}

export async function POST(req: Request) {
    const admin = await requireSuperAdmin(req)
    if (!admin) return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
    const body = await req.json().catch(() => ({}))
    const action = String(body.action || '')

    if (action === 'load') {
        // a conta é feita no banco (a API devolve no máximo 1.000 linhas por consulta)
        const { data, error } = await supabaseAdmin.rpc('admin_conquistas_overview')
        if (error || !data) return NextResponse.json({ error: 'A estrutura do Conquistas ainda não está neste banco.' }, { status: 503 })
        return NextResponse.json(data)
    }

    if (action === 'device') {
        const { data: cur } = await supabaseAdmin.from('signup_device_settings').select('enabled, max_accounts').eq('id', 1).maybeSingle()
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
        if (body.enabled !== undefined) {
            if (typeof body.enabled !== 'boolean') return NextResponse.json({ error: 'Valor inválido.' }, { status: 400 })
            patch.enabled = body.enabled
        }
        if (body.maxAccounts !== undefined) {
            const n = Number(body.maxAccounts)
            if (!Number.isInteger(n) || n < 1 || n > 20) return NextResponse.json({ error: 'O limite precisa ficar entre 1 e 20 contas por aparelho.' }, { status: 400 })
            patch.max_accounts = n
        }
        const { error } = await supabaseAdmin.from('signup_device_settings').update(patch).eq('id', 1)
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        await audit('signup_device', cur, { enabled: patch.enabled ?? cur?.enabled, max_accounts: patch.max_accounts ?? cur?.max_accounts }, admin.id)
        return NextResponse.json({ success: true })
    }

    if (action === 'track') {
        const code = String(body.code || '')
        if (!CODE.test(code) || typeof body.isActive !== 'boolean') return NextResponse.json({ error: 'Trilha inválida.' }, { status: 400 })
        const { data: cur } = await supabaseAdmin.from('xp_tracks').select('is_active').eq('code', code).maybeSingle()
        if (!cur) return NextResponse.json({ error: 'Trilha não encontrada.' }, { status: 404 })
        const { error } = await supabaseAdmin.from('xp_tracks').update({ is_active: body.isActive, updated_at: new Date().toISOString() }).eq('code', code)
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        await audit(`track:${code}`, { is_active: cur.is_active }, { is_active: body.isActive }, admin.id)
        return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
}
