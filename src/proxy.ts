// proxy.ts
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { canonicalFromLegacy } from '@/versions/resolve'

const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// ===== ROTAS QUE DEVEM SER IGNORADAS PELO PROXY =====
const IGNORED_ROUTES = [
    '/',
    '/homepage',
    '/todas-as-pessoas',
    '/carrinho',
    '/conversas',
    '/produtos',
    '/servicos-disponiveis',
    '/criar-loja',
    '/criar-desapego',
    '/criar-loja-com-cadastro',
    '/login',
    '/registro',
    '/cadastrar',
    '/cadastro',
    '/recuperar-senha',
    '/404',
    '/500',
    '/lojas-em-destaque',
    '/compromissos',
    '/compromissos/agendar',
    '/convite',
    '/pedidos',
    '/radar',
    '/social',
    '/comunidade',
    '/pedir-motorista',
    '/solicitar-servico',
    '/procurar-servico',
    '/aceitar-corridas',
    '/painel-motorista', // só redireciona para /canal-do-motorista (o painel mora dentro do Canal desde 16/11/2026)
    '/saldo', // Saldo iUser (antes Comissões em /comissoes): missões de crédito, carteira, rede e saque
    '/comissoes', // endereço antigo: só redireciona para /saldo
    '/convidados', // endereço antigo: só redireciona para /saldo
    '/missoes', // Missões do iUser: progresso e XP por trilha (versions/v3/screens/MissoesScreen)
    '/forum', // Fórum do iUser: novidades das versões e ideias com votos
    '/resgatar', // cartão de crédito do iUser (QR do cartão impresso): confere o código e guarda para o carrinho
    '/privacidade', // Política de Privacidade (estava fora da lista: em produção dava 404 — exigida pela Google Play e pela Meta)
    '/termos', // Termos de Uso (o cadastro manda aceitar; não existia)
    '/painel-prestador',
    '/minhas-corridas',
    '/planos',
    '/planos/pos-pago',
    '/planos/pre-pago',
    '/meus-servicos',
    '/minhas-compras-digitais',
    '/digitais',
    '/administrador',
    '/aceitar-corridas/mapa',
    '/pedir-motorista/escolher-local',
    '/modeloinicial', // endereço antigo da home da 3.0: só redireciona para `/`
    '/modoprestador',
    '/painel-perfil',
    '/comprar',
    '/imoveis', // aluguel de imóveis (3.0): busca
    '/anunciar-imovel',
    '/meus-imoveis',
    '/flash', // feed de pessoas em tela cheia (3.0)
    '/entregas', // central de entregas do motorista (3.0)
    '/ganhos', // Ganhos do motorista (aba da barra do modo motorista, 3.0)
    '/canal-do-motorista', // Canal do Motorista: corridas abertas, quanto pagam e os atalhos de quem dirige (página só da 3.0)
    '/atividade', // Atividade (aba da barra da 3.0): pedidos, carrinho e biblioteca; as conversas são a página /conversas
    '/tres-telas', // ferramenta de desenvolvimento (só local): observação em 3 telas
    '/paginateste', // laboratório da navbar (página de teste, sem link no app)
    '/painel-teste', // laboratório do novo painel da loja (3.0; página de teste, sem link no app)
    '/dev-login', // ferramenta de desenvolvimento (só local): entra com a conta de teste
]

