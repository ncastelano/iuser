'use client'
// Conquistas (Administrador, v4): trilhas de XP, patentes, medalhas/títulos/placas, temporadas, recompensas e orçamento,
// uma conta por aparelho, e auditoria. Tudo pela rota /api/admin/conquistas (só o administrador geral, auditado).
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin, GRADIENTE } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Entrada, Chip, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'

interface Trilha { code: string; name: string; description: string | null; icon: string; color: string; isActive: boolean; people: number; xp: number }
interface Patente { track: string; code: string; name: string; minXp: number; order: number }
interface Conquista { code: string; kind: 'medalha' | 'titulo' | 'placa'; name: string; description: string | null; icon: string; color: string; rule_type: string; rule_track: string | null; rule_action: string | null; rule_value: number | null; physical: boolean; isActive: boolean; holders: number; pendingShip: number }
interface Visao { tracks: Trilha[]; ranks: Patente[]; devices: { enabled: boolean; maxAccounts: number; devices: number; sharedDevices: number } }
interface ConquistasPainel { catalog: Conquista[]; recent: unknown[]; pendingPlates: { code: string; profile: string; granted_at: string }[] }
interface Recompensa { code: string; kind: 'credito' | 'conquista' | 'fisico'; name: string; value_cents: number; cost_cents: number; stock: number | null; stock_used: number; is_active: boolean; one_per_person: boolean; valid_until: string | null }
interface Resgate { id: string; profile: string; reward_code: string; kind: string; status: 'done' | 'requested' | 'delivered' | 'cancelled'; cost_cents: number; created_at: string }
interface Recompensas { enabled: boolean; budget_available_cents: number; budget: { period: string; kind: string; amount_cents: number; note: string | null; created_at: string }[]; rewards: Recompensa[]; redemptions: Resgate[] }
interface Auditoria { scope: string; setting: string; old_value: unknown; new_value: unknown; changed_at: string }
interface Temporadas { length_days: number; current: { id: string; number: number; starts_at: string; ends_at: string } | null; history: { number: number; closed_at: string | null; starts_at: string; top: { track: string; rank: number; slug: string; total: number }[] }[]; live: { track: string; name: string; players: number }[] }
interface Painel { achievements: ConquistasPainel; seasons: Temporadas; rewards: Recompensas; audit: Auditoria[] }

const moeda = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmt = (n: number) => n.toLocaleString('pt-BR')
const erro = (e: unknown, f: string) => (e instanceof Error && e.message ? e.message : f)

