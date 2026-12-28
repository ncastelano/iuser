'use client'
// Uploads (Administrador, v4): envio só com autorização, cotas do Supabase, válvula de segurança, banda dos downloads,
// R2 (três buckets), limites por tipo, maiores consumidores, barrados, bloqueios, limpeza de arquivos sem uso e histórico.
// Tudo pela rota /api/admin/uploads (só o administrador geral). As regras são as do módulo `uploads`.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { useCorAdmin } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Chip, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import {
    ABUSE_CODES, BLOCK_DURATIONS, FIELD_LABEL, LIMIT_FIELDS, denialLabel, formToPatch, formatBytes, kindToForm, limitText, meterPct, meterTone,
    CLEANUP_LABEL, cleanupFormToPatch, cleanupToForm, fileLabel, runSummary,
    type CleanupForm, type CleanupSettings, type KindForm, type KindLimits, type LimitErrors, type LimitField, type Meter, type RunRow,
    eventText, LEVEL_COLOR, STAGE_LABEL, STATE_LABEL, usedOfText, VALVE_FIELD_LABEL, valveFormToPatch, valveLevel, valveState, valveToForm,
    type ValveForm, type ValveStatus,
} from '@/modules/uploads'
import type { CleanupResult } from '@/lib/uploadCleanup'

interface Tipo extends KindLimits { kind: string; label: string; bucket: string; provider: string; owner_folder: boolean; files: number; bytes: number; owners: number; grants_24h: number; bytes_24h: number; denials_24h: number }
interface Totais { files: number; bytes: number; owners: number; unknown_owner_files: number; grants_1h: number; grants_24h: number; denials_24h: number; blocks_active: number }
interface Dono { profile_id: string; name: string | null; slug: string | null; files: number; bytes: number; files_24h: number; bytes_24h: number; blocked: boolean }
interface Recusa { profile_id: string; name: string | null; slug: string | null; kind: string | null; code: string; hits: number; last_at: string; blocked: boolean }
interface Bloqueio { id: string; profile_id: string | null; profile_label: string | null; kind: string | null; reason: string | null; blocked_until: string | null; created_at: string; created_by_label: string }
interface Auditoria { id: string; scope: string; setting: string; old_value: unknown; new_value: unknown; changed_at: string; changed_by_label: string; target_profile?: string | null; target_kind?: string | null }
interface Candidato { id: string; kind: string; kind_label: string; bucket: string; key: string; bytes: number; created_at: string; orphan_since: string | null; keep: boolean; due: boolean; days_left: number | null }
interface LimpezaVisao { settings: CleanupSettings; eligible_kinds: string[]; protected_kinds: string[]; counts: { orphans: number; orphan_bytes: number; due: number; kept: number; deleted_total: number; freed_bytes: number }; runs: RunRow[]; candidates: Candidato[] }
interface R2Info { configured: boolean; bucket: string | null; publicBase: string | null; problems: string[] }
interface R2Teste { ok: boolean; steps: { step: string; ok: boolean; detail: string; ms: number }[]; problems?: string[] }
interface Carga {
    r2: R2Info | null; r2Digital: R2Info | null; r2Chat: R2Info | null
    overview: { enforced: boolean; totals: Totais; kinds: Tipo[] }
    top: Dono[]; denials: Recusa[]; blocks: Bloqueio[]; audit: Auditoria[]; meters: Meter[]; cleanup: LimpezaVisao | null
}
type Escopo = 'media' | 'digital' | 'chat'
type Banda = { days: number; downloads: number; est_bytes: number; month_downloads: number; month_est_bytes: number; month_projection_bytes: number }

