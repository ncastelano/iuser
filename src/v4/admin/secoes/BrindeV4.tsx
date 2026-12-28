'use client'
// Brinde (Administrador, v4): liga/desliga o teste grátis do Pré-pago e mostra quem já resgatou.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { callAdminApi } from '@/lib/callAdminApi'
import { DEFAULT_TRIAL_DAYS } from '@/hooks/useFreeTrial'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'

interface Resgate { profileId: string; name: string | null; profileSlug: string | null; claimedAt: string; endsAt: string }
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

export default function BrindeV4() {
    const cor = useCorAdmin()
    const [carregando, setCarregando] = useState(true)
    const [faltaTabela, setFaltaTabela] = useState(false)
    const [ligado, setLigado] = useState(true)
    const [dias, setDias] = useState(String(DEFAULT_TRIAL_DAYS))
    const [resgates, setResgates] = useState<Resgate[]>([])
    const [total, setTotal] = useState(0)
    const [salvando, setSalvando] = useState(false)

    const carregar = useCallback(async () => {
        setCarregando(true)
        const { data: cfg, error } = await supabase.from('free_trial_settings').select('enabled, duration_days').eq('id', 1).maybeSingle()
        if (error) setFaltaTabela(true)
        else {
            setFaltaTabela(false)
            if (cfg) { setLigado(!!cfg.enabled); setDias(String(cfg.duration_days)) }
        }
        try { const r = await callAdminApi<{ total: number; claims: Resgate[] }>('/api/admin/free-trial/claims'); setResgates(r.claims); setTotal(r.total) }
        catch { setResgates([]) }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const salvar = async () => {
        setSalvando(true)
        try { await callAdminApi('/api/admin/free-trial/settings', { enabled: ligado, durationDays: Number(dias) }); toast.success('Brinde atualizado!') }
        catch (e: any) { toast.error(e?.message || 'Erro ao salvar o brinde') }
        setSalvando(false)
    }

    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />
    if (faltaTabela) return <Cartao><Titulo sub="A tabela free_trial_settings não foi encontrada. Rode a migration e recarregue.">Configuração do brinde ainda não disponível</Titulo></Cartao>

    const agora = Date.now()
    const ativos = resgates.filter((r) => new Date(r.endsAt).getTime() > agora).length

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Quem resgata ganha o plano Pré-pago de graça pelo tempo abaixo, contado a partir do resgate. Cada conta (CPF/CNPJ e aparelho) resgata uma vez só. Mudar a duração só vale para quem resgatar daqui pra frente.">Brinde: teste grátis do Pré-pago</Titulo>
                <label className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-bold" style={{ color: cor.texto }}>Brinde disponível para as pessoas</span>
                    <input type="checkbox" checked={ligado} onChange={(e) => setLigado(e.target.checked)} className="w-5 h-5" />
                </label>
                <Campo rotulo="Duração (dias)"><Entrada inputMode="numeric" value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, ''))} /></Campo>
                <div><Botao onClick={salvar} disabled={salvando || !dias}>{salvando ? 'Salvando…' : 'Salvar'}</Botao></div>
            </Cartao>
            <Cartao>
                <Titulo sub={`${ativos} com o brinde ativo`}>Quem já resgatou · {total} {total === 1 ? 'pessoa' : 'pessoas'}</Titulo>
                {resgates.length === 0 ? <Vazio texto="Ninguém resgatou ainda." /> : resgates.map((r) => {
                    const ativo = new Date(r.endsAt).getTime() > agora
                    return (
                        <div key={r.profileId} className="flex items-center justify-between gap-3 rounded-2xl p-3" style={{ background: cor.borda }}>
                            <div className="min-w-0">
                                <p className="text-[12.5px] font-black truncate" style={{ color: cor.texto }}>{r.name || 'Sem nome'}{r.profileSlug ? ` · @${r.profileSlug}` : ''}</p>
                                <p className="text-[10.5px]" style={{ color: cor.sub }}>Resgatou em {data(r.claimedAt)} · até {data(r.endsAt)}</p>
                            </div>
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full flex-shrink-0" style={ativo ? { background: '#22c55e20', color: cor.verde } : { background: cor.cinza, color: cor.sub }}>{ativo ? 'Ativo' : 'Acabou'}</span>
                        </div>
                    )
                })}
            </Cartao>
        </div>
    )
}
