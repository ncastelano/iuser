'use client'
// Painel do Canal do Motorista na v4 (/homepage/aceitar-corridas), no mesmo padrão do painel do perfil:
// um cabeçalho com a foto e o estado do modo, e uma LISTA de funções. Cada linha abre a sua tela.
// Recebe as mesmas props da versão da v3 e as mesmas ações; só a apresentação muda.
import Link from 'next/link'
import { type ReactNode } from 'react'
import { Bell, BellRing, Car, CheckCircle2, ChevronRight, Gift, Hand, History, Navigation2, Package, Power, Radar, Star, Volume2, VolumeX, Wallet } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Spinner } from '@/components/Spinner'
import type { DriverPanelProps } from '@/components/v3/DriverPanelHome'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

function Interruptor({ on, cor, label, onClick, busy }: { on: boolean; cor: string; label: string; onClick: () => void; busy?: boolean }) {
    return (
        <button role="switch" aria-checked={on} aria-label={label} onClick={onClick} disabled={busy} className="relative flex-shrink-0 w-12 h-7 rounded-full transition-colors disabled:opacity-60" style={{ background: on ? cor : 'rgba(127,127,127,0.35)' }}>
            <span className="absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all flex items-center justify-center" style={{ left: on ? 22 : 2 }}>{busy && <Spinner size={11} color="#71717a" />}</span>
        </button>
    )
}

type Props = DriverPanelProps & { pagina?: 'painel' | 'preferencias' }

