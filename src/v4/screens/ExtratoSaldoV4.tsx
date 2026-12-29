'use client'
// Aba "Extrato" do Saldo iUser na v4: o saldo da carteira (a soma das comissões e dos saques), o pedido de saque por Pix (mínimo de
// R$ 100, o mesmo do servidor, que faz a transferência) e o histórico de lançamentos e de pedidos de saque. Mesmas consultas da v3.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const MINIMO_SAQUE = 100
const TIPOS_CHAVE = [{ id: 'cpf', label: 'CPF' }, { id: 'cnpj', label: 'CNPJ' }, { id: 'email', label: 'E-mail' }, { id: 'phone', label: 'Telefone' }, { id: 'random', label: 'Chave aleatória' }]
const LARANJA = '#f97316'
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')
const STATUS: Record<string, string> = { pending: 'Aguardando', processing: 'Em andamento', completed: 'Pago', failed: 'Não pago', cancelled: 'Cancelado' }

interface Lanc { id: string; type: string; amount: number; description: string | null; created_at: string }
interface Saque { id: string; amount: number; pix_key: string; status: string; failure_reason: string | null; requested_at: string }

export default function ExtratoSaldoV4({ cor, cartao, userId }: {
    cor: { texto: string; sub: string; cinza: string; borda: string }
    cartao: React.CSSProperties
    userId: string
}) {
    const [lancs, setLancs] = useState<Lanc[] | null>(null)
    const [saques, setSaques] = useState<Saque[]>([])
    const [valor, setValor] = useState('')
    const [chave, setChave] = useState('')
    const [tipoChave, setTipoChave] = useState('cpf')
    const [enviando, setEnviando] = useState(false)
    const [mostrarForm, setMostrarForm] = useState(false)

    const carregar = useCallback(async () => {
        const [{ data: tx }, { data: w }] = await Promise.all([
            supabase.from('wallet_transactions').select('id, type, amount, description, created_at').eq('user_id', userId).order('created_at', { ascending: false }),
            supabase.from('withdrawal_requests').select('id, amount, pix_key, status, failure_reason, requested_at').eq('user_id', userId).order('requested_at', { ascending: false }),
        ])
        setLancs((tx as Lanc[]) || [])
        setSaques((w as Saque[]) || [])
    }, [userId])

    useEffect(() => { void carregar() }, [carregar])

    const saldo = (lancs || []).reduce((s, l) => s + Number(l.amount), 0)

    const pedirSaque = async () => {
        const n = Number(valor.replace(',', '.'))
        if (!n || n <= 0) { toast.error('Informe um valor válido'); return }
        if (n < MINIMO_SAQUE) { toast.error(`Valor mínimo de saque: ${brl(MINIMO_SAQUE)}`); return }
        if (n > saldo) { toast.error('Saldo insuficiente'); return }
        if (!chave.trim()) { toast.error('Informe sua chave Pix'); return }
        setEnviando(true)
        try {
            const { data: { session } } = await supabase.auth.getSession()
            const res = await fetch('/api/wallet/request-withdrawal', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
                body: JSON.stringify({ amount: n, pixKey: chave.trim(), pixKeyType: tipoChave }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'Erro ao solicitar saque')
            toast.success('Saque enviado! O Pix já foi transferido para a sua chave.')
            setMostrarForm(false); setValor(''); setChave('')
            await carregar()
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Erro ao solicitar saque')
        } finally {
            setEnviando(false)
        }
    }

    if (lancs === null) return <div className="flex flex-col gap-2 mt-3">{[0, 1].map((i) => <Esqueleto key={i} className="h-[72px] w-full rounded-2xl" />)}</div>

    const pode = saldo >= MINIMO_SAQUE

    return (
        <div className="mt-3 flex flex-col gap-3">
            <div className="rounded-2xl p-4" style={cartao}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Saldo na carteira</p>
                <p className="text-[24px] font-black">{brl(saldo)}</p>
                {!pode && <p className="text-[12px] font-semibold mt-1" style={{ color: cor.sub }}>Saque mínimo de {brl(MINIMO_SAQUE)} — faltam {brl(MINIMO_SAQUE - saldo)}.</p>}
                {pode && !mostrarForm && (
                    <button type="button" onClick={() => setMostrarForm(true)} className="mt-3 h-10 px-4 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Sacar por Pix</button>
                )}
                {pode && mostrarForm && (
                    <div className="mt-3 flex flex-col gap-2">
                        <div className="flex gap-2">
                            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder={`Valor (mín. ${brl(MINIMO_SAQUE)})`}
                                className="flex-1 min-w-0 h-11 rounded-xl px-3 text-[14px] outline-none" style={{ background: cor.borda, color: cor.texto }} />
                            <select value={tipoChave} onChange={(e) => setTipoChave(e.target.value)} className="h-11 rounded-xl px-2 text-[13px]" style={{ background: cor.borda, color: cor.texto }}>
                                {TIPOS_CHAVE.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                            </select>
                        </div>
                        <input value={chave} onChange={(e) => setChave(e.target.value)} placeholder="Chave Pix" className="h-11 rounded-xl px-3 text-[14px] outline-none" style={{ background: cor.borda, color: cor.texto }} />
                        <div className="flex gap-2">
                            <button type="button" onClick={pedirSaque} disabled={enviando} className="h-10 px-4 rounded-full text-[13px] font-black text-white disabled:opacity-60" style={{ background: DEGRADE_LARANJA_VERMELHO }}>{enviando ? 'Enviando…' : 'Pedir saque'}</button>
                            <button type="button" onClick={() => setMostrarForm(false)} className="h-10 px-4 rounded-full text-[13px] font-black" style={{ background: cor.borda, color: cor.texto }}>Cancelar</button>
                        </div>
                    </div>
                )}
            </div>

            {saques.length > 0 && (
                <div className="flex flex-col gap-2">
                    <p className="text-[11px] font-black uppercase tracking-wider px-1" style={{ color: cor.sub }}>Pedidos de saque</p>
                    {saques.map((w) => (
                        <div key={w.id} className="flex items-center gap-3 rounded-2xl p-3" style={cartao}>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[14px] font-black">{brl(Number(w.amount))}</span>
                                <span className="block text-[11.5px] font-semibold truncate" style={{ color: cor.sub }}>{data(w.requested_at)} · {w.pix_key}{w.failure_reason ? ` · ${w.failure_reason}` : ''}</span>
                            </span>
                            <span className="text-[11px] font-black flex-shrink-0" style={{ color: w.status === 'completed' ? '#16a34a' : LARANJA }}>{STATUS[w.status] ?? w.status}</span>
                        </div>
                    ))}
                </div>
            )}

            <div className="flex flex-col gap-2">
                <p className="text-[11px] font-black uppercase tracking-wider px-1" style={{ color: cor.sub }}>Lançamentos</p>
                {lancs.length === 0 ? (
                    <p className="text-[13px] font-semibold text-center py-6" style={{ color: cor.sub }}>Ainda não há lançamentos. As comissões das suas indicações aparecem aqui.</p>
                ) : lancs.map((l) => {
                    const v = Number(l.amount)
                    return (
                        <div key={l.id} className="flex items-center gap-3 rounded-2xl p-3" style={cartao}>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[13.5px] font-black truncate">{l.description || (l.type === 'commission_credit' ? 'Comissão' : 'Saque')}</span>
                                <span className="block text-[11.5px] font-semibold" style={{ color: cor.sub }}>{data(l.created_at)}</span>
                            </span>
                            <span className="text-[14px] font-black flex-shrink-0" style={{ color: v >= 0 ? '#16a34a' : '#ef4444' }}>{v >= 0 ? '+' : ''}{brl(v)}</span>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
