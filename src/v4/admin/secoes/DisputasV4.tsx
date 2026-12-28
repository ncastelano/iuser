'use client'
// Disputas (Administrador, v4): decidir entregas contestadas pelo cliente (com as evidências) e repasses contestados pela loja.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { brl, OUTCOMES, OUTCOME_LABEL, parseEvidence, proofStrength, REASON_LABEL, REFUND_LABEL, type DisputeOutcome, type DisputeReason } from '@/modules/dues'
import { useCorAdmin, GRADIENTE } from '../paletaAdmin'
import { Cartao, Titulo, Vazio, Entrada } from '../ui'
import { Esqueleto } from '../../Esqueleto'

interface Contestacao {
    id: string; orderId: string; reason: DisputeReason; note: string | null; status: 'open' | 'decided'; createdAt: string
    customer: string; driver: string | null; store: string; evidence: Record<string, any>; photo: string | null
    storeReply: string | null; driverReply: string | null; outcome: DisputeOutcome | null; decisionNote: string | null
    decidedAt: string | null; refundAmount: number | null; refundStatus: string; refundContested: boolean
}
interface Repasse { id: string; kind: string; amount: number | null; note: string | null; createdAt: string; declaredAt: string | null; method: string | null; driver: string; store: string }

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export default function DisputasV4() {
    const cor = useCorAdmin()
    const [carregando, setCarregando] = useState(true)
    const [contestacoes, setContestacoes] = useState<Contestacao[]>([])
    const [repasses, setRepasses] = useState<Repasse[]>([])
    const [notas, setNotas] = useState<Record<string, string>>({})
    const [ocupado, setOcupado] = useState<string | null>(null)
    const [escolha, setEscolha] = useState<{ id: string; outcome: DisputeOutcome } | null>(null)
    const [feito, setFeito] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        try {
            const r = await callAdminApi<{ disputes: Contestacao[]; dues: Repasse[] }>('/api/admin/delivery-disputes', { action: 'list' })
            setContestacoes(r.disputes); setRepasses(r.dues)
        } catch (e: any) { toast.error(e?.message || 'Erro ao carregar') }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const agir = async (chave: string, corpo: Record<string, unknown>, ok: string) => {
        setOcupado(chave)
        try { await callAdminApi('/api/admin/delivery-disputes', corpo); toast.success(ok); setEscolha(null); setFeito(ok); await carregar() }
        catch (e: any) { toast.error(e?.message || 'Não deu certo') }
        setOcupado(null)
    }

    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />
    const abertas = contestacoes.filter((d) => d.status === 'open')
    const decididas = contestacoes.filter((d) => d.status === 'decided')

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="O cliente diz que não recebeu, mesmo com a prova. Decida olhando as evidências. O iUser não movimenta dinheiro: as partes são avisadas e cuidam do reembolso.">Disputas de entrega</Titulo>
            </Cartao>

            {feito && (
                <div className="rounded-2xl p-3 flex items-center justify-between gap-2" style={{ background: '#22c55e18', border: `1.5px solid ${cor.verde}` }}>
                    <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>✓ {feito}</p>
                    <button onClick={() => setFeito(null)} className="text-[11px] font-bold underline" style={{ color: cor.sub }}>Ok</button>
                </div>
            )}

            <Cartao>
                <Titulo>Para decidir ({abertas.length})</Titulo>
                {abertas.length === 0 && <Vazio texto="Nenhuma contestação aberta." />}
                {abertas.map((d) => {
                    const ev = parseEvidence(d.evidence)
                    const forca = proofStrength(ev)
                    const corForca = forca.level === 'strong' ? cor.verde : forca.level === 'medium' ? '#b45309' : cor.vermelho
                    const escolhaAqui = escolha?.id === d.id
                    return (
                        <div key={d.id} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                            <p className="text-[13px] font-black" style={{ color: cor.texto }}>{REASON_LABEL[d.reason]}{d.note ? ` — “${d.note}”` : ''}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{quando(d.createdAt)} · cliente {d.customer} · loja {d.store} · entregador {d.driver || '—'}{ev.orderTotal != null ? ` · pedido ${brl(ev.orderTotal)} (${ev.paymentMethod || '—'})` : ''}</p>
                            <p className="text-[12px] font-bold" style={{ color: corForca }}>Prova ({forca.level === 'strong' ? 'forte' : forca.level === 'medium' ? 'média' : 'fraca'}): {forca.text}</p>
                            {ev.address && <p className="text-[11px]" style={{ color: cor.sub }}>Endereço: {ev.address}</p>}
                            {d.photo && <a href={d.photo} target="_blank" rel="noreferrer"><img src={d.photo} alt="Foto da entrega" className="w-28 h-28 object-cover rounded-2xl" /></a>}
                            {d.storeReply && <p className="text-[12px]" style={{ color: cor.texto }}><b>Loja:</b> {d.storeReply}</p>}
                            {d.driverReply && <p className="text-[12px]" style={{ color: cor.texto }}><b>Entregador:</b> {d.driverReply}</p>}
                            <Entrada value={notas[d.id] || ''} onChange={(e) => setNotas((n) => ({ ...n, [d.id]: e.target.value }))} placeholder="Motivo da decisão (as partes veem)" maxLength={500} />
                            {escolhaAqui ? (
                                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.fundo, border: '1.5px solid #f97316' }}>
                                    <p className="text-[13px] font-black" style={{ color: cor.texto }}>Confirmar: {OUTCOMES.find((o) => o.code === escolha!.outcome)?.label}</p>
                                    <p className="text-[11.5px]" style={{ color: cor.sub }}>{OUTCOMES.find((o) => o.code === escolha!.outcome)?.hint} O cliente, a loja e o entregador serão avisados. Não dá para desfazer.</p>
                                    <div className="grid grid-cols-2 gap-1.5">
                                        <button onClick={() => setEscolha(null)} className="h-10 rounded-full text-[12px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Voltar</button>
                                        <button disabled={!!ocupado} onClick={() => agir(`${d.id}-${escolha!.outcome}`, { action: 'decide', id: d.id, outcome: escolha!.outcome, note: notas[d.id] || '' }, `Decisão registrada: ${OUTCOMES.find((o) => o.code === escolha!.outcome)?.label}. As partes foram avisadas.`)} className="h-10 rounded-full text-[12px] font-black text-white disabled:opacity-50" style={{ background: GRADIENTE }}>{ocupado?.startsWith(d.id) ? 'Enviando…' : 'Confirmar decisão'}</button>
                                    </div>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-1.5">
                                    {OUTCOMES.map((o) => (
                                        <button key={o.code} title={o.hint} onClick={() => setEscolha({ id: d.id, outcome: o.code })} className="h-10 rounded-full text-[12px] font-black" style={o.code === 'rejected' ? { background: cor.cinza, color: cor.texto, border: `1.5px solid ${cor.borda}` } : { background: GRADIENTE, color: '#fff' }}>{o.label}</button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )
                })}
            </Cartao>

            <Cartao>
                <Titulo>Repasses contestados pela loja ({repasses.length})</Titulo>
                {repasses.length === 0 && <Vazio texto="Nenhum." />}
                {repasses.map((d) => (
                    <div key={d.id} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                        <p className="text-[13px] font-black" style={{ color: cor.texto }}>{d.kind === 'machine' ? 'Maquininha' : brl(d.amount)} · {d.driver} → {d.store}</p>
                        <p className="text-[11px]" style={{ color: cor.sub }}>Declarado {d.declaredAt ? quando(d.declaredAt) : '—'} {d.method ? `(${d.method})` : ''} · a loja diz: “{d.note || 'não recebi'}”</p>
                        <Entrada value={notas[d.id] || ''} onChange={(e) => setNotas((n) => ({ ...n, [d.id]: e.target.value }))} placeholder="Observação" maxLength={500} />
                        <div className="grid grid-cols-2 gap-1.5">
                            <button disabled={!!ocupado} onClick={() => agir(d.id + 'c', { action: 'decide_due', id: d.id, decision: 'confirmed', note: notas[d.id] || '' }, 'Resolvido: o repasse conta como feito.')} className="h-10 rounded-full text-[12px] font-black text-white disabled:opacity-50" style={{ background: cor.verde }}>Repasse feito (liberar)</button>
                            <button disabled={!!ocupado} onClick={() => agir(d.id + 'w', { action: 'decide_due', id: d.id, decision: 'waived', note: notas[d.id] || '' }, 'Pendência perdoada.')} className="h-10 rounded-full text-[12px] font-black disabled:opacity-50" style={{ background: cor.cinza, color: cor.texto, border: `1.5px solid ${cor.borda}` }}>Perdoar</button>
                        </div>
                    </div>
                ))}
            </Cartao>

            {decididas.length > 0 && (
                <Cartao>
                    <Titulo>Decididas nos últimos 14 dias ({decididas.length})</Titulo>
                    {decididas.map((d) => (
                        <div key={d.id} className="rounded-2xl p-3" style={{ background: cor.borda }}>
                            <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{d.outcome ? OUTCOME_LABEL[d.outcome] : ''} <span className="font-normal" style={{ color: cor.sub }}>· {d.decidedAt ? quando(d.decidedAt) : ''}</span></p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{d.customer} × {d.store}{d.driver ? ` × ${d.driver}` : ''} · {REFUND_LABEL[d.refundStatus] || ''}{d.refundContested ? ' (cliente contesta o reembolso)' : ''}{d.decisionNote ? ` · “${d.decisionNote}”` : ''}</p>
                        </div>
                    ))}
                </Cartao>
            )}
        </div>
    )
}
