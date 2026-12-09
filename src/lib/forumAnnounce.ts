// src/lib/forumAnnounce.ts — aviso de NOVA ATUALIZAÇÃO do iUser para todo mundo (push no aparelho).
// Regra do dono (08/12/2026): toda atualização publicada no Fórum manda push para todas as pessoas com
// notificação ligada que não desligaram as novidades. A fila e as travas vêm da migration 20261130000146
// (update_announcement_queue, admin_forum_announce, admin_forum_announce_claim): cada pessoa entra uma vez
// por versão e cada lote é marcado ANTES de enviar, então repetir a chamada nunca manda duas vezes.
//
// Quem chama: a publicação da novidade (route /api/admin/forum, ação release), o botão manual (announce_batch)
// e a rotina /api/internal/forum-announce (sobra de fila que não coube no tempo da publicação).
import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendPushToUser } from '@/lib/serverPush'

export type AnnounceResult = { version: string | null; sent: number; remaining: number }

export async function announceRelease(
    releaseId: string,
    opts: { enqueue?: boolean; budgetMs?: number } = {},
): Promise<AnnounceResult> {
    const { data: rel, error: relError } = await supabaseAdmin
        .from('forum_releases').select('version, title, summary').eq('id', releaseId).maybeSingle()
    if (relError) throw new Error(relError.message)
    if (!rel) throw new Error('Novidade não encontrada.')

    if (opts.enqueue !== false) {
        const { error } = await supabaseAdmin.rpc('admin_forum_announce', { p_release: releaseId })
        if (error) throw new Error(error.message)
    }

    // cabe no tempo do servidor: manda lotes até acabar a fila ou estourar o orçamento; o resto fica na fila
    const started = Date.now()
    const budget = opts.budgetMs ?? 40_000
    let sent = 0
    while (Date.now() - started < budget) {
        const { data: ids, error } = await supabaseAdmin.rpc('admin_forum_announce_claim', { p_release: releaseId, p_limit: 100 })
        if (error) throw new Error(error.message)
        const batch = (ids || []) as string[]
        if (batch.length === 0) break
        const payload = {
            title: `Novidade no iUser · ${rel.version}`,
            body: `${rel.title}${rel.summary ? ` — ${rel.summary}` : ''}`.slice(0, 220),
            url: '/forum',
            tag: `app-update-${rel.version}`,
        }
        const results = await Promise.allSettled(batch.map((uid) => sendPushToUser(uid, payload)))
        sent += results.reduce((n, r) => n + (r.status === 'fulfilled' ? r.value.sent : 0), 0)
    }

    const { data: remaining, error: remError } = await supabaseAdmin.rpc('admin_forum_announce_remaining', { p_release: releaseId })
    if (remError) throw new Error(remError.message)
    return { version: rel.version, sent, remaining: remaining ?? 0 }
}

// Versões com fila pendente (para a rotina de sobra).
export async function releasesWithPendingAnnounce(limit = 20): Promise<string[]> {
    const { data, error } = await supabaseAdmin
        .from('update_announcement_queue').select('release_id').is('sent_at', null).limit(500)
    if (error) throw new Error(error.message)
    return [...new Set((data || []).map((r: { release_id: string }) => r.release_id))].slice(0, limit)
}