export default function ConquistasV4() {
    const cor = useCorAdmin()
    const [visao, setVisao] = useState<Visao | null>(null)
    const [painel, setPainel] = useState<Painel | null>(null)
    const [erroPainel, setErroPainel] = useState<string | null>(null)
    const [ocupado, setOcupado] = useState(false)

    const carregar = useCallback(async () => {
        try { setVisao(await callAdminApi<Visao>('/api/admin/conquistas', { action: 'load' })) }
        catch (e) { toast.error(erro(e, 'Erro ao carregar')) }
        try { setPainel(await callAdminApi<Painel>('/api/admin/conquistas', { action: 'panel' })); setErroPainel(null) }
        catch (e) { setErroPainel(erro(e, 'Não consegui carregar as conquistas agora.')) }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const rodar = async (corpo: Record<string, unknown>, ok: string) => {
        setOcupado(true)
        try { await callAdminApi('/api/admin/conquistas', corpo); toast.success(ok); await carregar() }
        catch (e) { toast.error(erro(e, 'Não deu certo.')) }
        setOcupado(false)
    }

    if (!visao) return <Esqueleto className="h-60 w-full rounded-3xl" />
    const d = visao.devices

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Trilhas de XP e regras contra contas falsas. O XP só conta atividade real e sai quando ela é cancelada ou estornada.">Conquistas</Titulo>
                <div className="grid grid-cols-2 gap-2">
                    <Dado rotulo="Pessoas com XP" valor={fmt(visao.tracks.reduce((s, t) => s + t.people, 0))} />
                    <Dado rotulo="Trilhas ligadas" valor={`${visao.tracks.filter((t) => t.isActive).length} de ${visao.tracks.length}`} />
                    <Dado rotulo="Conquistas dadas" valor={painel ? fmt(painel.achievements.catalog.reduce((s, a) => s + a.holders, 0)) : '—'} />
                    <Dado rotulo="Placas a enviar" valor={painel ? String(painel.achievements.pendingPlates.length) : '—'} />
                    <Dado rotulo="Orçamento disponível" valor={painel ? moeda(painel.rewards.budget_available_cents) : '—'} />
                    <Dado rotulo="Temporada" valor={painel?.seasons.current ? `nº ${painel.seasons.current.number}` : '—'} />
                </div>
            </Cartao>

            <Cartao>
                <Titulo sub="Trilha desligada não recebe XP novo; o XP que já existe fica guardado.">Trilhas</Titulo>
                {visao.tracks.map((t) => (
                    <div key={t.code} className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.borda, opacity: t.isActive ? 1 : 0.55 }}>
                        <span className="w-9 h-9 rounded-full flex-shrink-0" style={{ background: t.color }} />
                        <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-black" style={{ color: cor.texto }}>{t.name}{t.isActive ? '' : ' · desligada'}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{fmt(t.people)} {t.people === 1 ? 'pessoa' : 'pessoas'} · {fmt(t.xp)} XP</p>
                        </div>
                        <Botao variante={t.isActive ? 'perigo' : 'primario'} disabled={ocupado} onClick={() => rodar({ action: 'track', code: t.code, isActive: !t.isActive }, t.isActive ? 'Trilha desligada.' : 'Trilha ligada.')}>{t.isActive ? 'Desligar' : 'Ligar'}</Botao>
                    </div>
                ))}
            </Cartao>

            <Patentes visao={visao} ocupado={ocupado} rodar={rodar} />

            <Cartao>
                <Titulo sub="As regras concedem sozinhas (XP de trilha ou atividades). Conquistas são permanentes: estorno de pontos não tira. Placas físicas: você entrega e marca como enviada.">Medalhas, títulos e placas</Titulo>
                {painel ? <Catalogo painel={painel.achievements} ocupado={ocupado} rodar={rodar} /> : <Falha texto={erroPainel} recarregar={carregar} />}
            </Cartao>

            <Cartao>
                <Titulo sub="O ranking de cada trilha zera a cada temporada. XP, patentes, graduação e conquistas são permanentes.">Temporadas e rankings</Titulo>
                {painel ? <Temporada temporadas={painel.seasons} ocupado={ocupado} rodar={rodar} /> : <Falha texto={erroPainel} recarregar={carregar} />}
            </Cartao>

            <Cartao>
                <Titulo sub="O orçamento é seu: cada resgate com custo debita dele. Crédito promocional não é dinheiro. Recompensa física: você entrega e marca como entregue (ou cancela, e o custo volta).">Recompensas e orçamento</Titulo>
                {painel ? <Recompensas recompensas={painel.rewards} ocupado={ocupado} rodar={rodar} /> : <Falha texto={erroPainel} recarregar={carregar} />}
            </Cartao>

            <Cartao>
                <Titulo sub="Cada aparelho cria só algumas contas. Aparelhos seus e de Administradores não têm limite.">Uma conta por aparelho</Titulo>
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full text-white" style={{ background: d.enabled ? '#16a34a' : '#9ca3af' }}>{d.enabled ? 'Ligada' : 'Desligada'}</span>
                    <span className="text-[11.5px]" style={{ color: cor.sub }}>Até {d.maxAccounts} {d.maxAccounts === 1 ? 'conta' : 'contas'} por aparelho · {fmt(d.devices)} {d.devices === 1 ? 'aparelho registrado' : 'aparelhos registrados'} · {fmt(d.sharedDevices)} com mais de uma conta</span>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-[12px] font-black" style={{ color: cor.texto }}>Contas por aparelho</span>
                    <select disabled={ocupado} value={d.maxAccounts} onChange={(e) => rodar({ action: 'device', maxAccounts: Number(e.target.value) }, 'Limite atualizado.')} className="rounded-2xl px-3 py-2 text-[13px] outline-none" style={{ background: cor.borda, color: cor.texto }}>
                        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                </div>
                {d.enabled
                    ? <Botao variante="suave" disabled={ocupado} onClick={() => { if (window.confirm('Desligar a regra? Isso abre espaço para contas falsas.')) void rodar({ action: 'device', enabled: false }, 'Regra desligada.') }}>Desligar a regra</Botao>
                    : <Botao disabled={ocupado} onClick={() => rodar({ action: 'device', enabled: true }, 'Regra ligada.')}>Ligar a regra</Botao>}
            </Cartao>

            <Cartao>
                <Titulo sub="Últimas mudanças de Conquistas e Graduação (quem mudou fica registrado no banco).">Auditoria</Titulo>
                {!painel ? <Falha texto={erroPainel} recarregar={carregar} />
                    : painel.audit.length === 0 ? <Vazio texto="Nenhuma mudança registrada ainda." />
                        : <div className="flex flex-col gap-1 max-h-72 overflow-y-auto">
                            {painel.audit.map((a, i) => (
                                <div key={`${a.changed_at}:${i}`} className="rounded-xl px-3 py-1.5 text-[11.5px]" style={{ background: cor.borda, color: cor.texto }}>
                                    <b>{new Date(a.changed_at).toLocaleString('pt-BR')}</b> · {a.scope} · {a.setting}
                                </div>
                            ))}
                        </div>}
            </Cartao>
        </div>
    )
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
    const cor = useCorAdmin()
    return (
        <div className="rounded-2xl p-3" style={{ background: cor.borda }}>
            <p className="text-[10px] font-bold" style={{ color: cor.sub }}>{rotulo}</p>
            <p className="text-[15px] font-black" style={{ color: cor.texto }}>{valor}</p>
        </div>
    )
}

