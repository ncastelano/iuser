'use client'
// Avisos da pessoa (profile_notifications), para o sininho da barra e a página de Avisos da v4.
// Só o TEXTO do aviso aparece (sem título): ele é a informação. Nada se perde: o aviso fica na lista
// mesmo depois de lido. Os status da faixa (pedidos, viagem, mensagens) também são gravados aqui.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, Car, Calendar, Check, MessageCircle, PackageCheck, Truck, UserPlus, Wrench, AlertCircle, type LucideIcon } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { islandEventFor } from '@/lib/islandEvents'

export type NivelAviso = 'success' | 'error' | 'info' | 'message'

export type AvisoV4 = {
    id: string
    kind: string
    criadoEm: string
    lido: boolean
    texto: string
    icone: LucideIcon
    nivel: NivelAviso
    path: string | null
    acao: string | null
    /** quem fez a ação (ex.: quem entrou pelo convite ou visitou o perfil); null quando não há ou é anônimo */
    pessoaId: string | null
}

/** Pessoa que aparece no aviso (nome, @ e foto públicos) */
export type PessoaAviso = { id: string; name: string | null; slug: string | null; avatar: string | null }

export const COR_AVISO: Record<NivelAviso, string> = {
    success: '#16a34a',
    error: '#dc2626',
    info: '#f97316',
    message: '#f97316',
}

// Destino de um aviso na v4: se a página já tem versão v4, leva para ela (mesmo endereço, com /homepage na frente).
// Páginas que ainda não têm v4 continuam no endereço de sempre (a v3) até ganharem a versão.
const PARA_V4: [string, string][] = [
    ['/conversas', '/homepage/conversas'],
    ['/radar', '/homepage/radar'],
    ['/social', '/homepage/social'],
    ['/solicitar-servico', '/homepage/solicitar-servico'],
    ['/canal-do-motorista', '/homepage/aceitar-corridas'],
    ['/painel-motorista', '/homepage/aceitar-corridas'],
    ['/painel-perfil', '/homepage/painel-perfil-completo'],
    ['/comissoes', '/homepage/saldo'],
    ['/missoes', '/homepage/missoes'],
    ['/login', '/homepage/login'],
    ['/saldo', '/homepage/saldo'],
    ['/entregas', '/homepage/entregas'],
    ['/pedir-motorista', '/homepage/pedir-motorista'],
    ['/flash', '/homepage/flash'],
    ['/imoveis', '/homepage/imoveis'],
    ['/anunciar-imovel', '/homepage/anunciar-imovel'],
    ['/meus-imoveis', '/homepage/meus-imoveis'],
    ['/criar-loja', '/homepage/criar-loja'],
    ['/aceitar-corridas', '/homepage/aceitar-corridas'],
    ['/procurar-servico', '/homepage/procurar-servico'],
    ['/comunidade', '/homepage/comunidade'],
    ['/minhas-compras-digitais', '/homepage/minhas-compras-digitais'],
]

