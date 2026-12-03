// /api/anuncio-entrada — "Anuncie sua entrada" (perfil, loja ou veículo do próprio dono). Um envio por minuto.
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { buildAnnouncement, processNextAnnouncement, announcementStatus, KINDS, type AnnounceKind } from '@/lib/anuncioEntrada'

export const maxDuration = 60
const NO_STORE = { 'Cache-Control': 'no-store' }

async function userFromToken(req: Request): Promise<string | null> {
    const token = (req.headers.get('authorization') || '').replace('Bearer ', '')
    if (!token) return null
    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    return user?.id ?? null
}

/** GET ?kind=&subjectId=: situação do anúncio (e manda o próximo da fila, se for a vez dele). */
export async function GET(req: Request) {
    const uid = await userFromToken(req)
    if (!uid) return NextResponse.json({ error: 'Entre na sua conta.' }, { status: 401, headers: NO_STORE })
    const url = new URL(req.url)
    const kind = url.searchParams.get('kind') as AnnounceKind
    const subjectId = url.searchParams.get('subjectId') || ''
    if (!KINDS.includes(kind)) return NextResponse.json({ error: 'Tipo inválido.' }, { status: 400, headers: NO_STORE })
    if (!(await buildAnnouncement(kind, subjectId, uid))) return NextResponse.json({ error: 'Não é seu.' }, { status: 403, headers: NO_STORE })
    await processNextAnnouncement().catch((e) => console.error('[anuncio-entrada] fila', e))
    return NextResponse.json(await announcementStatus(kind, subjectId), { headers: NO_STORE })
}

/** POST {kind, subjectId}: entra na fila (uma vez por perfil, loja ou veículo). */
export async function POST(req: Request) {
    const uid = await userFromToken(req)
    if (!uid) return NextResponse.json({ error: 'Entre na sua conta.' }, { status: 401, headers: NO_STORE })
    const b = (await req.json().catch(() => ({}))) as { kind?: string; subjectId?: string }
    const kind = b.kind as AnnounceKind
    const subjectId = String(b.subjectId || '')
    if (!KINDS.includes(kind)) return NextResponse.json({ error: 'Tipo inválido.' }, { status: 400, headers: NO_STORE })
    const ann = await buildAnnouncement(kind, subjectId, uid)
    if (!ann) return NextResponse.json({ error: 'Não é seu.' }, { status: 403, headers: NO_STORE })
    const { error } = await supabaseAdmin.from('signup_announcements').insert({ kind, subject_id: subjectId, owner_id: uid, title: ann.title, body: ann.body, url: ann.url })
    if (error && error.code !== '23505') return NextResponse.json({ error: 'Não foi possível anunciar agora.' }, { status: 500, headers: NO_STORE })
    await processNextAnnouncement().catch((e) => console.error('[anuncio-entrada] fila', e))
    return NextResponse.json(await announcementStatus(kind, subjectId), { headers: NO_STORE })
}