// ===== PREFIXOS IGNORADOS =====
const IGNORED_PREFIXES = [
    '/_next',
    '/api',
    '/outdoor/', // lista completa de cada Outdoor (/outdoor/lojas, /outdoor/pessoas...)
    '/s/', // encurtador de links (iuser.com.br/s/<code>) — não é slug de perfil/loja
    '/entregador/', // link do entregador (iuser.com.br/entregador/<token>) — não é slug de perfil/loja
    '/acompanhar-corrida/', // link de acompanhar corrida (iuser.com.br/acompanhar-corrida/<id>) — não é slug de perfil/loja
    '/compromissos/', // agenda de um perfil/loja (iuser.com.br/compromissos/<slug>) — o 1º segmento não é slug de perfil/loja
    '/compromisso/', // link de um agendamento compartilhado (iuser.com.br/compromisso/<id>)
    '/editar-loja/', // editar uma loja (iuser.com.br/editar-loja/<storeSlug>) — 1º segmento não é slug de perfil/loja
    '/painel-loja/', // painel de uma loja (iuser.com.br/painel-loja/<storeSlug>) — o 1º segmento não é slug de perfil/loja
    '/veiculo/', // página de um veículo (rota interna; o endereço público é iuser.com.br/<vehicleSlug>)
    '/img/', // proxy de imagens (iuser.com.br/img/<bucket>/<arquivo>) -> Storage do Supabase com cache da Vercel (next.config.js rewrites)
    '/chamar/', // chamar UM motorista (iuser.com.br/chamar/<@ do motorista>) — o 1º segmento não é slug de perfil/loja
    '/imoveis/', // página de um imóvel (iuser.com.br/imoveis/<slug>) — o 1º segmento não é slug de perfil/loja
    '/homepage/', // páginas da v4 (iuser.com.br/homepage/<rota>) — o 1º segmento não é slug de perfil/loja
]

// ===== EXTENSÕES IGNORADAS =====
const IGNORED_EXTENSIONS = [
    '.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp',
    '.css', '.js', '.json', '.ico', '.txt', '.xml', '.webmanifest',
]

// ===== CATEGORIAS VÁLIDAS =====
const CATEGORIAS_VALIDAS = [
    'alimentacao',
    'saude',
    'moda',
    'casa',
    'eletronicos',
    'servicos',
    'pets',
    'transporte',
    'social',
]

// ===== ROTAS DE LOJA QUE NÃO PRECISAM DE VALIDAÇÃO =====
const STORE_ROUTES = [
    '/criar-produto',
    '/editar-produto',
    '/editar-loja',
    '/produtos',
    '/pedidos',
    '/configuracoes',
    '/funcionarios',
    '/agendamentos',
    '/publicacoes',
    '/dashboard',
    '/compromissos',
    '/compromissos/agendar', // <-- ROTA ADICIONADA
]

// ===== ROTAS DE PERFIL =====
const PROFILE_ROUTES = [
    '/editar-perfil',
    '/configuracoes',
    '/pedidos',
    '/avaliacoes',
]

// ===== ROTAS PÚBLICAS ESPECIAIS (NÃO SÃO PERFIS/LOJAS) =====
const PUBLIC_ROUTES = [
    '/publicacoes',  // Rota de listagem de publicações
]

// ===== PREFIXOS DE ROTAS PÚBLICAS =====
const PUBLIC_ROUTE_PREFIXES = [
    '/publicacoes/',  // Todas as rotas que começam com /publicacoes/
    '/comunidade/',  // Todas as rotas que começam com /comunidade/
]

// Banco indisponível de verdade (cota do Supabase = 402, limite = 429, queda = 5xx ou falha de rede = status 0). Erro comum de consulta
// (ex.: ilike com várias linhas) NÃO é queda e continua valendo como "não achou".
function dbUnavailable(...results: Array<{ error: unknown; status: number }>): boolean {
    return results.some((r) => !!r.error && (r.status === 402 || r.status === 429 || r.status >= 500 || r.status === 0))
}

/** `/?view=perfil&secao=rede` → `/painel-perfil?secao=rede` etc. (links da home 2.0 guardados em avisos, e-mails e favoritos) */
function legacyViewTarget(view: string, params: URLSearchParams): string | null {
    const secao = params.get('secao')
    switch (view) {
        case 'login': return '/login'
        case 'cadastro': case 'cadastrar': return '/cadastrar'
        case 'perfil': return secao === 'rede' ? '/saldo' : '/painel-perfil' + (secao ? `?secao=${encodeURIComponent(secao)}` : '')
        case 'loja': { const st = params.get('store'); return st ? `/painel-loja/${encodeURIComponent(st)}` : '/' }
        case 'criar-loja': return '/criar-loja'
        default: return '/'
    }
}

