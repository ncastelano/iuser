'use client'
// Painel do perfil (modo Pessoa) da v4 (/homepage/painel-perfil), remodelado no desenho v4.
// Cabeçalho com a foto, o nome e o @; atalhos para o que a pessoa faz no iUser; e as configurações que mudam aqui na hora
// (tema claro e escuro). Informações, notificações, radar, apoios e conta abrem as telas da própria v4.
import { useRouter } from '@/v4/useRouterV4'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { Award, Bell, Briefcase, Clock, Crown, Eye, Heart, MapPin, MessageCircle, Package, Paintbrush, Pencil, Radar, Settings, User, ChevronDown, ChevronRight, Share2, Zap, Shield, Store, UserPlus, Receipt } from 'lucide-react'
import { handleShareLink } from '@/lib/share'
import { useIsSuperAdmin } from '@/lib/adminHeaderTab'
import AtalhoPerfilV4 from '../perfil/AtalhoPerfilV4'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import { Esqueleto } from '../Esqueleto'
import FrameV4 from './FrameV4'
import PlanoPerfilV4, { PlanoResumoV4 } from './PlanoPerfilV4'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

interface Atalho { icone: ReactNode; t: string; sub: string; ir: string; cor: string }

/** Card expansível do painel: título + descrição quando recolhido; ao tocar, expande e mostra o conteúdo (children). */
function CartaoExpansivelV4({ titulo, descricao, icone, cor, cinza, borda, texto, sub, children }: {
    titulo: string; descricao: ReactNode; icone: ReactNode; cor: string; cinza: string; borda: string; texto: string; sub: string; children: ReactNode
}) {
    const [aberto, setAberto] = useState(false)
    return (
        <div className="relative overflow-hidden rounded-2xl" style={{ background: cinza }}>
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full" style={{ background: `radial-gradient(closest-side, ${cor}30, transparent)` }} />
            <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
                className="relative w-full flex items-start gap-3 p-4 text-left transition active:scale-[0.99]">
                <span className="w-11 h-11 rounded-2xl flex items-center justify-center text-white flex-shrink-0" style={{ background: `linear-gradient(135deg, ${cor}, #6366f1)`, boxShadow: `0 8px 18px -8px ${cor}` }}>{icone}</span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-black leading-tight" style={{ color: texto }}>{titulo}</span>
                    <span className="block text-[11.5px] font-semibold mt-0.5" style={{ color: sub }}>{descricao}</span>
                </span>
                <span className="w-8 h-8 mt-0.5 rounded-full flex items-center justify-center flex-shrink-0 transition-transform duration-200" style={{ background: borda, color: texto, transform: aberto ? 'rotate(180deg)' : 'none' }}>
                    <ChevronDown size={16} />
                </span>
            </button>
            {aberto && <div className="relative px-4 pb-4">{children}</div>}
        </div>
    )
}

