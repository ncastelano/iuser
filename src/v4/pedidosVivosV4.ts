'use client'
// Corridas "vivas" da v4: a corrida que EU pedi (cliente) e a que EU aceitei (motorista), carregadas UMA vez na moldura
// (FrameV4), para a barra saber da corrida em qualquer página. O card da home só mostra; a barra mostra o ícone quando o card sai da tela.
// Lê: ride_requests (COLUNAS) e ride_applications/profiles/driver_vehicles dos candidatos. Não grava (o escolher fica no card).
import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { RIDE_CHANGED_EVENT } from '@/lib/rideEvents'

export type Candidato = { appId: string; nome: string; nota: number | null; carro: string | null; precos: number[]; preco: number | null; foto: string | null; tipo?: 'carro' | 'moto' | 'bicicleta' | null }

export type Corrida = {
    id: string
    status: string
    origem: string | null
    destino: string | null
    preco: number | null
    km: number | null
    minutos: number | null
    pagamento: string | null
    enRoute: boolean
    arrived: boolean
    started: boolean
    candidatos: Candidato[]
    /** preço fechado: 'called' chamando um carro, 'declined' o carro não vem, 'open' aberta aos motoristas; null = pedido antigo, com candidatura */
    direta?: 'called' | 'declined' | 'open' | null
}

export interface Rect { left: number; top: number; width: number; height: number }

/** Um voo entre o card e o ícone da barra: 'saida' = o card vira ícone; 'entrada' = o ícone volta a ser card. */
export interface Voo { tipo: 'saida' | 'entrada'; de?: Rect }

interface Estado {
    /** a corrida que eu pedi e ainda está aberta (cliente) */
    pedido: Corrida | null
    /** a corrida que eu aceitei como motorista e ainda não concluí */
    aceita: Corrida | null
    /** quando a corrida pedida mudou pela última vez (status, motorista, candidatos): o aviso da barra segue o mais recente */
    pedidoEm: number | null
    /** o card da corrida pedida está visível na tela da home */
    cardVisivel: boolean
    /** animação em andamento entre o card e o ícone (null quando não há) */
    voo: Voo | null
    /** a última corrida que EU pedi e já foi concluída, enquanto eu não a fechar (pagar/avaliar) */
    concluida: CorridaConcluida | null
}

export type CorridaConcluida = { id: string; preco: number | null; pagamento: string | null; driverId: string | null; driverNome: string | null; avaliada: boolean }

const COLUNAS = 'id, status, origin_address, destination_address, agreed_price, offered_price, distance_km, duration_min, payment_method, driver_en_route, driver_arrived_at, ride_started_at, direct_state, direct_price'
const CHAVE_REVELAR = 'v4-revelar-pedido'

let estado: Estado = { pedido: null, aceita: null, pedidoEm: null, cardVisivel: false, voo: null, concluida: null }
let assinaturaPedido = ''
// o card já foi observado nesta sessão: só a partir daí as mudanças de visibilidade viram voo (evita voo ao carregar a página)
let cardJaObservado = false
const ouvintes = new Set<() => void>()
function ajusta(parcial: Partial<Estado>) {
    estado = { ...estado, ...parcial }
    ouvintes.forEach((f) => f())
}
function assina(f: () => void) {
    ouvintes.add(f)
    return () => { ouvintes.delete(f) }
}

/** Lê o estado das corridas (o card e a barra usam). */
export function useEstadoPedidosV4(): Estado {
    return useSyncExternalStore(assina, () => estado, () => estado)
}

const reduzMovimento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function clampRect(r: Rect): Rect {
    // o card pode ter saído pela parte de cima ou de baixo: o voo começa na borda da tela, não fora dela
    const h = Math.min(r.height, window.innerHeight)
    const top = Math.min(Math.max(r.top, 0), window.innerHeight - h)
    return { left: r.left, top, width: r.width, height: h }
}

