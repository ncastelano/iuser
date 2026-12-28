'use client'
// Concedidos (Administrador, v4): dar um plano de graça por um prazo e acompanhar cada concessão (estender ou encerrar).
// Concedido não é venda: é receita zero.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, GRADIENTE } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Vazio, Campo, Entrada, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'

interface Concessao {
    id: string
    active: boolean
    source: 'admin_grant' | 'leader_grant' | 'code' | 'free_trial'
    planName: string
    personName: string | null
    personSlug: string | null
    startsAt: string | null
    endsAt: string | null
    createdAt: string
    grantedByName: string | null
    grantedBySlug: string | null
    reason: string | null
}
interface Lista {
    grants: Concessao[]
    activeCount: number
    plans: { code: string; name: string; count: number }[]
    grantable: { code: string; name: string }[]
}

const ORIGEM: Record<Concessao['source'], string> = {
    admin_grant: 'Concedido pelo admin',
    leader_grant: 'Concedido por liderança',
    code: 'Código promocional',
    free_trial: 'Brinde (resgate do usuário)',
}
const DIAS_PRONTOS = [30, 60, 90, 180, 365]

// Dias do começo até 31/12 (fim do dia, horário de Brasília)
function diasAteFimDoAno(de: number): number {
    const fim = Date.UTC(new Date(de).getUTCFullYear(), 11, 32, 2, 59, 59)
    return Math.max(1, Math.ceil((fim - de) / 86400000))
}
const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—')
const faltam = (iso: string | null) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000)) : null)

