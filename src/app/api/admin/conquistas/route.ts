// app/api/admin/conquistas/route.ts
//
// Admin → Conquistas (iUser Conquistas; docs/conquistas/ARQUITETURA.md). Só o administrador geral; o id do admin vem do login.
//   action 'load'          → { tracks: [{ code, name, description, color, icon, isActive, people, xp }], devices: { enabled, maxAccounts, devices, sharedDevices } }
//   action 'device'        → { enabled?: boolean, maxAccounts?: number }   (uma conta por aparelho; auditado)
//   action 'track'         → { code, isActive }                            (liga/desliga uma trilha; auditado)
//   action 'rank'          → { track, code, minXp }                        (XP mínimo de uma patente, em ordem crescente; auditado)
//   action 'achievements' → catálogo de medalhas/títulos/placas e as últimas concessões
//   action 'seasons' · 'season_length' { days } · 'season_restart' → temporadas e rankings (auditado)
//   action 'audit' → últimas mudanças de Conquistas e Graduação (somente leitura)
//   action 'achievement_active' → { code, active }   ·   'grant' / 'revoke' / 'ship' → { code, profileSlug }  (auditado no banco)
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

    if (action === 'rank') {
        // XP mínimo de uma patente: inteiro, e a escada da trilha continua crescendo (cada patente acima da anterior, abaixo da próxima)
        const track = String(body.track || '')
        const code = String(body.code || '')
        const min = Number(body.minXp)
        if (!CODE.test(track) || !/^[a-z]{3,12}$/.test(code) || !Number.isInteger(min) || min < 0 || min > 10_000_000) {
            return NextResponse.json({ error: 'Patente inválida.' }, { status: 400 })
        }
        const { data: ladder } = await supabaseAdmin.from('track_ranks').select('code, min_xp, sort_order').eq('track', track).order('sort_order')
        const idx = (ladder || []).findIndex((r) => r.code === code)
        if (idx < 0) return NextResponse.json({ error: 'Patente não encontrada.' }, { status: 404 })
        const prev = idx > 0 ? ladder![idx - 1].min_xp : null
        const next = idx < (ladder || []).length - 1 ? ladder![idx + 1].min_xp : null
        if (prev !== null && min <= prev) return NextResponse.json({ error: `Precisa ser mais que ${prev} XP (a patente anterior).` }, { status: 400 })
        if (next !== null && min >= next) return NextResponse.json({ error: `Precisa ser menos que ${next} XP (a próxima patente).` }, { status: 400 })
        const old = ladder![idx].min_xp
        const { error } = await supabaseAdmin.from('track_ranks').update({ min_xp: min, updated_at: new Date().toISOString() }).eq('track', track).eq('code', code)
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        await audit(`rank:${track}:${code}`, { min_xp: old }, { min_xp: min }, admin.id)
        return NextResponse.json({ success: true })
    }

    // ── Medalhas, títulos e placas (etapa 6): tudo pelas funções do banco (auditadas) ──
    if (action === 'achievements') {
        const { data, error } = await supabaseAdmin.rpc('admin_achievements_overview')
        if (error || !data) return NextResponse.json({ error: 'As conquistas ainda não estão neste banco.' }, { status: 503 })
        return NextResponse.json(data)
    }

    const CODE_A = /^[a-z0-9-]{3,40}$/
    const UUID_RE = /^[0-9a-f-]{36}$/i
    const slugOf = (v: unknown) => String(v || '').trim().replace(/^@/, '').toLowerCase()

    if (action === 'achievement_active') {
        const code = String(body.code || '')
        if (!CODE_A.test(code) || typeof body.active !== 'boolean') return NextResponse.json({ error: 'Conquista inválida.' }, { status: 400 })
        const { error } = await supabaseAdmin.rpc('admin_set_achievement', { p_admin: admin.id, p_code: code, p_active: body.active })
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ success: true })
    }

    if (action === 'grant' || action === 'revoke' || action === 'ship') {
        const code = String(body.code || '')
        const slug = slugOf(body.profileSlug)
        if (!CODE_A.test(code)) return NextResponse.json({ error: 'Conquista inválida.' }, { status: 400 })
        if (!slug) return NextResponse.json({ error: 'Informe o @ da pessoa.' }, { status: 400 })
        const { data: person } = await supabaseAdmin.from('profiles').select('id, "profileSlug"').eq('profileSlug', slug).maybeSingle()
        if (!person) return NextResponse.json({ error: `Não achei a pessoa @${slug}.` }, { status: 404 })
        const fn = action === 'grant' ? 'admin_grant_achievement' : action === 'revoke' ? 'admin_revoke_achievement' : 'admin_ship_plate'
        const { error } = await supabaseAdmin.rpc(fn, { p_admin: admin.id, p_profile: person.id, p_code: code })
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ success: true, profile: person.profileSlug })
    }

    // ── Temporadas (etapa 7) ──
    if (action === 'seasons') {
        const { data, error } = await supabaseAdmin.rpc('admin_season_overview')
        if (error || !data) return NextResponse.json({ error: 'As temporadas ainda não estão neste banco.' }, { status: 503 })
        return NextResponse.json(data)
    }
    if (action === 'season_length') {
        const days = Number(body.days)
        if (!Number.isInteger(days) || days < 7 || days > 120) return NextResponse.json({ error: 'A temporada precisa ter de 7 a 120 dias.' }, { status: 400 })
        const { error } = await supabaseAdmin.rpc('admin_season_length', { p_admin: admin.id, p_days: days })
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ success: true })
    }
    if (action === 'season_restart') {
        const { error } = await supabaseAdmin.rpc('admin_season_restart', { p_admin: admin.id })
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ success: true })
    }

    // ── Recompensas (etapa 8): orçamento do dono, catálogo e entregas (auditado no banco) ──
    if (action === 'rewards') {
        const { data, error } = await supabaseAdmin.rpc('admin_reward_overview')
        if (error || !data) return NextResponse.json({ error: 'As recompensas ainda não estão neste banco.' }, { status: 503 })
        return NextResponse.json(data)
    }
    if (action === 'budget_add') {
        const period = String(body.period || '')
        const amount = Math.round(Number(body.amountCents))
        const { error } = await supabaseAdmin.rpc('admin_budget_add', { p_admin: admin.id, p_period: period, p_amount_cents: amount, p_note: body.note ? String(body.note).slice(0, 200) : null })
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ success: true })
    }
    if (action === 'reward_update') {
        const code = String(body.code || '')
        if (!CODE_A.test(code)) return NextResponse.json({ error: 'Recompensa inválida.' }, { status: 400 })
        const patch: Record<string, unknown> = {}
        if (typeof body.isActive === 'boolean') patch.is_active = body.isActive
        if (body.stock !== undefined) {
            const n = body.stock === null || body.stock === '' ? null : Number(body.stock)
            if (n !== null && (!Number.isInteger(n) || n < 0)) return NextResponse.json({ error: 'Estoque inválido.' }, { status: 400 })
            patch.stock = n === null ? '' : String(n)
        }
        const { error } = await supabaseAdmin.rpc('admin_reward_upsert', { p_admin: admin.id, p_code: code, p_data: patch })
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ success: true })
    }
    if (action === 'redemption') {
        const id = String(body.id || '')
        const status = String(body.status || '')
        if (!UUID_RE.test(id) || (status !== 'delivered' && status !== 'cancelled')) return NextResponse.json({ error: 'Resgate inválido.' }, { status: 400 })
        const { error } = await supabaseAdmin.rpc('admin_redemption_status', { p_admin: admin.id, p_id: id, p_status: status })
        if (error) return NextResponse.json({ error: error.message }, { status: 400 })
        return NextResponse.json({ success: true })
    }

    // ── Painel de uma vez só (etapa 9): conquistas, temporadas, recompensas e auditoria numa chamada (evita o refresh de sessão em cadeia) ──
    if (action === 'panel') {
        const [a, se, rw, au] = await Promise.all([
            supabaseAdmin.rpc('admin_achievements_overview'),
            supabaseAdmin.rpc('admin_season_overview'),
            supabaseAdmin.rpc('admin_reward_overview'),
            supabaseAdmin.from('admin_config_audit').select('scope, setting, old_value, new_value, changed_at').in('scope', ['conquistas', 'graduation']).order('changed_at', { ascending: false }).limit(60),
        ])
        if (a.error || se.error || rw.error || au.error) {
            return NextResponse.json({ error: 'Não consegui carregar as conquistas agora.' }, { status: 503 })
        }
        return NextResponse.json({ achievements: a.data, seasons: se.data, rewards: rw.data, audit: au.data || [] })
    }

    // ── Auditoria (etapa 9): o que o administrador mudou em Conquistas e Graduação (somente leitura) ──
    if (action === 'audit') {
        const { data, error } = await supabaseAdmin
            .from('admin_config_audit')
            .select('scope, setting, old_value, new_value, changed_at')
            .in('scope', ['conquistas', 'graduation'])
            .order('changed_at', { ascending: false })
            .limit(60)
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
        return NextResponse.json({ rows: data || [] })
    }

    return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
}
