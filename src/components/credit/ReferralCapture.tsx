'use client'
// Quem trouxe a pessoa: guarda o PRIMEIRO toque (perfil, loja, catálogo, produto, QR ou ?ref=) por 30 dias
// e, quando a pessoa entra, pede ao banco para atribuir (register_customer_source). Só o banco decide.
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'

const KEY = 'iuser_ref'
const TTL_MS = 30 * 24 * 60 * 60 * 1000
// Primeiro trecho do endereço que NÃO é perfil/loja (páginas do próprio app).
const RESERVED = new Set([
    'login', 'cadastrar', 'convite', 'comprar', 'lojas', 'produtos', 'social', 'flash', 'radar', 'canal-do-motorista',
    'carrinho', 'itens', 'conversas', 'explorar', 'convidados', 'forum', 'api', 'img', 'pedir-motorista', 'aceitar-corridas',
    'entregas', 'ganhos', 'painel-perfil', 'painel-loja', 'editar-loja', 'compromissos', 'imoveis', 'anunciar-imovel',
    'meus-imoveis', 'digitais', 'chamar', 'comunidade', 'procurar-servico', 'solicitar-servico', 'servicos-disponiveis',
    'termos', 'privacidade', 'resgatar', 'administrador', 'manual', 'minhas-compras-digitais', 'atividade', 'perfil',
    'meus-servicos', 'acompanhar-corrida', 'paginateste', 'tres-telas', 'dev-login', 'veiculo', 'configuracoes', 'ajuda',
])
const SRC = new Set(['perfil', 'veiculo', 'catalogo', 'qr', 'cartao', 'produto', 'outro'])

type Touch = { ref: string; src: string; store: string | null; at: number }

function readTouch(): Touch | null {
    try {
        const raw = localStorage.getItem(KEY)
        if (!raw) return null
        const t = JSON.parse(raw) as Touch
        if (!t?.ref || Date.now() - t.at > TTL_MS) { localStorage.removeItem(KEY); return null }
        return t
    } catch { return null }
}

// Lê o endereço atual e devolve quem trouxe e por qual porta (ou null se não há quem trouxe).
export function touchFromLocation(pathname: string, params: URLSearchParams): Omit<Touch, 'at'> | null {
    const parts = pathname.split('/').filter(Boolean)
    const first = parts[0] || ''
    const explicit = params.get('ref')
    const ref = explicit || (first && !RESERVED.has(first) ? first : '')
    if (!ref) return null
    let src = params.get('src') || ''
    if (!SRC.has(src)) {
        if (params.has('mesa')) src = 'qr'
        else if (parts[1] === 'catalogo') src = 'catalogo'
        else if (parts.length >= 2) src = 'produto'
        else src = 'perfil'
    }
    // O primeiro trecho pode ser uma loja: o banco confere qual é (loja antes de perfil).
    return { ref, src, store: first && !RESERVED.has(first) ? first : null }
}

export default function ReferralCapture() {
    const pathname = usePathname() || '/'

    useEffect(() => {
        if (typeof window === 'undefined') return
        const here = touchFromLocation(pathname, new URLSearchParams(window.location.search))
        // Primeiro toque vence: só grava se ainda não há um válido guardado.
        if (here && !readTouch()) {
            localStorage.setItem(KEY, JSON.stringify({ ...here, at: Date.now() }))
        }

        const tryAttribute = async () => {
            const t = readTouch()
            if (!t) return
            const { data: session } = await supabase.auth.getSession()
            if (!session.session) return
            const { data, error } = await supabase.rpc('register_customer_source', {
                p_ref: t.ref, p_src: t.src, p_store_slug: t.store,
            })
            if (error) return
            const reason = (data as { reason?: string } | null)?.reason
            // Já tratada (atribuída, já tinha, não é nova, é a própria pessoa, link inválido): não guarda mais.
            if (reason && reason !== 'not_logged') localStorage.removeItem(KEY)
        }
        tryAttribute()
        const { data: sub } = supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_IN') tryAttribute() })
        return () => sub.subscription.unsubscribe()
    }, [pathname])

    return null
}
