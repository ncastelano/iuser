'use client'
// Home da v4 com DADOS REAIS. Cada seção tem o seu banner, o seu outdoor e a sua lista; a seção some quando não há nada.
// Visual escuro próprio (preto, laranja/vermelho nos atalhos e destaques); as seções que já existem usam o tema do app.
import { useEffect, useRef, useState } from 'react'
import { aplicarTextoClaro, limparTextoClaro } from './claroTextos'
import { useRouter } from '@/v4/useRouterV4'
import { Bike, Car, Gift, Motorbike, Store, Wrench } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { OutdoorFaixaV4, TituloV4, type TipoBloco } from './BlocoV4'
import Outdoor from '@/components/outdoor/Outdoor'
import DriverChannelCardV4 from './DriverChannelCardV4'
import { BannerAluguelV4, BannerProdutoV4, BannerServicoV4 } from './BannersV4'
import type { StoreCardItem } from '@/components/StoreImageCard'
import OutdoorLojasCardsV4 from './OutdoorLojasCardsV4'
import { Esqueleto, ImagemV4 } from './Esqueleto'
import { PromoStripV4, DigitalStripV4, RentalsStripV4 } from './FaixasV4'
import { DesapegosV4 } from './DesapegosV4'
import { FlashV4, PublicacoesPessoasV4, PublicacoesLojasV4 } from './SocialFeedV4'
import { fetchStoreCards } from '@/lib/storeCards'
import { loadServiceCards, type ServiceCard } from '@/lib/serviceCards'
import { loadProductCards, type ProductCard } from '@/v4/telas/ProductShowcase'
import ForumHomeCard from '@/components/forum/ForumHomeCard'
import { supabase } from '@/lib/supabase/client'
import { loadRentalListings } from '@/modules/rentals'
import { loadTopPeople, avatarOf } from '@/modules/people'
import { categorias } from '@/lib/categorias'
import NavbarV4 from './NavbarV4'
import { useBarraV4 } from './useBarraV4'
import { useCarregarPedidosVivos } from './pedidosVivosV4'
import CarrinhoBotaoV4 from './CarrinhoBotaoV4'
import AvisosBotaoV4 from './AvisosBotaoV4'
import IlhaV4 from './IlhaV4'
import PedidosAtivosV4 from './PedidosAtivosV4'
import ModoV4 from './ModoV4'
import SearchV4, { type Item } from './SearchV4'
import CategoriasMarquee from './CategoriasMarquee'
// Cópias da v3 com o desenho da v4 (a lógica é a da v3; só muda a cara)
import NearbyAroundCardV4 from './NearbyAroundCardV4'
import SocialAroundCardV4 from './SocialAroundCardV4'
import SearchResultsV4 from './SearchResultsV4'
import SellDialogV4 from './SellDialogV4'
import ProcuraServicoV4 from './ProcuraServicoV4'
import ComunidadesV4 from './ComunidadesV4'

// Degradês fixos da v4: atalhos em laranja→vermelho; "Mudar" e "Acontecendo agora" em amarelo→laranja→vermelho
const GRAD_ESTADO = 'linear-gradient(90deg,#f97316,#dc2626)'

// Título de bloco: o padrão da home v4 (cor e ícone do tipo, ver BlocoV4)
function Titulo({ children, sub, tipo, acao }: { children: React.ReactNode; sub?: string; tipo?: TipoBloco; acao?: { label: string; onClick: () => void } }) {
    return <TituloV4 tipo={tipo} sub={sub} acao={acao}>{children}</TituloV4>
}

function Etiqueta({ children }: { children: React.ReactNode }) {
    return <div className="text-[10px] font-bold tracking-[0.08em] px-1 mb-1.5" style={{ color: '#8a9180' }}>{children}</div>
}

