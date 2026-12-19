'use client'
// Publicações da loja na v4 (painel da loja → Publicações, /homepage/painel-loja/<loja>/configurar?secao=publicacoes): a lista com as
// contagens de cada uma (visualizações, curtidas, comentários, compartilhamentos), "Nova publicação" (nome até 60, texto até 500, foto
// opcional) e a exclusão com confirmação. Mesmas tabelas e regras da v3 (products com listing_type='publication').
import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import type { Sticker } from '@/modules/stickers/domain'
import { StickerCanvas, StickerTray } from '@/components/stickers/Stickers'
import { generateUniqueGlobalSlug } from '@/lib/slugUtils'
import { Esqueleto } from '@/v4/Esqueleto'

const LARANJA = '#f97316'
const MAX_NOME = 60
const MAX_TEXTO = 500

interface Publicacao { id: string; name: string; description: string | null; image_url: string | null; created_at: string }
interface Numeros { views: number; likes: number; comments: number; shares: number }

const imagemUrl = (p: string | null) => (!p ? null : p.startsWith('http') ? p : supabase.storage.from('product-images').getPublicUrl(p).data.publicUrl)

// Alvo das publicações: a loja (pelo slug, owner = store_id) ou o perfil da pessoa (owner_id, sem loja).
export type AlvoPublicacoes = { tipo: 'loja'; storeSlug: string } | { tipo: 'perfil'; profileId: string }