export function caminhoV4(path: string | null | undefined): string | null {
    if (!path) return null
    if (path.startsWith('/homepage')) return path
    // carrinho e atividade viraram a página Itens da v4 (Histórico, Carrinho e Itens)
    if (path.startsWith('/carrinho') || path.startsWith('/atividade')) {
        const aba = new URLSearchParams(path.split('?')[1] ?? '').get('aba')
        if (path.startsWith('/atividade') && aba === 'conversas') return '/homepage/conversas'
        const v4 = aba === 'pedidos' || aba === 'avaliacoes' || (!aba && path.startsWith('/carrinho')) ? 'historico' : aba === 'carrinho' ? 'carrinho' : 'itens'
        return `/homepage/itens?aba=${v4}`
    }
    // o cartão iUser (QR impresso) tem a versão v4 com o mesmo ?codigo=
    if (path === '/resgatar' || path.startsWith('/resgatar?')) return '/homepage/resgatar' + (path.includes('?') ? '?' + path.split('?')[1] : '')
    // modo prestador (meus serviços publicados) tem a versão v4
    if (path === '/modoprestador' || path.startsWith('/modoprestador?')) return '/homepage/modoprestador' + (path.includes('?') ? '?' + path.split('?')[1] : '')
    // saldo iUser (convidados, missões, saque) tem a versão v4 (/convidados e o antigo /saldo)
    if (path === '/convidados' || path.startsWith('/convidados?') || path === '/saldo' || path.startsWith('/saldo?')) return '/homepage/convidados' + (path.includes('?') ? '?' + path.split('?')[1] : '')
    // o fórum (novidades, ideias e tutorial) tem a versão v4
    if (path === '/forum' || path.startsWith('/forum?')) return '/homepage/forum' + (path.includes('?') ? '?' + path.split('?')[1] : '')
    // todas as pessoas (Novos por aqui → Ver todas) tem a versão v4
    if (path === '/todas-as-pessoas' || path.startsWith('/todas-as-pessoas?')) return '/homepage/todas-as-pessoas' + (path.includes('?') ? '?' + path.split('?')[1] : '')
    // o Outdoor completo (/outdoor/<tipo>) tem a versão v4
    if (path.startsWith('/outdoor/')) return '/homepage' + path
    // chamar um motorista (/chamar/<@>) tem a versão v4
    if (path.startsWith('/chamar/')) return '/homepage' + path
    // a página do veículo (/veiculo/<slug>) tem a versão v4
    if (path.startsWith('/veiculo/')) return '/homepage' + path
    // a página Comprar tem a versão v4 (mesma rota, com o endereço da v4)
    if (path === '/comprar' || path.startsWith('/comprar?')) return '/homepage/comprar' + (path.includes('?') ? '?' + path.split('?')[1] : '')
    // painel da loja: os pedidos têm a página v4 própria; o resto (agenda, vendas, edição com ?secao=) está no painel completo
    if (path.startsWith('/painel-loja/') || path.startsWith('/editar-loja/')) {
        const [base, qs = ''] = path.split('?')
        const slug = base.replace(/^\/(painel-loja|editar-loja)\//, '').split('/')[0]
        if (path.startsWith('/painel-loja/') && base.endsWith('/pedidos')) return `/homepage/painel-loja/${slug}/pedidos` + (qs ? '?' + qs : '')
        return `/homepage/painel-loja-completo/${slug}` + (qs ? '?' + qs : '')
    }
    // pedidos antigos (/pedidos) estão no Histórico da página Itens da v4
    if (path === '/pedidos' || path.startsWith('/pedidos?')) {
        const pedido = new URLSearchParams(path.split('?')[1] ?? '').get('pedido')
        return '/homepage/itens?aba=historico' + (pedido ? `&pedido=${encodeURIComponent(pedido)}` : '')
    }
    // o endereço antigo de corridas usava ?tab=candidatos; o Canal completo usa ?aba=candidaturas
    if ((path.startsWith('/aceitar-corridas') && !path.startsWith('/aceitar-corridas/')) || path.startsWith('/painel-motorista')) {
        const [base, qs = ''] = path.split('?')
        const q = new URLSearchParams(qs)
        if (path.startsWith('/painel-motorista')) return '/homepage/aceitar-corridas' + (qs ? '?' + qs : '')
        if (q.get('tab') === 'candidatos') { q.set('aba', 'candidaturas'); q.delete('tab') }
        else if (!q.get('aba')) q.set('aba', 'solicitacoes')
        return '/homepage' + base + (q.toString() ? '?' + q.toString() : '')
    }
    // objeto e animal ainda são pedidos na tela antiga (a nova leva só pessoas)
    if (/^\/pedir-motorista\?(.*&)?tipo=(objeto|animal)(&|$)/.test(path)) return path
    for (const [de, para] of PARA_V4) {
        if (path === de || path.startsWith(de + '?') || path.startsWith(de + '/') || (de.endsWith('/') && path.startsWith(de))) return para + path.slice(de.length)
    }
    return path
}

// Tipos de aviso sem cartão próprio em lib/islandEvents: a frase em português (sem título)
const FRASE_SEM_EVENTO: Record<string, { texto: string; nivel: NivelAviso; path?: string }> = {
    service_application: { texto: 'Um profissional quer fazer o seu pedido de serviço', nivel: 'message', path: '/solicitar-servico' },
    comment_like: { texto: 'Curtiram o seu comentário', nivel: 'info' },
    comment_reply: { texto: 'Responderam ao seu comentário', nivel: 'message' },
    customer_review: { texto: 'Um cliente avaliou você', nivel: 'success' },
    follow: { texto: 'Alguém começou a seguir você', nivel: 'info' },
    invite_signup: { texto: 'Alguém entrou no iUser pelo seu convite', nivel: 'success' },
    profile_view: { texto: 'Alguém visitou o seu perfil', nivel: 'info' },
    publication_comment: { texto: 'Comentaram na sua publicação', nivel: 'message' },
    publication_like: { texto: 'Curtiram a sua publicação', nivel: 'info' },
    ride_application: { texto: 'Um motorista se candidatou à sua corrida', nivel: 'message', path: '/pedir-motorista' },
    store_product_view: { texto: 'Visitaram um produto da sua loja', nivel: 'info' },
    store_visit: { texto: 'Sua loja recebeu uma visita', nivel: 'info' },
}

// ícone de linha pelo tipo do aviso (mesmo estilo dos ícones da navbar)
function iconeDoTipo(kind: string): LucideIcon {
    if (/ride|corrida|driver/.test(kind)) return Car
    if (/delivery|entrega|dispatch/.test(kind)) return Truck
    if (/order|pedido|pickup|payment|digital/.test(kind)) return PackageCheck
    if (/appointment|agenda|compromisso|schedul/.test(kind)) return Calendar
    if (/message|chat|conversa|comment|reply/.test(kind)) return MessageCircle
    if (/follow|seguir|invite|convite/.test(kind)) return UserPlus
    if (/service|servico/.test(kind)) return Wrench
    return Bell
}

const ICONE_TOM: Record<NivelAviso, LucideIcon> = { success: Check, error: AlertCircle, info: Bell, message: MessageCircle }

type LinhaNotificacao = { id: string; kind: string; created_at: string; read_at: string | null; ref_id: string | null; actor_id: string | null; meta: Record<string, any> | null }

function descreve(n: LinhaNotificacao): AvisoV4 {
    const base = { id: n.id, kind: n.kind, criadoEm: n.created_at, lido: !!n.read_at, pessoaId: n.actor_id ?? null }
    // status da navbar gravado pelo app: o texto e o destino vêm do próprio aviso
    if (n.kind === 'status_notice') {
        const tom = n.meta?.tone
        const nivel: NivelAviso = tom === 'success' || tom === 'error' || tom === 'message' ? tom : 'info'
        return { ...base, texto: String(n.meta?.text ?? ''), icone: ICONE_TOM[nivel], nivel, path: n.meta?.path ?? null, acao: 'Abrir' }
    }
    const ev = islandEventFor({ kind: n.kind, meta: n.meta, ref_id: n.ref_id })
    if (ev) return { ...base, texto: ev.text || ev.title, icone: iconeDoTipo(n.kind), nivel: ev.level, path: ev.path, acao: ev.actionLabel }
    const sem = FRASE_SEM_EVENTO[n.kind]
    const texto = typeof n.meta?.text === 'string' && n.meta.text ? n.meta.text : (sem?.texto ?? 'Nova atividade na sua conta')
    return { ...base, texto, icone: iconeDoTipo(n.kind), nivel: sem?.nivel ?? 'info', path: sem?.path ?? null, acao: sem?.path ? 'Ver' : null }
}

export function useAvisosV4(userId: string | null | undefined) {
    const [itens, setItens] = useState<AvisoV4[]>([])
    const [pessoas, setPessoas] = useState<Record<string, PessoaAviso>>({})

    const carregar = useCallback(async () => {
        if (!userId) { setItens([]); setPessoas({}); return }
        const { data } = await supabase.from('profile_notifications')
            .select('id, kind, created_at, read_at, ref_id, actor_id, meta')
            .eq('profile_id', userId).order('created_at', { ascending: false }).limit(120)
        const linhas = (data as LinhaNotificacao[] | null) ?? []
        // quem fez a ação: nome, @ e foto (só o que é público) para mostrar no aviso e abrir o perfil dela
        const ids = Array.from(new Set(linhas.map((l) => l.actor_id).filter((x): x is string => !!x)))
        const mapa: Record<string, PessoaAviso> = {}
        if (ids.length) {
            const { data: gente } = await supabase.from('profiles').select('id, name, profileSlug, avatar_url').in('id', ids)
            for (const g of (gente as { id: string; name: string | null; profileSlug: string | null; avatar_url: string | null }[] | null) ?? []) {
                mapa[g.id] = { id: g.id, name: g.name, slug: g.profileSlug, avatar: g.avatar_url }
            }
        }
        setPessoas(mapa)
        setItens(linhas.map(descreve))
    }, [userId])

    useEffect(() => {
        carregar()
        if (!userId) return
        const ch = supabase.channel(`avisos-v4-${userId}-${Math.random().toString(36).slice(2, 8)}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'profile_notifications', filter: `profile_id=eq.${userId}` }, () => { carregar() })
            .subscribe()
        const t = setInterval(carregar, 30_000)
        return () => { clearInterval(t); supabase.removeChannel(ch) }
    }, [userId, carregar])

    const marcarLidos = useCallback(async () => {
        await supabase.rpc('mark_notifications_read', { p_ids: null })
        setItens((prev) => prev.map((a) => ({ ...a, lido: true })))
    }, [])

    // marca UM aviso como lido (o X do card ou deslizar para a esquerda): ele continua na página de Avisos
    const marcarLido = useCallback(async (id: string) => {
        await supabase.rpc('mark_notifications_read', { p_ids: [id] })
        setItens((prev) => prev.map((a) => (a.id === id ? { ...a, lido: true } : a)))
    }, [])

    // apaga avisos da lista (o botão de lixeira e "Apagar lidos"); devolve quantos o banco apagou
    const apagar = useCallback(async (ids: string[]) => {
        if (!ids.length) return 0
        const { data, error } = await supabase.rpc('delete_my_notifications', { p_ids: ids })
        if (error) return -1
        setItens((prev) => prev.filter((a) => !ids.includes(a.id)))
        return Number(data ?? 0)
    }, [])

    const naoLidos = itens.filter((a) => !a.lido)
    // a cor do sininho é a do aviso não lido mais recente (verde = deu certo, vermelho = problema, laranja = o resto)
    const cor = naoLidos.length ? COR_AVISO[naoLidos[0].nivel] : '#f97316'
    return { itens, pessoas, naoLidos: naoLidos.length, naoLidosLista: naoLidos, cor, marcarLidos, marcarLido, apagar, recarregar: carregar }
}

/**
 * Para onde leva o aviso, pensando em quem fez a ação:
 * - entrou pelo convite → o perfil de quem entrou;
 * - visitou o perfil → a lista de visitantes do painel, com a visita destacada (anônimo cai na lista sem destaque).
 */
export function destinoDoAviso(a: AvisoV4, pessoa: PessoaAviso | null, quando: string): string | null {
    if (a.kind === 'invite_signup') return pessoa?.slug ? `/homepage/perfil/${pessoa.slug}` : null
    if (a.kind === 'profile_view') {
        const q = new URLSearchParams()
        if (a.pessoaId) q.set('quem', a.pessoaId)
        q.set('quando', quando)
        return `/homepage/painel-perfil/visitantes?${q.toString()}`
    }
    return a.path
}

/** Grava os status da faixa (pedidos, viagem, mensagens) como avisos da pessoa. O banco não repete o mesmo texto no mesmo dia. */
export function useGravarStatusV4(userId: string | null | undefined, status: { text: string; color: string; path: string | null }[]) {
    const vistos = useRef<Set<string>>(new Set())
    const chave = status.map((s) => s.text).join('|')
    useEffect(() => {
        if (!userId) return
        for (const s of status) {
            if (vistos.current.has(s.text)) continue
            vistos.current.add(s.text)
            const tom: NivelAviso = s.color === '#16a34a' ? 'success' : s.color === '#dc2626' ? 'error' : 'info'
            supabase.rpc('record_status_notice', { p_text: s.text, p_path: s.path, p_tone: tom }).then(() => undefined)
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, chave])
}