function Atalho({ titulo, desc, icon: Icon, onClick, lima, roxo, teal, largo }: { titulo: string; desc: string; icon: typeof Car; onClick: () => void; lima?: boolean; roxo?: boolean; teal?: boolean; largo?: boolean }) {
    // largo: ocupa as duas colunas (quando um dos botões some, o que sobrou não fica sozinho na linha)
    const largura = largo ? ' col-span-2' : ''
    // lima: o botão "Pedir motorista" (verde-limão, borda e texto pretos)
    const claroAgora = useTheme((st) => st.current) === 'claro-v4'
    if (roxo) {
        // roxo: no claro a borda e o texto/ícones são brancos; no escuro, pretos (sempre a mesma cor da borda)
        const cor = claroAgora ? '#ffffff' : '#000000'
        return (
            <button onClick={onClick} className={`rounded-2xl p-3.5 text-left flex flex-col gap-2 transition active:scale-[0.98]${largura}`} style={{ background: '#8b5cf6', color: cor, border: `2px solid ${cor}` }}>
                <span className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: claroAgora ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.14)' }}>
                    <Icon size={17} />
                </span>
                <span className="text-[16px] font-bold leading-tight" style={{ color: cor }}>{titulo}</span>
                <span className="text-[11.5px] font-semibold leading-snug" style={{ color: cor }}>{desc}</span>
            </button>
        )
    }
    if (teal) {
        // teal (cor dos SERVIÇOS): card turquesa, borda, ícone e textos PRETOS (o mesmo padrão do atalho lima)
        const PRETO = '#000000'
        return (
            <button onClick={onClick} className={`rounded-2xl p-3.5 text-left flex flex-col gap-2 transition active:scale-[0.98]${largura}`} style={{ background: '#14b8a6', color: PRETO, border: `2px solid ${PRETO}` }}>
                <span className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.12)' }}>
                    <Icon size={17} color={PRETO} />
                </span>
                <span className="text-[16px] font-bold leading-tight" style={{ color: PRETO }}>{titulo}</span>
                <span className="text-[11.5px] font-semibold leading-snug" style={{ color: PRETO }}>{desc}</span>
            </button>
        )
    }
    if (lima) {
        // lima nos dois temas: texto, ícones e borda SEMPRE pretos (branco não aparece sobre o lima)
        const txt = '#000000'
        return (
            <button onClick={onClick} className={`rounded-2xl p-3.5 text-left flex flex-col gap-2 transition active:scale-[0.98]${largura}`} style={{ background: '#bef264', color: txt, border: '2px solid #000000' }}>
                <span className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.12)' }}>
                    <Icon size={17} color={txt} />
                </span>
                <span className="text-[16px] font-bold leading-tight" style={{ color: txt }}>{titulo}</span>
                <span className="text-[11.5px] font-semibold leading-snug" style={{ color: txt }}>{desc}</span>
            </button>
        )
    }
    return (
        <button onClick={onClick} className={`rounded-2xl p-3.5 text-left flex flex-col gap-2 transition active:scale-[0.98] text-white${largura}`} style={{ background: GRAD_ESTADO, color: "#ffffff" }}>
            <span className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(11,13,16,0.18)' }}>
                <Icon size={17} />
            </span>
            <span className="text-[16px] font-bold leading-tight text-white">{titulo}</span>
            <span className="text-[11.5px] font-semibold leading-snug text-white/90">{desc}</span>
        </button>
    )
}

function Faixa({ children }: { children: React.ReactNode }) {
    return <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto snap-x pb-2 v4-rail">{children}</div>
}

const preco = (v: number | null | undefined, vazio: string) => (v != null ? `R$ ${v.toFixed(2).replace('.', ',')}` : vazio)
// esqueleto de uma fileira de cartões (mesmo tamanho dos cartões reais), enquanto o banco ainda não respondeu
const cartoesEsqueleto = (n: number) => Array.from({ length: n }, (_, i) => (
    <div key={i} className="snap-start flex-shrink-0" style={{ width: 172, height: 220 }}><Esqueleto className="w-full h-full" /></div>
))