/**
 * O card avisa se está visível (e onde ele estava). Mudou a visibilidade com a corrida aberta: a animação
 * card ⇄ ícone roda (o card encolhe e vai para a barra, ou o ícone volta a ser card).
 */
export function marcarCardVisivel(visivel: boolean, rect?: Rect) {
    if (rect) ultimoRetangulo = rect
    if (estado.cardVisivel === visivel) return
    // o voo card ⇄ ícone agora é o MorfoCorridaV4 (ele cuida da animação); aqui só se guarda a visibilidade
    cardJaObservado = true
    ajusta({ cardVisivel: visivel, voo: null })
}

/** A animação terminou: a barra passa a mostrar o ícone de verdade. */
/** Voo de saída a partir de uma área da tela: a página (ex.: pedir motorista) encolhe no botão da corrida ao trocar de aba. */
// sem `de` o voo sai do próprio card da home (quando ele está à vista)
export function iniciarVooSaida(de?: Rect) {
    ajusta({ voo: { tipo: 'saida', de } })
}

/** Onde o card estava por último (mesmo fora da tela): o voo de saída da home sai daí. */
let ultimoRetangulo: Rect | null = null
export function guardarRetangulo(r: Rect) { ultimoRetangulo = r }
export function ultimoRetanguloDoCard(): Rect | null { return ultimoRetangulo }

/** O card desmontou (a página mudou): só marca que ele não está mais na tela, sem mexer num voo em andamento. */
export function cardSaiu() {
    if (estado.cardVisivel) ajusta({ cardVisivel: false })
}

export function concluirVoo() {
    if (estado.voo) ajusta({ voo: null })
}

/** A barra pede para a home levar o card à tela (vale na próxima vez que o card aparecer). */
export function pedirRevelarPedido() {
    try { sessionStorage.setItem(CHAVE_REVELAR, '1') } catch { /* sem sessionStorage: sem rolagem automática */ }
}
/** O card consome o pedido de revelar: true uma vez. */
export function consumirRevelarPedido(): boolean {
    try {
        if (sessionStorage.getItem(CHAVE_REVELAR)) { sessionStorage.removeItem(CHAVE_REVELAR); return true }
    } catch { /* ignora */ }
    return false
}

/** Fase da corrida pedida: o texto curto e o quanto já andou (0 a 1) para o anel da barra. */
export function faseDoPedido(p: Corrida): { titulo: string; progresso: number } {
    if (p.status === 'pending' && p.direta) return { titulo: p.direta === 'called' ? 'Chamando o carro' : p.direta === 'declined' ? 'Escolha outro carro' : 'Aguardando um motorista', progresso: p.direta === 'declined' ? 0.2 : 0.4 }
    if (p.status === 'pending') return p.candidatos.length > 0 ? { titulo: 'Escolha um motorista', progresso: 0.4 } : { titulo: 'Buscando motorista', progresso: 0.2 }
    if (p.started) return { titulo: 'Em viagem', progresso: 0.95 }
    if (p.arrived) return { titulo: 'Motorista chegou', progresso: 0.85 }
    if (p.enRoute) return { titulo: 'Motorista a caminho', progresso: 0.7 }
    return { titulo: 'Motorista escolhido', progresso: 0.55 }
}

// as mesmas cores da tela de pedir motorista (estadoCor): cada etapa tem a SUA cor (lima buscando, rosa aceito,
// azul a caminho, roxo chegou, âmbar em viagem)
const COR_ACEITA = '#db2777'

/** Cor do status da corrida: o card da home e o botão flutuante seguem a etapa, como na tela de pedir motorista. */
export function corDaFase(p: Corrida): string {
    // buscando ou escolhendo motorista: lima com preto (o mesmo lima do atalho Pedir motorista)
    if (p.status === 'pending') return '#bef264'
    if (p.started) return '#eab308'   // âmbar: em viagem
    if (p.arrived) return '#7c3aed'   // roxo: chegou
    if (p.enRoute) return '#2563eb'   // azul: a caminho
    return COR_ACEITA
}