function Falha({ texto, recarregar }: { texto: string | null; recarregar: () => Promise<void> }) {
    const cor = useCorAdmin()
    return <p className="text-[12px]" style={{ color: cor.sub }}>{texto || 'Carregando…'} <button onClick={() => void recarregar()} className="font-black underline">Tentar de novo</button></p>
}

type Rodar = (corpo: Record<string, unknown>, ok: string) => Promise<void>

function Patentes({ visao, ocupado, rodar }: { visao: Visao; ocupado: boolean; rodar: Rodar }) {
    const cor = useCorAdmin()
    const [rascunho, setRascunho] = useState<Record<string, string>>({})
    return (
        <Cartao>
            <Titulo sub="XP mínimo de cada patente. Cada uma precisa ser maior que a anterior e menor que a próxima. A trilha Recrutador não usa XP: a patente dela é a graduação.">Patentes por trilha</Titulo>
            {visao.tracks.filter((t) => visao.ranks.some((r) => r.track === t.code)).map((t) => (
                <div key={t.code} className="flex flex-col gap-1.5">
                    <p className="text-[12px] font-black" style={{ color: t.color }}>{t.name}</p>
                    {visao.ranks.filter((r) => r.track === t.code).map((r) => {
                        const chave = `${r.track}:${r.code}`
                        const valor = rascunho[chave] ?? String(r.minXp)
                        const mudou = rascunho[chave] !== undefined && Number(rascunho[chave]) !== r.minXp
                        return (
                            <div key={chave} className="flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.borda }}>
                                <span className="text-[13px] font-black flex-1" style={{ color: cor.texto }}>{r.name}</span>
                                <Entrada inputMode="numeric" value={valor} onChange={(e) => setRascunho((x) => ({ ...x, [chave]: e.target.value.replace(/\D/g, '') }))} style={{ width: 110, textAlign: 'right' }} />
                                <span className="text-[11px]" style={{ color: cor.sub }}>XP</span>
                                {mudou && (
                                    <button disabled={ocupado} onClick={() => rodar({ action: 'rank', track: r.track, code: r.code, minXp: Number(rascunho[chave]) }, `${r.name} em ${t.name}: XP atualizado.`).then(() => setRascunho((x) => { const n = { ...x }; delete n[chave]; return n }))}
                                        className="text-[11px] font-black px-3 py-1.5 rounded-full text-white disabled:opacity-40" style={{ background: GRADIENTE }}>Salvar</button>
                                )}
                            </div>
                        )
                    })}
                </div>
            ))}
        </Cartao>
    )
}

