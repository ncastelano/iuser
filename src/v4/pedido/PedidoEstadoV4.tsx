'use client'
// O card "Seu pedido" na v4: compacto, reto (sem curva em cima) e com uma borda de status no topo.
// A cor da borda e o selo mudam com a etapa (buscando, candidatos, aceito, a caminho, chegou, em viagem, cancelado).
// Só apresentação: quem decide tudo (dados, ações do servidor) é o RideTrackingPanel.
import { ArrowLeft, Car, Share2, X } from 'lucide-react'
import { useCoresV4 } from '@/v4/paletaV4'
import { PontoVivoV4 } from '@/v4/PontoVivoV4'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
export interface CandidatoV4 {
    id: string
    applicantId: string
    carro: string
    foto: string | null
    nota: string | null
    etaMin: number | null
    termina: string | null
    precos: number[]
    status: 'pending' | 'accepted' | 'rejected'
    decidindo: boolean
    pix: 'sim' | 'nao' | null
}

export interface MotoristaV4 {
    nome: string
    placa: string | null
    foto: string | null
    carro: string | null
}

export interface PedidoEstadoV4Props {
    cor: string
    titulo: string
    detalhe: string
    ativo: boolean
    rota: string
    cancelado: boolean
    candidatos: CandidatoV4[]
    motorista: MotoristaV4 | null
    chegaEm: string | null
    podeCancelar: boolean
    cancelando: boolean
    onCancelar: () => void
    onEscolher: (c: CandidatoV4, preco: number) => void
    onRecusar: (c: CandidatoV4) => void
    onCompartilhar: (() => void) | null
    onVoltar: () => void
    fim: { label: string; onClick: () => void } | null
}

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`

export default function PedidoEstadoV4(p: PedidoEstadoV4Props) {
    const { colors } = useCoresV4()
    const pequeno = { fontSize: 11, fontWeight: 700 } as const

    return (
        <div style={{ background: colors.surface, borderTop: `3px solid ${p.cor}`, padding: '10px 14px calc(14px + var(--staging-banner-h, 0px))', display: 'flex', flexDirection: 'column', gap: 8, color: colors.textPrimary }}>
            {/* cabeçalho: a etapa em destaque (a cor do topo) e o compartilhar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 999, background: `${p.cor}22`, color: p.cor, fontSize: 12, fontWeight: 900 }}>
                    {p.ativo && <PontoVivoV4 cor={p.cor} tamanho={7} />}
                    {p.titulo}
                </span>
                {p.onCompartilhar && !p.cancelado && (
                    <button onClick={p.onCompartilhar} aria-label="Compartilhar" style={{ width: 26, height: 26, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: `1px solid ${colors.border}`, color: colors.textSecondary }}>
                        <Share2 size={12} />
                    </button>
                )}
            </div>
            <div style={{ ...pequeno, color: colors.textSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {p.rota}
            </div>
            <div style={{ fontSize: 11, color: colors.textSecondary }}>{p.detalhe}</div>

            {/* motorista aceito: uma linha */}
            {p.motorista && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 10, background: `${colors.border}40` }}>
                    {p.motorista.foto
                        ? <img src={p.motorista.foto} alt="" style={{ width: 26, height: 26, borderRadius: 999, objectFit: 'cover' }} />
                        : <span style={{ width: 26, height: 26, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: colors.border }}><Car size={13} /></span>}
                    <span style={{ ...pequeno, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.motorista.nome}{p.motorista.carro ? ` · ${p.motorista.carro}` : ''}
                    </span>
                    {p.motorista.placa && <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: 0.4, padding: '2px 6px', borderRadius: 6, background: `${colors.border}80` }}>{p.motorista.placa}</span>}
                    {p.chegaEm && <span style={{ fontSize: 10, fontWeight: 800, color: colors.textSecondary, whiteSpace: 'nowrap' }}>chega {p.chegaEm}</span>}
                </div>
            )}

            {/* candidatos: uma fileira compacta; o passageiro toca no valor que quer */}
            {p.candidatos.length > 0 && (
                <div style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollSnapType: 'x mandatory', paddingBottom: 2 }}>
                    {p.candidatos.map((c) => (
                        <div key={c.id} style={{ flex: '0 0 178px', scrollSnapAlign: 'start', borderRadius: 12, padding: 8, background: colors.background, border: `1px solid ${colors.border}`, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                                <span style={{ ...pequeno, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.carro}</span>
                                {c.status === 'pending' && !c.decidindo && (
                                    <button onClick={() => p.onRecusar(c)} aria-label="Recusar" style={{ width: 20, height: 20, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.textSecondary }}>
                                        <X size={12} />
                                    </button>
                                )}
                            </div>
                            <div style={{ fontSize: 10, fontWeight: 700, color: colors.textSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {[c.nota && `★ ${c.nota}`, c.etaMin != null && `chega em ${c.etaMin} min`, c.termina && `termina ${c.termina}`].filter(Boolean).join(' · ')}
                            </div>
                            {c.pix === 'sim' && <div style={{ fontSize: 10, fontWeight: 800, color: '#16a34a' }}>✓ Recebe por Pix</div>}
                            {c.status !== 'pending' ? (
                                <span style={{ fontSize: 10, fontWeight: 900, textTransform: 'uppercase', color: c.status === 'accepted' ? '#22c55e' : colors.textSecondary }}>
                                    {c.status === 'accepted' ? 'Aceito' : 'Recusado'}
                                </span>
                            ) : c.decidindo ? (
                                <span style={{ fontSize: 11, color: colors.textSecondary }}>Escolhendo…</span>
                            ) : (
                                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(c.precos.length, 1)}, minmax(0, 1fr))`, gap: 4 }}>
                                    {c.precos.length === 0 ? (
                                        <button onClick={() => p.onEscolher(c, 0)} style={{ height: 30, borderRadius: 999, background: '#22c55e', color: '#fff', fontSize: 11, fontWeight: 900 }}>Escolher</button>
                                    ) : c.precos.map((v, k) => (
                                        <button key={`${v}-${k}`} onClick={() => p.onEscolher(c, v)} style={{ height: 30, borderRadius: 999, fontSize: 11, fontWeight: 900, background: k === 0 ? '#22c55e' : 'transparent', color: k === 0 ? '#fff' : '#15803d', border: k === 0 ? 'none' : '1px solid #22c55e88' }}>
                                            {brl(v)}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {/* ações: voltar (sempre) e cancelar (enquanto não concluiu) ou o próximo passo */}
            <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                <button onClick={p.onVoltar} aria-label="Voltar" style={{ height: 34, padding: '0 14px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 800, background: 'transparent', color: colors.textPrimary, border: `1px solid ${colors.border}` }}>
                    <ArrowLeft size={14} /> Voltar
                </button>
                {p.podeCancelar && (
                    <button onClick={p.onCancelar} disabled={p.cancelando} style={{ flex: 1, height: 34, borderRadius: 999, fontSize: 12, fontWeight: 800, color: '#ef4444', border: '1px solid #ef444466', opacity: p.cancelando ? 0.5 : 1 }}>
                        {p.cancelando ? 'Cancelando…' : 'Cancelar corrida'}
                    </button>
                )}
                {p.fim && (
                    <button onClick={p.fim.onClick} style={{ flex: 1, height: 34, borderRadius: 999, fontSize: 12, fontWeight: 900, background: DEGRADE_LARANJA_VERMELHO, color: '#fff' }}>
                        {p.fim.label}
                    </button>
                )}
            </div>
        </div>
    )
}