const FREE_QUOTA = 5 * 1024 * 1024 * 1024
const erro = (e: unknown, f: string) => (e instanceof Error && e.message ? e.message : f)
const fmt = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`
const quem = (p: { name: string | null; slug: string | null }) => (p.slug ? `@${p.slug}` : p.name || 'Pessoa')

function textoAuditoria(a: Auditoria, tipos: Tipo[]): string {
    const nomeTipo = (id: string) => tipos.find((k) => k.kind === id)?.label || id
    if (a.scope === 'upload_cleanup') return `Limpeza — ${a.new_value === true ? 'arquivo marcado para ficar para sempre' : 'arquivo volta a poder ser limpo'}: ${fileLabel(a.setting)}`
    if (a.scope === 'upload_settings' && a.setting.startsWith('cleanup_')) {
        if (a.setting === 'cleanup_enabled') return `Limpeza de arquivos sem uso — apagar de verdade: ${a.new_value === true ? 'LIGADO' : 'DESLIGADO'}`
        const f = a.setting.replace('cleanup_', '') as keyof typeof CLEANUP_LABEL
        return `Limpeza — ${CLEANUP_LABEL[f] || a.setting}: ${String(a.old_value)} → ${String(a.new_value)}`
    }
    if (a.scope === 'upload_settings' && a.setting.startsWith('valve')) return `Válvula de segurança: ${a.setting} → ${JSON.stringify(a.new_value)}`
    if (a.scope === 'upload_settings') return `Envio só com autorização: ${a.new_value === true ? 'LIGADO' : 'DESLIGADO'}`
    if (a.scope === 'upload_blocks') {
        const nv = a.new_value as { block?: string; hours?: number | null; reason?: string } | null
        const alvo = `${a.target_profile || 'todas as pessoas'} · ${a.target_kind ? nomeTipo(a.target_kind) : 'todos os tipos'}`
        if (nv?.block) return `Bloqueio criado (${alvo})${nv.hours ? ` por ${nv.hours} h` : ' até liberar'}${nv.reason ? ` — ${nv.reason}` : ''}`
        return `Bloqueio levantado (${alvo})`
    }
    const [tipo, campo] = a.setting.split('.')
    if (!(LIMIT_FIELDS as readonly string[]).includes(campo)) return a.setting
    const f = campo as LimitField
    return `${nomeTipo(tipo)} — ${FIELD_LABEL[f]}: ${limitText(f, a.old_value)} → ${limitText(f, a.new_value)}`
}

export default function UploadsV4() {
    const cor = useCorAdmin()
    const [dados, setDados] = useState<Carga | null>(null)
    const [carregando, setCarregando] = useState(true)
    const [ocupado, setOcupado] = useState(false)
    const [confirmarTroca, setConfirmarTroca] = useState(false)
    const [tipoTop, setTipoTop] = useState<string | null>(null)
    const [top, setTop] = useState<Dono[]>([])
    const [edicao, setEdicao] = useState<{ kind: string; form: KindForm; erros: LimitErrors; revisao: Partial<KindLimits> | null } | null>(null)
    const [bloqueio, setBloqueio] = useState<{ profile_id: string; label: string; kind: string; hours: string; reason: string } | null>(null)
    const [liberando, setLiberando] = useState<string | null>(null)
    const [auditoriaTudo, setAuditoriaTudo] = useState(false)
    const [limpezaForm, setLimpezaForm] = useState<{ form: CleanupForm; erros: Partial<Record<keyof CleanupForm, string>> } | null>(null)
    const [limpezaConfirma, setLimpezaConfirma] = useState<'troca' | 'apagar' | null>(null)
    const [limpezaResultado, setLimpezaResultado] = useState<CleanupResult | null>(null)
    const [teste, setTeste] = useState<(R2Teste & { escopo: Escopo }) | null>(null)

    const carregar = useCallback(async () => {
        try { const r = await callAdminApi<Carga>('/api/admin/uploads', { action: 'load' }); setDados(r); setTop(r.top); setTipoTop(null) }
        catch (e) { toast.error(erro(e, 'Erro ao carregar')) }
        setCarregando(false)
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const rodar = async (corpo: Record<string, unknown>, ok: string, depois?: () => void) => {
        setOcupado(true)
        try { await callAdminApi('/api/admin/uploads', corpo); toast.success(ok); depois?.(); await carregar() }
        catch (e) { toast.error(erro(e, 'Não deu certo.')) }
        setOcupado(false)
    }
    const rodarLimpeza = async (simular: boolean) => {
        setOcupado(true)
        try {
            const r = await callAdminApi<{ result: CleanupResult }>('/api/admin/uploads', { action: 'cleanup_run', dry: simular })
            setLimpezaResultado(r.result); setLimpezaConfirma(null)
            if (!r.result.ok) toast.error('A rodada terminou com problemas. Veja o resumo.')
            else toast.success(r.result.dryRun ? 'Simulação feita. Nada foi apagado.' : `Limpeza feita: ${r.result.deleted} apagados.`)
            await carregar()
        } catch (e) { toast.error(erro(e, 'Não deu certo.')) }
        setOcupado(false)
    }
    const testarR2 = async (escopo: Escopo) => {
        setOcupado(true); setTeste(null)
        try { setTeste({ ...(await callAdminApi<R2Teste>('/api/admin/uploads', { action: 'r2_check', scope: escopo })), escopo }) }
        catch (e) { toast.error(erro(e, 'Não deu certo.')) }
        setOcupado(false)
    }
    const mostrarTop = async (tipo: string | null) => {
        setTipoTop(tipo)
        try { setTop((await callAdminApi<{ top: Dono[] }>('/api/admin/uploads', { action: 'top', kind: tipo })).top) }
        catch (e) { toast.error(erro(e, 'Erro ao carregar')) }
    }

    if (carregando) return <Esqueleto className="h-60 w-full rounded-3xl" />
    if (!dados) return <Cartao><Vazio texto="Não foi possível carregar os dados de uploads." /></Cartao>
    const { overview, denials, blocks, audit, meters, cleanup } = dados
    const tipos = overview.kinds
    const t = overview.totals
    const nomeTipo = (id: string | null) => (id ? tipos.find((k) => k.kind === id)?.label || id : 'Todos os tipos')

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="O que entra no armazenamento, quem envia, quanto e com que ritmo. Os limites valem para todo mundo; só o administrador muda.">Uploads</Titulo>
                <div className="flex flex-wrap gap-1.5">
                    <Chip ativo={false} onClick={() => undefined}>{plural(t.files, 'arquivo', 'arquivos')}</Chip>
                    <Chip ativo={false} onClick={() => undefined}>{formatBytes(t.bytes)}</Chip>
                    <Chip ativo={false} onClick={() => undefined}>{plural(t.owners, 'pessoa', 'pessoas')}</Chip>
                    <Chip ativo={false} onClick={() => undefined}>{plural(t.grants_24h, 'envio', 'envios')} em 24 h</Chip>
                    <Chip ativo={false} onClick={() => undefined}>{plural(t.denials_24h, 'recusa', 'recusas')} em 24 h</Chip>
                    <Chip ativo={false} onClick={() => undefined}>{plural(t.blocks_active, 'bloqueio ativo', 'bloqueios ativos')}</Chip>
                </div>
                {t.unknown_owner_files > 0 && <p className="text-[11px]" style={{ color: cor.sub }}>{plural(t.unknown_owner_files, 'arquivo antigo', 'arquivos antigos')} sem dono registrado (não entram nos "maiores consumidores").</p>}
            </Cartao>

            <Cartao>
                <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-black" style={{ color: cor.texto }}>Envio só com autorização</p>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full text-white" style={{ background: overview.enforced ? cor.verde : '#f59e0b' }}>{overview.enforced ? 'LIGADO' : 'DESLIGADO'}</span>
                </div>
                <p className="text-[11.5px]" style={{ color: cor.sub }}>
                    {overview.enforced
                        ? 'Quem tenta enviar sem a autorização do app é recusado pelo próprio armazenamento. Ritmo, cotas e bloqueios valem para todo mundo.'
                        : 'Hoje o app pede autorização, mas quem pular o app ainda consegue enviar direto ao Supabase. Ligar fecha esse caminho — ligue só depois de publicar a versão nova do app.'}
                </p>
                {confirmarTroca ? (
                    <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                        <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{overview.enforced ? 'Desligar o envio só com autorização?' : 'Ligar o envio só com autorização?'}</p>
                        <div className="flex gap-2">
                            <Botao variante="suave" onClick={() => setConfirmarTroca(false)}>Cancelar</Botao>
                            <Botao disabled={ocupado} onClick={() => rodar({ action: 'set_enforced', on: !overview.enforced }, overview.enforced ? 'Desligado.' : 'Ligado.', () => setConfirmarTroca(false))}>Confirmar</Botao>
                        </div>
                    </div>
                ) : <div><Botao variante={overview.enforced ? 'suave' : 'primario'} onClick={() => setConfirmarTroca(true)}>{overview.enforced ? 'Desligar' : 'Ligar'}</Botao></div>}
            </Cartao>

            {meters.length > 0 && (
                <Cartao>
                    <Titulo sub="Só o que está no Supabase (banco e arquivos antigos). O Cloudflare R2 tem cota própria e não entra aqui.">Cota do Supabase</Titulo>
                    {meters.map((m) => {
                        const pct = meterPct(m); const tom = meterTone(pct); const cs = tom === 'danger' ? cor.vermelho : tom === 'warn' ? '#f59e0b' : cor.verde
                        return (
                            <div key={m.label} className="flex flex-col gap-1">
                                <div className="flex justify-between text-[12px]"><span className="font-black" style={{ color: cor.texto }}>{m.label}</span><span style={{ color: cs }}>{Math.round(pct)}%</span></div>
                                <div className="h-2 rounded-full overflow-hidden" style={{ background: cor.borda }}><div style={{ width: `${Math.min(100, pct)}%`, background: cs, height: '100%' }} /></div>
                            </div>
                        )
                    })}
                </Cartao>
            )}

            <Valvula />
            <Banda />

            <Cartao>
                <Titulo sub="Quando o armazenamento de um tipo está apertado, o banco pode gerar o R2 privado. Cada teste grava, lê e apaga um arquivo de teste com as chaves do servidor.">Cloudflare R2</Titulo>
                <R2Bloco titulo="R2 (vídeo e música)" info={dados.r2} escopo="media" ocupado={ocupado} teste={teste} testar={testarR2} />
                <R2Bloco titulo="R2 privado do chat (fotos, vídeos e áudios)" info={dados.r2Chat} escopo="chat" ocupado={ocupado} teste={teste} testar={testarR2} />
                <R2Bloco titulo="R2 privado (conteúdo digital vendido)" info={dados.r2Digital} escopo="digital" ocupado={ocupado} teste={teste} testar={testarR2} />
            </Cartao>

            <Cartao>
                <Titulo sub="Os limites valem para todo mundo. Mudar o tamanho máximo muda também o limite do bucket.">Por tipo de envio</Titulo>
                {tipos.map((k) => {
                    const editando = edicao?.kind === k.kind
                    return (
                        <div key={k.kind} className="rounded-2xl p-3 flex flex-col gap-1.5" style={{ background: cor.borda, opacity: k.enabled ? 1 : 0.7 }}>
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0"><p className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{k.label}</p><p className="text-[10.5px]" style={{ color: cor.sub }}>{k.bucket} · {k.provider}</p></div>
                                <div className="flex gap-1 flex-wrap justify-end">
                                    {!k.enabled && <span className="text-[10px] font-black px-2 py-0.5 rounded-full" style={{ background: '#ef444420', color: cor.vermelho }}>DESLIGADO</span>}
                                    {k.requires_plan && <span className="text-[10px] font-black px-2 py-0.5 rounded-full" style={{ background: '#f9731620', color: '#f97316' }}>EXIGE PLANO</span>}
                                    {k.denials_24h > 0 && <span className="text-[10px] font-black px-2 py-0.5 rounded-full" style={{ background: '#f59e0b20', color: '#b45309' }}>{k.denials_24h} recusas</span>}
                                </div>
                            </div>
                            <p className="text-[12px]" style={{ color: cor.texto }}><b>{plural(k.files, 'arquivo', 'arquivos')}</b> · <b>{formatBytes(k.bytes)}</b> · {plural(k.owners, 'pessoa', 'pessoas')}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>Últimas 24 h: {plural(k.grants_24h, 'envio', 'envios')} · {formatBytes(k.bytes_24h)}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>Arquivo até {limitText('max_bytes', k.max_bytes)} · {limitText('per_hour_files', k.per_hour_files)}/h · {limitText('per_day_bytes', k.per_day_bytes)}/dia · {limitText('per_user_bytes', k.per_user_bytes)} no total</p>
                            {editando && edicao ? (
                                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.fundo, border: `1px solid ${cor.borda}` }}>
                                    {edicao.revisao ? (
                                        <>
                                            <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>Confirmar mudanças em {k.label}</p>
                                            <ul className="flex flex-col gap-0.5">{(Object.keys(edicao.revisao) as LimitField[]).map((c) => <li key={c} className="text-[11.5px]" style={{ color: cor.texto }}>{FIELD_LABEL[c]}: {limitText(c, (k as unknown as Record<string, unknown>)[c])} → {limitText(c, (edicao.revisao as Record<string, unknown>)[c])}</li>)}</ul>
                                            <div className="flex gap-2">
                                                <Botao variante="suave" onClick={() => setEdicao({ ...edicao, revisao: null })}>Voltar</Botao>
                                                <Botao disabled={ocupado} onClick={() => rodar({ action: 'update_kind', kind: k.kind, patch: edicao.revisao }, 'Limites salvos.', () => setEdicao(null))}>Salvar</Botao>
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <div className="flex flex-wrap gap-1.5">
                                                <Chip ativo={edicao.form.enabled} onClick={() => setEdicao({ ...edicao, form: { ...edicao.form, enabled: !edicao.form.enabled }, revisao: null })}>Tipo ligado</Chip>
                                                <Chip ativo={edicao.form.requires_plan} onClick={() => setEdicao({ ...edicao, form: { ...edicao.form, requires_plan: !edicao.form.requires_plan }, revisao: null })}>Exige plano</Chip>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <Campo rotulo="Tamanho máximo (MB)"><Entrada inputMode="decimal" value={edicao.form.max_mb} onChange={(e) => setEdicao({ ...edicao, form: { ...edicao.form, max_mb: e.target.value }, revisao: null })} /></Campo>
                                                <Campo rotulo="Arquivos por hora"><Entrada inputMode="numeric" value={edicao.form.per_hour_files} onChange={(e) => setEdicao({ ...edicao, form: { ...edicao.form, per_hour_files: e.target.value }, revisao: null })} placeholder="vazio = sem limite" /></Campo>
                                                <Campo rotulo="Envio por dia (MB)"><Entrada inputMode="decimal" value={edicao.form.per_day_mb} onChange={(e) => setEdicao({ ...edicao, form: { ...edicao.form, per_day_mb: e.target.value }, revisao: null })} placeholder="vazio = sem limite" /></Campo>
                                                <Campo rotulo="Espaço total (MB)"><Entrada inputMode="decimal" value={edicao.form.per_user_mb} onChange={(e) => setEdicao({ ...edicao, form: { ...edicao.form, per_user_mb: e.target.value }, revisao: null })} placeholder="vazio = sem limite" /></Campo>
                                                <Campo rotulo="Validade da autorização (min)"><Entrada inputMode="numeric" value={edicao.form.grant_minutes} onChange={(e) => setEdicao({ ...edicao, form: { ...edicao.form, grant_minutes: e.target.value }, revisao: null })} /></Campo>
                                            </div>
                                            {(Object.keys(edicao.erros) as string[]).length > 0 && <p className="text-[11px] font-black" style={{ color: cor.vermelho }}>{Object.values(edicao.erros).join(' ')}</p>}
                                            <div className="flex gap-2">
                                                <Botao variante="suave" onClick={() => setEdicao(null)}>Cancelar</Botao>
                                                <Botao onClick={() => {
                                                    const r = formToPatch(edicao.form, k)
                                                    if (!r.ok) { setEdicao({ ...edicao, erros: r.errors, revisao: null }); return }
                                                    if (Object.keys(r.patch).length === 0) { toast.info('Nada mudou.'); setEdicao(null); return }
                                                    setEdicao({ ...edicao, erros: {}, revisao: r.patch })
                                                }}>Revisar</Botao>
                                            </div>
                                        </>
                                    )}
                                </div>
                            ) : (
                                <div className="flex gap-2">
                                    <Botao variante="suave" onClick={() => setEdicao({ kind: k.kind, form: kindToForm(k), erros: {}, revisao: null })}>Editar limites</Botao>
                                    <Botao variante="suave" onClick={() => mostrarTop(k.kind)}>Ver quem mais envia</Botao>
                                </div>
                            )}
                        </div>
                    )
                })}
            </Cartao>

            {cleanup && (
                <Limpeza
                    c={cleanup} ocupado={ocupado} resultado={limpezaResultado} form={limpezaForm} setForm={setLimpezaForm}
                    confirma={limpezaConfirma} setConfirma={setLimpezaConfirma}
                    rodarLimpeza={rodarLimpeza}
                    salvarForm={() => {
                        if (!limpezaForm) return
                        const r = cleanupFormToPatch(limpezaForm.form, cleanup.settings)
                        if (!r.ok) { setLimpezaForm({ ...limpezaForm, erros: r.errors }); return }
                        if (Object.keys(r.patch).length === 0) { toast.info('Nada mudou.'); setLimpezaForm(null); return }
                        void rodar({ action: 'cleanup_settings', patch: r.patch }, 'Configuração salva.', () => setLimpezaForm(null))
                    }}
                    rodar={rodar}
                />
            )}

            <Cartao>
                <div className="flex items-center justify-between gap-2">
                    <Titulo>Maiores consumidores</Titulo>
                    {tipoTop && <Botao variante="suave" onClick={() => mostrarTop(null)}>{nomeTipo(tipoTop)} · ver todos</Botao>}
                </div>
                {top.length === 0 && <p className="text-[12px]" style={{ color: cor.sub }}>Ninguém com arquivos registrados ainda.</p>}
                {top.map((o) => (
                    <div key={o.profile_id} className="rounded-2xl p-3 flex items-center justify-between gap-2" style={{ background: cor.borda }}>
                        <div className="min-w-0">
                            <p className="text-[12.5px] font-black truncate" style={{ color: cor.texto }}>{quem(o)} {o.blocked && <span className="text-[10px] font-black px-1.5 rounded" style={{ color: cor.vermelho }}>BLOQUEADO</span>}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{plural(o.files, 'arquivo', 'arquivos')} · {formatBytes(o.bytes)} · 24 h: {plural(o.files_24h, 'envio', 'envios')}</p>
                        </div>
                        {!o.blocked && <Botao variante="perigo" onClick={() => setBloqueio({ profile_id: o.profile_id, label: quem(o), kind: tipoTop || '', hours: '24', reason: '' })}>Bloquear</Botao>}
                    </div>
                ))}
            </Cartao>

            <Cartao>
                <Titulo>Barrados nas últimas 24 h</Titulo>
                {denials.length === 0 && <p className="text-[12px]" style={{ color: cor.sub }}>Ninguém foi barrado. Bom sinal.</p>}
                {denials.map((d, i) => (
                    <div key={`${d.profile_id}:${d.kind}:${d.code}:${i}`} className="rounded-2xl p-3 flex items-center justify-between gap-2" style={{ background: cor.borda }}>
                        <div className="min-w-0">
                            <p className="text-[12.5px] font-black truncate" style={{ color: cor.texto }}>{quem(d)} {d.blocked && <span className="text-[10px] font-black px-1.5 rounded" style={{ color: cor.vermelho }}>BLOQUEADO</span>}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>{nomeTipo(d.kind)} · <b style={{ color: ABUSE_CODES.has(d.code) ? cor.vermelho : cor.sub }}>{denialLabel(d.code)}</b> · {d.hits}×</p>
                        </div>
                        {!d.blocked && <Botao variante="perigo" onClick={() => setBloqueio({ profile_id: d.profile_id, label: quem(d), kind: '', hours: '24', reason: denialLabel(d.code) })}>Bloquear</Botao>}
                    </div>
                ))}
            </Cartao>

            <Cartao>
                <Titulo>Bloqueios ativos</Titulo>
                {blocks.length === 0 && <p className="text-[12px]" style={{ color: cor.sub }}>Nenhum bloqueio ativo.</p>}
                {blocks.map((b) => (
                    <div key={b.id} className="rounded-2xl p-3 flex flex-col gap-1.5" style={{ background: cor.borda, border: `1px solid ${cor.vermelho}66` }}>
                        <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{b.profile_label || 'Todas as pessoas'} · {nomeTipo(b.kind)}</p>
                        <p className="text-[11px]" style={{ color: cor.sub }}>{b.reason ? `“${b.reason}” · ` : ''}{b.blocked_until ? `até ${fmt(b.blocked_until)}` : 'até você liberar'} · criado por {b.created_by_label}</p>
                        {liberando === b.id ? (
                            <div className="flex gap-2">
                                <Botao variante="suave" onClick={() => setLiberando(null)}>Manter</Botao>
                                <Botao disabled={ocupado} onClick={() => rodar({ action: 'unblock', id: b.id }, 'Bloqueio levantado.', () => setLiberando(null))}>Liberar</Botao>
                            </div>
                        ) : <div><Botao variante="suave" onClick={() => setLiberando(b.id)}>Liberar</Botao></div>}
                    </div>
                ))}
            </Cartao>

            {bloqueio && (
                <Cartao>
                    <Titulo sub={`${bloqueio.label} ${bloqueio.kind ? `não poderá enviar “${nomeTipo(bloqueio.kind)}”` : 'não poderá enviar nenhum arquivo'}.`}>Bloquear envios de {bloqueio.label}</Titulo>
                    <Campo rotulo="De quê">
                        <select value={bloqueio.kind} onChange={(e) => setBloqueio({ ...bloqueio, kind: e.target.value })} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.fundo, color: cor.texto, border: `1px solid ${cor.borda}` }}>
                            <option value="">Todos os tipos de envio</option>
                            {tipos.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                        </select>
                    </Campo>
                    <Campo rotulo="Por quanto tempo">
                        <select value={bloqueio.hours} onChange={(e) => setBloqueio({ ...bloqueio, hours: e.target.value })} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none" style={{ background: cor.fundo, color: cor.texto, border: `1px solid ${cor.borda}` }}>
                            {BLOCK_DURATIONS.map((d) => <option key={d.label} value={d.hours == null ? '' : String(d.hours)}>{d.label}</option>)}
                        </select>
                    </Campo>
                    <Campo rotulo="Motivo (a pessoa vê)"><Entrada value={bloqueio.reason} maxLength={300} onChange={(e) => setBloqueio({ ...bloqueio, reason: e.target.value })} placeholder="ex.: envio em excesso" /></Campo>
                    <div className="flex gap-2">
                        <Botao variante="suave" onClick={() => setBloqueio(null)}>Cancelar</Botao>
                        <Botao variante="perigo" disabled={ocupado} onClick={() => rodar({ action: 'block', profile_id: bloqueio.profile_id, kind: bloqueio.kind || null, hours: bloqueio.hours ? Number(bloqueio.hours) : null, reason: bloqueio.reason }, 'Bloqueado.', () => setBloqueio(null))}>Bloquear</Botao>
                    </div>
                </Cartao>
            )}

            <Cartao>
                <Titulo>Histórico de mudanças</Titulo>
                {audit.length === 0 && <p className="text-[12px]" style={{ color: cor.sub }}>Nada mudou ainda.</p>}
                {(auditoriaTudo ? audit : audit.slice(0, 8)).map((a) => (
                    <p key={a.id} className="text-[11.5px]" style={{ color: cor.texto }}><span style={{ color: cor.sub }}>{fmt(a.changed_at)} · {a.changed_by_label} · </span>{textoAuditoria(a, tipos)}</p>
                ))}
                {audit.length > 8 && !auditoriaTudo && <button onClick={() => setAuditoriaTudo(true)} className="text-[11px] font-black underline self-start" style={{ color: '#f97316' }}>Ver mais ({audit.length - 8})</button>}
            </Cartao>
        </div>
    )
}

function R2Bloco({ titulo, info, escopo, ocupado, teste, testar }: { titulo: string; info: R2Info | null | undefined; escopo: Escopo; ocupado: boolean; teste: (R2Teste & { escopo: Escopo }) | null; testar: (e: Escopo) => Promise<void> }) {
    const cor = useCorAdmin()
    if (!info) return null
    return (
        <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
            <div className="flex items-center justify-between gap-2">
                <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{titulo}</p>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full text-white" style={{ background: info.configured ? cor.verde : '#f59e0b' }}>{info.configured ? 'CONFIGURADO' : 'NÃO CONFIGURADO'}</span>
            </div>
            {info.configured
                ? <p className="text-[11.5px]" style={{ color: cor.sub }}>Bucket <b style={{ color: cor.texto }}>{info.bucket}</b>{info.publicBase ? ` · endereço público ${info.publicBase}` : ' · sem endereço público (só link assinado)'}</p>
                : <ul className="flex flex-col gap-0.5">{info.problems.map((p) => <li key={p} className="text-[11.5px] font-black" style={{ color: '#b45309' }}>{p}</li>)}</ul>}
            <div><Botao variante="suave" disabled={ocupado || !info.configured} onClick={() => testar(escopo)}>Testar o R2</Botao></div>
            {teste && teste.escopo === escopo && (
                <div className="rounded-xl p-2.5 flex flex-col gap-1" style={{ background: cor.fundo, border: `1px solid ${teste.ok ? cor.verde : cor.vermelho}` }}>
                    <p className="text-[12px] font-black" style={{ color: cor.texto }}>{teste.ok ? 'R2 funcionando' : 'O teste não passou'}</p>
                    {teste.problems?.map((p) => <p key={p} className="text-[11px] font-black" style={{ color: cor.vermelho }}>{p}</p>)}
                    {teste.steps.map((s) => <p key={s.step} className="text-[11px]" style={{ color: s.ok ? cor.texto : cor.vermelho }}>{s.ok ? '✓' : '✗'} {s.step} — {s.detail} <span style={{ color: cor.sub }}>({s.ms} ms)</span></p>)}
                </div>
            )}
        </div>
    )
}

function Valvula() {
    const cor = useCorAdmin()
    const [st, setSt] = useState<ValveStatus | null>(null)
    const [ocupado, setOcupado] = useState(false)
    const [confirmaLigar, setConfirmaLigar] = useState(false)
    const [form, setForm] = useState<{ f: ValveForm; erros: Partial<Record<keyof ValveForm, string>> } | null>(null)
    const [horas, setHoras] = useState(24)
    const chamar = useCallback(async (corpo: Record<string, unknown>, ok?: string) => {
        setOcupado(true)
        try { const r = await callAdminApi<{ valve: ValveStatus }>('/api/admin/uploads', corpo); setSt(r.valve); if (ok) toast.success(ok); setOcupado(false); return true }
        catch (e) { toast.error(erro(e, 'Não deu certo.')); setOcupado(false); return false }
    }, [])
    useEffect(() => { void chamar({ action: 'valve' }) }, [chamar])

    if (!st) return <Esqueleto className="h-40 w-full rounded-3xl" />
    const s = st.settings
    const m = st.measure
    const estado = valveState(s)
    const manualAtiva = s.egress_manual_gb != null && s.egress_manual_cycle === m.cycle_start
    const pausados = st.kinds.filter((k) => k.paused)
    const corEstado = estado === 'tripped' ? cor.vermelho : estado === 'watching' ? cor.verde : estado === 'override' ? '#f59e0b' : cor.sub

    const medidor = (rotulo: string, usado: number, cota: number, pct: number, fonte: string) => {
        const nivel = valveLevel(pct, s); const c = LEVEL_COLOR[nivel]
        return (
            <div className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2"><span className="text-[12.5px] font-black" style={{ color: cor.texto }}>{rotulo}</span><span className="text-[12px] font-black" style={{ color: c }}>{pct}%</span></div>
                <div className="relative h-2.5 rounded-full overflow-hidden" style={{ background: cor.borda }}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: c }} />
                    <span className="absolute top-0 bottom-0 w-0.5" style={{ left: `${s.trip_pct}%`, background: cor.texto, opacity: 0.55 }} />
                    <span className="absolute top-0 bottom-0 w-0.5" style={{ left: `${s.critical_pct}%`, background: '#b91c1c' }} />
                </div>
                <p className="text-[11px]" style={{ color: cor.sub }}>{usedOfText(usado, cota)} · cota {fonte === 'financeiro' ? 'do Financeiro' : 'da válvula'}</p>
            </div>
        )
    }

    return (
        <Cartao>
            <div className="flex items-center justify-between gap-2">
                <Titulo sub="Mede o armazenamento e a banda contra a cota do plano e, ligada, desliga sozinha os tipos mais pesados perto do limite. Religa quando a conta cai.">Válvula de segurança</Titulo>
            </div>
            <p className="text-[12.5px] font-black" style={{ color: corEstado }}>{STATE_LABEL[estado]}{estado === 'override' && s.override_until ? ` até ${fmt(s.override_until)}` : ''}</p>
            {medidor('Armazenamento', m.storage_bytes, m.storage_quota_bytes, m.storage_pct, m.storage_quota_source)}
            {medidor('Banda de download no ciclo', m.egress_bytes, m.egress_quota_bytes, m.egress_pct, m.egress_quota_source)}
            <p className="text-[11px]" style={{ color: cor.sub }}>Banda: telemetria {formatBytes(m.egress_parts.telemetry)} + downloads de programa {formatBytes(m.egress_parts.downloads)}{manualAtiva ? ` + digitado ${formatBytes(m.egress_parts.manual)}` : ''}.</p>
            <p className="text-[11.5px]" style={{ color: cor.texto }}>Envios pausados agora: <b>{pausados.length ? pausados.map((k) => k.label).join(', ') : 'nenhum'}</b>.</p>
            {st.events.slice(0, 6).map((e) => <p key={e.id} className="text-[11px]" style={{ color: cor.sub }}><b style={{ color: cor.texto }}>{fmt(e.at)}</b> · {eventText(e)}</p>)}

            <div className="flex flex-wrap gap-2">
                <Botao variante="suave" disabled={ocupado} onClick={() => chamar({ action: 'valve_tick' }, 'Medição atualizada.')}>Medir agora</Botao>
                <Botao variante="suave" disabled={ocupado} onClick={() => setForm(form ? null : { f: valveToForm(s, manualAtiva), erros: {} })}>{form ? 'Fechar ajustes' : 'Ajustar limites'}</Botao>
                {estado !== 'off' && <Botao variante="perigo" disabled={ocupado} onClick={() => chamar({ action: 'valve_update', patch: { enabled: false } }, 'Válvula desligada. O que ela tinha pausado foi religado.')}>Desligar válvula</Botao>}
                {estado === 'off' && !confirmaLigar && <Botao disabled={ocupado} onClick={() => setConfirmaLigar(true)}>Ligar válvula</Botao>}
            </div>
            {confirmaLigar && (
                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                    <p className="text-[12px] font-black" style={{ color: cor.texto }}>Ligar a válvula? Ela desliga envios pesados sozinha quando a conta passar do limite.</p>
                    <div className="flex gap-2">
                        <Botao variante="suave" onClick={() => setConfirmaLigar(false)}>Cancelar</Botao>
                        <Botao disabled={ocupado} onClick={async () => { if (await chamar({ action: 'valve_update', patch: { enabled: true } }, 'Válvula ligada.')) setConfirmaLigar(false) }}>Ligar</Botao>
                    </div>
                </div>
            )}
            {estado !== 'off' && (
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11.5px] font-black" style={{ color: cor.texto }}>Liberar por</span>
                    <select value={horas} onChange={(e) => setHoras(Number(e.target.value))} className="rounded-2xl px-3 py-2 text-[12px] outline-none" style={{ background: cor.fundo, color: cor.texto, border: `1px solid ${cor.borda}` }}>
                        <option value={2}>2 horas</option><option value={24}>24 horas</option><option value={72}>3 dias</option>
                    </select>
                    <Botao variante="suave" disabled={ocupado} onClick={() => chamar({ action: 'valve_override', hours: horas }, 'Envios liberados. A válvula não dispara até o prazo.')}>Liberar envios</Botao>
                </div>
            )}

            {form && (
                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                    {(Object.keys(VALVE_FIELD_LABEL) as (keyof ValveForm)[]).map((k) => (
                        <Campo key={k} rotulo={VALVE_FIELD_LABEL[k]}>
                            <Entrada inputMode="decimal" value={form.f[k]} onChange={(e) => setForm({ f: { ...form.f, [k]: e.target.value }, erros: {} })} />
                            {form.erros[k] && <span className="text-[11px] font-black" style={{ color: cor.vermelho }}>{form.erros[k]}</span>}
                        </Campo>
                    ))}
                    <div className="flex gap-2">
                        <Botao variante="suave" onClick={() => setForm(null)}>Cancelar</Botao>
                        <Botao disabled={ocupado} onClick={async () => {
                            const r = valveFormToPatch(form.f, s, manualAtiva)
                            if (!r.ok) { setForm({ f: form.f, erros: r.errors }); return }
                            if (Object.keys(r.patch).length === 0) { toast.info('Nada mudou.'); return }
                            if (await chamar({ action: 'valve_update', patch: r.patch }, 'Configuração salva.')) setForm(null)
                        }}>Salvar</Botao>
                    </div>
                </div>
            )}

            <p className="text-[12px] font-black" style={{ color: cor.texto }}>Tipos de envio e estágio</p>
            {st.kinds.map((k) => (
                <div key={k.kind} className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: cor.borda }}>
                    <span className="flex-1 text-[12px]" style={{ color: cor.texto }}>{k.label}{k.paused && <b style={{ color: cor.vermelho }}> · pausado</b>}{!k.enabled && <b style={{ color: cor.sub }}> · desligado</b>}</span>
                    <select disabled={ocupado} value={k.stage ?? ''} onChange={(e) => chamar({ action: 'valve_kind', kind: k.kind, stage: e.target.value === '' ? null : Number(e.target.value) }, 'Estágio salvo.')} className="rounded-xl px-2 py-1 text-[11.5px] outline-none" style={{ background: cor.fundo, color: cor.texto }}>
                        <option value="">Fora da válvula</option>
                        <option value={1}>{STAGE_LABEL[1].split(' — ')[0]}</option>
                        <option value={2}>{STAGE_LABEL[2].split(' — ')[0]}</option>
                    </select>
                </div>
            ))}
        </Cartao>
    )
}

function Banda() {
    const cor = useCorAdmin()
    const [dias, setDias] = useState(30)
    const [bw, setBw] = useState<Banda | null>(null)
    const [erro2, setErro2] = useState<string | null>(null)
    useEffect(() => {
        callAdminApi<{ bandwidth: Banda }>('/api/admin/uploads', { action: 'bandwidth', days: dias })
            .then((r) => { setBw(r.bandwidth); setErro2(null) })
            .catch((e) => setErro2(erro(e, 'Não consegui calcular a banda agora.')))
    }, [dias])
    const pct = bw ? Math.round((bw.month_projection_bytes / FREE_QUOTA) * 100) : 0
    const tom = pct >= 90 ? cor.vermelho : pct >= 60 ? '#f59e0b' : cor.verde
    return (
        <Cartao>
            <div className="flex items-center justify-between gap-2">
                <Titulo sub="Tamanho × downloads contados. É um piso: música tocada e aula assistida ainda não entram. A cota de referência é a do plano gratuito (5 GB/mês).">Banda estimada dos downloads</Titulo>
                <select value={dias} onChange={(e) => setDias(Number(e.target.value))} className="rounded-xl px-2 py-1 text-[12px] outline-none" style={{ background: cor.fundo, color: cor.texto }}>
                    <option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option>
                </select>
            </div>
            {erro2 && <p className="text-[12px] font-black" style={{ color: cor.vermelho }}>{erro2}</p>}
            {bw && (
                <>
                    <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl p-2" style={{ background: cor.borda }}><p className="text-[14px] font-black" style={{ color: cor.texto }}>{formatBytes(bw.est_bytes)}</p><p className="text-[10px]" style={{ color: cor.sub }}>{bw.downloads} downloads em {bw.days} dias</p></div>
                        <div className="rounded-xl p-2" style={{ background: cor.borda }}><p className="text-[14px] font-black" style={{ color: cor.texto }}>{formatBytes(bw.month_est_bytes)}</p><p className="text-[10px]" style={{ color: cor.sub }}>{bw.month_downloads} no mês</p></div>
                        <div className="rounded-xl p-2" style={{ background: `${tom}18`, border: `1px solid ${tom}55` }}><p className="text-[14px] font-black" style={{ color: tom }}>{formatBytes(bw.month_projection_bytes)}</p><p className="text-[10px]" style={{ color: cor.sub }}>projeção do mês · {pct}%</p></div>
                    </div>
                    {pct >= 60 && <p className="text-[12px] font-black" style={{ color: tom }}>Só os downloads de programa já projetam {pct}% da cota de banda do plano gratuito.</p>}
                </>
            )}
        </Cartao>
    )
}

function Limpeza({ c, ocupado, resultado, form, setForm, confirma, setConfirma, rodarLimpeza, salvarForm, rodar }: {
    c: LimpezaVisao; ocupado: boolean; resultado: CleanupResult | null
    form: { form: CleanupForm; erros: Partial<Record<keyof CleanupForm, string>> } | null
    setForm: (f: { form: CleanupForm; erros: Partial<Record<keyof CleanupForm, string>> } | null) => void
    confirma: 'troca' | 'apagar' | null; setConfirma: (v: 'troca' | 'apagar' | null) => void
    rodarLimpeza: (simular: boolean) => Promise<void>; salvarForm: () => void
    rodar: (corpo: Record<string, unknown>, ok: string, depois?: () => void) => Promise<void>
}) {
    const cor = useCorAdmin()
    const on = c.settings.enabled
    return (
        <Cartao>
            <div className="flex items-center justify-between gap-2">
                <Titulo sub="Fotos e vídeos que ficaram no armazenamento mas não aparecem mais em nada do iUser. Roda sozinha por dia; nasce só simulando. Apagar é definitivo.">Limpeza de arquivos sem uso</Titulo>
            </div>
            <span className="self-start text-[10px] font-black px-2 py-0.5 rounded-full text-white" style={{ background: on ? cor.vermelho : cor.verde }}>{on ? 'APAGA DE VERDADE' : 'SÓ SIMULA'}</span>
            <p className="text-[11.5px]" style={{ color: cor.sub }}>
                {on ? `Arquivo sem uso há mais de ${c.settings.min_age_days} dias é marcado; marcado há ${c.settings.quarantine_days} dias e ainda sem uso é apagado (até ${c.settings.max_per_run} por rodada).`
                    : `Desligada: a rotina só procura e marca (quarentena de ${c.settings.quarantine_days} dias). Nada é apagado até você ligar.`}
                {' '}Se aparecer arquivo demais de uma vez, a rotina para sozinha (disjuntor).
            </p>
            <div className="flex flex-wrap gap-1.5">
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: cor.borda, color: cor.texto }}>{plural(c.counts.orphans, 'sem uso', 'sem uso')} · {formatBytes(c.counts.orphan_bytes)}</span>
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: cor.borda, color: cor.texto }}>{plural(c.counts.due, 'pronto', 'prontos')} para apagar</span>
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: cor.borda, color: cor.texto }}>{plural(c.counts.kept, 'mantido', 'mantidos')}</span>
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full" style={{ background: cor.borda, color: cor.texto }}>já apagados: {plural(c.counts.deleted_total, 'arquivo', 'arquivos')} · {formatBytes(c.counts.freed_bytes)}</span>
            </div>
            <p className="text-[11px]" style={{ color: cor.sub }}>Entram: {c.eligible_kinds.join(', ')}. Nunca entram: {c.protected_kinds.join(', ')}.</p>

            {resultado && (
                <div className="rounded-2xl p-3 flex flex-col gap-1" style={{ background: cor.borda, border: `1px solid ${resultado.ok ? cor.verde : cor.vermelho}` }}>
                    <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{resultado.dryRun ? 'Simulação' : 'Limpeza'} {resultado.ok ? 'concluída' : 'com problemas'}</p>
                    <p className="text-[11.5px]" style={{ color: cor.texto }}>Olhou {resultado.scanned} · marcou {resultado.marked} · desmarcou {resultado.cleared}{resultado.dryRun ? ` · ${resultado.due} já poderiam ser apagados (${formatBytes(resultado.wouldFreeBytes)})` : ` · apagou ${resultado.deleted} (${formatBytes(resultado.bytesFreed)})`}</p>
                    {resultado.notes.map((n, i) => <p key={i} className="text-[11px] font-black" style={{ color: cor.vermelho }}>{n}</p>)}
                </div>
            )}

            {confirma === 'troca' && (
                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                    <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>{on ? 'Voltar a só simular?' : 'Ligar a exclusão de verdade?'}</p>
                    <p className="text-[11.5px]" style={{ color: cor.sub }}>{on ? 'A rotina continua procurando e marcando, mas para de apagar. Vale na hora.' : `Só será apagado o que está marcado há ${c.settings.quarantine_days} dias ou mais, sem uso, e que você não mandou manter.`}</p>
                    <div className="flex gap-2">
                        <Botao variante="suave" onClick={() => setConfirma(null)}>Cancelar</Botao>
                        <Botao variante={on ? 'primario' : 'perigo'} disabled={ocupado} onClick={() => rodar({ action: 'cleanup_settings', patch: { enabled: !on } }, on ? 'Voltou a só simular.' : 'Exclusão de verdade ligada.', () => setConfirma(null))}>Confirmar</Botao>
                    </div>
                </div>
            )}
            {confirma === 'apagar' && (
                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda, border: `1px solid ${cor.vermelho}` }}>
                    <p className="text-[12.5px] font-black" style={{ color: cor.texto }}>Apagar agora?</p>
                    <p className="text-[11.5px]" style={{ color: cor.sub }}>Apaga de vez os arquivos prontos (hoje: {plural(c.counts.due, 'arquivo', 'arquivos')}, até {c.settings.max_per_run}). Não tem volta.</p>
                    <div className="flex gap-2">
                        <Botao variante="suave" onClick={() => setConfirma(null)}>Cancelar</Botao>
                        <Botao variante="perigo" disabled={ocupado} onClick={() => rodarLimpeza(false)}>Apagar agora</Botao>
                    </div>
                </div>
            )}

            {form ? (
                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                    <Campo rotulo={CLEANUP_LABEL.min_age_days}><Entrada inputMode="numeric" value={form.form.min_age_days} onChange={(e) => setForm({ ...form, form: { ...form.form, min_age_days: e.target.value } })} />{form.erros.min_age_days && <span className="text-[11px] font-black" style={{ color: cor.vermelho }}>{form.erros.min_age_days}</span>}</Campo>
                    <Campo rotulo={CLEANUP_LABEL.quarantine_days}><Entrada inputMode="numeric" value={form.form.quarantine_days} onChange={(e) => setForm({ ...form, form: { ...form.form, quarantine_days: e.target.value } })} />{form.erros.quarantine_days && <span className="text-[11px] font-black" style={{ color: cor.vermelho }}>{form.erros.quarantine_days}</span>}</Campo>
                    <Campo rotulo={CLEANUP_LABEL.max_per_run}><Entrada inputMode="numeric" value={form.form.max_per_run} onChange={(e) => setForm({ ...form, form: { ...form.form, max_per_run: e.target.value } })} />{form.erros.max_per_run && <span className="text-[11px] font-black" style={{ color: cor.vermelho }}>{form.erros.max_per_run}</span>}</Campo>
                    <div className="flex gap-2">
                        <Botao variante="suave" onClick={() => setForm(null)}>Cancelar</Botao>
                        <Botao disabled={ocupado} onClick={salvarForm}>Salvar</Botao>
                    </div>
                </div>
            ) : (
                <div className="flex flex-wrap gap-2">
                    <Botao variante="suave" disabled={ocupado} onClick={() => rodarLimpeza(true)}>Simular agora</Botao>
                    <Botao variante="perigo" disabled={ocupado || !on || c.counts.due === 0} onClick={() => setConfirma('apagar')}>Apagar agora</Botao>
                    <Botao variante="suave" onClick={() => setForm({ form: cleanupToForm(c.settings), erros: {} })}>Prazos e limites</Botao>
                    <Botao variante={on ? 'suave' : 'perigo'} onClick={() => setConfirma('troca')}>{on ? 'Voltar a só simular' : 'Ligar a exclusão'}</Botao>
                </div>
            )}

            <p className="text-[12px] font-black" style={{ color: cor.texto }}>Candidatos</p>
            {c.candidates.length === 0 && <p className="text-[11.5px]" style={{ color: cor.sub }}>Nenhum arquivo sem uso encontrado até agora.</p>}
            {c.candidates.map((f) => (
                <div key={f.id} className="rounded-2xl p-3 flex items-center justify-between gap-2" style={{ background: cor.borda }}>
                    <div className="min-w-0">
                        <p className="text-[12px] font-black truncate" style={{ color: cor.texto }}>{fileLabel(f.key)}</p>
                        <p className="text-[11px]" style={{ color: cor.sub }}>{f.kind_label} · {formatBytes(f.bytes)} · {f.keep ? 'mantido' : f.due ? 'pronto para apagar' : `faltam ${f.days_left ?? 0} dias`}</p>
                    </div>
                    <Botao variante="suave" disabled={ocupado} onClick={() => rodar({ action: 'cleanup_keep', id: f.id, keep: !f.keep }, f.keep ? 'Volta a poder ser limpo.' : 'Marcado para manter.')}>{f.keep ? 'Liberar' : 'Manter'}</Botao>
                </div>
            ))}
            <p className="text-[12px] font-black" style={{ color: cor.texto }}>Últimas rodadas</p>
            {c.runs.length === 0 && <p className="text-[11.5px]" style={{ color: cor.sub }}>Nenhuma rodada ainda.</p>}
            {c.runs.map((r, i) => <p key={i} className="text-[11.5px]" style={{ color: cor.texto }}><span style={{ color: cor.sub }}>{fmt(r.started_at)} · {r.source === 'cron' ? 'automática' : 'manual'} · </span>{runSummary(r, formatBytes)}</p>)}
        </Cartao>
    )
}
