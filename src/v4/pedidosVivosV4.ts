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
}

const COLUNAS = 'id, status, origin_address, destination_address, agreed_price, offered_price, distance_km, duration_min, payment_method, driver_en_route, driver_arrived_at, ride_started_at'
const CHAVE_REVELAR = 'v4-revelar-pedido'

let estado: Estado = { pedido: null, aceita: null, pedidoEm: null, cardVisivel: false, voo: null }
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
    let voo: Voo | null = null
    if (cardJaObservado && estado.pedido && rect && !reduzMovimento()) {
        voo = visivel ? { tipo: 'entrada' } : { tipo: 'saida', de: clampRect(rect) }
    }
    cardJaObservado = true
    ajusta({ cardVisivel: visivel, voo })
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
    if (p.status === 'pending') return p.candidatos.length > 0 ? { titulo: 'Escolha um motorista', progresso: 0.4 } : { titulo: 'Buscando motorista', progresso: 0.2 }
    if (p.started) return { titulo: 'Em viagem', progresso: 0.95 }
    if (p.arrived) return { titulo: 'Motorista chegou', progresso: 0.85 }
    if (p.enRoute) return { titulo: 'Motorista a caminho', progresso: 0.7 }
    return { titulo: 'Motorista escolhido', progresso: 0.55 }
}

// as mesmas cores da tela de pedir motorista (estadoCor): laranja buscando/escolhendo, rosa quando aceito (cor única,
// para não se confundir com os ícones laranja), lima a caminho, roxo no local e em viagem
const COR_ACEITA = '#db2777'

/** Cor do status da corrida: o card da home e o botão flutuante seguem a etapa, como na tela de pedir motorista. */
export function corDaFase(p: Corrida): string {
    // escolhendo motorista (já tem candidatos): lima com preto; buscando ainda sem candidatos: laranja
    if (p.status === 'pending') return p.candidatos.length > 0 ? '#84cc16' : '#f97316'
    if (p.started || p.arrived) return '#7c3aed'
    if (p.enRoute) return '#84cc16'
    return COR_ACEITA
}

/** texto preto ou branco, o que lê melhor sobre a cor do status */
export function textoSobre(cor: string): string {
    return cor === '#7c3aed' || cor === '#2563eb' || cor === COR_ACEITA ? '#ffffff' : '#000000'
}

// Lê uma linha de ride_requests no formato do card
export function monta(d: any, candidatos: Candidato[]): Corrida {
    const preco = d.agreed_price ?? d.offered_price
    return {
        id: d.id, status: d.status, origem: d.origin_address, destino: d.destination_address,
        preco: preco != null ? Number(preco) : null,
        km: d.distance_km != null ? Number(d.distance_km) : null,
        minutos: d.duration_min != null ? Number(d.duration_min) : null,
        pagamento: d.payment_method ?? null,
        enRoute: !!d.driver_en_route, arrived: !!d.driver_arrived_at, started: !!d.ride_started_at,
        candidatos,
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
            const sig = [nova.id, nova.status, nova.enRoute, nova.arrived, nova.started, nova.candidatos.length].join('|')
            const mudou = sig !== assinaturaPedido
            assinaturaPedido = sig
            ajusta({ pedido: nova, pedidoEm: mudou || estado.pedidoEm == null ? Date.now() : estado.pedidoEm })
        }
        load()
        const t = setInterval(load, 15_000)
        window.addEventListener(RIDE_CHANGED_EVENT, load)
        return () => { cancelado = true; clearInterval(t); window.removeEventListener(RIDE_CHANGED_EVENT, load) }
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
        return () => { cancelado = true; clearInterval(t); window.removeEventListener(RIDE_CHANGED_EVENT, load) }
    }, [userId])
}
