// GET /api/digital/open?item=<id>[&download=1] — entrega o link de UM item de produto digital.
// Roda como a própria pessoa (cookies de sessão): get_digital_item_access só libera se a aula é grátis ou se ela comprou (pedido pago) ou é a dona do produto.
// O arquivo mora em um bucket PRIVADO; aqui o servidor assina um link que vale 1 hora. Link externo (https) volta como está.
import { NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { readR2Config, isSafeR2Key, r2PresignGet } from '@/lib/r2'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: Request) {
    const url = new URL(req.url)
    const item = url.searchParams.get('item') || ''
    if (!UUID.test(item)) return NextResponse.json({ error: 'Item inválido' }, { status: 400 })
    const supabase = await createServerSupabase()
    await supabase.auth.getSession()
    const { data, error } = await supabase.rpc('get_digital_item_access', { p_item: item })
    if (error) return NextResponse.json({ error: 'Não foi possível conferir o acesso' }, { status: 400 })
    const a = data as { allowed: boolean; reason?: string; kind: string; title: string; storage_path: string | null; bucket?: string; file_name?: string | null; external_url: string | null; mime_type: string | null } | null
    if (a?.reason === 'hidden') return NextResponse.json({ error: 'Este conteúdo foi retirado do ar pelo iUser.' }, { status: 403 })
    if (!a?.allowed) return NextResponse.json({ error: 'Você ainda não tem acesso a este conteúdo. Ele abre quando a loja confirma o seu pagamento.' }, { status: 403 })
    const headers = { 'Cache-Control': 'no-store' }
    if (a.external_url) return NextResponse.json({ url: a.external_url, kind: a.kind, title: a.title, mime_type: null, external: true }, { headers })
    if (!a.storage_path) return NextResponse.json({ error: 'Item sem arquivo' }, { status: 404 })
    // programa sempre vem como download (o arquivo é um instalável, não abre no navegador)
    const download = url.searchParams.get('download') === '1' || a.kind === 'app'
    // conta o download do programa (1 por pessoa por dia; só o servidor conta)
    if (a.kind === 'app' && url.searchParams.get('download') === '1') {
        const { data: u } = await supabase.auth.getUser()
        if (u?.user?.id) { try { await supabaseAdmin.rpc('track_digital_download', { p_item: item, p_profile: u.user.id }) } catch { /* contar nunca atrapalha baixar */ } }
    }
    const fileName = (a.file_name || a.storage_path.split('/').pop()?.replace(/^\d+-/, '') || 'arquivo').slice(0, 200)
    // o arquivo está no R2 PRIVADO do digital: link assinado de 1 hora (só depois de o banco liberar o acesso, acima). O bucket nunca tem domínio público.
    if (a.bucket === 'iuser-digital') {
        const cfg = readR2Config(process.env, 'digital')
        if (!cfg || !isSafeR2Key(a.storage_path)) return NextResponse.json({ error: 'O armazenamento deste arquivo está indisponível agora. Tente de novo em instantes.' }, { status: 503 })
        return NextResponse.json({ url: r2PresignGet(cfg, a.storage_path, { expiresSec: 3600, downloadName: download ? fileName : undefined }), kind: a.kind, title: a.title, mime_type: a.mime_type, external: false }, { headers })
    }
    const { data: signed, error: e2 } = await supabaseAdmin.storage.from(['digital-files', 'digital-music', 'digital-apps'].includes(a.bucket || '') ? a.bucket! : 'digital-files').createSignedUrl(a.storage_path, 3600, download ? { download: fileName } : undefined)
    if (e2 || !signed?.signedUrl) return NextResponse.json({ error: 'Não foi possível abrir o arquivo' }, { status: 500 })
    return NextResponse.json({ url: signed.signedUrl, kind: a.kind, title: a.title, mime_type: a.mime_type, external: false }, { headers })
}