/** texto preto ou branco, o que lê melhor sobre a cor do status */
export function textoSobre(cor: string): string {
    return cor === '#7c3aed' || cor === '#2563eb' || cor === COR_ACEITA ? '#ffffff' : '#000000'
}

// Lê uma linha de ride_requests no formato do card
export function monta(d: any, candidatos: Candidato[]): Corrida {
    const preco = d.agreed_price ?? d.direct_price ?? d.offered_price
    return {
        id: d.id, status: d.status, origem: d.origin_address, destino: d.destination_address,
        preco: preco != null ? Number(preco) : null,
        km: d.distance_km != null ? Number(d.distance_km) : null,
        minutos: d.duration_min != null ? Number(d.duration_min) : null,
        pagamento: d.payment_method ?? null,
        enRoute: !!d.driver_en_route, arrived: !!d.driver_arrived_at, started: !!d.ride_started_at,
        candidatos: d.direct_state ? [] : candidatos,
        direta: d.direct_state ?? null,
    }
}

// os motoristas que se candidataram a uma corrida, com o carro, a nota e os valores que ofereceram
export async function candidatosDaCorrida(rideId: string): Promise<Candidato[]> {
    const { data: apps } = await supabase.from('ride_applications')
        .select('id, applicant_id, proposed_price, alt_prices').eq('ride_request_id', rideId).eq('status', 'pending').order('created_at')
    const lista = (apps as any[] | null) ?? []
    if (lista.length === 0) return []
    const ids = lista.map((a) => a.applicant_id)
    const [{ data: perfis }, { data: carros }] = await Promise.all([
        supabase.from('profiles').select('id, name, ratings_avg, ratings_count').in('id', ids),
        supabase.from('driver_vehicles').select('driver_id, car_brand, car_model, car_color, car_photo_url, vehicle_kind').in('driver_id', ids),
    ])
    const perfil = new Map(((perfis as any[] | null) ?? []).map((p) => [p.id, p]))
    const carro = new Map(((carros as any[] | null) ?? []).map((c) => [c.driver_id, c]))
    return lista.map((a) => {
        const p = perfil.get(a.applicant_id)
        const c = carro.get(a.applicant_id)
        const precos = [a.proposed_price, ...((a.alt_prices as any[]) ?? []).map((x) => (typeof x === 'number' ? x : Number(x?.price ?? x)))]
            .map((v) => Number(v)).filter((v) => v > 0)
        return {
            appId: a.id,
            nome: (p?.name as string) || 'Motorista',
            nota: p?.ratings_count > 0 && p?.ratings_avg != null ? Number(p.ratings_avg) : null,
            carro: c ? [c.car_brand, c.car_model, c.car_color].filter(Boolean).join(' · ') : null,
            precos: Array.from(new Set(precos)),
            // um valor só: o que o motorista propôs (o principal)
            preco: Number(a.proposed_price) > 0 ? Number(a.proposed_price) : null,
            tipo: (c?.vehicle_kind ?? null) as Candidato['tipo'],
            foto: c?.car_photo_url ? supabase.storage.from('driver-car-photos').getPublicUrl(c.car_photo_url).data.publicUrl : null,
        }
    })
}

