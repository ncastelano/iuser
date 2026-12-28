'use client'
// Créditos (Administrador, v4): cartões de crédito do iUser — campanhas, PDF dos cartões e o que o iUser deve a cada loja.
import { useCallback, useEffect, useState } from 'react'
import { creditCardsPdf } from '@/lib/printCards'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, GRADIENTE } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { Printer, Plus, Check, Copy } from 'lucide-react'

interface Campanha { id: string; name: string; value: number; min_order: number; ends_at: string | null; active: boolean; created_at: string; codes: number; used: number; spent: number }
interface Loja { store_id: string; name: string; slug: string; due: number; pending: number; paid: number; pix_key: string | null }
interface Visao { campaigns: Campanha[]; stores: Loja[]; totals: { due: number; pending: number; paid: number } }

const reais = (n: number) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

async function imprimirCartoes(c: Campanha, codigos: string[]) {
    const origem = window.location.origin
    const ate = c.ends_at ? `Vale até ${new Date(c.ends_at).toLocaleDateString('pt-BR')}` : 'Sem data de validade'
    const minimo = c.min_order > 0 ? ` · pedido a partir de ${reais(c.min_order)}` : ''
    await creditCardsPdf({
        title: 'de desconto no seu pedido em qualquer loja do iUser',
        value: reais(c.value),
        footer: `${ate}${minimo} · 1 por pessoa · iuser.com.br/resgatar`,
        codes: codigos.map((k) => ({ code: k, url: `${origem}/resgatar?codigo=${k}` })),
    })
    toast.success('PDF dos cartões baixado')
}

