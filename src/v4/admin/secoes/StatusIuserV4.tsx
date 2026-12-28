'use client'
// iUser status (Administrador, v4): ranking de pontos e, ao abrir uma pessoa, de onde vieram os pontos (só leitura).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Search } from 'lucide-react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, GRADIENTE } from '../paletaAdmin'
import { Cartao, Titulo, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'

interface Ranking { position: number; profileId: string; total: number; name: string | null; slug: string | null; avatarUrl: string | null; events: number; lastAt: string | null }
interface Evento { id: string; at: string; action: string; label: string; points: number; detail: string | null }

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })

export default function StatusIuserV4() {
    const cor = useCorAdmin()
    const [carregando, setCarregando] = useState(true)
    const [linhas, setLinhas] = useState<Ranking[]>([])
    const [busca, setBusca] = useState('')
    const [aberto, setAberto] = useState<string | null>(null)
    const [eventos, setEventos] = useState<Record<string, Evento[] | 'carregando'>>({})

    useEffect(() => {
        callAdminApi<{ ranking: Ranking[] }>('/api/admin/iuser-status', { action: 'list' })
            .then((r) => setLinhas(r.ranking))
            .catch((e) => toast.error(e?.message || 'Erro ao carregar o ranking'))
            .finally(() => setCarregando(false))
    }, [])

    const abrir = useCallback(async (id: string) => {
        if (aberto === id) { setAberto(null); return }
        setAberto(id)
        if (eventos[id]) return
        setEventos((p) => ({ ...p, [id]: 'carregando' }))
        try {
            const r = await callAdminApi<{ events: Evento[] }>('/api/admin/iuser-status', { action: 'events', profileId: id })
            setEventos((p) => ({ ...p, [id]: r.events }))
        } catch (e: any) {
            toast.error(e?.message || 'Erro ao carregar o extrato')
            setEventos((p) => { const n = { ...p }; delete n[id]; return n })
        }
    }, [aberto, eventos])

    const filtrados = useMemo(() => {
        const q = busca.trim().toLowerCase().replace(/^@/, '')
        return q ? linhas.filter((r) => (r.name || '').toLowerCase().includes(q) || (r.slug || '').toLowerCase().includes(q)) : linhas
    }, [linhas, busca])

    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Quem tem mais pontos primeiro. Toque numa pessoa para ver de onde vieram os pontos: o que fez, quantos pontos valeu, o dia e a hora. O valor de cada ganho fica congelado na hora em que aconteceu.">iUser status</Titulo>
                <div className="flex items-center gap-2 rounded-full px-4 py-2.5" style={{ background: cor.borda }}>
                    <Search size={14} style={{ color: cor.sub }} />
                    <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou @usuário" className="flex-1 bg-transparent outline-none text-[13px]" style={{ color: cor.texto }} />
                </div>
            </Cartao>

            {filtrados.length === 0 ? <Cartao><Vazio texto="Ninguém encontrado." /></Cartao> : filtrados.map((r) => {
                const abre = aberto === r.profileId
                const ev = eventos[r.profileId]
                return (
                    <Cartao key={r.profileId}>
                        <button onClick={() => abrir(r.profileId)} className="w-full flex items-center gap-3 text-left">
                            <span className="w-7 text-center text-[12px] font-black flex-shrink-0" style={{ color: cor.sub }}>{r.position}º</span>
                            {r.avatarUrl
                                // eslint-disable-next-line @next/next/no-img-element
                                ? <img src={r.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover flex-shrink-0" />
                                : <span className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-black text-white flex-shrink-0" style={{ background: GRADIENTE }}>{(r.name || '?').charAt(0).toUpperCase()}</span>}
                            <span className="min-w-0 flex-1">
                                <span className="block text-[13px] font-black truncate" style={{ color: cor.texto }}>{r.name || 'Perfil'}</span>
                                <span className="block text-[11px] truncate" style={{ color: cor.sub }}>{r.slug ? `@${r.slug} · ` : ''}{r.events} {r.events === 1 ? 'ganho' : 'ganhos'}{r.lastAt ? ` · último em ${quando(r.lastAt)}` : ''}</span>
                            </span>
                            <span className="text-[13px] font-black flex-shrink-0" style={{ color: '#f97316' }}>{r.total.toLocaleString('pt-BR')} pts</span>
                            {abre ? <ChevronUp size={16} style={{ color: cor.sub }} /> : <ChevronDown size={16} style={{ color: cor.sub }} />}
                        </button>
                        {abre && (
                            <div className="pt-2 flex flex-col gap-2" style={{ borderTop: `1px solid ${cor.borda}` }}>
                                {ev === 'carregando' || !ev ? <Esqueleto className="h-12 w-full rounded-xl" /> : ev.length === 0 ? <Vazio texto="Nenhum ganho registrado." /> : ev.map((e) => (
                                    <div key={e.id} className="flex items-start justify-between gap-3 text-[12px]">
                                        <span className="min-w-0">
                                            <span className="block font-bold" style={{ color: cor.texto }}>{e.label}</span>
                                            {e.detail && <span className="block truncate" style={{ color: cor.sub }}>{e.detail}</span>}
                                            <span className="block text-[10px]" style={{ color: cor.sub }}>{quando(e.at)}</span>
                                        </span>
                                        <span className="font-black flex-shrink-0" style={{ color: '#f97316' }}>+{e.points}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Cartao>
                )
            })}
        </div>
    )
}