/** Carrega e mantém as corridas vivas. Chame UMA vez, na moldura v4 (FrameV4). */
export function useCarregarPedidosVivos() {
    const { userId } = useProfile()
    useCarregarCorridaConcluida()

    // A corrida que eu pedi e ainda está aberta (cliente), com os motoristas que se candidataram
    useEffect(() => {
        if (!userId) { ajusta({ pedido: null, pedidoEm: null }); return }
        let cancelado = false
        const load = async () => {
            if (document.hidden) return
            const { data } = await supabase.from('ride_requests').select(COLUNAS)
                .eq('requester_id', userId).is('order_id', null).in('status', ['pending', 'accepted'])
                .order('created_at', { ascending: false }).limit(1).maybeSingle()
            if (cancelado) return
            if (!data) { assinaturaPedido = ''; ajusta({ pedido: null, pedidoEm: null }); return }
            const candidatos = data.status === 'pending' ? await candidatosDaCorrida(data.id) : []
            if (cancelado) return
            const nova = monta(data, candidatos)
            // a hora só muda quando algo da corrida muda (status, a caminho, chegou, iniciou, número de candidatos)
            const sig = [nova.id, nova.status, nova.enRoute, nova.arrived, nova.started, nova.candidatos.length, nova.direta].join('|')
            const mudou = sig !== assinaturaPedido
            assinaturaPedido = sig
            ajusta({ pedido: nova, pedidoEm: mudou || estado.pedidoEm == null ? Date.now() : estado.pedidoEm })
        }
        load()
        const t = setInterval(load, 15_000)
        window.addEventListener(RIDE_CHANGED_EVENT, load)
        // tempo real: cada mudança da corrida que EU pedi (status, a caminho, chegou, iniciou) relê na hora
        const canal = supabase.channel(`v4-pedido-vivo-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'ride_requests', filter: `requester_id=eq.${userId}` }, () => { void load() })
            .subscribe()
        return () => { cancelado = true; clearInterval(t); window.removeEventListener(RIDE_CHANGED_EVENT, load); void supabase.removeChannel(canal) }
    }, [userId])

    // A corrida que eu ACEITEI como motorista (ainda não concluída)
    useEffect(() => {
        if (!userId) { ajusta({ aceita: null }); return }
        let cancelado = false
        const load = async () => {
            if (document.hidden) return
            const { data } = await supabase.from('ride_requests').select(COLUNAS)
                .eq('driver_id', userId).is('order_id', null).in('status', ['accepted'])
                .order('created_at', { ascending: false }).limit(1).maybeSingle()
            if (cancelado) return
            ajusta({ aceita: data ? monta(data, []) : null })
        }
        load()
        const t = setInterval(load, 30_000)
        window.addEventListener(RIDE_CHANGED_EVENT, load)
        const canal = supabase.channel(`v4-corrida-aceita-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'ride_requests', filter: `driver_id=eq.${userId}` }, () => { void load() })
            .subscribe()
        return () => { cancelado = true; clearInterval(t); window.removeEventListener(RIDE_CHANGED_EVENT, load); void supabase.removeChannel(canal) }
    }, [userId])
}

// O aviso da navbar só mostra a corrida quando ela NÃO está no card da home e quando o ícone já pousou nele.
// Quem controla é o MorfoCorridaV4 (ida e volta); a navbar só lê.
let corridaNoAvisoVisivel = false
const ouvintesDoAviso = new Set<() => void>()
export function setCorridaNoAvisoVisivel(v: boolean) {
    if (corridaNoAvisoVisivel === v) return
    corridaNoAvisoVisivel = v
    ouvintesDoAviso.forEach((f) => f())
}
export function useCorridaNoAvisoVisivel(): boolean {
    return useSyncExternalStore(
        (cb) => { ouvintesDoAviso.add(cb); return () => { ouvintesDoAviso.delete(cb) } },
        () => corridaNoAvisoVisivel,
        () => false,
    )
}

/** o card da home já informou a própria visibilidade pelo menos uma vez nesta sessão */
export function cardJaFoiVisto(): boolean {
    return cardJaObservado
}

// ---- corrida CONCLUÍDA que a pessoa ainda não fechou (pagar e avaliar) ----
const CHAVE_FECHADA = (id: string) => `iuser_corrida_fechada_${id}`

function jaFechada(id: string): boolean {
    try { return typeof window !== 'undefined' && window.localStorage.getItem(CHAVE_FECHADA(id)) === '1' } catch { return false }
}