export default function CreditosV4() {
    const cor = useCorAdmin()
    const [visao, setVisao] = useState<Visao | null>(null)
    const [ocupado, setOcupado] = useState<string | null>(null)
    const [form, setForm] = useState({ name: '', value: '10', minOrder: '0', codes: '100', endsAt: '' })

    const carregar = useCallback(async () => {
        try { setVisao(await callAdminApi<Visao>('/api/admin/credits', { action: 'load' })) }
        catch (e: any) { toast.error(e?.message || 'Não foi possível carregar') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const agir = async (chave: string, corpo: Record<string, unknown>, ok: string) => {
        setOcupado(chave)
        try { await callAdminApi('/api/admin/credits', corpo); toast.success(ok); await carregar() }
        catch (e: any) { toast.error(e?.message || 'Não deu certo') }
        setOcupado(null)
    }
    const imprimir = async (c: Campanha, so: boolean) => {
        setOcupado('print-' + c.id)
        try {
            const r = await callAdminApi<{ codes: { code: string; status: string }[] }>('/api/admin/credits', { action: 'codes', campaign: c.id })
            const lista = r.codes.filter((k) => !so || k.status === 'available').map((k) => k.code)
            if (!lista.length) toast.info('Nenhum cartão para imprimir.')
            else await imprimirCartoes(c, lista)
        } catch (e: any) { toast.error(e?.message || 'Não deu para gerar os cartões') }
        setOcupado(null)
    }

    if (!visao) return <Esqueleto className="h-60 w-full rounded-3xl" />

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Cartões impressos para divulgação: o cliente ganha o desconto no pedido e o iUser paga esse valor à loja (por Pix, por fora).">Cartões de crédito do iUser</Titulo>
                <div className="grid grid-cols-3 gap-2 text-center">
                    {([['A pagar às lojas', visao.totals.due, cor.vermelho], ['Em pedidos abertos', visao.totals.pending, '#ca8a04'], ['Já pago', visao.totals.paid, cor.verde]] as const).map(([rotulo, valor, c]) => (
                        <div key={rotulo} className="rounded-2xl p-2.5" style={{ background: cor.borda }}>
                            <p className="text-[14px] font-black" style={{ color: c }}>{reais(valor)}</p>
                            <p className="text-[10px]" style={{ color: cor.sub }}>{rotulo}</p>
                        </div>
                    ))}
                </div>
            </Cartao>

            <Cartao>
                <Titulo>Nova campanha</Titulo>
                <Campo rotulo="Nome"><Entrada value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value.slice(0, 80) })} placeholder="Ex.: Feira do bairro" /></Campo>
                <div className="grid grid-cols-2 gap-2">
                    <Campo rotulo="Valor (R$)"><Entrada inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></Campo>
                    <Campo rotulo="Pedido mínimo (R$)"><Entrada inputMode="decimal" value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} /></Campo>
                    <Campo rotulo="Quantos cartões"><Entrada inputMode="numeric" value={form.codes} onChange={(e) => setForm({ ...form, codes: e.target.value.replace(/\D/g, '') })} /></Campo>
                    <Campo rotulo="Vale até (opcional)"><Entrada type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></Campo>
                </div>
                <p className="text-[11.5px]" style={{ color: cor.sub }}>Custo máximo se todos forem usados: <b style={{ color: cor.texto }}>{reais((Number(form.value.replace(',', '.')) || 0) * (Number(form.codes) || 0))}</b></p>
                <div><Botao disabled={ocupado === 'create'} onClick={() => agir('create', { action: 'create', ...form, endsAt: form.endsAt ? `${form.endsAt}T23:59:59-04:00` : null }, 'Campanha criada')}><span className="flex items-center gap-1"><Plus size={13} /> {ocupado === 'create' ? 'Gerando…' : 'Criar e gerar os códigos'}</span></Botao></div>
            </Cartao>

            {visao.campaigns.length === 0 ? <Cartao><Vazio texto="Nenhuma campanha ainda." /></Cartao> : visao.campaigns.map((c) => (
                <Cartao key={c.id}>
                    <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-[14px] font-black truncate" style={{ color: cor.texto }}>{c.name}</p>
                            <p className="text-[11.5px]" style={{ color: cor.sub }}>{reais(c.value)}{c.min_order > 0 ? ` · mínimo ${reais(c.min_order)}` : ''} · {c.ends_at ? `até ${new Date(c.ends_at).toLocaleDateString('pt-BR')}` : 'sem validade'}</p>
                        </div>
                        <button onClick={() => agir('act-' + c.id, { action: 'set_active', campaign: c.id, active: !c.active }, c.active ? 'Campanha pausada' : 'Campanha ligada')} className="h-8 px-3 rounded-full text-[11px] font-black flex-shrink-0" style={c.active ? { background: '#16a34a22', color: cor.verde } : { background: cor.borda, color: cor.sub }}>{c.active ? 'Ligada' : 'Pausada'}</button>
                    </div>
                    <p className="text-[12px]" style={{ color: cor.texto }}><b>{c.used}</b> de {c.codes} usados · {reais(c.spent)} em descontos</p>
                    <div className="flex flex-wrap gap-2">
                        <Botao variante="suave" onClick={() => imprimir(c, true)} disabled={ocupado === 'print-' + c.id}><span className="flex items-center gap-1"><Printer size={13} /> PDF dos não usados</span></Botao>
                        <Botao variante="suave" onClick={() => { const n = window.prompt('Quantos cartões a mais?', '50'); if (n) void agir('add-' + c.id, { action: 'add_codes', campaign: c.id, codes: Number(n) }, 'Cartões gerados') }}>+ Gerar mais</Botao>
                    </div>
                </Cartao>
            ))}

            <Cartao>
                <Titulo>O que o iUser deve a cada loja</Titulo>
                {visao.stores.length === 0 && <Vazio texto="Nenhum cartão usado ainda." />}
                {visao.stores.map((s) => (
                    <div key={s.store_id} className="rounded-2xl p-3 flex flex-col gap-1.5" style={{ background: cor.borda }}>
                        <div className="flex items-baseline justify-between gap-2">
                            <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{s.name}</p>
                            <p className="text-[14px] font-black" style={{ color: s.due > 0 ? cor.vermelho : cor.sub }}>{reais(s.due)}</p>
                        </div>
                        <p className="text-[11px]" style={{ color: cor.sub }}>Em pedidos abertos {reais(s.pending)} · já pago {reais(s.paid)}</p>
                        {s.due > 0 && (
                            <div className="flex flex-wrap gap-2 items-center">
                                {s.pix_key
                                    ? <button onClick={() => { void navigator.clipboard.writeText(s.pix_key!); toast.success('Chave Pix copiada') }} className="h-8 px-3 rounded-full text-[11px] font-black flex items-center gap-1" style={{ background: cor.cinza, color: cor.texto }}><Copy size={12} /> Copiar Pix</button>
                                    : <span className="text-[11px]" style={{ color: '#ca8a04' }}>A loja não cadastrou chave Pix</span>}
                                <button disabled={ocupado === 'pay-' + s.store_id} onClick={() => { if (window.confirm(`Confirmar que o iUser já mandou ${reais(s.due)} para ${s.name}?`)) void agir('pay-' + s.store_id, { action: 'mark_paid', store: s.store_id, note: 'Pix' }, 'Marcado como pago') }} className="h-8 px-3 rounded-full text-[11px] font-black text-white flex items-center gap-1" style={{ background: cor.verde }}><Check size={12} /> Já paguei</button>
                            </div>
                        )}
                    </div>
                ))}
            </Cartao>
        </div>
    )
}
