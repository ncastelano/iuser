// GET/POST /api/dev/speed — só no ambiente LOCAL de desenvolvimento: a velocidade dos simuladores de corrida (1×, 2×, 5×, 10× ou 20×),
// escolhida no botão flutuante da tela. Grava ~/.iuser-sim/speed; os scripts (drive-ride.py, candidatos-corrida.py) leem a cada passo.
// Em qualquer outro ambiente: 404.
import { NextResponse } from 'next/server'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { isLocalDevOnly } from '@/lib/devOnly'

export const dynamic = 'force-dynamic'

const DIR = path.join(os.homedir(), '.iuser-sim')
const FILE = path.join(DIR, 'speed')
// existe enquanto a simulação de corrida está LIGADA (criado ao ligar, apagado ao desligar); o conteúdo é a hora em que ligou
const LIGADA = path.join(DIR, 'corrida-ligada')
const OPCOES = [1, 2, 5, 10, 20]

async function atual(): Promise<number> {
    try {
        const v = Number((await readFile(FILE, 'utf8')).trim())
        return OPCOES.includes(v) ? v : 1
    } catch { return 1 }
}

export async function GET() {
    if (!isLocalDevOnly()) return new NextResponse(null, { status: 404 })
    let on = false
    let since: string | null = null
    try { since = (await readFile(LIGADA, 'utf8')).trim() || 'on'; on = true } catch { /* desligada */ }
    return NextResponse.json({ speed: await atual(), options: OPCOES, on, since })
}

export async function POST(req: Request) {
    if (!isLocalDevOnly()) return new NextResponse(null, { status: 404 })
    const body = await req.json().catch(() => ({}))
    const v = Number(body?.speed)
    if (!OPCOES.includes(v)) return NextResponse.json({ ok: false, error: 'velocidade inválida' }, { status: 400 })
    await mkdir(DIR, { recursive: true })
    await writeFile(FILE, String(v))
    return NextResponse.json({ ok: true, speed: v, options: OPCOES })
}
