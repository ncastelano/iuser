// app/api/internal/forum-announce/route.ts
//
// Rotina de SOBRA do aviso de atualização do Fórum (regra do dono, 08/12/2026): a publicação já manda o push para todo
// mundo; se a fila não coube no tempo dela, esta rotina termina o envio. Chamada pelo Vercel Cron com
// `Authorization: Bearer <CRON_SECRET>`. FALHA FECHADA, igual à limpeza de uploads: sem CRON_SECRET = 503, senha errada = 401.
import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { announceRelease, releasesWithPendingAnnounce } from '@/lib/forumAnnounce'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function authorized(req: Request, secret: string): boolean {
    const given = Buffer.from(req.headers.get('authorization') || '')
    const want = Buffer.from(`Bearer ${secret}`)
    return given.length === want.length && timingSafeEqual(given, want)
}

export async function GET(req: Request) {
    const secret = process.env.CRON_SECRET || ''
    if (secret.length < 16) return NextResponse.json({ error: 'Rotina não configurada' }, { status: 503 })
    if (!authorized(req, secret)) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    try {
        const started = Date.now()
        const results: { version: string | null; sent: number; remaining: number }[] = []
        for (const releaseId of await releasesWithPendingAnnounce()) {
            const left = 50_000 - (Date.now() - started)
            if (left < 5_000) break
            results.push(await announceRelease(releaseId, { enqueue: false, budgetMs: left }))
        }
        return NextResponse.json({ results }, { headers: { 'Cache-Control': 'no-store' } })
    } catch (e: any) {
        return NextResponse.json({ error: e?.message || 'falhou' }, { status: 500 })
    }
}
