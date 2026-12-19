'use client'
// Serviços da v4 (/homepage/solicitar-servico): uma página com banners e duas seções.
//  1) Profissionais e lojas: os serviços oferecidos (de pessoas e de lojas), com foto, valor e "Agendar"/"Combinar".
//  2) Pedidos específicos: o que as pessoas procuram (de outras pessoas e os meus), com interessados e a escolha.
// O "+" ao lado da busca abre: publicar no perfil, serviço de uma loja que eu tenho, ou descrever um pedido.
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Plus, Search, Star, Store, User, Megaphone, X, ArrowRight, Sparkles } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useCoresV4 } from '../paletaV4'
import { SERVICE_REQUESTS_CHANGED, notifyServiceRequestsChanged } from '@/lib/serviceBoard'
import { loadMyRequests, shortAddress, type MyRequest } from '@/modules/service-requests'
import { loadShop } from '@/modules/shopping/load'
import type { ShopService } from '@/modules/shopping/domain'
import { servicePriceLabel } from '@/modules/shopping/domain'
import { SERVICE_TYPES, getRequestTitle } from '@/lib/serviceTypes'
import { lockBodyScroll } from '@/lib/bodyScrollLock'
import FrameV4 from './FrameV4'

const TEAL = '#14b8a6'
const TEAL_ESCURO = '#0f766e'
type FiltroOferta = 'todos' | 'person' | 'store'

interface Pedido { id: string; titulo: string; endereco: string; criadoEm: string; meu: boolean; candidatos: MyRequest['candidates']; etapa: string | null }

function ha(iso: string): string {
    const min = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
    if (min < 60) return `há ${min} min`
    const h = Math.round(min / 60)
    if (h < 24) return `há ${h} h`
    return `há ${Math.round(h / 24)} d`
}

