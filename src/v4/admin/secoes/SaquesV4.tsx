'use client'
// Saques (Administrador, v4): saques que travaram (a Asaas recusou) e o histórico. O saque normal é automático.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, reais, quandoAcon } from '../paletaAdmin'
import { Cartao, Titulo, Vazio, Botao } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { Check, X } from 'lucide-react'

interface Saque {
    id: string
    amount: number
    pix_key: string
    status: 'pending' | 'paid' | 'rejected' | 'failed'
    requested_at: string
    failure_reason: string | null
    profiles: { name: string | null; profileSlug: string | null } | { name: string | null; profileSlug: string | null }[] | null
}

export default function SaquesV4() {
    const cor = useCorAdmin()
    const [saques, setSaques] = useState<Saque[] | null>(null)
    const [agindo, setAgindo] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        try { setSaques((await callAdminApi<{ withdrawals: Saque[] }>('/api/admin/withdrawals')).withdrawals) }
        catch (e: any) { toast.error(e?.message || 'Erro ao carregar saques') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const resolver = async (id: string, acao: 'paid' | 'reject') => {
        setAgindo(id)
        try {
            await callAdminApi(`/api/admin/withdrawals/${id}/mark-paid`, { action: acao })
            toast.success(acao === 'paid' ? 'Saque marcado como pago!' : 'Pedido rejeitado')
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Erro ao atualizar saque') }
        setAgindo(null)
    }

    if (!saques) return <Esqueleto className="h-40 w-full rounded-3xl" />
    const travados = saques.filter((s) => s.status === 'pending' || s.status === 'failed')
    const historico = saques.filter((s) => s.status === 'paid' || s.status === 'rejected')
    const nome = (s: Saque) => { const p = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles; return p?.name || (p?.profileSlug ? `@${p.profileSlug}` : 'Usuário') }

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="O saque é automático: a Asaas paga na hora. Aqui só aparece o que travou.">Precisam de atenção ({travados.length})</Titulo>
                {travados.length === 0 && <Vazio texto="Nenhum saque travado — os automáticos estão passando." />}
                {travados.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-3 rounded-2xl p-3" style={{ background: cor.borda }}>
                        <div className="min-w-0">
                            <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{nome(s)} · {reais(s.amount)}</p>
                            <p className="text-[10.5px] truncate" style={{ color: cor.sub }}>Pix: {s.pix_key} · {quandoAcon(s.requested_at)}</p>
                            {s.status === 'failed' && s.failure_reason && <p className="text-[11px] font-bold mt-0.5" style={{ color: cor.vermelho }}>Falhou: {s.failure_reason}</p>}
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                            <button onClick={() => resolver(s.id, 'paid')} disabled={agindo === s.id} title="Marcar como pago (depois de transferir manualmente)" className="w-9 h-9 rounded-full flex items-center justify-center text-white disabled:opacity-50" style={{ background: cor.verde }}><Check size={16} /></button>
                            <button onClick={() => resolver(s.id, 'reject')} disabled={agindo === s.id} className="w-9 h-9 rounded-full flex items-center justify-center text-white disabled:opacity-50" style={{ background: cor.vermelho }}><X size={16} /></button>
                        </div>
                    </div>
                ))}
            </Cartao>
            {historico.length > 0 && (
                <Cartao>
                    <Titulo>Histórico</Titulo>
                    {historico.map((s) => (
                        <div key={s.id} className="flex items-center justify-between gap-3 rounded-2xl p-3 opacity-80" style={{ background: cor.borda }}>
                            <div className="min-w-0">
                                <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{nome(s)} · {reais(s.amount)}</p>
                                <p className="text-[11px]" style={{ color: cor.sub }}>{s.status === 'paid' ? 'Pago automaticamente' : 'Rejeitado'}</p>
                            </div>
                        </div>
                    ))}
                </Cartao>
            )}
            {saques.length === 0 && <Botao variante="suave" onClick={carregar}>Atualizar</Botao>}
        </div>
    )
}