// ===== CACHE EM MEMÓRIA =====
const cache = new Map<string, { type: 'profile' | 'store' | 'category' | 'product' | 'vehicle'; slug: string; timestamp: number }>()
const CACHE_TTL = 60 * 1000 // 60 segundos

function getFromCache(slug: string) {
    const cached = cache.get(slug)
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        return cached
    }
    return null
}

function setCache(slug: string, type: 'profile' | 'store' | 'category' | 'product' | 'vehicle') {
    cache.set(slug, { type, slug, timestamp: Date.now() })
}

export async function proxy(request: NextRequest) {
    const url = request.nextUrl.clone()
    const pathname = url.pathname

    // Proxy de imagens (src/app/img/[...path]/route.ts): passa direto, sem log nem resolução de versão (roda a cada foto)
    if (pathname.startsWith('/img/')) return NextResponse.next()

    console.log(`[Proxy] Processando: ${pathname}`)

    // --- 0a. Links antigos da home 2.0 (/?view=...): a 2.0 foi aposentada em 14/11/2026; levam à página da 3.0 que faz o mesmo ---
    const legacyView = pathname === '/' ? url.searchParams.get('view') : null
    if (legacyView) {
        const to = legacyViewTarget(legacyView, url.searchParams)
        if (to) return NextResponse.redirect(new URL(to, request.url))
    }

    // --- 0. Endereços internos antigos da 3.0 (/v3, /v3/carrinho...): as páginas moram no endereço de verdade desde 16/11/2026 ---
    const legacy = canonicalFromLegacy(pathname)
    if (legacy) {
        const back = request.nextUrl.clone()
        back.pathname = legacy
        return NextResponse.redirect(back)
    }

    // --- 1. Verificar se é uma rota ignorada exata ---
    if (IGNORED_ROUTES.includes(pathname)) {
        console.log(`[Proxy] Rota ignorada: ${pathname}`)
        return NextResponse.next()
    }

    // --- 2. Verificar se começa com prefixos ignorados ---
    if (IGNORED_PREFIXES.some(prefix => pathname.startsWith(prefix))) {
        console.log(`[Proxy] Prefixo ignorado: ${pathname}`)
        return NextResponse.next()
    }

    // --- 3. Verificar se termina com extensões de arquivo ---
    if (IGNORED_EXTENSIONS.some(ext => pathname.endsWith(ext))) {
        console.log(`[Proxy] Extensão ignorada: ${pathname}`)
        return NextResponse.next()
    }

    // --- 4. Remover trailing slash se existir ---
    const cleanPath = pathname.replace(/\/$/, '')
    const segments = cleanPath.split('/').filter(Boolean)

    if (segments.length === 0) {
        return NextResponse.next()
    }

    // --- 5. VERIFICAR ROTAS PÚBLICAS PRIMEIRO ---
    // Isso evita que /publicacoes/seja-interpretado como perfil/loja

    // Rota exata pública
    if (PUBLIC_ROUTES.includes(pathname)) {
        console.log(`[Proxy] Rota pública: ${pathname} ✅`)
        return NextResponse.next()
    }

    // Prefixo de rota pública
    if (PUBLIC_ROUTE_PREFIXES.some(prefix => pathname.startsWith(prefix))) {
        console.log(`[Proxy] Rota pública com prefixo: ${pathname} ✅`)
        return NextResponse.next()
    }

    // --- 6. ROTA ESPECIAL: /lojas/[categoria] ---
    if (segments[0] === 'lojas') {
        if (segments.length >= 2) {
            const categoriaSlug = segments[1]

            if (CATEGORIAS_VALIDAS.includes(categoriaSlug)) {
                console.log(`[Proxy] Categoria válida: ${categoriaSlug} ✅`)
                setCache(categoriaSlug, 'category')
                return NextResponse.next()
            }

            console.log(`[Proxy] Categoria não encontrada: ${categoriaSlug} ❌`)
            const notFoundUrl = request.nextUrl.clone()
            notFoundUrl.pathname = '/404'
            return NextResponse.rewrite(notFoundUrl)
        }

        console.log(`[Proxy] Rota /lojas permitida`)
        return NextResponse.next()
    }

    // --- 7. ROTA COM 2+ SEGMENTOS: /{ownerSlug}/{productSlug} ---
    if (segments.length >= 2) {
        const firstSegment = segments[0]
        const secondSegment = segments[1]
        const restPath = segments.length > 2 ? `/${segments.slice(2).join('/')}` : ''

        // Slugs sao globalmente unicos (profile/loja/produto nunca colidem), entao
        // qualquer tipo ja em cache resolve a rota sem tocar no banco de novo.
        const cached = getFromCache(firstSegment)
        let isProfile = cached?.type === 'profile'
        let isStore = cached?.type === 'store'

        if (!cached) {
            // Roda as duas checagens em paralelo em vez de uma depois da outra.
            const [profileResult, storeResult] = await Promise.all([
                supabaseAdmin.from('profiles').select('profileSlug').eq('profileSlug', firstSegment).neq('is_active', false).maybeSingle(),
                supabaseAdmin.from('stores').select('storeSlug').eq('storeSlug', firstSegment).maybeSingle(),
            ])

            if (profileResult.error) {
                console.error(`[Proxy] Erro ao verificar perfil ${firstSegment}:`, profileResult.error)
            }
            if (storeResult.error) {
                console.error(`[Proxy] Erro ao verificar loja ${firstSegment}:`, storeResult.error)
            }

            if (profileResult.data) {
                setCache(firstSegment, 'profile')
                isProfile = true
            } else if (storeResult.data) {
                setCache(firstSegment, 'store')
                isStore = true
            } else if (dbUnavailable(profileResult, storeResult)) {
                // Banco indisponível (ex.: 402 da cota, queda): NÃO sabemos se o perfil existe. Deixa a página abrir (ela mostra o aviso
                // de manutenção) em vez de mandar gente de perfis reais para o 404. Não guarda no cache.
                console.warn(`[Proxy] Consulta falhou para ${firstSegment}; liberando a rota sem decidir 404: ${pathname}`)
                return NextResponse.next()
            }
        }

        if (isProfile) {
            console.log(`[Proxy] Perfil ${firstSegment} encontrado, permitindo rota: ${pathname} ✅`)
            return NextResponse.next()
        }

        if (isStore) {
            const fullPath = `/${segments.slice(1).join('/')}`
            // Verifica se é uma rota de loja
            if (fullPath === '' || STORE_ROUTES.some(route => fullPath === route || fullPath.startsWith(route + '/'))) {
                console.log(`[Proxy] Rota de loja direta válida: ${firstSegment}${fullPath} ✅`)
                return NextResponse.next()
            }

            // Se é uma loja, permite a rota (pode ser um produto da loja)
            console.log(`[Proxy] Loja ${firstSegment} encontrada, permitindo rota: ${pathname} ✅`)
            return NextResponse.next()
        }

        // --- VERIFICA SE É UMA ROTA DE PUBLICAÇÃO ---
        // Se o primeiro segmento é "publicacoes", permite
        if (firstSegment === 'publicacoes') {
            console.log(`[Proxy] Rota de publicação: ${pathname} ✅`)
            return NextResponse.next()
        }
    }

    // --- 8. ROTA COM 1 SEGMENTO: /{slug} ---
    if (segments.length === 1) {
        const slug = segments[0]

        // Veículo: o endereço público é /<vehicleSlug>, servido internamente por /veiculo/<vehicleSlug>
        const rewriteToVehicle = () => {
            const vehicleUrl = request.nextUrl.clone()
            vehicleUrl.pathname = `/veiculo/${slug}`
            return NextResponse.rewrite(vehicleUrl)
        }

        const cached = getFromCache(slug)
        if (cached) {
            console.log(`[Proxy] ${slug} é um ${cached.type} (cache) ✅`)
            return cached.type === 'vehicle' ? rewriteToVehicle() : NextResponse.next()
        }

        // Verifica perfil, loja e veículo em paralelo (slugs sao globalmente unicos).
        const [profileResult, storeResult, vehicleResult] = await Promise.all([
            supabaseAdmin.from('profiles').select('profileSlug').eq('profileSlug', slug).neq('is_active', false).maybeSingle(),
            supabaseAdmin.from('stores').select('storeSlug').eq('storeSlug', slug).maybeSingle(),
            supabaseAdmin.from('driver_vehicles').select('vehicle_slug').ilike('vehicle_slug', slug).maybeSingle(),
        ])

        if (profileResult.error) {
            console.error(`[Proxy] Erro ao verificar perfil ${slug}:`, profileResult.error)
        }
        if (storeResult.error) {
            console.error(`[Proxy] Erro ao verificar loja ${slug}:`, storeResult.error)
        }

        if (profileResult.data) {
            setCache(slug, 'profile')
            console.log(`[Proxy] ${slug} é um perfil ✅`)
            return NextResponse.next()
        }

        if (storeResult.data) {
            setCache(slug, 'store')
            console.log(`[Proxy] ${slug} é uma loja ✅`)
            return NextResponse.next()
        }

        if (vehicleResult.data) {
            setCache(slug, 'vehicle')
            console.log(`[Proxy] ${slug} é um veículo ✅`)
            return rewriteToVehicle()
        }

        // Endereço ANTIGO de um veículo (23/11/2026: o link virou <@>-<modelo>; o anterior fica em old_slugs): leva ao novo
        {
            const { data: moved } = await supabaseAdmin.from('driver_vehicles').select('vehicle_slug').contains('old_slugs', [slug.toLowerCase()]).limit(1).maybeSingle()
            if (moved?.vehicle_slug) {
                const to = request.nextUrl.clone()
                to.pathname = `/${moved.vehicle_slug}`
                return NextResponse.redirect(to, 301)
            }
        }

        // Banco indisponível (402/queda) em alguma das consultas e nada achado: não dá para afirmar que o endereço não existe.
        // Libera a rota (a página mostra o aviso de manutenção) em vez de cair no 404. Categorias e rotas fixas continuam valendo.
        if (!CATEGORIAS_VALIDAS.includes(slug) && slug !== 'publicacoes' && dbUnavailable(profileResult, storeResult, vehicleResult)) {
            console.warn(`[Proxy] Consulta falhou para ${slug}; liberando a rota sem decidir 404`)
            return NextResponse.next()
        }

        // Verifica se é uma categoria
        if (CATEGORIAS_VALIDAS.includes(slug)) {
            console.log(`[Proxy] ${slug} é uma categoria ✅`)
            return NextResponse.next()
        }

        // Verifica se é "publicacoes"
        if (slug === 'publicacoes') {
            console.log(`[Proxy] ${slug} é rota de publicações ✅`)
            return NextResponse.next()
        }

        console.log(`[Proxy] ${slug} não encontrado ❌`)
    }

    // --- 9. Modo desenvolvimento ---
    if (process.env.NODE_ENV === 'development') {
        console.log(`[Proxy] Modo desenvolvimento: permitindo ${pathname}`)
        return NextResponse.next()
    }

    // --- 10. Se não encontrou, redireciona para 404 ---
    console.log(`[Proxy] Redirecionando para 404: ${pathname}`)
    const notFoundUrl = request.nextUrl.clone()
    notFoundUrl.pathname = '/404'
    return NextResponse.rewrite(notFoundUrl)
}

export default proxy