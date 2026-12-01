// src/app/api/client-error/route.ts — recebe erros que aconteceram no navegador (auditoria de 30/11/2026, item A3).
// Vai para os logs do servidor (Vercel), para a equipe ver o que quebrou. Não grava nada no banco e não guarda dados pessoais:
// só a mensagem, o início da pilha de chamadas e o CAMINHO da página (sem a query string, que pode ter dados).
// Limitado por IP (rate limit do banco) e com tamanho máximo, para ninguém encher os logs.
import { NextResponse } from 'next/server'
import { clientIp } from '@/lib/rateLimit'
import { rateLimitShared } from '@/lib/rateLimitShared'

export const runtime = 'nodejs'

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

export async function POST(req: Request) {
    const ip = clientIp(req)
    if (!(await rateLimitShared(`client-error:${ip}`, 30, 60_000)) || !(await rateLimitShared(`client-error-day:${ip}`, 500, 86_400_000))) {
        return new NextResponse(null, { status: 429 })
    }
    let body: Record<string, unknown> = {}
    try { body = await req.json() } catch { return new NextResponse(null, { status: 400 }) }
    let path = ''
    try { path = new URL(clip(body.url, 500), 'https://x.invalid').pathname } catch { path = '' }
    console.error('[erro no navegador]', JSON.stringify({
        message: clip(body.message, 500),
        stack: clip(body.stack, 1200),
        digest: clip(body.digest, 100),
        path: path.slice(0, 200),
    }))
    return new NextResponse(null, { status: 204 })
}