export default function PublicacoesLojaV4({ alvo, cor }: { alvo: AlvoPublicacoes; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    // o dono do alvo: o id da loja (pelo slug) ou o id do perfil
    const [storeId, setStoreId] = useState<string | null | undefined>(alvo.tipo === 'perfil' ? alvo.profileId : undefined)
    const [lista, setLista] = useState<Publicacao[] | null>(null)
    const [numeros, setNumeros] = useState<Record<string, Numeros>>({})
    const [criando, setCriando] = useState(false)
    const [nome, setNome] = useState('')
    const [texto, setTexto] = useState('')
    const [arquivo, setArquivo] = useState<File | null>(null)
    const [previa, setPrevia] = useState<string | null>(null)
    const [salvando, setSalvando] = useState(false)
    const [stickers, setStickers] = useState<Sticker[]>([])
    const [apagando, setApagando] = useState<string | null>(null)
    const [confirmar, setConfirmar] = useState<string | null>(null)
    const inputFoto = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (!arquivo) { setPrevia(null); return }
        const u = URL.createObjectURL(arquivo)
        setPrevia(u)
        return () => URL.revokeObjectURL(u)
    }, [arquivo])

    const carregarNumeros = async (pubs: Publicacao[]) => {
        const ids = pubs.slice(0, 30).map((p) => p.id)
        if (!ids.length) return
        const { data: sh } = await supabase.from('products').select('id, share_count').in('id', ids)
        const compartilhamentos = new Map((sh || []).map((r: any) => [r.id, Number(r.share_count) || 0]))
        const out: Record<string, Numeros> = {}
        await Promise.all(ids.map(async (id) => {
            const [v, l, c] = await Promise.all([
                supabase.from('product_views').select('product_id', { count: 'exact', head: true }).eq('product_id', id),
                supabase.from('likes').select('id', { count: 'exact', head: true }).eq('publication_id', id),
                supabase.from('comments').select('id', { count: 'exact', head: true }).eq('publication_id', id),
            ])
            out[id] = { views: v.count || 0, likes: l.count || 0, comments: c.count || 0, shares: compartilhamentos.get(id) || 0 }
        }))
        setNumeros(out)
    }

    const recarregar = async () => {
        const base = supabase.from('products').select('id, name, description, image_url, created_at').eq('listing_type', 'publication')
        const { data } = await (alvo.tipo === 'perfil' ? base.eq('owner_id', storeId).is('store_id', null) : base.eq('store_id', storeId)).order('created_at', { ascending: false })
        const pubs = (data || []) as Publicacao[]
        setLista(pubs)
        void carregarNumeros(pubs)
    }

    useEffect(() => {
        if (alvo.tipo === 'perfil') return
        let vivo = true
        supabase.from('my_stores').select('id').eq('storeSlug', alvo.storeSlug).maybeSingle().then(({ data }) => { if (vivo) setStoreId((data as { id: string } | null)?.id ?? null) })
        return () => { vivo = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [alvo.tipo === 'loja' ? alvo.storeSlug : '']) 

    useEffect(() => { if (storeId) void recarregar() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [storeId])

    if (storeId === undefined) return <Esqueleto className="h-[120px] w-full rounded-3xl" />
    if (storeId === null) return <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Você não tem acesso a esta loja.</p></div>

    const publicar = async () => {
        if (!nome.trim()) { toast.error('Dê um nome à publicação'); return }
        setSalvando(true)
        try {
            let caminho: string | null = null
            if (arquivo) {
                const ext = arquivo.name.split('.').pop()
                const { data, error } = await supabase.storage.from('product-images').upload(`${Date.now()}.${ext}`, arquivo)
                if (error) throw error
                caminho = data?.path ?? null
            }
            const slug = await generateUniqueGlobalSlug(nome)
            const dono = alvo.tipo === 'perfil' ? { owner_id: storeId, store_id: null, view_count: 0 } : { store_id: storeId }
            const { error } = await supabase.from('products').insert({
                name: nome.trim(), slug, description: texto.trim() || null, price: 0, type: 'physical', price_type: 'fixed',
                listing_type: 'publication', image_url: caminho, stickers, ...dono,
            })
            if (error) throw error
            toast.success('Publicação criada')
            setNome(''); setTexto(''); setArquivo(null); setStickers([]); setCriando(false)
            await recarregar()
        } catch (e: any) {
            toast.error('Erro ao criar: ' + (e?.message || 'tente de novo'))
        } finally {
            setSalvando(false)
        }
    }

    // Com RLS, apagar sem permissão não dá erro: só some 0 linhas. Por isso só confiamos se a linha volta no select.
    const apagar = async (id: string) => {
        setApagando(id)
        try {
            const { data, error } = await supabase.from('products').delete().eq('id', id).select('id')
            if (error) { toast.error('Erro ao remover: ' + error.message); return }
            if (!data || data.length === 0) { toast.error('Não foi possível remover essa publicação.'); return }
            setLista((ls) => (ls || []).filter((p) => p.id !== id))
            toast.success('Publicação removida')
        } finally {
            setApagando(null)
            setConfirmar(null)
        }
    }

    const campo = { background: cor.borda, color: cor.texto }

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1 pr-14 mt-2">
                <p className="text-[16px] font-black">Publicações</p>
                {!criando && (
                    <button type="button" onClick={() => setCriando(true)} className="h-9 px-3.5 rounded-full text-[12.5px] font-black text-white flex items-center gap-1" style={{ background: LARANJA }}>
                        <Plus size={14} /> Nova
                    </button>
                )}
            </div>

            {criando && (
                <section className="rounded-3xl p-4 flex flex-col gap-2.5" style={{ background: cor.cinza }}>
                    <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Nova publicação</p>
                    <input value={nome} onChange={(e) => setNome(e.target.value.slice(0, MAX_NOME))} placeholder="Título (até 60 letras)" className="h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
                    <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, MAX_TEXTO))} rows={4} placeholder="O que você quer contar?" className="rounded-xl px-3 py-2 text-[13.5px] font-semibold outline-none resize-none" style={campo} />
                    <p className="text-[11px] font-semibold text-right" style={{ color: cor.sub }}>{texto.length}/{MAX_TEXTO}</p>
                    <div className="relative w-full rounded-2xl overflow-hidden" style={{ aspectRatio: '4 / 5', maxHeight: 360, background: previa ? '#000' : cor.borda }}>
                        {previa && <img src={previa} alt="" className="absolute inset-0 w-full h-full object-cover" />}
                        {!previa && <span className="absolute inset-0 flex items-center justify-center text-[12px] font-black pointer-events-none" style={{ color: cor.sub }}>Figurinhas aparecem aqui</span>}
                        <StickerCanvas stickers={stickers} onChange={setStickers} className="absolute inset-0" />
                    </div>
                    <StickerTray stickers={stickers} onAdd={(s) => setStickers((cur) => [...cur, s])} disabled={salvando} />
                    <button type="button" onClick={() => inputFoto.current?.click()} className="h-10 rounded-xl text-[13px] font-black" style={campo}>{arquivo ? 'Trocar foto' : 'Adicionar foto (opcional)'}</button>
                    <input ref={inputFoto} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setArquivo(f); e.target.value = '' }} />
                    <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => { setCriando(false); setArquivo(null); setStickers([]) }} className="h-11 rounded-full text-[13px] font-black" style={campo}>Cancelar</button>
                        <button type="button" onClick={publicar} disabled={salvando || !nome.trim()} className="h-11 rounded-full text-[13px] font-black text-white disabled:opacity-40" style={{ background: LARANJA }}>{salvando ? 'Publicando…' : 'Publicar'}</button>
                    </div>
                </section>
            )}

            {lista === null && <Esqueleto className="h-[120px] w-full rounded-3xl" />}
            {lista?.length === 0 && !criando && (
                <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}>
                    <p className="text-[13.5px] font-black">Nenhuma publicação ainda</p>
                    <p className="text-[12px] font-semibold mt-1" style={{ color: cor.sub }}>Publique novidades, fotos e promoções para os seus seguidores.</p>
                </div>
            )}

            {(lista || []).map((p) => {
                const n = numeros[p.id]
                const foto = imagemUrl(p.image_url)
                return (
                    <article key={p.id} className="rounded-3xl p-3.5 flex gap-3" style={{ background: cor.cinza }}>
                        <span className="w-16 h-16 rounded-2xl overflow-hidden flex-shrink-0 flex items-center justify-center text-[11px] font-black" style={{ background: cor.borda, color: cor.sub }}>
                            {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : 'Sem foto'}
                        </span>
                        <span className="min-w-0 flex-1 flex flex-col gap-1">
                            <span className="text-[14px] font-black truncate">{p.name}</span>
                            {p.description && <span className="text-[12px] font-semibold line-clamp-2" style={{ color: cor.sub }}>{p.description}</span>}
                            <span className="text-[11px] font-bold" style={{ color: cor.sub }}>
                                {n ? `${n.views} vistas · ${n.likes} curtidas · ${n.comments} comentários · ${n.shares} compartilhamentos` : 'Carregando números…'}
                            </span>
                        </span>
                        {confirmar === p.id ? (
                            <span className="flex flex-col gap-1.5 flex-shrink-0">
                                <button type="button" onClick={() => apagar(p.id)} disabled={apagando === p.id} className="h-9 px-3 rounded-full text-[12px] font-black text-white" style={{ background: '#dc2626' }}>{apagando === p.id ? '…' : 'Apagar'}</button>
                                <button type="button" onClick={() => setConfirmar(null)} className="h-9 px-3 rounded-full text-[12px] font-black" style={campo}><X size={12} className="inline" /> Não</button>
                            </span>
                        ) : (
                            <button type="button" onClick={() => setConfirmar(p.id)} aria-label="Apagar publicação" className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={campo}>
                                <Trash2 size={15} style={{ color: '#dc2626' }} />
                            </button>
                        )}
                    </article>
                )
            })}
        </div>
    )
}