/** Fecha a corrida concluída. Só o botão de fechar faz isso: sair da página (navbar etc.) deixa tudo como estava. */
export function fecharCorridaConcluida(id: string) {
    try { window.localStorage.setItem(CHAVE_FECHADA(id), '1') } catch { /* sem armazenamento: fecha só nesta sessão */ }
    if (estado.concluida?.id === id) ajusta({ concluida: null })
}

/** Marca a avaliação como feita (o cartão continua aberto até a pessoa fechar). */
export function marcarCorridaAvaliada(id: string) {
    if (estado.concluida?.id === id) ajusta({ concluida: { ...estado.concluida, avaliada: true } })
}

/** Lê a última corrida concluída do passageiro (últimos 2 dias), ainda não fechada. */
export function useCarregarCorridaConcluida() {
    const { userId } = useProfile()
    useEffect(() => {
        if (!userId) { ajusta({ concluida: null }); return }
        let cancelado = false
        const load = async () => {
            if (document.hidden) return
            const desde = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString()
            const { data } = await supabase.from('ride_requests').select('id, agreed_price, offered_price, payment_method, driver_id')
                .eq('requester_id', userId).is('order_id', null).eq('status', 'completed').gte('created_at', desde)
                .order('created_at', { ascending: false }).limit(1).maybeSingle()
            if (cancelado) return
            if (!data || jaFechada(data.id)) { ajusta({ concluida: null }); return }
            const [{ data: nome }, { count }] = await Promise.all([
                data.driver_id ? supabase.from('profiles').select('name').eq('id', data.driver_id).maybeSingle() : Promise.resolve({ data: null }),
                supabase.from('ride_reviews').select('id', { count: 'exact', head: true }).eq('ride_request_id', data.id).eq('reviewer_id', userId),
            ])
            if (cancelado) return
            const preco = data.agreed_price ?? data.offered_price
            ajusta({ concluida: { id: data.id, preco: preco != null ? Number(preco) : null, pagamento: data.payment_method ?? null, driverId: data.driver_id ?? null, driverNome: (nome as { name?: string } | null)?.name ?? null, avaliada: (count ?? 0) > 0 } })
        }
        load()
        const t = setInterval(load, 20_000)
        window.addEventListener(RIDE_CHANGED_EVENT, load)
        const canal = supabase.channel(`v4-concluida-${userId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'ride_requests', filter: `requester_id=eq.${userId}` }, () => { void load() })
            .subscribe()
        return () => { cancelado = true; clearInterval(t); window.removeEventListener(RIDE_CHANGED_EVENT, load); void supabase.removeChannel(canal) }
    }, [userId])
}

/** Degradê dos cards de status: da própria cor até uma versão mais clara dela (35% para o branco), na diagonal. */
export function degradeDaCor(cor: string, invertido = false): string {
    const m = /^#([0-9a-f]{6})$/i.exec(cor)
    if (!m) return cor
    const n = parseInt(m[1], 16)
    const clareia = (v: number) => Math.round(v + (255 - v) * 0.35)
    const r = clareia((n >> 16) & 255), g = clareia((n >> 8) & 255), b = clareia(n & 255)
    const hex = (v: number) => v.toString(16).padStart(2, '0')
    const claro = `#${hex(r)}${hex(g)}${hex(b)}`
    // invertido: do claro para a cor forte (usado no card da tela de pedir motorista)
    return invertido ? `linear-gradient(135deg, ${claro}, ${cor})` : `linear-gradient(135deg, ${cor}, ${claro})`
}

/** Versão mais escura de uma cor (60% dela), para a barra de progresso dos avisos de status. */
export function escureceCor(cor: string): string {
    const m = /^#([0-9a-f]{6})$/i.exec(cor)
    if (!m) return cor
    const n = parseInt(m[1], 16)
    const escurece = (v: number) => Math.round(v * 0.6)
    const hex = (v: number) => v.toString(16).padStart(2, '0')
    return `#${hex(escurece((n >> 16) & 255))}${hex(escurece((n >> 8) & 255))}${hex(escurece(n & 255))}`
}
