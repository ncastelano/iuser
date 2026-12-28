'use client'
// Denúncias (Administrador, v4): conteúdo denunciado — ocultar, manter ou restaurar, com o motivo que o autor vê.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { ADMIN_ACTIONS, reasonSummary, TARGET_LABEL, type ModerationAction, type ReportReason, type ReportTarget } from '@/modules/moderation'
import { useCorAdmin, GRADIENTE, quandoAcon } from '../paletaAdmin'
import { Cartao, Titulo, Vazio, Entrada } from '../ui'
import { Esqueleto } from '../../Esqueleto'

interface Item {
    type: ReportTarget; id: string; text: string; image: string | null; extra: string | null; author: string | null; authorHiddenCount: number
    reasons: ReportReason[]; notes: string[]; reporters: number; lastReportAt: string | null
    status: 'hidden' | 'cleared' | null; source: 'reports' | 'admin' | null; decidedAt: string | null; modNote: string | null
}

export default function DenunciasV4() {
    const cor = useCorAdmin()
    const [carregando, setCarregando] = useState(true)
    const [pendentes, setPendentes] = useState<Item[]>([])
    const [ocultos, setOcultos] = useState<Item[]>([])
    const [notas, setNotas] = useState<Record<string, string>>({})
    const [escolha, setEscolha] = useState<{ chave: string; acao: ModerationAction } | null>(null)
    const [ocupado, setOcupado] = useState(false)
    const [feito, setFeito] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        try { const r = await callAdminApi<{ pending: Item[]; hidden: Item[] }>('/api/admin/moderation', { action: 'list' }); setPendentes(r.pending); setOcultos(r.hidden) }
        catch (e: any) { toast.error(e?.message || 'Erro ao carregar') }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const decidir = async (it: Item, acao: ModerationAction) => {
        setOcupado(true)
        try {
            await callAdminApi('/api/admin/moderation', { action: 'decide', type: it.type, id: it.id, moderation: acao, note: notas[`${it.type}:${it.id}`] || '' })
            const rotulo = ADMIN_ACTIONS.find((a) => a.code === acao)?.label
            toast.success(`Decisão registrada: ${rotulo}.`)
            setFeito(`Decisão registrada: ${rotulo} (${TARGET_LABEL[it.type]}).`)
            setEscolha(null)
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Não deu certo.') }
        setOcupado(false)
    }

    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />

    const cartao = (it: Item) => {
        const chave = `${it.type}:${it.id}`
        const escolhida = escolha?.chave === chave ? ADMIN_ACTIONS.find((a) => a.code === escolha.acao) : null
        const acoes = ADMIN_ACTIONS.filter((a) => (it.status === 'hidden' ? a.code !== 'hide' : a.code !== 'restore'))
        return (
            <div key={chave} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda, border: it.status === 'hidden' ? `1.5px solid ${cor.vermelho}` : 'none' }}>
                <p className="text-[10.5px] font-black uppercase" style={{ color: '#f97316' }}>
                    {TARGET_LABEL[it.type]}{it.extra ? ` · ${it.extra}` : ''}{it.status === 'hidden' ? ` · OCULTO (${it.source === 'reports' ? 'por denúncias' : 'pelo admin'})` : it.status === 'cleared' ? ' · mantido' : ''}
                </p>
                <p className="text-[13px] break-words" style={{ color: cor.texto }}>{it.text || '(sem texto)'}</p>
                {it.image && <img src={it.image} alt="" className="w-28 h-28 object-cover rounded-2xl" />}
                <p className="text-[11px]" style={{ color: cor.sub }}>
                    Autor: <b>{it.author || 'desconhecido'}</b>{it.authorHiddenCount > 1 ? ` · ${it.authorHiddenCount} conteúdos dele já foram ocultados` : ''}
                    {it.reporters > 0 ? ` · ${it.reporters} pessoa(s) denunciaram: ${reasonSummary(it.reasons)}` : ''}{it.lastReportAt ? ` · última ${quandoAcon(it.lastReportAt)}` : ''}
                </p>
                {it.notes.length > 0 && <p className="text-[11px] italic" style={{ color: cor.sub }}>“{it.notes.join('” · “')}”</p>}
                {escolhida ? (
                    <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.fundo, border: '1.5px solid #f97316' }}>
                        <p className="text-[13px] font-black" style={{ color: cor.texto }}>Confirmar: {escolhida.label}</p>
                        <p className="text-[11.5px]" style={{ color: cor.sub }}>{escolhida.hint}</p>
                        <div className="grid grid-cols-2 gap-1.5">
                            <button onClick={() => setEscolha(null)} className="h-10 rounded-full text-[12px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Voltar</button>
                            <button onClick={() => decidir(it, escolhida.code)} disabled={ocupado} className="h-10 rounded-full text-[12px] font-black text-white disabled:opacity-50" style={{ background: GRADIENTE }}>{ocupado ? 'Enviando…' : 'Confirmar'}</button>
                        </div>
                    </div>
                ) : (
                    <>
                        <Entrada value={notas[chave] || ''} onChange={(e) => setNotas((n) => ({ ...n, [chave]: e.target.value }))} placeholder="Motivo (o autor vê, se ocultar)" maxLength={500} />
                        <div className="grid grid-cols-3 gap-1.5">
                            {acoes.map((a) => (
                                <button key={a.code} title={a.hint} onClick={() => setEscolha({ chave, acao: a.code })} className="h-10 rounded-full text-[12px] font-black" style={a.code === 'hide' ? { background: cor.vermelho, color: '#fff' } : { background: cor.cinza, color: cor.texto, border: `1.5px solid ${cor.borda}` }}>{a.label}</button>
                            ))}
                        </div>
                    </>
                )}
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Três pessoas diferentes denunciando ocultam o conteúdo até você decidir. Ocultar some para todos; manter faz o conteúdo nunca mais ser ocultado por denúncias; restaurar volta tudo.">Denúncias</Titulo>
            </Cartao>
            {feito && (
                <div className="rounded-2xl p-3 flex items-center justify-between gap-2" style={{ background: '#22c55e18', border: `1.5px solid ${cor.verde}` }}>
                    <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>✓ {feito}</p>
                    <button onClick={() => setFeito(null)} className="text-[11px] font-bold underline" style={{ color: cor.sub }}>Ok</button>
                </div>
            )}
            <Cartao>
                <Titulo>Para analisar ({pendentes.length})</Titulo>
                {pendentes.length === 0 && <Vazio texto="Nenhuma denúncia nova." />}
                {pendentes.map(cartao)}
            </Cartao>
            <Cartao>
                <Titulo>Ocultos agora ({ocultos.length})</Titulo>
                {ocultos.length === 0 && <Vazio texto="Nada oculto." />}
                {ocultos.map(cartao)}
            </Cartao>
        </div>
    )
}