export default function ConcedidosV4() {
    const cor = useCorAdmin()
    const [lista, setLista] = useState<Lista | null>(null)
    const [filtro, setFiltro] = useState<'ativos' | 'encerrados' | 'todos'>('ativos')
    const [busca, setBusca] = useState('')
    const [perfil, setPerfil] = useState('')
    const [plano, setPlano] = useState('')
    const [dias, setDias] = useState('30')
    const [inicio, setInicio] = useState('')
    const [motivo, setMotivo] = useState('')
    const [concedendo, setConcedendo] = useState(false)
    const [ocupado, setOcupado] = useState<string | null>(null)
    const [estendendo, setEstendendo] = useState<string | null>(null)

    const carregar = useCallback(async () => {
        try {
            const r = await callAdminApi<Lista>('/api/admin/grants/list')
            setLista(r)
            setPlano((p) => (r.grantable.some((x) => x.code === p) ? p : (r.grantable[0]?.code || '')))
        } catch (e: any) { toast.error(e?.message || 'Erro ao carregar as concessões') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const visiveis = useMemo(() => {
        const q = busca.trim().toLowerCase().replace(/^@/, '')
        return (lista?.grants || []).filter((g) => {
            if (filtro === 'ativos' && !g.active) return false
            if (filtro === 'encerrados' && g.active) return false
            if (!q) return true
            return [g.personName, g.personSlug, g.planName, g.grantedByName, g.grantedBySlug].some((v) => (v || '').toLowerCase().includes(q))
        })
    }, [lista, filtro, busca])

    const conceder = async () => {
        const n = Math.round(Number(dias))
        if (!perfil.trim() || !plano || !Number.isFinite(n) || n < 1) { toast.error('Informe o @, o plano e os dias'); return }
        setConcedendo(true)
        try {
            await callAdminApi('/api/admin/plans/grant', {
                profileSlug: perfil.trim().replace(/^@/, ''),
                planCode: plano,
                days: n,
                reason: motivo.trim() || null,
                startsAt: inicio ? new Date(inicio).toISOString() : null,
            })
            toast.success(`Plano concedido a @${perfil.trim().replace(/^@/, '')} por ${n} dias`)
            setPerfil(''); setMotivo(''); setInicio('')
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Erro ao conceder') }
        finally { setConcedendo(false) }
    }

    const estender = async (g: Concessao, n: number, rotulo: string) => {
        setOcupado(g.id)
        try {
            await callAdminApi('/api/admin/grants/extend', { subscriptionId: g.id, days: n })
            toast.success(`Prazo estendido: ${rotulo}`)
            setEstendendo(null)
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Erro ao estender') }
        setOcupado(null)
    }

    const encerrar = async (g: Concessao) => {
        if (!window.confirm(`Encerrar agora o ${g.planName} de ${g.personName || '@' + g.personSlug}?`)) return
        setOcupado(g.id)
        try {
            await callAdminApi('/api/admin/grants/revoke', { subscriptionId: g.id })
            toast.success('Concessão encerrada')
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Erro ao encerrar') }
        setOcupado(null)
    }

    if (!lista) return <Esqueleto className="h-60 w-full rounded-3xl" />

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Concedido de graça — não é receita">Concedido de graça</Titulo>
                <p className="text-[26px] font-black" style={{ color: cor.texto }}>{lista.activeCount}</p>
                <div className="flex flex-wrap gap-1.5">
                    {lista.plans.map((p) => <span key={p.code} className="text-[11px] font-bold px-3 py-1 rounded-full" style={{ background: cor.borda, color: cor.sub }}>{p.name}: {p.count}</span>)}
                    {lista.plans.length === 0 && <span className="text-[11.5px]" style={{ color: cor.sub }}>Nenhum plano concedido de graça ativo.</span>}
                </div>
            </Cartao>

            <Cartao>
                <Titulo sub="A pessoa fica com o plano ativo pelo tempo escolhido, sem pagar e sem passar pela Asaas. Se já tem esse plano concedido, o prazo é renovado.">Conceder um plano</Titulo>
                {lista.grantable.length === 0 ? (
                    <p className="text-[12px] font-bold" style={{ color: cor.vermelho }}>Nenhum plano está liberado para concessão. Marque o plano como concedível em Planos.</p>
                ) : (
                    <>
                        <Campo rotulo="Perfil (@)"><Entrada value={perfil} onChange={(e) => setPerfil(e.target.value)} placeholder="@usuario" /></Campo>
                        <Campo rotulo="Plano">
                            <select value={plano} onChange={(e) => setPlano(e.target.value)} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                                {lista.grantable.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                            </select>
                        </Campo>
                        <Campo rotulo="Por quanto tempo (dias)">
                            <div className="flex flex-wrap gap-1.5">
                                <Chip ativo={Number(dias) === diasAteFimDoAno(Date.now())} onClick={() => setDias(String(diasAteFimDoAno(inicio ? new Date(inicio).getTime() : Date.now())))}>Até o fim do ano</Chip>
                                {DIAS_PRONTOS.map((d) => <Chip key={d} ativo={Number(dias) === d} onClick={() => setDias(String(d))}>{d === 365 ? '1 ano' : `${d} dias`}</Chip>)}
                            </div>
                            <Entrada inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, ''))} className="mt-2" />
                        </Campo>
                        <Campo rotulo="Começa em (opcional — vazio = agora)"><Entrada type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} /></Campo>
                        <Campo rotulo="Motivo (opcional, fica registrado)"><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex: parceria" /></Campo>
                        <div><Botao onClick={conceder} disabled={concedendo || !perfil.trim() || !plano}>{concedendo ? 'Concedendo…' : 'Conceder'}</Botao></div>
                    </>
                )}
            </Cartao>

            <div className="flex flex-wrap gap-1.5 items-center">
                {(['ativos', 'encerrados', 'todos'] as const).map((f) => <Chip key={f} ativo={filtro === f} onClick={() => setFiltro(f)}>{f[0].toUpperCase() + f.slice(1)}</Chip>)}
            </div>
            <Entrada value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por pessoa, plano ou quem concedeu" />

            {visiveis.length === 0 ? <Cartao><Vazio texto={`Nenhuma concessão ${busca ? 'com essa busca' : 'por aqui'}.`} /></Cartao> : visiveis.map((g) => {
                const resta = faltam(g.endsAt)
                const base = Math.max(Date.now(), g.endsAt ? new Date(g.endsAt).getTime() : 0)
                const opcoes: { n: number; rotulo: string }[] = [
                    ...(diasAteFimDoAno(base) >= 1 ? [{ n: diasAteFimDoAno(base), rotulo: 'Até o fim do ano' }] : []),
                    ...DIAS_PRONTOS.map((d) => ({ n: d, rotulo: d === 365 ? '+ 1 ano' : `+ ${d} dias` })),
                ]
                return (
                    <Cartao key={g.id}>
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>
                                    {g.personName || (g.personSlug ? `@${g.personSlug}` : 'Pessoa')}
                                    {g.personSlug && g.personName ? <span className="font-normal" style={{ color: cor.sub }}> @{g.personSlug}</span> : null} · {g.planName}
                                </p>
                                <p className="text-[11px]" style={{ color: cor.sub }}>{ORIGEM[g.source]}{g.grantedByName || g.grantedBySlug ? ` · por ${g.grantedByName || '@' + g.grantedBySlug}` : ''} · concedido em {data(g.createdAt)}</p>
                                <p className="text-[11px]" style={{ color: cor.sub }}>{g.startsAt && new Date(g.startsAt).getTime() > Date.now() ? `Começa em ${data(g.startsAt)} · ` : ''}até {data(g.endsAt)}</p>
                                {g.reason && <p className="text-[11px] italic mt-0.5" style={{ color: cor.sub }}>“{g.reason}”</p>}
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full flex-shrink-0" style={g.active ? { background: '#22c55e20', color: cor.verde } : { background: cor.borda, color: cor.sub }}>
                                {g.active ? (resta != null ? `faltam ${resta} ${resta === 1 ? 'dia' : 'dias'}` : 'ativa') : 'encerrada'}
                            </span>
                        </div>
                        {g.active && g.source !== 'free_trial' && (
                            <div className="flex flex-col gap-2">
                                <div className="flex flex-wrap gap-2">
                                    <Botao onClick={() => setEstendendo(estendendo === g.id ? null : g.id)} disabled={ocupado !== null}>{estendendo === g.id ? 'Fechar' : 'Estender'}</Botao>
                                    <Botao variante="perigo" onClick={() => encerrar(g)} disabled={ocupado !== null}>Encerrar agora</Botao>
                                </div>
                                {estendendo === g.id && (
                                    <div className="flex flex-col gap-2 rounded-2xl p-3" style={{ background: cor.borda }}>
                                        <p className="text-[11px] font-bold" style={{ color: cor.sub }}>Somar quanto tempo ao prazo atual?</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {opcoes.map((o) => (
                                                <button key={o.rotulo} onClick={() => estender(g, o.n, o.rotulo)} disabled={ocupado !== null} className="px-3 py-1.5 rounded-full text-[11px] font-black disabled:opacity-50" style={{ background: cor.fundo, color: '#f97316', border: '1px solid #f97316' }}>
                                                    {ocupado === g.id ? '…' : o.rotulo}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </Cartao>
                )
            })}
        </div>
    )
}