export default function HomeV4() {
    // a barra de baixo (avisos, carrinho, música) reserva espaço embaixo da home: o fim da página nunca fica atrás dela
    const barraH = useBarraV4()
    // a home monta a própria barra (sem FrameV4): carrega aqui as corridas vivas que a barra mostra
    useCarregarPedidosVivos()
    const [pedidoAberto, setPedidoAberto] = useState(false)
    const { colors } = useTheme()
    // O tema vem das configurações: "Escuro v4" (padrão da home) ou "Claro v4" (a home fica clara)
    const tema = useTheme((s) => s.current)
    const { userId } = useProfile()
    const router = useRouter()
    const [busca, setBusca] = useState('')
    const [modoAberto, setModoAberto] = useState(false)
    const [vendaAberta, setVendaAberta] = useState(false)
    // ?claro=1: prévia com preto e branco invertidos (só para comparar; o padrão continua escuro)
    // ?claro=1 continua valendo (usado na comparação); o tema escolhido nas configurações também deixa a home clara
    const [claroUrl, setClaroUrl] = useState(false)
    useEffect(() => { setClaroUrl(new URLSearchParams(window.location.search).get('claro') === '1') }, [])
    const claro = tema === 'claro-v4' || claroUrl
    const paginaRef = useRef<HTMLElement>(null)
    const [stores, setStores] = useState<StoreCardItem[] | null>(null)
    const [services, setServices] = useState<ServiceCard[] | null>(null)
    const [products, setProducts] = useState<ProductCard[] | null>(null)
    const [imoveis, setImoveis] = useState<Item[]>([])
    const [pessoas, setPessoas] = useState<Item[]>([])
    // duplo toque em Procurar: a home busca os dados de novo (versao sobe e as fileiras recarregam)
    const [versao, setVersao] = useState(0)
    useEffect(() => {
        const h = () => setVersao((v) => v + 1)
        window.addEventListener('v4-foco-busca', h)
        return () => window.removeEventListener('v4-foco-busca', h)
    }, [])
    // Modo claro: texto preto sobre a página branca; branco só sobre fundo colorido. Reaplica quando o conteúdo muda.
    useEffect(() => {
        const el = paginaRef.current
        if (!el) return
        if (!claro) { limparTextoClaro(el); return }
        let t: ReturnType<typeof setTimeout> | undefined
        const run = () => aplicarTextoClaro(el)
        run()
        const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(run, 120) })
        obs.observe(el, { childList: true, subtree: true, characterData: true })
        return () => { obs.disconnect(); clearTimeout(t) }
    }, [claro, stores, services, products, imoveis, pessoas])

    useEffect(() => {
        let vivo = true
        fetchStoreCards({ limit: 8, me: null }).then((r) => vivo && setStores(r as StoreCardItem[])).catch(() => vivo && setStores([]))
        loadServiceCards().then((r) => vivo && setServices(r.slice(0, 8))).catch(() => vivo && setServices([]))
        loadProductCards().then((r) => vivo && setProducts(r.slice(0, 8))).catch(() => vivo && setProducts([]))
        loadRentalListings(supabase).then((r) => vivo && setImoveis(r.map((x) => ({ nome: x.title, img: x.photos[0] ?? null, href: `/imoveis/${x.slug}` })))).catch(() => vivo && setImoveis([]))
        loadTopPeople(8).then((r) => vivo && setPessoas(r.map((p) => ({ nome: p.name, img: avatarOf(p.avatarPath), href: `/${p.slug}` })))).catch(() => vivo && setPessoas([]))
        return () => { vivo = false }
    }, [versao])

    const go = (href: string) => router.push(href)
    // tocar no carrinho ou no aviso com a busca aberta: a busca fecha antes da página abrir (o campo não toma o toque)
    const fecharBusca = () => { const a = document.activeElement as HTMLElement | null; if (a && a.tagName === 'INPUT') a.blur() }

    return (
        <main ref={paginaRef} className={`min-h-dvh flex flex-col ${claro ? 'v4-claro' : ''}`} style={{ background: '#0b0d10', color: '#f4f6f0', overflowX: 'clip', paddingBottom: `calc(${barraH + 16}px + env(safe-area-inset-bottom) + var(--staging-banner-h, 0px))` }}>
            {/* divisor entre os blocos da home: uma linha fina acima de cada bloco (a partir do segundo) */}
            <style>{`
                .v4-home-col > * { position: relative; }
                .v4-home-col > * + *::before { content: ''; position: absolute; top: -10px; left: 0; right: 0; height: 1px; background: rgba(255,255,255,0.09); pointer-events: none; }
                /* sem divisor: os atalhos logo abaixo da busca e o bloco Vender (linha acima dos atalhos e de Vender) */
                .v4-home-col > .v4-sem-divisor::before { display: none; }
                .v4-claro .v4-home-col > * + *::before { background: rgba(11,13,16,0.09); }
                /* ao tocar no campo, o carrinho e o aviso recolhem para os lados e o campo cresce no lugar (sem trocar de página) */
                .v4-icone-busca { width: 40px; flex-shrink: 0; overflow: clip; overflow-clip-margin: 10px; transition: width 260ms ease, margin 260ms ease, opacity 200ms ease; }
                .v4-icone-busca:empty { display: none; }
                /* a linha do topo (logo, busca, carrinho e aviso) fica fixa ao rolar a home */
                .v4-home-col > .v4-topo-fixo { position: sticky; top: 0; z-index: 40; margin: -8px -16px 0; padding: calc(8px + env(safe-area-inset-top, 0px)) 16px 10px; box-shadow: 0 8px 12px -10px rgba(0,0,0,0.35); }
            `}</style>
            <div className="v4-home-col mx-auto w-full max-w-[720px] px-4 pt-2 pb-28 flex flex-col gap-5">
                <div className="v4-linha-busca v4-topo-fixo flex items-center gap-2" style={{ background: colors.background }}>
                <img src="/logo-512.png" alt="iUser" className="h-10 w-10 flex-shrink-0 object-contain" />
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                <SearchV4 compacta value={busca} onChange={setBusca} exemplos={{ lojas: (stores ?? []).map((s) => ({ nome: s.name, img: s.logo, href: `/${s.slug}` })), produtos: (products ?? []).map((p) => ({ nome: p.name, img: p.imageUrl, href: `/${p.isProfileProduct ? p.profileSlug : p.storeSlug}/${p.slug}` })), servicos: (services ?? []).map((s) => ({ nome: s.name, img: s.imageUrl, href: s.href })), imoveis, pessoas }} />
                </div>
                <div className="v4-icone-busca" onPointerDown={fecharBusca}><CarrinhoBotaoV4 cor={colors.textPrimary} fundo={colors.surface} borda={colors.border} tamanho={40} /></div>
                <div className="v4-icone-busca" onPointerDown={fecharBusca}><AvisosBotaoV4 cor={colors.textPrimary} fundo={colors.surface} borda={colors.border} tamanho={40} /></div>
                </div>

                {/* pedido em andamento: logo abaixo da busca, para a pessoa ver sem rolar */}
                <PedidosAtivosV4 onPedidoAberto={setPedidoAberto} />

                {/* Pedir motorista: logo abaixo da busca, sempre à vista no início. Com uma corrida em andamento o cartão acima já é o pedido: o botão some */}
                {!pedidoAberto && (
                    <button
                        onClick={() => go('/homepage/pedir-motorista')}
                        className="v4-sem-divisor relative w-full h-[104px] rounded-2xl overflow-hidden text-left flex flex-col justify-center gap-1 pl-4 pr-2 transition active:scale-[0.98]"
                        style={{ background: '#bef264', color: '#000000', border: '2px solid #000000' }}
                    >
                        <span className="text-[18px] font-black leading-tight">Pedir motorista</span>
                        <span className="text-[12px] font-semibold leading-snug">Buscar, entregar, valor combinado</span>
                        {/* os três veículos do iUser: bicicleta, moto e carro (desenho de fundo, esmaecido) */}
                        <span aria-hidden className="absolute right-2 bottom-1 flex flex-col items-center pointer-events-none" style={{ opacity: 0.22 }}>
                            <span className="flex items-end gap-1">
                                <Bike size={30} strokeWidth={1.6} color="#000000" />
                                <Car size={50} strokeWidth={1.6} color="#000000" />
                            </span>
                            <Motorbike size={40} strokeWidth={1.6} color="#000000" />
                        </span>
                    </button>
                )}

                {/* Lojas: outdoor + lista (sobe para cima do banner "Novo ou usado?"); some quando há busca, como as outras seções */}
                {!busca.trim() && (
                <section className="flex flex-col gap-6">
                    <Titulo tipo="loja" sub="Quem vende perto de você" acao={{ label: 'Ver todas', onClick: () => go('/lojas') }}>Lojas para conhecer</Titulo>
                    {/* só o outdoor de lojas, com o desenho dos cartões de loja (a lista de lojas saiu) */}
                    <div className="mb-3"><OutdoorLojasCardsV4 /></div>
                    <PromoStripV4 />
                    <DesapegosV4 />
                    <DigitalStripV4 />
                </section>
                )}

                {/* Pedidos em andamento: corrida pedida e pedidos de serviço (como na v3) */}
                {/* Ver ao redor e Social: os cartões da v3 com o desenho da v4 (o Flash completo fica mais abaixo) */}
                <NearbyAroundCardV4 userId={userId} />
                <div className="v4-sem-divisor">
                    <BannerProdutoV4 onClick={() => setVendaAberta(true)} />
                </div>
                {/* Outdoor de pessoas: entre o título do Flash ("O que está rolando no iUser...") e os cards */}
                <SocialAroundCardV4 abaixoDoTitulo={<div className="-mt-1 mb-2"><Outdoor kind="pessoas" v4 /></div>} />

                {/* Com texto na busca, a home mostra os resultados (como na v3) no lugar das seções */}
                {busca.trim() ? <SearchResultsV4 searchQuery={busca} /> : (<>

                {/* Motorista: banner (com a lista de corridas abertas, que some sem corrida) + outdoor */}
                <section className="flex flex-col gap-3">
                    <TituloV4 tipo="motorista" sub="Os veículos com mais pontos no iUser" acao={{ label: 'Abrir', onClick: () => go('/homepage/outdoor/motoristas') }}>Melhores veículos</TituloV4>
                    <Outdoor kind="motoristas" v4 semPontos bare />
                    <DriverChannelCardV4 />
                </section>

                {/* Serviços: banner + outdoor + lista */}
                <section className="flex flex-col gap-3">
                    <Titulo tipo="servico" sub="Profissionais divulgando os melhores serviços" acao={{ label: 'Ver todos', onClick: () => go('/servicos-disponiveis') }}>Serviços que você pode gostar</Titulo>
                    <OutdoorFaixaV4 kind="servicos" />
                    <BannerServicoV4 />
                    {services === null && <Faixa>{cartoesEsqueleto(4)}</Faixa>}
                    {services && services.length > 0 && (
                        <Faixa>
                            {services.map((sv) => (
                                <div key={sv.id} className="snap-start flex-shrink-0" style={{ width: 172, height: 220 }}>
                                    <button onClick={() => go(sv.href)} className="relative w-full h-full text-left rounded-2xl overflow-hidden transition active:scale-[0.98]" style={{ background: 'linear-gradient(135deg,#f97316,#dc2626)', color: '#ffffff' }}>
                                        {/* a imagem do serviço ocupa o card inteiro; sem imagem, fica o laranja do botão */}
                                        {sv.imageUrl && <ImagemV4 src={sv.imageUrl} alt={sv.name} className="absolute inset-0" />}
                                        {/* degradê escuro de baixo para cima: o texto fica legível sobre a imagem */}
                                        <span className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(11,13,16,0.92) 0%, rgba(11,13,16,0.55) 38%, rgba(11,13,16,0) 62%)' }} />
                                        <span className="absolute left-0 right-0 bottom-0 flex flex-col gap-1 px-3 pb-3 min-w-0">
                                            <span className="text-[13.5px] font-black leading-tight line-clamp-2" style={{ color: '#ffffff' }}>{sv.name}</span>
                                            <span className="text-[11px] font-bold truncate" style={{ color: 'rgba(255,255,255,0.78)' }}>{sv.seller}</span>
                                            <span className="self-start mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-black" style={{ background: 'rgba(11,13,16,0.6)', color: '#ffffff' }}>{preco(sv.price, 'Valor a combinar')}</span>
                                        </span>
                                    </button>
                                </div>
                            ))}
                        </Faixa>
                    )}
                </section>


                {/* Imóveis: banner + outdoor + lista */}
                <section className="flex flex-col gap-3">
                    <RentalsStripV4 />
                    <BannerAluguelV4 />
                    <OutdoorFaixaV4 kind="imoveis" />
                </section>


                {/* Quem está procurando serviço (como na v3) */}
                <ProcuraServicoV4 />

                {/* Quero ganhar: cartões coloridos em grade de 2 colunas (como os atalhos de cima) */}
                <section>
                    <Titulo tipo="ganhar">Quero ganhar com o iUser</Titulo>
                    <div className="grid grid-cols-2 gap-2.5">
                        {[
                            { t: 'Vender', d: 'Venda seus produtos', h: '/criar-loja', I: Store, g: 'linear-gradient(135deg,#f97316,#dc2626)' },
                            { t: 'Fazer serviços', d: 'Ganhe com o seu trabalho', h: '/procurar-servico', I: Wrench, g: 'linear-gradient(135deg,#14b8a6,#0d9488)' },
                            { t: 'Ser motorista', d: 'Dirija e receba', h: '/homepage/aceitar-corridas', I: Car, g: 'linear-gradient(135deg,#06b6d4,#2563eb)' },
                            { t: 'Indicar e ganhar', d: 'Convide e ganhe', h: '/convidados', I: Gift, g: 'linear-gradient(135deg,#a855f7,#7c3aed)' },
                        ].map((x) => (
                            <button key={x.t} onClick={() => go(x.h)} className="w-full h-[124px] rounded-2xl p-3.5 text-left flex flex-col justify-between transition active:scale-[0.98]" style={{ background: x.g }}>
                                <span className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.2)' }}><x.I size={17} color="#ffffff" /></span>
                                <span>
                                    <span className="block text-[15px] font-bold leading-tight text-white">{x.t}</span>
                                    <span className="block text-[11px] font-semibold text-white/90 mt-0.5">{x.d}</span>
                                </span>
                            </button>
                        ))}
                    </div>
                </section>

                {/* Produtos: banner de vender + outdoor + lista */}
                <section className="flex flex-col gap-3">
                    <Titulo tipo="produto"sub="Itens para você" acao={{ label: 'Ver todos', onClick: () => go('/produtos') }}>Produtos que você pode gostar</Titulo>
                    <OutdoorFaixaV4 kind="produtos" />
                    {products === null && <Faixa>{cartoesEsqueleto(4)}</Faixa>}
                    {products && products.length > 0 && (
                        <Faixa>
                            {products.map((p) => (
                                <div key={p.id} className="snap-start flex-shrink-0" style={{ width: 172, height: 220 }}>
                                    <button onClick={() => go(`/${p.isProfileProduct ? p.profileSlug : p.storeSlug}/${p.slug}`)} className="relative w-full h-full text-left rounded-2xl overflow-hidden transition active:scale-[0.98]" style={{ background: 'linear-gradient(135deg,#f97316,#dc2626)', color: '#ffffff' }}>
                                        {/* a foto do produto ocupa o card inteiro; sem foto, fica o laranja do botão */}
                                        {p.imageUrl && <ImagemV4 src={p.imageUrl} alt={p.name} className="absolute inset-0" />}
                                        {/* degradê escuro de baixo para cima: o texto fica legível sobre a foto */}
                                        <span className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(11,13,16,0.92) 0%, rgba(11,13,16,0.55) 38%, rgba(11,13,16,0) 62%)' }} />
                                        <span className="absolute left-0 right-0 bottom-0 flex flex-col gap-1 px-3 pb-3 min-w-0">
                                            <span className="text-[13.5px] font-black leading-tight line-clamp-2" style={{ color: '#ffffff' }}>{p.name}</span>
                                            <span className="self-start mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-black" style={{ background: 'rgba(11,13,16,0.6)', color: '#ffffff' }}>{preco(p.price, 'Consulte')}</span>
                                        </span>
                                    </button>
                                </div>
                            ))}
                        </Faixa>
                    )}
                </section>

                {/* Categorias: coloridas, uma fileira que anda sozinha (para quando a pessoa toca); logo abaixo de Produtos, em cima de Comunidades */}
                <section>
                    <Titulo tipo="categoria" sub="Explore lojas por categoria">Categorias</Titulo>
                    <CategoriasMarquee itens={categorias.map((c) => ({ slug: c.slug, nome: c.nome, color: c.color }))} onPick={(slug) => go(`/comprar?categoria=${slug}`)} />
                </section>

                <ComunidadesV4 />

                <PublicacoesPessoasV4 onOpen={(f: any) => go(`/flash?de=${f.id}`)} />
                <PublicacoesLojasV4 />
                <ForumHomeCard />
                </>)}
                {/* postar um flash: botão discreto, no FIM da home */}
                <div className="flex justify-center pt-1">
                    <button onClick={() => go('/flash?novo=1')} className="h-9 px-4 rounded-full text-[12px] font-black transition active:scale-95" style={{ color: claro ? '#0b0d10' : '#f4f6f0', border: `1px solid ${claro ? '#e4e4e7' : '#2a2f38'}`, background: 'transparent' }}>
                        + Postar um flash
                    </button>
                </div>
            </div>

            <SellDialogV4 open={vendaAberta} onClose={() => setVendaAberta(false)} userId={userId} />

            <NavbarV4 claro={claro} onModo={() => setModoAberto(true)} faixa={<IlhaV4 />} />
            <ModoV4 aberto={modoAberto} onFechar={() => setModoAberto(false)} />
        </main>
    )
}
