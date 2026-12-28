'use client'
// WhatsApp Bot (Administrador, v4): mostrar o atendimento automático às lojas e ligar cada loja a um número.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { supabase } from '@/lib/supabase/client'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, GRADIENTE } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Vazio, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'

type Estado = 'none' | 'requested' | 'queued' | 'connecting' | 'connected'
interface Loja {
    id: string; name: string; storeSlug: string; whatsapp_bot_opt_in: boolean; whatsapp_bot_phone_number_id: string | null
    whatsapp_bot_display_number: string | null; whatsapp_bot_requested_number: string | null; whatsapp_bot_status: Estado
}
const ESTADO: Record<Estado, string> = { none: 'Não pediu', requested: 'Pediu — na fila', queued: 'Na fila', connecting: 'Conectando', connected: 'Conectado' }

export default function WhatsAppBotV4() {
    const cor = useCorAdmin()
    const [visivel, setVisivel] = useState<boolean | null>(null)
    const [trocando, setTrocando] = useState(false)
    const [lojas, setLojas] = useState<Loja[] | null>(null)
    const [busca, setBusca] = useState('')
    const [achadas, setAchadas] = useState<Loja[]>([])
    const [buscando, setBuscando] = useState(false)
    const [editando, setEditando] = useState<string | null>(null)
    const [idNumero, setIdNumero] = useState('')
    const [numero, setNumero] = useState('')
    const [salvando, setSalvando] = useState(false)

    useEffect(() => {
        supabase.from('feature_flags').select('enabled').eq('key', 'store_whatsapp_bot').maybeSingle()
            .then(({ data }) => setVisivel(!!(data as { enabled?: boolean } | null)?.enabled))
    }, [])

    const carregar = useCallback(async () => {
        try { setLojas((await callAdminApi<{ stores: Loja[] }>('/api/admin/stores/whatsapp-bot/list', {})).stores || []) }
        catch { setLojas([]) }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    useEffect(() => {
        if (busca.trim().length < 2) { setAchadas([]); return }
        setBuscando(true)
        const t = setTimeout(async () => {
            try { setAchadas((await callAdminApi<{ stores: Loja[] }>('/api/admin/stores/whatsapp-bot/list', { query: busca.trim() })).stores || []) }
            catch { setAchadas([]) }
            setBuscando(false)
        }, 300)
        return () => clearTimeout(t)
    }, [busca])

    const alternarVisivel = async () => {
        if (visivel === null) return
        setTrocando(true)
        try {
            await callAdminApi('/api/admin/feature-flags', { key: 'store_whatsapp_bot', enabled: !visivel })
            setVisivel(!visivel)
            toast.success(!visivel ? 'Atendimento automático visível para as lojas' : 'Atendimento automático escondido das lojas')
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar') }
        setTrocando(false)
    }

    const salvarNumero = async (lojaId: string, limpar = false) => {
        setSalvando(true)
        try {
            await callAdminApi('/api/admin/stores/whatsapp-bot/connect', { storeId: lojaId, phoneNumberId: limpar ? '' : idNumero.trim(), displayNumber: limpar ? '' : numero.trim() })
            toast.success(!limpar && idNumero.trim() ? 'Número conectado!' : 'Número desconectado.')
            setEditando(null)
            setAchadas((prev) => prev.filter((s) => s.id !== lojaId))
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Erro ao salvar') }
        setSalvando(false)
    }

    const mudarEstado = async (lojaId: string, estado: Estado) => {
        setSalvando(true)
        try { await callAdminApi('/api/admin/stores/whatsapp-bot/status', { storeId: lojaId, status: estado }); await carregar() }
        catch (e: any) { toast.error(e?.message || 'Erro ao mudar status') }
        setSalvando(false)
    }

    const linha = (l: Loja) => (
        <Cartao key={l.id}>
            <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                    <p className="text-[13.5px] font-black truncate" style={{ color: cor.texto }}>{l.name}</p>
                    <p className="text-[11.5px]" style={{ color: cor.sub }}>{l.whatsapp_bot_phone_number_id ? `Conectado — ${l.whatsapp_bot_display_number || l.whatsapp_bot_phone_number_id}` : ESTADO[l.whatsapp_bot_status || 'none']}</p>
                    {l.whatsapp_bot_requested_number && !l.whatsapp_bot_phone_number_id && <p className="text-[11px]" style={{ color: cor.sub }}>Número pedido: <b>{l.whatsapp_bot_requested_number}</b></p>}
                </div>
                <Chip ativo={editando === l.id} onClick={() => { setEditando(editando === l.id ? null : l.id); setIdNumero(l.whatsapp_bot_phone_number_id || ''); setNumero(l.whatsapp_bot_display_number || '') }}>{l.whatsapp_bot_phone_number_id ? 'Editar' : 'Conectar'}</Chip>
            </div>
            {l.whatsapp_bot_opt_in && !l.whatsapp_bot_phone_number_id && (
                <div className="flex flex-wrap gap-1.5">
                    {(['requested', 'queued', 'connecting'] as Estado[]).map((s) => (
                        <Chip key={s} ativo={l.whatsapp_bot_status === s} onClick={() => mudarEstado(l.id, s)}>{ESTADO[s]}</Chip>
                    ))}
                </div>
            )}
            {editando === l.id && (
                <div className="flex flex-col gap-2">
                    <Campo rotulo="phone_number_id (do painel da Meta)"><Entrada value={idNumero} onChange={(e) => setIdNumero(e.target.value)} /></Campo>
                    <Campo rotulo="Número em E.164 (ex.: 5569999999999)"><Entrada value={numero} onChange={(e) => setNumero(e.target.value)} /></Campo>
                    <div className="flex gap-2">
                        <Botao onClick={() => salvarNumero(l.id)} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</Botao>
                        {l.whatsapp_bot_phone_number_id && <Botao variante="suave" onClick={() => salvarNumero(l.id, true)} disabled={salvando}>Desconectar</Botao>}
                    </div>
                </div>
            )}
        </Cartao>
    )

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-[13.5px] font-black" style={{ color: cor.texto }}>Mostrar o atendimento automático nas lojas</p>
                        <p className="text-[11.5px] mt-0.5" style={{ color: cor.sub }}>{visivel ? 'Visível: as lojas veem o card e podem pedir o serviço.' : 'Escondido: nenhuma loja vê o card. Lojas já conectadas continuam guardadas aqui.'}</p>
                    </div>
                    <button onClick={alternarVisivel} disabled={visivel === null || trocando} role="switch" aria-checked={!!visivel} className="relative w-12 h-7 rounded-full flex-shrink-0 disabled:opacity-60" style={{ background: visivel ? cor.verde : cor.borda }}>
                        <span className="absolute top-0.5 w-6 h-6 rounded-full bg-white transition-all" style={{ left: visivel ? 22 : 2 }} />
                    </button>
                </div>
            </Cartao>

            <Cartao>
                <Titulo sub="Registre o número da loja no WhatsApp Manager da Meta; aqui você só associa o phone_number_id que ele dá à loja certa.">Conectar loja a um número</Titulo>
                <Entrada value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar qualquer loja pelo nome" />
                {buscando && <p className="text-[11px]" style={{ color: cor.sub }}>Buscando…</p>}
                {achadas.map(linha)}
            </Cartao>

            <p className="text-[11px] font-black uppercase tracking-wider px-1" style={{ color: cor.sub }}>Lojas que pediram ({lojas?.length ?? 0})</p>
            {lojas === null ? <Esqueleto className="h-32 w-full rounded-3xl" /> : lojas.length === 0 ? <Cartao><Vazio texto="Nenhuma loja pediu o atendimento automático ainda." /></Cartao> : lojas.map(linha)}
            <span className="hidden" style={{ background: GRADIENTE }} />
        </div>
    )
}
