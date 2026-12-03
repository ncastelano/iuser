// Server-only: "Anuncie sua entrada". Confere o dono, cria o anúncio na fila e envia um por minuto (ver a migration 20261130000214).
import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendPushToUser } from '@/lib/serverPush'

export type AnnounceKind = 'pessoa' | 'loja' | 'veiculo'
export const KINDS: AnnounceKind[] = ['pessoa', 'loja', 'veiculo']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Monta o aviso a partir do próprio banco e confere que quem pede é o dono. Devolve null se não for. */
export async function buildAnnouncement(kind: AnnounceKind, subjectId: string, userId: string) {
    if (!UUID.test(subjectId)) return null
    if (kind === 'pessoa') {
        const { data } = await supabaseAdmin.from('profiles').select('name, profileSlug').eq('id', subjectId).eq('id', userId).maybeSingle()
        if (!data?.profileSlug) return null
        return { owner: userId, title: `${data.name || 'Alguém'} acabou de entrar no iUser`, body: 'Conheça o perfil dela.', url: `/${data.profileSlug}` }
    }
    if (kind === 'loja') {
        const { data } = await supabaseAdmin.from('stores').select('name, storeSlug').eq('id', subjectId).eq('owner_id', userId).maybeSingle()
        if (!data?.storeSlug) return null
        return { owner: userId, title: `${data.name || 'Uma loja'} acabou de abrir no iUser`, body: 'Conheça a loja.', url: `/${data.storeSlug}` }
    }
    const { data } = await supabaseAdmin.from('driver_vehicles').select('vehicle_slug, car_brand, car_model, driver_id').eq('id', subjectId).eq('driver_id', userId).maybeSingle()
    if (!data?.vehicle_slug) return null
    const { data: p } = await supabaseAdmin.from('profiles').select('name').eq('id', userId).maybeSingle()
    const car = [data.car_brand, data.car_model].filter(Boolean).join(' ') || 'um carro'
    return { owner: userId, title: `${p?.name || 'Um motorista'} já está no iUser com ${car}`, body: 'Veja o veículo e como chamar.', url: `/${data.vehicle_slug}` }
}

/** Envia UM anúncio da fila, se for a vez dele (um por minuto). Devolve true se enviou algo. */
export async function processNextAnnouncement(): Promise<boolean> {
    const { data: rows, error } = await supabaseAdmin.rpc('claim_next_announcement')
    if (error) throw error
    const row = (rows as any[] | null)?.[0]
    if (!row) return false
    const { data: subs, error: sErr } = await supabaseAdmin.from('push_subscriptions').select('user_id').neq('user_id', row.owner_id)
    if (sErr) throw sErr
    const people = [...new Set((subs || []).map((s: any) => s.user_id as string))]
    const payload = { title: row.title as string, body: row.body as string, url: row.url as string, tag: `anuncio-${row.id}` }
    let sent = 0
    for (let i = 0; i < people.length; i += 50) {
        const results = await Promise.allSettled(people.slice(i, i + 50).map((uid) => sendPushToUser(uid, payload)))
        sent += results.reduce((n, r) => n + (r.status === 'fulfilled' ? r.value.sent : 0), 0)
    }
    const { error: fErr } = await supabaseAdmin.rpc('finish_announcement', { p_id: row.id, p_recipients: people.length, p_sent: sent })
    if (fErr) throw fErr
    return true
}

/** Situação de um anúncio: 'sent', ou 'queued' com o tempo que falta. */
export async function announcementStatus(kind: AnnounceKind, subjectId: string) {
    const { data } = await supabaseAdmin.from('signup_announcements').select('id, status').eq('kind', kind).eq('subject_id', subjectId).maybeSingle()
    if (!data) return { status: 'none' as const }
    if (data.status === 'sent') return { status: 'sent' as const }
    const { data: wait } = await supabaseAdmin.rpc('announcement_wait_seconds', { p_id: data.id })
    return { status: 'queued' as const, waitSeconds: Number(wait) || 0 }
}
