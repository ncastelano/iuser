'use client'
// Missões da loja na v4: os pontos de hoje, as missões do dia e o cadastro da loja, no desenho do painel v4 (cartões cinza, ícones
// coloridos, título em caixa-alta). Quem confere o cumprimento é o banco (`get_store_missions`); aqui só se mostra.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, ChevronRight, Flame, Plus, Store, Trophy } from 'lucide-react'
import { levelLine, loadStoreMissions, missionPath, outdoorLine, splitMissions, streakLabel, todayRatio, type StoreMissions as Dados } from '@/modules/missions'

const LARANJA = '#f97316'
const VERDE = '#22c55e'
const AMBAR = '#f59e0b'
const ATUALIZA_MS = 60_000

export default function MissoesLojaV4({ storeId, storeSlug, cor, cartao }: {
    storeId: string
    storeSlug: string
    cor: { texto: string; sub: string; borda: string }
    cartao: React.CSSProperties
}) {
    const [dados, setDados] = useState<Dados | null>(null)

    const carregar = useCallback(async () => { const d = await loadStoreMissions(storeId); if (d) setDados(d) }, [storeId])
    useEffect(() => {
        void carregar()
        const t = setInterval(() => { if (document.visibilityState === 'visible') void carregar() }, ATUALIZA_MS)
        const aoVoltar = () => { if (document.visibilityState === 'visible') void carregar() }
        document.addEventListener('visibilitychange', aoVoltar)
        return () => { clearInterval(t); document.removeEventListener('visibilitychange', aoVoltar) }
    }, [carregar])

    // sem a migration (ou sem resposta) o quadro simplesmente não aparece, como na v3
    if (!dados) return null
    const { daily, cadastro, cadastroFeito, cadastroPendente } = splitMissions(dados)
    const proporcao = todayRatio(dados)
    const nivel = levelLine(dados.level)

    const pontos = (n: number, feito?: boolean) => (
        <span className="text-[11.5px] font-black px-2 py-0.5 rounded-full flex-shrink-0" style={{ background: feito ? `${VERDE}26` : `${LARANJA}1f`, color: feito ? '#16a34a' : LARANJA }}>+{n}</span>
    )
    const linha = (k: string, icone: React.ReactNode, c: string, titulo: string, sub: string | null, direita: React.ReactNode) => (
        <div key={k} className="flex items-center gap-3 rounded-2xl p-3" style={cartao}>
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${c}26`, color: c }}>{icone}</span>
            <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>{titulo}</span>
                {sub && <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>{sub}</span>}
            </span>
            {direita}
        </div>
    )

    return (
        <section aria-label="Missões da loja">
            <div className="mt-6 mb-2 px-1">
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Missões</p>
                <p className="text-[12px]" style={{ color: cor.sub }}>Pontos de hoje, as missões do dia e o cadastro da loja</p>
            </div>

            <div className="rounded-3xl p-4" style={cartao}>
                <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${LARANJA}26`, color: LARANJA }}><Trophy size={18} /></span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-black leading-tight" style={{ color: cor.texto }}>{dados.todayPoints} de {dados.todayTotal} pts hoje</span>
                        <span className="block text-[11.5px] font-semibold mt-0.5" style={{ color: cor.sub }}>{dados.weekPoints} pts na semana · {streakLabel(dados.streakDays)}</span>
                    </span>
                    <span className="text-[13px] font-black flex-shrink-0" style={{ color: proporcao >= 1 ? VERDE : LARANJA }}>{Math.round(proporcao * 100)}%</span>
                </div>
                <div className="h-2 rounded-full overflow-hidden mt-3" style={{ background: cor.borda }}>
                    <span className="block h-full rounded-full transition-all" style={{ width: `${proporcao * 100}%`, background: proporcao >= 1 ? VERDE : LARANJA }} />
                </div>
                <p className="text-[11.5px] font-semibold mt-2" style={{ color: cor.sub }}>{outdoorLine(dados.outdoor)}</p>
                {nivel && <p className="text-[11.5px] font-black mt-0.5" style={{ color: LARANJA }}>{nivel}</p>}
            </div>

            {daily.length > 0 && (
                <div className="flex flex-col gap-2 mt-2">
                    {daily.map((m) => linha(m.code, m.done ? <Check size={18} /> : <Flame size={18} />, m.done ? VERDE : AMBAR, m.title,
                        !m.done && m.hint ? m.hint : (m.done ? 'Feita hoje' : null), pontos(m.points, m.done)))}
                </div>
            )}

            {cadastro.length > 0 && (
                <div className="flex flex-col gap-2 mt-2">
                    {cadastroPendente.length === 0
                        ? linha('cadastro', <Check size={18} />, VERDE, 'Cadastro da loja completo', `${cadastro.length} de ${cadastro.length} passos feitos`, null)
                        : linha('cadastro', <Store size={18} />, AMBAR, 'Cadastro da loja', `${cadastroFeito} de ${cadastro.length} passos feitos`, null)}
                    {cadastroPendente.map((m) => (
                        <Link key={m.code} href={missionPath(storeSlug, m.dest)} title={m.hint ?? undefined} className="flex items-center gap-3 rounded-2xl p-3 transition active:scale-[0.99]" style={cartao}>
                            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${AMBAR}26`, color: '#b45309' }}><Plus size={18} /></span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>{m.title}</span>
                                {m.hint && <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>{m.hint}</span>}
                            </span>
                            {pontos(m.points)}
                            <ChevronRight size={16} style={{ color: cor.sub }} />
                        </Link>
                    ))}
                </div>
            )}
        </section>
    )
}