// Cartão de oferta: foto grande, selo de quem oferece, nome, valor e o botão
function CartaoOferta({ s, onClick, cor }: { s: ShopService; onClick: () => void; cor: { surface: string; textPrimary: string; textSecondary: string; border: string } }) {
    const ehLoja = s.kind === 'store'
    return (
        <button onClick={onClick} className="rounded-3xl overflow-hidden text-left flex flex-col active:scale-[0.98] transition" style={{ background: cor.surface, border: `1px solid ${cor.border}` }}>
            <span className="relative w-full aspect-[4/3] block" style={{ background: `linear-gradient(135deg, ${TEAL}, ${TEAL_ESCURO})` }}>
                {s.imageUrl && <img src={s.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}
                <span className="absolute top-2.5 left-2.5 flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-black" style={{ background: '#000000', color: TEAL }}>
                    {ehLoja ? <Store size={11} /> : <User size={11} />} {ehLoja ? 'Loja' : 'Profissional'}
                </span>
                {ehLoja && s.storeRating != null && (
                    <span className="absolute top-2.5 right-2.5 flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-black bg-white text-black">
                        <Star size={11} fill="#eab308" stroke="#eab308" /> {s.storeRating.toFixed(1).replace('.', ',')}
                    </span>
                )}
            </span>
            <span className="p-3 flex flex-col gap-0.5 min-w-0">
                <span className="text-[14px] font-black leading-snug line-clamp-2" style={{ color: cor.textPrimary }}>{s.name}</span>
                <span className="text-[11.5px] font-bold truncate" style={{ color: cor.textSecondary }}>{s.ownerName}</span>
                <span className="flex items-center justify-between mt-1.5 gap-2">
                    <span className="text-[13px] font-black truncate" style={{ color: TEAL_ESCURO }}>{servicePriceLabel(s.price)}</span>
                    <span className="text-[10.5px] font-black px-2.5 py-1 rounded-full flex-shrink-0" style={{ background: TEAL, color: '#000000' }}>{ehLoja ? 'Agendar' : 'Combinar'}</span>
                </span>
            </span>
        </button>
    )
}

export default function SolicitarServicoV4() {
    const router = useRouter()
    const { colors } = useCoresV4()
    const { userId } = useProfile()
    const [filtro, setFiltro] = useState<FiltroOferta>('todos')
    const [busca, setBusca] = useState('')
    const [menuAberto, setMenuAberto] = useState(false)
    const [lojas, setLojas] = useState<{ id: string; name: string; storeSlug: string }[] | null>(null)
    const [servicos, setServicos] = useState<ShopService[] | null>(null)
    const [abertos, setAbertos] = useState<Pedido[] | null>(null)
    const [meus, setMeus] = useState<MyRequest[]>([])
    const [pedidoAberto, setPedidoAberto] = useState<Pedido | null>(null)
    const [ocupado, setOcupado] = useState<string | null>(null)

    useEffect(() => {
        let vivo = true
        loadShop(supabase, userId, null).then((d) => { if (vivo) setServicos(d.services) }).catch(() => { if (vivo) setServicos([]) })
        return () => { vivo = false }
    }, [userId])

    useEffect(() => {
        if (!userId) return
        let vivo = true
        supabase.from('my_stores').select('id, name, storeSlug').then(({ data }) => { if (vivo) setLojas((data || []) as any[]) })
        return () => { vivo = false }
    }, [userId])

    useEffect(() => {
        let vivo = true
        supabase.from('service_requests')
            .select('id, service_type, custom_service, description, location_address, created_at, requester_id')
            .eq('status', 'pending').order('created_at', { ascending: false }).limit(60)
            .then(({ data }) => {
                if (!vivo) return
                setAbertos(((data || []) as any[]).filter((r) => r.requester_id !== userId).map((r) => ({
                    id: r.id, titulo: getRequestTitle(r.description, r.service_type, r.custom_service, 80),
                    endereco: shortAddress(r.location_address || ''), criadoEm: r.created_at, meu: false, candidatos: [], etapa: null,
                })))
            })
        return () => { vivo = false }
    }, [userId])

    useEffect(() => {
        if (!userId) return
        const carregar = () => loadMyRequests(supabase, userId).then(setMeus).catch(() => setMeus([]))
        carregar()
        window.addEventListener(SERVICE_REQUESTS_CHANGED, carregar)
        return () => window.removeEventListener(SERVICE_REQUESTS_CHANGED, carregar)
    }, [userId])

    useEffect(() => { if (!menuAberto && !pedidoAberto) return; return lockBodyScroll() }, [menuAberto, pedidoAberto])

    async function escolher(applicationId: string) {
        setOcupado(applicationId)
        const { error } = await supabase.from('service_applications').update({ status: 'accepted' }).eq('id', applicationId)
        setOcupado(null)
        if (error) { toast.error('Não deu para escolher agora'); return }
        toast.success('Profissional escolhido')
        notifyServiceRequestsChanged()
        setPedidoAberto(null)
    }

    const pedidos: Pedido[] = useMemo(() => [
        ...(abertos || []),
        ...meus.map((m) => ({ id: m.id, titulo: m.title, endereco: shortAddress(m.address || ''), criadoEm: m.createdAt, meu: true, candidatos: m.candidates, etapa: m.stage })),
    ].sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime()), [abertos, meus])

    const q = busca.trim().toLowerCase()
    const ofertas = useMemo(() => (servicos || [])
        .filter((s) => filtro === 'todos' || s.kind === filtro)
        .filter((s) => !q || s.name.toLowerCase().includes(q) || s.ownerName.toLowerCase().includes(q) || (s.category || '').toLowerCase().includes(q))
        .sort((a, b) => b.viewCount - a.viewCount), [servicos, filtro, q])
    const pedidosVisiveis = useMemo(() => pedidos.filter((p) => !q || p.titulo.toLowerCase().includes(q) || p.endereco.toLowerCase().includes(q)), [pedidos, q])

    const pills = (ativo: boolean): CSSProperties => ({ background: ativo ? '#000000' : `${colors.border}55`, color: ativo ? TEAL : colors.textPrimary })
    const ativos = (servicos || []).length

    return (
        <FrameV4>
            <div className="pb-10 -mx-1">
                {/* topo: voltar + busca + o "+" */}
                <div className="flex items-center gap-2 mb-3 px-1">
                    <button onClick={() => router.back()} aria-label="Voltar" className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                        <ChevronLeft size={18} />
                    </button>
                    <div className="flex-1 flex items-center gap-2 rounded-full px-3.5 h-11" style={{ background: `${colors.border}40` }}>
                        <Search size={15} style={{ color: colors.textSecondary }} />
                        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar serviço, profissional ou loja" className="flex-1 bg-transparent outline-none text-[14px]" style={{ color: colors.textPrimary }} />
                    </div>
                    <button onClick={() => setMenuAberto(true)} aria-label="Adicionar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: TEAL, color: '#000000', border: '2px solid #000000' }}>
                        <Plus size={20} />
                    </button>
                </div>

                {/* BANNERS: dois lado a lado, mesmo estilo, sempre à vista */}
                <div className="grid gap-2.5 px-1" style={{ gridTemplateColumns: '1fr 1fr' }}>
                    {[
                        { eyebrow: 'Serviços perto de você', titulo: 'Profissionais e lojas prontos para te atender', botao: 'Ver todos', acao: () => setFiltro('todos'), Icone: Sparkles },
                        { eyebrow: 'Não achou?', titulo: 'Descreva o que você precisa', botao: 'Fazer um pedido', acao: () => router.push('/homepage/solicitar-servico/novo'), Icone: Megaphone },
                    ].map((b) => (
                        <div key={b.eyebrow} className="rounded-3xl p-3.5 relative overflow-hidden flex flex-col justify-between" style={{ minHeight: 176, background: `linear-gradient(135deg, ${TEAL} 0%, ${TEAL_ESCURO} 100%)`, color: '#000000', border: '2px solid #000000' }}>
                            <span className="absolute -right-8 -top-8 w-28 h-28 rounded-full" style={{ background: 'rgba(255,255,255,0.18)' }} />
                            <span className="relative w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: '#000000', color: TEAL }}><b.Icone size={17} /></span>
                            <div className="relative mt-2">
                                <p className="text-[10px] font-black uppercase tracking-wider">{b.eyebrow}</p>
                                <p className="text-[15px] font-black leading-tight mt-0.5">{b.titulo}</p>
                            </div>
                            <button onClick={b.acao} className="relative self-start mt-2.5 h-8 px-3 rounded-full text-[11.5px] font-black" style={{ background: '#000000', color: TEAL }}>{b.botao} →</button>
                        </div>
                    ))}
                </div>

                {/* categorias em círculos */}
                <div className="flex gap-3 overflow-x-auto px-1 py-3" style={{ scrollbarWidth: 'none' }}>
                    {SERVICE_TYPES.slice(0, 10).map((t) => {
                        const Icone = t.icon
                        return (
                            <button key={t.id} onClick={() => setBusca(t.label)} className="shrink-0 w-[68px] flex flex-col items-center gap-1.5">
                                <span className="w-14 h-14 rounded-full flex items-center justify-center" style={{ background: `${TEAL}26`, color: TEAL_ESCURO, border: `1px solid ${TEAL}` }}><Icone size={22} /></span>
                                <span className="text-[10.5px] font-bold text-center leading-tight" style={{ color: colors.textPrimary }}>{t.label}</span>
                            </button>
                        )
                    })}
                </div>

                {/* SEÇÃO 1: profissionais e lojas */}
                <section className="px-1 mt-3">
                    <div className="flex items-end justify-between mb-2">
                        <div>
                            <h2 className="text-[19px] font-black" style={{ color: colors.textPrimary }}>Profissionais e lojas</h2>
                            <p className="text-[12px] font-semibold" style={{ color: colors.textSecondary }}>{ativos} serviços para contratar agora</p>
                        </div>
                    </div>
                    <div className="flex gap-2 mb-3 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                        {([['todos', 'Todos'], ['person', 'Profissionais'], ['store', 'Lojas']] as const).map(([k, t]) => (
                            <button key={k} onClick={() => setFiltro(k)} className="h-9 px-4 rounded-full text-[12.5px] font-black whitespace-nowrap" style={pills(filtro === k)}>{t}</button>
                        ))}
                    </div>
                    {servicos === null && <p className="text-[12px]" style={{ color: colors.textSecondary }}>Carregando…</p>}
                    {servicos !== null && ofertas.length === 0 && <p className="text-[13px] text-center py-8" style={{ color: colors.textSecondary }}>Nenhum serviço encontrado.</p>}
                    <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
                        {ofertas.slice(0, 30).map((s) => (
                            <div key={`${s.kind}-${s.id}`} style={{ flex: '0 0 168px' }}><CartaoOferta s={s} onClick={() => router.push(`/${s.ownerSlug}/${s.slug}`)} cor={colors} /></div>
                        ))}
                    </div>
                </section>

                {/* SEÇÃO 2: pedidos específicos */}
                <section className="px-1 mt-8">
                    <div className="flex items-end justify-between mb-2">
                        <div>
                            <h2 className="text-[19px] font-black" style={{ color: colors.textPrimary }}>Pedidos específicos</h2>
                            <p className="text-[12px] font-semibold" style={{ color: colors.textSecondary }}>Quem está procurando algo agora</p>
                        </div>
                        <button onClick={() => router.push('/homepage/solicitar-servico/novo')} className="h-9 px-3.5 rounded-full text-[12px] font-black flex items-center gap-1" style={{ background: TEAL, color: '#000000' }}><Plus size={14} /> Pedir</button>
                    </div>
                    {abertos === null && <p className="text-[12px]" style={{ color: colors.textSecondary }}>Carregando pedidos…</p>}
                    {abertos !== null && pedidosVisiveis.length === 0 && <p className="text-[13px] text-center py-8" style={{ color: colors.textSecondary }}>Nenhum pedido aberto agora.</p>}
                    <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
                        {pedidosVisiveis.slice(0, 40).map((p) => (
                            <button key={p.id} onClick={() => (p.meu ? setPedidoAberto(p) : router.push(`/procurar-servico?ver=${p.id}`))}
                                className="rounded-3xl p-4 flex items-start gap-3 text-left active:scale-[0.99] transition" style={{ flex: '0 0 250px', background: colors.surface, border: `1px solid ${colors.border}` }}>
                                <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${TEAL}26`, color: TEAL_ESCURO }}><Megaphone size={18} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-center justify-between gap-2">
                                        <span className="text-[10.5px] font-black uppercase tracking-wider" style={{ color: TEAL_ESCURO }}>{p.meu ? 'Seu pedido' : 'Pedido'}</span>
                                        <span className="text-[11px] font-bold" style={{ color: colors.textSecondary }}>{ha(p.criadoEm)}</span>
                                    </span>
                                    <span className="block text-[14.5px] font-black leading-snug mt-0.5" style={{ color: colors.textPrimary }}>{p.titulo}</span>
                                    {p.endereco && <span className="block text-[12px] font-bold mt-0.5" style={{ color: colors.textSecondary }}>{p.endereco}</span>}
                                    <span className="block text-[12px] font-black mt-2" style={{ color: TEAL_ESCURO }}>
                                        {p.meu
                                            ? (p.etapa === 'buscando' ? `${p.candidatos.length} interessado${p.candidatos.length === 1 ? '' : 's'} · ver` : p.etapa === 'contratado' ? 'Contratado' : 'Concluído')
                                            : 'Quero me inscrever →'}
                                    </span>
                                </span>
                            </button>
                        ))}
                    </div>
                </section>
            </div>

            {/* o "+": publicar no perfil, serviço de uma loja que eu tenho, ou descrever o que preciso */}
            {menuAberto && (
                <div className="fixed inset-0 z-[90] flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setMenuAberto(false)} role="dialog" aria-label="Adicionar">
                    <div className="w-full max-w-md rounded-t-3xl p-5 flex flex-col gap-2.5" style={{ background: colors.background, border: `1px solid ${colors.border}` }} onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between mb-1">
                            <p className="text-[16px] font-black" style={{ color: colors.textPrimary }}>O que você quer fazer?</p>
                            <button onClick={() => setMenuAberto(false)} aria-label="Fechar" style={{ color: colors.textSecondary }}><X size={18} /></button>
                        </div>
                        <button onClick={() => { setMenuAberto(false); router.push('/homepage/painel-perfil/servicos/novo') }} className="rounded-2xl p-3.5 text-left" style={{ background: TEAL, color: '#000000', border: '2px solid #000000' }}>
                            <span className="block text-[14px] font-black">Publicar um serviço no meu perfil</span>
                            <span className="block text-[12px] font-semibold">Você oferece o serviço, como profissional</span>
                        </button>
                        {lojas === null && <p className="text-[12px]" style={{ color: colors.textSecondary }}>Carregando suas lojas…</p>}
                        {(lojas || []).map((l) => (
                            <button key={l.id} onClick={() => { setMenuAberto(false); router.push(`/${l.storeSlug}/criar-produto?type=service`) }} className="rounded-2xl p-3.5 text-left" style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                                <span className="block text-[14px] font-black">Serviço de {l.name}</span>
                                <span className="block text-[12px] font-semibold" style={{ color: colors.textSecondary }}>Publicar um serviço na sua loja</span>
                            </button>
                        ))}
                        <button onClick={() => { setMenuAberto(false); router.push('/homepage/solicitar-servico/novo') }} className="rounded-2xl p-3.5 text-left" style={{ background: colors.surface, border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
                            <span className="block text-[14px] font-black">Preciso de um serviço</span>
                            <span className="block text-[12px] font-semibold" style={{ color: colors.textSecondary }}>Descreva o que você procura</span>
                        </button>
                    </div>
                </div>
            )}

            {/* o meu pedido: os interessados e a escolha */}
            {pedidoAberto && (
                <div className="fixed inset-0 z-[90] flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setPedidoAberto(null)} role="dialog" aria-label="Seu pedido">
                    <div className="w-full max-w-md max-h-[80vh] overflow-y-auto rounded-t-3xl p-5 flex flex-col gap-2.5" style={{ background: colors.background, border: `1px solid ${colors.border}` }} onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <p className="text-[16px] font-black" style={{ color: colors.textPrimary }}>{pedidoAberto.titulo}</p>
                                <p className="text-[12px] font-bold" style={{ color: colors.textSecondary }}>{pedidoAberto.endereco}</p>
                            </div>
                            <button onClick={() => setPedidoAberto(null)} aria-label="Fechar" style={{ color: colors.textSecondary }}><X size={18} /></button>
                        </div>
                        {pedidoAberto.candidatos.filter((c) => c.status === 'pending').length === 0 && (
                            <p className="text-[12.5px]" style={{ color: colors.textSecondary }}>Ainda ninguém se candidatou. Assim que alguém se interessar, aparece aqui.</p>
                        )}
                        {pedidoAberto.candidatos.filter((c) => c.status === 'pending').map((c) => (
                            <div key={c.applicationId} className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5" style={{ background: `${colors.border}40` }}>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[13px] font-black truncate" style={{ color: colors.textPrimary }}>{c.name ?? 'Profissional'}</span>
                                    <span className="flex items-center gap-1 text-[11px] font-bold" style={{ color: colors.textSecondary }}>
                                        {c.rating != null ? <><Star size={11} fill="#eab308" stroke="#eab308" /> {c.rating.toFixed(1).replace('.', ',')} ({c.ratingCount})</> : 'Sem avaliações ainda'}
                                    </span>
                                </span>
                                <button disabled={ocupado === c.applicationId} onClick={() => escolher(c.applicationId)} className="h-9 px-4 rounded-full text-[12px] font-black text-black disabled:opacity-50" style={{ background: TEAL }}>Escolher</button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </FrameV4>
    )
}