export default function CanalPainelV4(p: Props) {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { profileSlug, avatarUrl } = useProfile()
    const online = p.driverModeActive && p.driverStatus === 'active'
    const estado = online ? 'Online' : p.driverModeActive ? 'Cadastro incompleto' : 'Offline'
    const estadoCor = online ? '#16a34a' : p.driverModeActive ? '#ca8a04' : '#71717a'

    // uma linha da lista: ícone, título, o que mostra agora e o que acontece ao tocar
    const linha = (icone: ReactNode, c: string, t: string, sub: string, onClick: () => void, badge?: number) => (
        <button onClick={onClick} className="w-full flex items-center gap-3 rounded-2xl p-3 text-left transition active:scale-[0.99]" style={{ background: cor.cinza }}>
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${c}26`, color: c }}>{icone}</span>
            <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>{t}</span>
                <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>{sub}</span>
            </span>
            {badge != null && badge > 0 && <span className="min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-black flex items-center justify-center text-white flex-shrink-0" style={{ background: DEGRADE_LARANJA_VERMELHO }}>{badge > 99 ? '99+' : badge}</span>}
            <ChevronRight size={16} style={{ color: cor.sub }} className="flex-shrink-0" />
        </button>
    )
    const secao = (t: string, children: ReactNode) => (
        <section className="flex flex-col gap-2">
            <p className="text-[11px] font-black uppercase tracking-wider px-1" style={{ color: cor.sub }}>{t}</p>
            {children}
        </section>
    )

    // ===== Preferências: a mesma lista de sempre, só com os interruptores (cada um muda na hora) =====
    if (p.pagina === 'preferencias') {
        return (
            <div className="flex flex-col gap-2">
                {p.debt}
                <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.cinza }}>
                    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: p.alertSound ? `${LARANJA}26` : 'rgba(127,127,127,0.18)', color: p.alertSound ? LARANJA : cor.sub }}>{p.alertSound ? <Volume2 size={18} /> : <VolumeX size={18} />}</span>
                    <span className="min-w-0 flex-1"><span className="block text-[14px] font-black" style={{ color: cor.texto }}>Som do alerta</span><span className="block text-[11.5px]" style={{ color: cor.sub }}>{p.alertSound ? 'Toca quando chega uma corrida' : 'Silenciado'}</span></span>
                    <Interruptor on={p.alertSound} cor={LARANJA} label="Som do alerta" onClick={p.onToggleAlert} />
                </div>
                {p.onToggleAlertWindow && (
                    <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.cinza }}>
                        <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: (p.alertWindow ?? true) ? `${LARANJA}26` : 'rgba(127,127,127,0.18)', color: (p.alertWindow ?? true) ? LARANJA : cor.sub }}><BellRing size={18} /></span>
                        <span className="min-w-0 flex-1"><span className="block text-[14px] font-black" style={{ color: cor.texto }}>Aviso de corridas na tela</span><span className="block text-[11.5px]" style={{ color: cor.sub }}>Os pedidos aparecem por cima do app</span></span>
                        <Interruptor on={p.alertWindow ?? true} cor={LARANJA} label="Aviso de corridas" onClick={p.onToggleAlertWindow} />
                    </div>
                )}
                <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.cinza }}>
                    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: p.voiceNav ? `${LARANJA}26` : 'rgba(127,127,127,0.18)', color: p.voiceNav ? LARANJA : cor.sub }}><Navigation2 size={18} /></span>
                    <span className="min-w-0 flex-1"><span className="block text-[14px] font-black" style={{ color: cor.texto }}>Orientação por voz</span><span className="block text-[11.5px]" style={{ color: cor.sub }}>Fala as manobras da rota</span></span>
                    <Interruptor on={p.voiceNav} cor={LARANJA} label="Orientação por voz" onClick={p.onToggleVoice} />
                </div>
                <div className="rounded-2xl p-3" style={{ background: cor.cinza }}>
                    <span className="block text-[14px] font-black" style={{ color: cor.texto }}>Raio das entregas de loja</span>
                    <span className="block text-[11.5px] mt-0.5" style={{ color: cor.sub }}>Você só vê entregas até essa distância.</span>
                    <div className="mt-2.5 flex gap-1.5 flex-wrap">
                        {([null, 3, 5, 10, 20] as (number | null)[]).map((km) => {
                            const on = p.deliveryRadius === km
                            return (
                                <button key={km ?? 'none'} onClick={() => p.onDeliveryRadius(km)} className="h-9 px-3.5 rounded-full text-[12px] font-black transition active:scale-95" style={on ? { background: DEGRADE_LARANJA_VERMELHO, color: '#fff' } : { background: 'rgba(127,127,127,0.16)', color: cor.texto }}>
                                    {km == null ? 'Sem limite' : `${km} km`}
                                </button>
                            )
                        })}
                    </div>
                </div>
            </div>
        )
    }

    // ===== Painel: cabeçalho (como no perfil) + a lista de funções =====
    const pendencias = p.driverStatus === 'incomplete' ? `Falta ${p.missingCount} ${p.missingCount === 1 ? 'item' : 'itens'}` : null
    return (
        <div className="flex flex-col gap-5">
            {p.debt}

            <div className="rounded-3xl p-4 flex items-center gap-3.5" style={{ background: cor.cinza }}>
                <span className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-white font-black text-xl" style={{ background: avatarUrl ? cor.borda : LARANJA }}>
                    {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : (profileSlug || '?').charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-black leading-tight truncate">{profileSlug ? `@${profileSlug}` : 'Seu perfil'}</span>
                    <span className="inline-flex items-center gap-1.5 mt-1 text-[12px] font-black" style={{ color: estadoCor }}>
                        <span className={`w-2 h-2 rounded-full ${online ? 'animate-pulse' : ''}`} style={{ background: estadoCor }} />{estado}
                    </span>
                </span>
                <span className="flex flex-col items-center gap-1 flex-shrink-0">
                    <Interruptor on={p.driverModeActive} cor="#16a34a" label="Modo motorista" onClick={p.onToggleMode} busy={p.togglingMode} />
                    <span className="text-[10px] font-black" style={{ color: cor.sub }}>Modo</span>
                </span>
            </div>

            {p.driverStatus === 'incomplete' && (
                <button onClick={p.onContinueSignup} className="w-full h-11 rounded-full text-[13px] font-black text-white transition active:scale-[0.98]" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Continuar cadastro</button>
            )}
            {!p.driverModeActive && p.driverStatus === 'active' && (
                <button onClick={p.onToggleMode} disabled={p.togglingMode} className="w-full h-11 rounded-full text-[13px] font-black text-white transition active:scale-[0.98] disabled:opacity-60" style={{ background: '#16a34a' }}>Ficar online</button>
            )}

            {secao('Trabalho', (
                <>
                    {linha(<Radar size={18} />, LARANJA, 'Corridas e entregas', p.rides > 0 ? `${p.rides} ${p.rides === 1 ? 'corrida esperando' : 'corridas esperando'}` : 'Pedidos abertos agora', () => p.goTab('solicitacoes'), p.driverModeActive ? p.rides : 0)}
                    {p.onDeliveries && linha(<Package size={18} />, '#16a34a', 'Entregas de loja', (p.deliveries ?? 0) > 0 ? `${p.deliveries} para entregar` : 'Central de entregas e mochila', p.onDeliveries, p.driverModeActive ? (p.deliveries ?? 0) : 0)}
                    {p.hasAccepted && linha(<CheckCircle2 size={18} />, '#16a34a', p.acceptedIsDelivery ? 'Entrega em andamento' : 'Corrida aceita', 'Toque para continuar', () => p.goTab('aceita'))}
                    {p.candidacies > 0 && linha(<Hand size={18} />, '#eab308', 'Me candidatei', 'Aguardando a resposta do passageiro', () => p.goTab('candidaturas'), p.candidacies)}
                    {p.onEarnings && linha(<Wallet size={18} />, '#3b82f6', 'Ganhos', 'Quanto você recebeu', p.onEarnings)}
                </>
            ))}

            {secao('Seu cadastro', (
                <>
                    {linha(<Car size={18} />, '#3b82f6', 'Veículo', pendencias ?? (p.vehicleLabel || 'Cadastre seu veículo'), () => p.goTab('veiculo'))}
                    {linha(<Wallet size={18} />, '#16a34a', 'Quanto você cobra', p.pricingLabel, () => p.goTab('plano'))}
                    {linha(<Star size={18} />, '#eab308', 'Avaliações e corridas', `${p.reviewsCount} ${p.reviewsCount === 1 ? 'avaliação' : 'avaliações'} · ${p.ridesDone} ${p.ridesDone === 1 ? 'corrida feita' : 'corridas feitas'}`, () => p.goTab('avaliacoes'))}
                </>
            ))}

            {secao('Configurações', (
                <>
                    {linha(<Bell size={18} />, '#ec4899', 'Preferências', 'Som, aviso na tela, voz e raio das entregas', () => p.goTab('preferencias' as any))}
                    <Link href="/homepage/convidados" className="w-full flex items-center gap-3 rounded-2xl p-3 text-left transition active:scale-[0.99]" style={{ background: cor.cinza }}>
                        <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: '#8b5cf626', color: '#8b5cf6' }}><Gift size={18} /></span>
                        <span className="min-w-0 flex-1"><span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>Convide amigos e ganhe</span><span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>Indique motoristas e acompanhe sua rede</span></span>
                        <ChevronRight size={16} style={{ color: cor.sub }} className="flex-shrink-0" />
                    </Link>
                </>
            ))}
        </div>
    )
}
