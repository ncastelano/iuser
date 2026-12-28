'use client'
// Fórum (Administrador, v4): publicar novidades (com imagens e aviso) e cuidar das ideias (situação, resposta, esconder).
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { supabase } from '@/lib/supabase/client'
import { STATUS_INFO, score, type IdeaStatus, RELEASE_MAX_IMAGES, RELEASE_IMAGE_CAPTION_MAX, validateReleaseImages } from '@/modules/forum/domain'
import { useCorAdmin, GRADIENTE } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Vazio } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { MessageSquare, EyeOff, Eye } from 'lucide-react'

interface Versao { id: string; version: string; title: string; summary: string | null; added: string[]; improved: string[]; removed: string[]; released_at: string; announced_at: string | null }
interface Imagem { url: string; caption: string }
interface Ideia { id: string; title: string; body: string | null; status: IdeaStatus; status_note: string | null; release_id: string | null; up_count: number; down_count: number; comment_count: number; hidden: boolean; profiles: { name: string | null; profileSlug: string | null } | null }
interface Dados { releases: Versao[]; ideas: Ideia[] }
const VAZIO = { id: '', version: '', title: '', summary: '', added: '', improved: '', removed: '', announce: true, images: [] as Imagem[] }

export default function ForumV4() {
    const cor = useCorAdmin()
    const [dados, setDados] = useState<Dados | null>(null)
    const [ocupado, setOcupado] = useState<string | null>(null)
    const [rel, setRel] = useState(VAZIO)
    const [aviso, setAviso] = useState<{ id: string; enviados: number; faltam: number } | null>(null)

    const carregar = useCallback(async () => {
        try { setDados(await callAdminApi<Dados>('/api/admin/forum', { action: 'load' })) }
        catch (e: any) { toast.error(e?.message || 'Não foi possível carregar') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const agir = async (chave: string, corpo: Record<string, unknown>, ok: string) => {
        setOcupado(chave)
        try { await callAdminApi('/api/admin/forum', corpo); toast.success(ok); await carregar(); return true }
        catch (e: any) { toast.error(e?.message || 'Não deu certo'); return false }
        finally { setOcupado(null) }
    }

    const publicar = async () => {
        const erro = validateReleaseImages(rel.images.map((i) => ({ url: i.url, caption: i.caption })))
        if (erro) { toast.error(erro); return }
        setOcupado('rel')
        try {
            const res: any = await callAdminApi('/api/admin/forum', { action: 'release', version: rel.version, title: rel.title, summary: rel.summary, added: rel.added, improved: rel.improved, removed: rel.removed, id: rel.id || null, images: rel.images, announce: rel.announce })
            const txt = !rel.announce ? ' Sem aviso (desmarcado).' : res?.announceError ? ` Mas o aviso falhou: ${res.announceError}.` : res?.announce ? ` Aviso: ${res.announce.sent} aparelho(s)${res.announce.remaining ? `, faltam ${res.announce.remaining}` : ''}.` : ''
            toast.success((rel.id ? 'Novidade atualizada' : 'Novidade publicada') + txt)
            setRel(VAZIO)
        } catch (e: any) { toast.error(e?.message || 'Não deu certo') }
        finally { setOcupado(null); await carregar() }
    }

    const enviarImagens = async (arquivos: FileList | null) => {
        if (!arquivos || arquivos.length === 0) return
        const vagas = RELEASE_MAX_IMAGES - rel.images.length
        if (vagas <= 0) { toast.error(`Uma novidade tem no máximo ${RELEASE_MAX_IMAGES} imagens.`); return }
        const { data: u } = await supabase.auth.getUser()
        const uid = u.user?.id
        if (!uid) { toast.error('Entre de novo para enviar imagens.'); return }
        setOcupado('img')
        try {
            const novas: Imagem[] = []
            for (const f of Array.from(arquivos).slice(0, vagas)) {
                const ext = ((f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')) || 'jpg'
                const caminho = `${uid}/forum-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
                const { error } = await supabase.storage.from('posts').upload(caminho, f, { contentType: f.type || undefined })
                if (error) throw error
                novas.push({ url: supabase.storage.from('posts').getPublicUrl(caminho).data.publicUrl, caption: '' })
            }
            setRel((r) => ({ ...r, images: [...r.images, ...novas] }))
        } catch (e: any) { toast.error(e?.message || 'Não consegui enviar a imagem') }
        finally { setOcupado(null) }
    }

    const mover = (i: number, d: -1 | 1) => setRel((r) => {
        const imgs = [...r.images]; const j = i + d
        if (j < 0 || j >= imgs.length) return r
        ;[imgs[i], imgs[j]] = [imgs[j], imgs[i]]
        return { ...r, images: imgs }
    })

    const avisarTodos = async (r: Versao) => {
        if (!window.confirm(`Mandar o aviso da versão ${r.version} para todas as pessoas com notificação ligada?`)) return
        try {
            const primeiro: any = await callAdminApi('/api/admin/forum', { action: 'announce', id: r.id })
            let total = 0
            let faltam: number = primeiro.pending ?? 0
            setAviso({ id: r.id, enviados: 0, faltam })
            while (faltam > 0) {
                const passo: any = await callAdminApi('/api/admin/forum', { action: 'announce_batch', id: r.id })
                total += passo.sent ?? 0
                faltam = passo.remaining ?? 0
                setAviso({ id: r.id, enviados: total, faltam })
                if ((passo.sent ?? 0) === 0 && faltam > 0) break
            }
            toast.success(faltam === 0 ? `Aviso enviado: ${total} aparelho(s)` : `Enviado ${total}; faltam ${faltam}. Toque de novo para continuar.`)
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Não foi possível avisar') }
        finally { setAviso(null) }
    }

    if (!dados) return <Esqueleto className="h-60 w-full rounded-3xl" />
    const ideias = [...dados.ideas].sort((a, b) => score({ up: b.up_count, down: b.down_count }) - score({ up: a.up_count, down: a.down_count }))

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Aparece em /forum → Novidades. Uma linha por item em cada lista.">{rel.id ? 'Editar novidade' : 'Publicar novidade'}</Titulo>
                <div className="grid grid-cols-[90px_1fr] gap-2">
                    <Entrada value={rel.version} onChange={(e) => setRel({ ...rel, version: e.target.value.slice(0, 30) })} placeholder="3.1" />
                    <Entrada value={rel.title} onChange={(e) => setRel({ ...rel, title: e.target.value.slice(0, 120) })} placeholder="Título (ex.: Pedidos mais rápidos)" />
                </div>
                <Campo rotulo="Resumo (opcional)"><textarea value={rel.summary} onChange={(e) => setRel({ ...rel, summary: e.target.value.slice(0, 600) })} rows={2} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none resize-none" style={{ background: cor.borda, color: cor.texto }} /></Campo>
                {([['added', 'O que entrou', cor.verde], ['improved', 'O que melhorou', '#0ea5e9'], ['removed', 'O que saiu', cor.vermelho]] as const).map(([k, l, c]) => (
                    <Campo key={k} rotulo={l}><textarea value={rel[k]} onChange={(e) => setRel({ ...rel, [k]: e.target.value })} rows={3} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none resize-none" style={{ background: cor.borda, color: c }} /></Campo>
                ))}

                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Imagens que mostram o que mudou ({rel.images.length}/{RELEASE_MAX_IMAGES})</p>
                {rel.images.map((im, i) => (
                    <div key={`${im.url}-${i}`} className="flex gap-2 items-start">
                        <img src={im.url} alt="" className="w-20 h-16 object-cover rounded-xl flex-shrink-0" />
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <Entrada value={im.caption} onChange={(e) => setRel((r) => ({ ...r, images: r.images.map((x, j) => (j === i ? { ...x, caption: e.target.value.slice(0, RELEASE_IMAGE_CAPTION_MAX) } : x)) }))} placeholder="Legenda (opcional)" />
                            <div className="flex gap-3 text-[11px] font-black">
                                <button type="button" disabled={i === 0} onClick={() => mover(i, -1)} className="disabled:opacity-40" style={{ color: cor.texto }}>Subir</button>
                                <button type="button" disabled={i === rel.images.length - 1} onClick={() => mover(i, 1)} className="disabled:opacity-40" style={{ color: cor.texto }}>Descer</button>
                                <button type="button" onClick={() => setRel((r) => ({ ...r, images: r.images.filter((_, j) => j !== i) }))} style={{ color: cor.vermelho }}>Tirar</button>
                            </div>
                        </div>
                    </div>
                ))}
                {rel.images.length < RELEASE_MAX_IMAGES && (
                    <label className="h-10 px-3 rounded-full text-[12px] font-black flex items-center justify-center cursor-pointer" style={{ background: cor.borda, color: cor.texto }}>
                        {ocupado === 'img' ? 'Enviando…' : '+ Adicionar imagens'}
                        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple className="hidden" disabled={ocupado === 'img'} onChange={(e) => { void enviarImagens(e.target.files); e.target.value = '' }} />
                    </label>
                )}

                <label className="flex items-center gap-2 text-[12px] font-bold" style={{ color: cor.texto }}>
                    <input type="checkbox" checked={rel.announce} onChange={(e) => setRel((r) => ({ ...r, announce: e.target.checked }))} />
                    Avisar todo mundo (push na barra do aparelho)
                </label>
                <div className="flex gap-2">
                    <Botao onClick={publicar} disabled={ocupado === 'rel'}>{ocupado === 'rel' ? 'Publicando…' : rel.id ? 'Salvar novidade' : 'Publicar'}</Botao>
                    {rel.id && <Botao variante="suave" onClick={() => setRel(VAZIO)}>Cancelar</Botao>}
                </div>
                {dados.releases.map((r) => (
                    <div key={r.id} className="flex flex-col gap-1.5 rounded-2xl p-3" style={{ background: cor.borda }}>
                        <button onClick={() => setRel({ id: r.id, announce: false, version: r.version, title: r.title, summary: r.summary || '', added: r.added.join('\n'), improved: r.improved.join('\n'), removed: r.removed.join('\n'), images: [] })} className="text-left text-[12px]" style={{ color: cor.texto }}>
                            <b>v{r.version}</b> · {r.title} <span style={{ color: cor.sub }}>· {new Date(r.released_at).toLocaleDateString('pt-BR')}</span>
                        </button>
                        <div className="flex items-center gap-2">
                            <button disabled={!!aviso} onClick={() => avisarTodos(r)} className="text-[11px] font-black px-3 h-8 rounded-full text-white disabled:opacity-60" style={{ background: GRADIENTE }}>
                                {aviso?.id === r.id ? `Enviando… ${aviso.enviados} · faltam ${aviso.faltam}` : r.announced_at ? 'Avisar de novo' : 'Avisar todo mundo'}
                            </button>
                            {r.announced_at && <span className="text-[11px]" style={{ color: cor.sub }}>avisado em {new Date(r.announced_at).toLocaleDateString('pt-BR')}</span>}
                        </div>
                    </div>
                ))}
            </Cartao>

            <Cartao>
                <Titulo sub="Mais votadas primeiro">Ideias ({ideias.length})</Titulo>
                {ideias.length === 0 ? <Vazio texto="Nenhuma ideia ainda." /> : ideias.map((i) => <IdeiaV4 key={i.id} ideia={i} versoes={dados.releases} ocupado={ocupado} agir={agir} />)}
            </Cartao>
        </div>
    )
}

function IdeiaV4({ ideia, versoes, ocupado, agir }: { ideia: Ideia; versoes: Versao[]; ocupado: string | null; agir: (k: string, b: Record<string, unknown>, ok: string) => Promise<boolean> }) {
    const cor = useCorAdmin()
    const [situacao, setSituacao] = useState<IdeaStatus>(ideia.status)
    const [nota, setNota] = useState(ideia.status_note || '')
    const [versao, setVersao] = useState(ideia.release_id || '')
    const [resposta, setResposta] = useState('')
    const salvar = (escondida = ideia.hidden) => agir('idea-' + ideia.id, { action: 'idea', idea: ideia.id, status: situacao, note: nota, release: versao || null, hidden: escondida }, escondida !== ideia.hidden ? (escondida ? 'Ideia escondida' : 'Ideia visível de novo') : 'Ideia atualizada')
    return (
        <div className="flex flex-col gap-2 rounded-2xl p-3" style={{ background: cor.borda, opacity: ideia.hidden ? 0.6 : 1 }}>
            <div className="flex items-start gap-2">
                <span className="text-[15px] font-black w-10 text-center flex-shrink-0" style={{ color: '#f97316' }}>{ideia.up_count - ideia.down_count}</span>
                <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-black" style={{ color: cor.texto }}>{ideia.title}{ideia.hidden && ' (escondida)'}</p>
                    <p className="text-[11px]" style={{ color: cor.sub }}>{ideia.profiles?.profileSlug ? `@${ideia.profiles.profileSlug}` : ideia.profiles?.name} · ▲{ideia.up_count} ▼{ideia.down_count} · {ideia.comment_count} comentários</p>
                    {ideia.body && <p className="text-[12px] mt-1" style={{ color: cor.texto }}>{ideia.body}</p>}
                </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
                <select value={situacao} onChange={(e) => setSituacao(e.target.value as IdeaStatus)} className="h-9 px-2 rounded-xl text-[12px]" style={{ background: cor.fundo, color: cor.texto }}>
                    {(Object.keys(STATUS_INFO) as IdeaStatus[]).map((s) => <option key={s} value={s}>{STATUS_INFO[s].label}</option>)}
                </select>
                <select value={versao} onChange={(e) => setVersao(e.target.value)} className="h-9 px-2 rounded-xl text-[12px]" style={{ background: cor.fundo, color: cor.texto }}>
                    <option value="">Entrou em qual versão?</option>
                    {versoes.map((v) => <option key={v.id} value={v.id}>v{v.version} · {v.title}</option>)}
                </select>
            </div>
            <Entrada value={nota} onChange={(e) => setNota(e.target.value.slice(0, 300))} placeholder="Resposta do iUser que aparece na ideia (opcional)" />
            <div className="flex flex-wrap gap-2">
                <Botao disabled={ocupado === 'idea-' + ideia.id} onClick={() => salvar()}>Salvar</Botao>
                <Botao variante="suave" onClick={() => salvar(!ideia.hidden)}><span className="flex items-center gap-1">{ideia.hidden ? <><Eye size={13} /> Mostrar</> : <><EyeOff size={13} /> Esconder</>}</span></Botao>
            </div>
            <div className="flex gap-2">
                <Entrada value={resposta} onChange={(e) => setResposta(e.target.value.slice(0, 600))} placeholder="Comentar como Equipe iUser" />
                <Botao variante="suave" onClick={async () => { if (resposta.trim() && await agir('team-' + ideia.id, { action: 'team_comment', idea: ideia.id, body: resposta }, 'Resposta publicada')) setResposta('') }}><span className="flex items-center gap-1"><MessageSquare size={13} /> Enviar</span></Botao>
            </div>
        </div>
    )
}