export default function PainelPerfilV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, profileSlug, avatarUrl, loading } = useProfile()
    const isSuperAdmin = useIsSuperAdmin(userId)
    const slugConvite = profileSlug || ''
    const origem = typeof window !== 'undefined' ? window.location.origin : ''

    const atalhos: Atalho[] = [
        { icone: <User size={18} />, t: 'Meu perfil', sub: '', ir: profileSlug ? `/homepage/perfil/${profileSlug}` : '/homepage', cor: '#8b5cf6' },
        { icone: <Receipt size={18} />, t: 'Meu plano', sub: 'O que cada plano ativo inclui', ir: '/homepage/painel-perfil/plano', cor: '#eab308' },
        { icone: <MessageCircle size={18} />, t: 'Meus comentários', sub: 'Os comentários que você fez nas publicações', ir: '/homepage/painel-perfil/comentarios', cor: '#16a34a' },
        { icone: <Eye size={18} />, t: 'Vistos recentemente', sub: 'Os últimos produtos que você abriu', ir: '/homepage/painel-perfil/vistos', cor: '#0ea5e9' },
        { icone: <Receipt size={18} />, t: 'Compras do perfil', sub: 'Quanto você gastou, o gráfico dos dias, suas compras, lojas favoritas e avaliações', ir: '/homepage/painel-perfil/compras', cor: '#10b981' },
        { icone: <Crown size={18} />, t: 'Saldo iUser', sub: 'Seu saldo para sacar por Pix e as missões do seu nível', ir: '/homepage/painel-perfil/saldo', cor: '#7c3aed' },
        { icone: <Briefcase size={18} />, t: 'Tarefas', sub: 'Entregas que você faz como funcionário de uma loja', ir: '/homepage/painel-perfil/tarefas', cor: '#f59e0b' },
        { icone: <Settings size={18} />, t: 'Configurações', sub: 'Plano de fundo, conversas pelo iUser e WhatsApp', ir: '/homepage/painel-perfil/configuracoes', cor: '#6b7280' },
        { icone: <Eye size={18} />, t: 'Quem visitou', sub: 'Quem passou pelo seu perfil e quando', ir: '/homepage/painel-perfil/visitantes', cor: '#f97316' },
        { icone: <Pencil size={18} />, t: 'Editar informações', sub: 'Nome, foto, endereço e tipo de perfil', ir: '/homepage/painel-perfil/configurar', cor: LARANJA },
        { icone: <Clock size={18} />, t: 'Horário de atendimento', sub: 'Dias e horários em que você atende', ir: '/homepage/painel-perfil/agenda', cor: '#0ea5e9' },
        { icone: <Briefcase size={18} />, t: 'Meus serviços', sub: 'Serviços que você oferece e aparecem para quem procura', ir: '/homepage/painel-perfil/servicos', cor: '#14b8a6' },
        { icone: <Zap size={18} />, t: 'Meu Flash', sub: 'Seus flashes e publicações: tudo o que você publica fica no Flash', ir: '/homepage/painel-perfil/flash', cor: '#f97316' },
        { icone: <Award size={18} />, t: 'Bordas da foto', sub: 'Molduras que você conquistou para a sua foto', ir: '/homepage/painel-perfil/bordas', cor: '#eab308' },
        { icone: <MapPin size={18} />, t: 'Localização e visibilidade', sub: 'Onde você está e quem pode te achar no mapa', ir: '/homepage/painel-perfil/localizacao', cor: '#0891b2' },
        { icone: <MessageCircle size={18} />, t: 'Conversas', sub: 'Pessoas e lojas que falam com você', ir: '/homepage/conversas', cor: '#16a34a' },
        { icone: <Package size={18} />, t: 'Itens', sub: 'Histórico de pedidos, carrinho e o que você comprou', ir: '/homepage/itens', cor: '#3b82f6' },
        { icone: <Bell size={18} />, t: 'Notificações', sub: 'Avisos do seu perfil', ir: '/homepage/avisos', cor: '#ef4444' },
        { icone: <Radar size={18} />, t: 'Visível no Radar', sub: 'Quem está perto pode te achar', ir: '/homepage/radar-preferencias', cor: '#0891b2' },
        { icone: <Crown size={18} />, t: 'Indicar e ganhar', sub: 'Convide pessoas e acompanhe sua rede', ir: '/homepage/saldo', cor: '#eab308' },
        { icone: <Heart size={18} />, t: 'Apoios e clubes', sub: 'Apoie artistas e lojas que você gosta', ir: '/homepage/apoios', cor: '#ec4899' },
        ...(isSuperAdmin ? [{ icone: <Shield size={18} />, t: 'Administrador', sub: 'Tudo o que é do administrador do iUser', ir: '/homepage/painel-perfil/administrador', cor: '#dc2626' } as Atalho] : []),
        { icone: <Settings size={18} />, t: 'Conta', sub: 'Sair, pausar ou excluir sua conta', ir: '/homepage/conta', cor: '#6b7280' },
    ]

    return (
        <FrameV4>
            {loading ? (
                <div className="flex flex-col gap-3 mt-4">
                    <Esqueleto className="h-[96px] w-full rounded-3xl" />
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                    <Esqueleto className="h-[60px] w-full rounded-2xl" />
                </div>
            ) : !userId ? (
                <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-sm font-bold mb-3">Entre na sua conta para ver o painel do seu perfil.</p>
                    <button onClick={() => router.push('/login')} className="px-5 py-2.5 rounded-full text-sm font-black text-white" style={{ background: GRADIENT }}>Entrar</button>
                </div>
            ) : (
                <div className="flex flex-col gap-1">
                    {/* cabeçalho */}
                    <div className="rounded-3xl p-4 flex items-center gap-3.5" style={{ background: cor.cinza }}>
                        <span className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-white font-black text-xl" style={{ background: avatarUrl ? cor.borda : GRADIENT }}>
                            {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : (profileSlug || '?').charAt(0).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[18px] font-black leading-tight truncate">{profileSlug ? `@${profileSlug}` : 'Seu perfil'}</span>
                            <span className="block text-[12px] font-semibold mt-0.5" style={{ color: cor.sub }}>Modo pessoa</span>
                        </span>
                        <button onClick={async () => { const url = profileSlug ? `${window.location.origin}/${profileSlug}` : window.location.origin; try { await navigator.clipboard?.writeText(url); toast.success('Link do perfil copiado') } catch { toast.info(url) } }}
                            aria-label="Compartilhar perfil" className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.borda }}>
                            <Share2 size={16} />
                        </button>
                    </div>

                    {/* convites: pessoa e loja (a loja cria a conta e a loja juntas) */}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                        {[
                            { icone: <UserPlus size={18} />, t: 'Convidar pessoa', cor: '#7c3aed', onClick: () => { void handleShareLink({ title: 'Cadastre-se no iUser', text: 'Cadastre-se no iUser e mostre o que você tem de melhor!', url: `${origem}/convite?ref=${slugConvite}` }) } },
                            { icone: <Store size={18} />, t: 'Convidar loja', cor: LARANJA, onClick: () => { void handleShareLink({ title: 'Cadastre-se e crie sua loja no iUser', text: 'Crie sua conta e sua loja grátis no iUser e venda para mais gente!', url: `${origem}/criar-loja-com-cadastro?ref=${slugConvite}` }) } },
                        ].map((c) => (
                            <button key={c.t} type="button" onClick={c.onClick}
                                className="flex items-center gap-2.5 rounded-2xl p-2.5 text-left transition active:scale-[0.98]" style={{ background: cor.cinza }}>
                                <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${c.cor}26`, color: c.cor }}>{c.icone}</span>
                                <span className="min-w-0 flex-1 text-[13px] font-black leading-tight" style={{ color: cor.texto }}>{c.t}</span>
                            </button>
                        ))}
                    </div>

                    {/* atalhos */}
                    <div className="mt-4 mb-2 px-1">
                        <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Seu perfil</p>
                    </div>
                    <div className="flex flex-col gap-2">
                        {atalhos.map((a) => {
                            if (a.t === 'Meu perfil') return (
                                <CartaoExpansivelV4 key={a.t} titulo={a.t} descricao="Como os outros veem você" icone={a.icone} cor={a.cor} cinza={cor.cinza} borda={cor.borda} texto={cor.texto} sub={cor.sub}>
                                    <div className="grid grid-cols-2 gap-2">
                                        <Link href="/homepage/painel-perfil/configurar" className="h-10 rounded-xl text-[13px] font-black flex items-center justify-center transition active:scale-[0.98]" style={{ background: cor.borda, color: cor.texto }}>Editar</Link>
                                        <Link href={profileSlug ? `/homepage/perfil/${profileSlug}?cliente=1` : '/homepage'} className="h-10 rounded-xl text-[13px] font-black flex items-center justify-center text-white transition active:scale-[0.98]" style={{ background: GRADIENT, boxShadow: '0 8px 18px -10px #f97316' }}>Ver como cliente</Link>
                                    </div>
                                </CartaoExpansivelV4>
                            )
                            if (a.t === 'Meu plano') return (
                                <CartaoExpansivelV4 key={a.t} titulo={a.t} descricao={<PlanoResumoV4 />} icone={a.icone} cor={a.cor} cinza={cor.cinza} borda={cor.borda} texto={cor.texto} sub={cor.sub}>
                                    <PlanoPerfilV4 embutido />
                                </CartaoExpansivelV4>
                            )
                            return <AtalhoPerfilV4 key={a.t} icone={a.icone} t={a.t} sub={a.sub} ir={a.ir} cor={a.cor} cinza={cor.cinza} texto={cor.texto} subCor={cor.sub} />
                        })}
                    </div>

                    {/* personalizar: tema e tamanho das letras, numa página própria */}
                    <div className="mt-6 mb-2 px-1">
                        <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Aparência</p>
                    </div>
                    <Link href="/homepage/personalizar" className="flex items-center gap-3 rounded-2xl p-3 transition active:scale-[0.99]" style={{ background: cor.cinza }}>
                        <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${LARANJA}26`, color: LARANJA }}><Paintbrush size={18} /></span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>Personalizar</span>
                            <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>Tema, tamanho das letras e aparência</span>
                        </span>
                        <ChevronRight size={16} style={{ color: cor.sub }} />
                    </Link>
                </div>
            )}
        </FrameV4>
    )
}
