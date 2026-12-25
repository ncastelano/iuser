'use client'
// Painel de UMA loja (modo Loja) da v4 (/homepage/painel-loja/<storeSlug>), remodelado a partir do painel da v3 (PainelLoja):
// mesma ordem do comando do dia (Sua loja → Precisa de você agora → Como está o dia → Gerenciar), no desenho v4.
// Mesmas consultas da v3 (pedidos novos, pedidos de serviço, vendas pagas de hoje, semana e mês, conversas sem resposta).
// As telas pesadas (extrato, repasses, apoios, pedidos completos) abrem as páginas que já existem, por enquanto.
import QuemVisitouV4 from '../QuemVisitouV4'
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import Link from 'next/link'
import { AlertCircle, Bell, CalendarDays, ClipboardList, MessageCircle, Settings, Share2, Store as StoreIcon, Wallet, ChevronRight, Package, Users, Truck, Star } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { handleShareLink } from '@/lib/share'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '../Esqueleto'
import FrameV4 from './FrameV4'
import MissoesLojaV4 from './MissoesLojaV4'
import { gerenciarItens, rotaPropria, SELO, type ItemGerenciar, type SecaoKey } from '@/components/StoreDashboard/painel/gerenciar'

// Tudo o que se configura na loja mora AQUI, no painel (não há mais página "Editar loja"). Agrupado por assunto, com o estado de cada coisa.
const GRUPOS_CONFIG: { titulo: string; ks: SecaoKey[] }[] = [
    { titulo: 'Sobre a loja', ks: ['dados', 'vendedor'] },
    { titulo: 'O que você vende', ks: ['catalogo', 'promocoes', 'agenda', 'regras'] },
    { titulo: 'Como você recebe', ks: ['entrega', 'pagamento', 'clube'] },
    { titulo: 'Quando e quem atende', ks: ['horarios', 'equipe'] },
    { titulo: 'Divulgação', ks: ['publicacoes', 'mesas', 'whatsapp'] },
]
function ConfigLoja({ row, slug, cor, cartao }: { row: any; slug: string; cor: { texto: string; sub: string }; cartao: CSSProperties }) {
    const hasServices = row.store_model === 'services' || row.store_model === 'mixed' || row.store_model === 'studio' || row.store_model === 'content'
    const itens = gerenciarItens(row, hasServices, { whatsapp: true })
    const porChave = new Map<SecaoKey, ItemGerenciar>(itens.map((i) => [i.k, i]))
    const faltam = itens.filter((i) => i.est === 'warn').length
    const destino = (k: SecaoKey) => k === 'mesas' ? `/homepage/painel-loja/${encodeURIComponent(slug)}/mesas` : (rotaPropria(k, slug) ?? `/homepage/painel-loja/${encodeURIComponent(slug)}/configurar?secao=${k}`)
    return (
        <>
            <div className="mt-6 mb-2 px-1">
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Configurações da loja</p>
                <p className="text-[12px]" style={{ color: cor.sub }}>{faltam === 0 ? 'Tudo configurado' : `${faltam} ${faltam === 1 ? 'coisa falta' : 'coisas faltam'} para a loja vender bem`}</p>
            </div>
            {GRUPOS_CONFIG.map((g) => {
                const linhas = g.ks.map((k) => porChave.get(k)).filter((i): i is ItemGerenciar => !!i)
                if (linhas.length === 0) return null
                return (
                    <div key={g.titulo}>
                        <p className="mt-4 mb-2 px-1 text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{g.titulo}</p>
                        <div className="flex flex-col gap-2">
                            {linhas.map((i) => (
                                <Link key={i.k} href={destino(i.k)} className="flex items-center gap-3 rounded-2xl p-3 transition active:scale-[0.99]" style={cartao}>
                                    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${i.cor}26`, color: i.cor }}>{i.ic}</span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>{i.t}</span>
                                        <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>{i.texto}</span>
                                    </span>
                                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: SELO[i.est] }} />
                                    <ChevronRight size={16} style={{ color: cor.sub }} />
                                </Link>
                            ))}
                        </div>
                    </div>
                )
            })}
        </>
    )
}

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

interface Loja { id: string; name: string; storeSlug: string; logo: string | null; pix_key: string | null; is_active: boolean; row?: any }
interface Atencao { cor: string; icone: ReactNode; titulo: string; sub: string; ir: string; rotulo: string }
// selo pequeno ao lado de um atalho de Gerenciar a loja (ex.: "2 novos", "Pós-pago")
interface Badge { texto: string; cor: string }
// fases da entrega que ainda não terminaram (o motorista pegou e está no caminho)
const FASES_EM_CURSO = ['ENTREGADOR_RESERVADO', 'A_CAMINHO_DA_LOJA', 'CHEGOU_NA_LOJA', 'PEDIDO_RETIRADO', 'A_CAMINHO_DO_CLIENTE']
interface Vendas { hoje: { total: number; pedidos: number }; semana: { total: number; pedidos: number }; mes: { total: number; pedidos: number } }

const inicioDoDia = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
const inicioDaSemana = () => { const d = inicioDoDia(); const dia = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dia); return d }
const inicioDoMes = () => { const d = inicioDoDia(); d.setDate(1); return d }

export default function PainelLojaV4() {
    const router = useRouter()
    const params = useParams()
    const storeSlug = (Array.isArray(params.storeSlug) ? params.storeSlug[0] : params.storeSlug) || ''
    const tema = useTheme((s) => s.current)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()

    const [loja, setLoja] = useState<Loja | null | undefined>(undefined) // undefined = carregando; null = não é sua
    const [atencao, setAtencao] = useState<Atencao[] | null>(null)
    const [vendas, setVendas] = useState<Vendas | null>(null)
    const [periodo, setPeriodo] = useState<'hoje' | 'semana' | 'mes'>('hoje')
    const [badges, setBadges] = useState<Partial<Record<'pedidos' | 'agenda' | 'entregas' | 'avaliacoes' | 'equipe' | 'plano', Badge | null>> | null>(null)

    // loja: só a que é da pessoa (a mesma regra da v3)
    useEffect(() => {
        if (loading) return
        if (!userId) { setLoja(null); return }
        let cancelado = false
        // a view my_stores é a que o dono lê a linha completa (pix_key é privada em stores)
        supabase.from('my_stores').select('*')
            .eq('storeSlug', storeSlug).eq('owner_id', userId).maybeSingle()
            .then(({ data }) => {
                if (cancelado) return
                if (!data) { setLoja(null); return }
                const d = data as any
                const logo = d.logo_url ? (d.logo_url.startsWith('http') ? d.logo_url : supabase.storage.from('store-logos').getPublicUrl(d.logo_url).data.publicUrl) : null
                setLoja({ id: d.id, name: d.name, storeSlug: d.storeSlug, logo, pix_key: d.pix_key, is_active: d.is_active, row: d })
            })
        return () => { cancelado = true }
    }, [userId, loading, storeSlug])

    // "Precisa de você agora" e vendas: mesmas consultas da v3; cada uma some se falhar
    const carregarPainel = useCallback(async () => {
        if (!loja) return
        const [pedidos, servicos, conversas, pagos] = await Promise.all([
            supabase.from('orders').select('id', { count: 'exact', head: true }).eq('store_id', loja.id).eq('status', 'pending'),
            // só os agendamentos que chegam à loja (o dono precisa confirmar): o mesmo critério do selo de Agenda
            supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('store_id', loja.id).eq('status', 'pending'),
            supabase.rpc('get_my_conversations', { p_scope: 'store', p_store: loja.id }),
            supabase.from('orders').select('total_amount, created_at').eq('store_id', loja.id).eq('status', 'paid').gte('created_at', inicioDoMes().toISOString()),
        ])
        const lista: Atencao[] = []
        if (pedidos.count) lista.push({ cor: '#22c55e', icone: <ClipboardList size={17} />, titulo: `${pedidos.count} ${pedidos.count === 1 ? 'pedido novo' : 'pedidos novos'}`, sub: 'Aceite para a loja começar a preparar', ir: `/homepage/painel-loja/${loja.storeSlug}/pedidos`, rotulo: 'Ver pedidos' })
        if (servicos.count) lista.push({ cor: '#14b8a6', icone: <CalendarDays size={17} />, titulo: `${servicos.count} ${servicos.count === 1 ? 'pedido de serviço' : 'pedidos de serviço'}`, sub: 'Clientes esperando o horário ser confirmado', ir: `/compromissos/${loja.storeSlug}?secao=pendentes`, rotulo: 'Ver pendentes' })
        const semResposta = ((conversas.data as { unread: number }[] | null) || []).filter((r) => r.unread > 0).length
        if (semResposta) lista.push({ cor: '#16a34a', icone: <MessageCircle size={17} />, titulo: `${semResposta} ${semResposta === 1 ? 'conversa' : 'conversas'} sem resposta`, sub: 'Clientes falando com a loja', ir: `/homepage/conversas?sala=${encodeURIComponent(loja.storeSlug)}`, rotulo: 'Responder' })
        if (!loja.pix_key) lista.push({ cor: '#ef4444', icone: <Wallet size={17} />, titulo: 'Cadastre sua chave Pix', sub: 'Sem ela a loja não recebe entrada, apoio nem repasse', ir: `/homepage/painel-loja/${loja.storeSlug}/configurar?secao=pagamento`, rotulo: 'Cadastrar' })
        setAtencao(lista)

        const rows = ((pagos.data as { total_amount: number | string; created_at: string }[] | null) || [])
        const soma = (desde: Date) => rows.filter((r) => new Date(r.created_at) >= desde).reduce((acc, r) => ({ total: acc.total + Number(r.total_amount || 0), pedidos: acc.pedidos + 1 }), { total: 0, pedidos: 0 })
        setVendas({ hoje: soma(inicioDoDia()), semana: soma(inicioDaSemana()), mes: soma(inicioDoMes()) })
    }, [loja])

    // selos dos atalhos de Gerenciar a loja: cada contagem vem de uma consulta leve; se uma falhar, só o selo some
    const carregarBadges = useCallback(async () => {
        if (!loja) return
        const semana = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
        const [pedidos, agendaPendente, procurando, emCurso, avaliacoes, equipe, postpaid] = await Promise.all([
            supabase.from('orders').select('id', { count: 'exact', head: true }).eq('store_id', loja.id).eq('status', 'pending'),
            supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('store_id', loja.id).eq('status', 'pending'),
            supabase.from('order_delivery_dispatches').select('id', { count: 'exact', head: true }).eq('store_id', loja.id).eq('phase', 'PROCURANDO_ENTREGADOR'),
            supabase.from('order_delivery_dispatches').select('id', { count: 'exact', head: true }).eq('store_id', loja.id).in('phase', FASES_EM_CURSO),
            supabase.from('product_reviews').select('id', { count: 'exact', head: true }).eq('store_id', loja.id).gte('created_at', semana),
            supabase.from('employees').select('id', { count: 'exact', head: true }).eq('store_id', loja.id).eq('is_active', true),
            userId ? supabase.rpc('is_postpaid_user', { p_user_id: userId }) : Promise.resolve({ data: null }),
        ])
        const n = (c: number | null | undefined) => c || 0
        const plural = (c: number, um: string, varios: string) => (c === 1 ? um : varios)
        setBadges({
            pedidos: n(pedidos.count) ? { texto: `${n(pedidos.count)} ${plural(n(pedidos.count), 'novo', 'novos')}`, cor: '#22c55e' } : null,
            agenda: n(agendaPendente.count) ? { texto: `${n(agendaPendente.count)} ${plural(n(agendaPendente.count), 'pedido', 'pedidos')}`, cor: '#14b8a6' } : null,
            entregas: n(procurando.count) ? { texto: `${n(procurando.count)} sem entregador`, cor: '#ef4444' }
                : n(emCurso.count) ? { texto: `${n(emCurso.count)} em entrega`, cor: '#eab308' } : null,
            avaliacoes: n(avaliacoes.count) ? { texto: `${n(avaliacoes.count)} ${plural(n(avaliacoes.count), 'nova', 'novas')} · 7 dias`, cor: '#f59e0b' } : null,
            equipe: n(equipe.count) ? { texto: `${n(equipe.count)} ${plural(n(equipe.count), 'pessoa', 'pessoas')}`, cor: '#8b5cf6' } : null,
            plano: postpaid.data === true ? { texto: 'Pós-pago', cor: '#f97316' } : postpaid.data === false ? { texto: 'Pré-pago', cor: '#16a34a' } : null,
        })
    }, [loja, userId])

    // AO VIVO: o painel relê as contagens quando muda um pedido, um agendamento ou uma conversa da loja (e a cada 15 s com a aba visível)
    useEffect(() => {
        if (!loja) return
        const atualizar = () => { carregarPainel(); carregarBadges() }
        atualizar()
        const filtro = `store_id=eq.${loja.id}`
        const canal = supabase.channel(`painel-loja-v4-${loja.id}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments', filter: filtro }, atualizar)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: filtro }, atualizar)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages' }, atualizar)
            .subscribe()
        const id = setInterval(() => { if (document.visibilityState === 'visible') atualizar() }, 15000)
        return () => { clearInterval(id); supabase.removeChannel(canal) }
    }, [loja, carregarPainel, carregarBadges])

    // o mesmo diálogo de compartilhar do app todo (handleShareLink), que também conta o compartilhamento
    const compartilhar = () => {
        if (!loja) return
        void handleShareLink({ title: loja.name, text: `Conheça ${loja.name} no iUser`, url: `${window.location.origin}/${loja.storeSlug}` })
    }

    const cartao = { background: cor.cinza }
    const secao = (titulo: string, dica?: string) => (
        <div className="mt-6 mb-2 px-1">
            <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>{titulo}</p>
            {dica && <p className="text-[12px]" style={{ color: cor.sub }}>{dica}</p>}
        </div>
    )

    const Atalho = ({ icone, t, sub, ir, cor: c, badge }: { icone: ReactNode; t: string; sub?: string; ir: string; cor: string; badge?: Badge | null }) => (
        <Link href={ir} className="flex items-center gap-3 rounded-2xl p-3 transition active:scale-[0.99]" style={cartao}>
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${c}26`, color: c }}>{icone}</span>
            <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>{t}</span>
                {/* o badge (o que está acontecendo agora: pedido, entrega, avaliação, equipe, plano) substitui a descrição */}
                {badge
                    ? <span className="inline-flex mt-1 px-2.5 h-5 rounded-full text-[10.5px] font-black text-white items-center whitespace-nowrap" style={{ background: badge.cor }}>{badge.texto}</span>
                    : sub && <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>{sub}</span>}
            </span>
            <ChevronRight size={16} style={{ color: cor.sub }} />
        </Link>
    )

    return (
        <FrameV4>
            {loading || loja === undefined ? (
                <div className="flex flex-col gap-3 mt-4">
                    <Esqueleto className="h-[88px] w-full rounded-3xl" />
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                </div>
            ) : !userId ? (
                <div className="mt-6 rounded-3xl p-6 text-center" style={cartao}>
                    <p className="text-sm font-bold mb-3">Entre na sua conta para ver o painel da loja.</p>
                    <button onClick={() => router.push('/login')} className="px-5 py-2.5 rounded-full text-sm font-black text-white" style={{ background: GRADIENT }}>Entrar</button>
                </div>
            ) : loja === null ? (
                <div className="mt-6 rounded-3xl p-6 text-center" style={cartao}>
                    <p className="text-sm font-bold">Esta loja não foi encontrada na sua conta.</p>
                    <p className="text-xs mt-1 mb-3" style={{ color: cor.sub }}>Escolha uma das suas lojas no menu de modos.</p>
                    <button onClick={() => router.push('/homepage')} className="px-5 py-2.5 rounded-full text-sm font-black text-white" style={{ background: GRADIENT }}>Voltar</button>
                </div>
            ) : (
                <div className="flex flex-col gap-1">
                    {/* ===== SUA LOJA ===== */}
                    <div className="rounded-3xl p-4 flex items-center gap-3.5" style={cartao}>
                        <span className="w-16 h-16 rounded-2xl overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                            {loja.logo ? <img src={loja.logo} alt="" className="w-full h-full object-cover" /> : <StoreIcon size={26} style={{ color: LARANJA }} />}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[18px] font-black leading-tight truncate">{loja.name}</span>
                            <span className="block text-[12px] font-semibold mt-0.5" style={{ color: cor.sub }}>@{loja.storeSlug}</span>
                            <span className="inline-flex items-center gap-1 mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black" style={{ background: loja.is_active ? '#16a34a26' : '#ef444426', color: loja.is_active ? '#16a34a' : '#ef4444' }}>
                                {loja.is_active ? 'Aberta no iUser' : 'Pausada'}
                            </span>
                        </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-2">
                        <Link href={`/${loja.storeSlug}`} className="h-10 rounded-full text-[12.5px] font-black flex items-center justify-center" style={{ background: cor.cinza, color: cor.texto }}>Ver loja</Link>
                        <button onClick={compartilhar} className="h-10 rounded-full text-[12.5px] font-black flex items-center justify-center gap-1.5" style={{ background: cor.cinza, color: cor.texto }}><Share2 size={14} /> Compartilhar</button>
                    </div>

                    {/* ===== PRECISA DE VOCÊ AGORA ===== */}
                    {secao('Precisa de você agora', 'Só o que depende da loja; cada linha leva ao lugar que resolve')}
                    {atencao === null ? (
                        <div className="flex flex-col gap-2">{[0, 1].map((i) => <Esqueleto key={i} className="h-[64px] w-full rounded-2xl" />)}</div>
                    ) : atencao.length === 0 ? (
                        <div className="rounded-2xl p-4 text-center" style={cartao}>
                            <p className="text-[14px] font-black">Tudo em dia</p>
                            <p className="text-[12px] mt-0.5" style={{ color: cor.sub }}>Nenhum pedido, conversa ou pagamento esperando você.</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {atencao.map((a) => (
                                <Link key={a.titulo} href={a.ir} className="flex items-center gap-3 rounded-2xl p-3 transition active:scale-[0.99]" style={{ background: `${a.cor}1a` }}>
                                    <span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 text-white" style={{ background: a.cor }}>{a.icone}</span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[14px] font-black leading-tight">{a.titulo}</span>
                                        <span className="block text-[12px] font-semibold mt-0.5" style={{ color: cor.sub }}>{a.sub}</span>
                                    </span>
                                    <span className="text-[12px] font-black flex-shrink-0" style={{ color: a.cor }}>{a.rotulo}</span>
                                </Link>
                            ))}
                        </div>
                    )}

                    {/* ===== COMO ESTÁ O DIA ===== */}
                    {secao('Como está o dia', 'Vendas pagas')}
                    <div className="rounded-3xl p-4" style={cartao}>
                        <div className="flex gap-1.5 mb-3">
                            {(['hoje', 'semana', 'mes'] as const).map((p) => (
                                <button key={p} onClick={() => setPeriodo(p)} aria-pressed={periodo === p}
                                    className="h-8 px-3 rounded-full text-[12px] font-black transition active:scale-95"
                                    style={periodo === p ? { background: LARANJA, color: '#ffffff' } : { background: cor.borda, color: cor.texto }}>
                                    {p === 'hoje' ? 'Hoje' : p === 'semana' ? 'Semana' : 'Mês'}
                                </button>
                            ))}
                        </div>
                        {vendas === null ? (
                            <Esqueleto className="h-[56px] w-full rounded-2xl" />
                        ) : (
                            <div className="flex items-end justify-between gap-3">
                                <div>
                                    <p className="text-[28px] font-black leading-none">{brl(vendas[periodo].total)}</p>
                                    <p className="text-[12px] font-semibold mt-1" style={{ color: cor.sub }}>{vendas[periodo].pedidos} {vendas[periodo].pedidos === 1 ? 'venda' : 'vendas'}</p>
                                </div>
                                <Link href={`/homepage/painel-loja/${loja.storeSlug}/extrato`} className="text-[12px] font-black" style={{ color: LARANJA }}>Extrato completo</Link>
                            </div>
                        )}
                    </div>

                    {/* ===== QUEM VISITOU (loja, produtos e flash; de onde chegaram e quem colocou na sacola) ===== */}
                    {secao('Quem visitou', 'De onde chegaram e quem colocou na sacola')}
                    <QuemVisitouV4 storeId={loja.id} texto={cor.texto} sub={cor.sub} cartao={cartao} />

                    {/* ===== MISSÕES DA LOJA (pontos de hoje e cadastro) ===== */}
                    <MissoesLojaV4 storeId={loja.id} storeSlug={loja.storeSlug} cor={cor} cartao={cartao} />

                    {/* ===== GERENCIAR A LOJA ===== */}
                    {secao('Gerenciar a loja', 'Onde você mexe no que o cliente vê')}
                    <div className="flex flex-col gap-2">
                        <Atalho icone={<ClipboardList size={18} />} t="Pedidos" sub="Novos, em preparo e prontos" ir={`/homepage/painel-loja/${loja.storeSlug}/pedidos`} cor="#22c55e" badge={badges?.pedidos} />
                        <Atalho icone={<Truck size={18} />} t="Entregas" sub="Entregador iUser e repasses" ir={`/homepage/painel-loja/${loja.storeSlug}/configurar?secao=repasses`} cor="#eab308" badge={badges?.entregas} />
                        <Atalho icone={<Star size={18} />} t="Avaliações" sub="O que os clientes dizem" ir={`/homepage/painel-loja/${loja.storeSlug}/configurar?secao=avaliacoes`} cor="#f59e0b" badge={badges?.avaliacoes} />
                        <Atalho icone={<Bell size={18} />} t="Avisos do celular" sub="Visitas, produtos vistos e sacola" ir={`/homepage/painel-loja/${loja.storeSlug}/configurar?secao=notificacoes`} cor="#2563eb" />
                        <Atalho icone={<AlertCircle size={18} />} t="Plano e cobranças" sub="Pós-pago e pré-pago" ir={`/homepage/painel-loja/${loja.storeSlug}/configurar?secao=plano`} cor="#ef4444" badge={badges?.plano} />
                    </div>

                    {/* ===== CONFIGURAÇÕES: tudo o que se edita na loja, aqui no painel ===== */}
                    {loja.row && <ConfigLoja row={loja.row} slug={loja.storeSlug} cor={cor} cartao={cartao} />}
                </div>
            )}
        </FrameV4>
    )
}