function Catalogo({ painel, ocupado, rodar }: { painel: ConquistasPainel; ocupado: boolean; rodar: Rodar }) {
    const cor = useCorAdmin()
    const [slug, setSlug] = useState('')
    const [codigo, setCodigo] = useState('')
    const [tirar, setTirar] = useState(false)
    return (
        <div className="flex flex-col gap-2">
            {painel.catalog.map((a) => (
                <div key={a.code} className="flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.borda, opacity: a.isActive ? 1 : 0.55 }}>
                    <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{a.name} <span className="text-[10px] font-bold opacity-70">· {a.kind}{a.physical ? ' · física' : ''}</span></p>
                        <p className="text-[11px]" style={{ color: cor.sub }}>
                            {a.rule_type === 'manual' ? 'concessão manual' : a.rule_type === 'track_xp' ? `${a.rule_value?.toLocaleString('pt-BR')} XP em ${a.rule_track}` : `${a.rule_value}× ${a.rule_action}`}
                            {' · '}{a.holders} {a.holders === 1 ? 'pessoa' : 'pessoas'}{a.physical && a.pendingShip > 0 ? ` · ${a.pendingShip} a enviar` : ''}
                        </p>
                    </div>
                    <Botao variante={a.isActive ? 'perigo' : 'primario'} disabled={ocupado} onClick={() => rodar({ action: 'achievement_active', code: a.code, active: !a.isActive }, a.isActive ? 'Conquista desligada.' : 'Conquista ligada.')}>{a.isActive ? 'Desligar' : 'Ligar'}</Botao>
                </div>
            ))}
            <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                <p className="text-[12px] font-black" style={{ color: cor.texto }}>Conceder ou tirar</p>
                <div className="grid grid-cols-2 gap-2">
                    <Entrada value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="@ da pessoa" />
                    <select value={codigo} onChange={(e) => setCodigo(e.target.value)} className="rounded-2xl px-3 py-2 text-[13px] outline-none" style={{ background: cor.fundo, color: cor.texto }}>
                        <option value="">Escolha a conquista</option>
                        {painel.catalog.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
                    </select>
                </div>
                <Chip ativo={tirar} onClick={() => setTirar(!tirar)}>Tirar em vez de conceder</Chip>
                <div><Botao disabled={ocupado || !slug.trim() || !codigo} onClick={() => rodar({ action: tirar ? 'revoke' : 'grant', code: codigo, profileSlug: slug }, tirar ? 'Conquista tirada.' : 'Conquista concedida.').then(() => setSlug(''))}>{tirar ? 'Tirar' : 'Conceder'}</Botao></div>
            </div>
            {painel.catalog.some((a) => a.physical) && (
                <div className="flex flex-col gap-1.5">
                    <p className="text-[12px] font-black" style={{ color: cor.texto }}>Placas a enviar</p>
                    {painel.pendingPlates.length === 0 && <p className="text-[11px]" style={{ color: cor.sub }}>Nenhuma placa pendente de envio.</p>}
                    {painel.pendingPlates.map((r) => (
                        <div key={`${r.code}:${r.profile}`} className="flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.borda }}>
                            <span className="flex-1 text-[12px]" style={{ color: cor.texto }}>@{r.profile} · {painel.catalog.find((a) => a.code === r.code)?.name}</span>
                            <Botao disabled={ocupado} onClick={() => rodar({ action: 'ship', code: r.code, profileSlug: r.profile }, 'Marcada como enviada.')}>Marcar enviada</Botao>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

function Temporada({ temporadas, ocupado, rodar }: { temporadas: Temporadas; ocupado: boolean; rodar: Rodar }) {
    const cor = useCorAdmin()
    const [dias, setDias] = useState('')
    return (
        <div className="flex flex-col gap-2">
            {temporadas.current
                ? <div className="rounded-2xl p-3" style={{ background: cor.borda }}>
                    <p className="text-[13px] font-black" style={{ color: cor.texto }}>Temporada {temporadas.current.number}</p>
                    <p className="text-[11px]" style={{ color: cor.sub }}>Começou em {new Date(temporadas.current.starts_at).toLocaleDateString('pt-BR')} · termina em {new Date(temporadas.current.ends_at).toLocaleDateString('pt-BR')}</p>
                    <div className="flex flex-wrap gap-1.5 mt-2">{temporadas.live.map((l) => <span key={l.track} className="text-[11px] font-bold px-2 py-1 rounded-full" style={{ background: cor.fundo, color: cor.texto }}>{l.name}: {l.players}</span>)}</div>
                </div>
                : <p className="text-[12px]" style={{ color: cor.sub }}>Não há temporada ativa.</p>}
            <div className="flex items-center gap-2">
                <span className="text-[12px] font-black" style={{ color: cor.texto }}>Duração (dias)</span>
                <Entrada inputMode="numeric" value={dias === '' ? String(temporadas.length_days) : dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} />
                <Botao disabled={ocupado || dias === '' || Number(dias) === temporadas.length_days} onClick={() => rodar({ action: 'season_length', days: Number(dias) }, 'Duração salva. Vale a partir da próxima temporada.').then(() => setDias(''))}>Salvar</Botao>
            </div>
            <div><Botao variante="perigo" disabled={ocupado || !temporadas.current} onClick={() => { if (window.confirm('Fechar a temporada agora? O ranking atual é guardado e uma nova começa. O XP continua o mesmo.')) void rodar({ action: 'season_restart' }, 'Temporada fechada. Nova temporada começou.') }}>Fechar a temporada agora</Botao></div>
            {temporadas.history.length > 0 && (
                <div className="flex flex-col gap-1.5">
                    <p className="text-[12px] font-black" style={{ color: cor.texto }}>Últimas temporadas (top 3 por trilha)</p>
                    {temporadas.history.map((h) => (
                        <div key={h.number} className="rounded-2xl p-2.5 text-[11.5px]" style={{ background: cor.borda, color: cor.texto }}>
                            <b>Temporada {h.number}</b>
                            {h.top.length === 0 ? <span style={{ color: cor.sub }}> · sem pontos</span> : h.top.map((t) => <span key={`${t.track}${t.rank}`}> · {t.track} #{t.rank} @{t.slug}</span>)}
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

function Recompensas({ recompensas, ocupado, rodar }: { recompensas: Recompensas; ocupado: boolean; rodar: Rodar }) {
    const cor = useCorAdmin()
    const [periodo, setPeriodo] = useState(() => new Date().toISOString().slice(0, 7))
    const [valor, setValor] = useState('')
    const [obs, setObs] = useState('')
    const nomeDe = (code: string) => recompensas.rewards.find((r) => r.code === code)?.name || code
    return (
        <div className="flex flex-col gap-2">
            <div className="rounded-2xl p-3 flex items-center justify-between" style={{ background: cor.borda }}>
                <span className="text-[13px] font-black" style={{ color: cor.texto }}>Disponível agora</span>
                <span className="text-[13px] font-black" style={{ color: recompensas.budget_available_cents < 0 ? cor.vermelho : cor.verde }}>{moeda(recompensas.budget_available_cents)}</span>
            </div>
            <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                <p className="text-[12px] font-black" style={{ color: cor.texto }}>Pôr orçamento</p>
                <div className="grid grid-cols-2 gap-2">
                    <Entrada value={periodo} onChange={(e) => setPeriodo(e.target.value)} placeholder="AAAA-MM" />
                    <Entrada value={valor} onChange={(e) => setValor(e.target.value.replace(/[^0-9,]/g, ''))} placeholder="Valor (R$)" inputMode="decimal" />
                </div>
                <Entrada value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação (opcional)" />
                <div><Botao disabled={ocupado || !valor} onClick={() => rodar({ action: 'budget_add', period: periodo, amountCents: Math.round(Number(valor.replace(',', '.')) * 100), note: obs }, 'Orçamento lançado.').then(() => { setValor(''); setObs('') })}>Lançar orçamento</Botao></div>
            </div>
            {recompensas.rewards.map((r) => (
                <div key={r.code} className="flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.borda, opacity: r.is_active ? 1 : 0.55 }}>
                    <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{r.name} <span className="text-[10px] font-bold opacity-70">· {r.kind}</span></p>
                        <p className="text-[11px]" style={{ color: cor.sub }}>custo {moeda(r.cost_cents)} · {r.stock === null ? 'sem estoque' : `estoque ${r.stock_used}/${r.stock}`}</p>
                    </div>
                    <Botao variante={r.is_active ? 'perigo' : 'primario'} disabled={ocupado} onClick={() => rodar({ action: 'reward_update', code: r.code, isActive: !r.is_active }, r.is_active ? 'Recompensa pausada.' : 'Recompensa ligada.')}>{r.is_active ? 'Pausar' : 'Ligar'}</Botao>
                </div>
            ))}
            <p className="text-[12px] font-black" style={{ color: cor.texto }}>Pedidos físicos a entregar</p>
            {recompensas.redemptions.filter((x) => x.status === 'requested').length === 0 && <p className="text-[11px]" style={{ color: cor.sub }}>Nenhum pedido pendente.</p>}
            {recompensas.redemptions.filter((x) => x.status === 'requested').map((x) => (
                <div key={x.id} className="flex items-center gap-2 rounded-2xl px-3 py-2" style={{ background: cor.borda }}>
                    <span className="flex-1 text-[12px]" style={{ color: cor.texto }}>@{x.profile} · {nomeDe(x.reward_code)}</span>
                    <Botao disabled={ocupado} onClick={() => rodar({ action: 'redemption', id: x.id, status: 'delivered' }, 'Marcado como entregue.')}>Entregue</Botao>
                    <Botao variante="perigo" disabled={ocupado} onClick={() => rodar({ action: 'redemption', id: x.id, status: 'cancelled' }, 'Cancelado; o custo voltou ao orçamento.')}>Cancelar</Botao>
                </div>
            ))}
        </div>
    )
}
