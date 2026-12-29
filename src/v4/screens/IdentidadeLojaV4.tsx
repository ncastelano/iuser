'use client'
import LogoLojaV4 from '@/v4/LogoLojaV4'
// Identidade da loja na v4 (seção "Dados da loja" do painel, /homepage/painel-loja/<loja>/configurar?secao=dados): a descrição (até 500
// caracteres) e os links da loja (até 8, com as mesmas regras de lib/storeLinks). Grava direto em `stores` pelo id da loja, como a v3.
// Logo, capa, endereço e "Quem vende" continuam nos editores próprios (ainda na v3) até cada um ser reescrito.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import LocationPicker from '@/components/LocationPicker'
import QuemVendeV4 from '@/v4/screens/QuemVendeV4'
import PausarLojaV4 from '@/v4/screens/PausarLojaV4'
import ExcluirLojaV4 from '@/v4/screens/ExcluirLojaV4'
import RadarLojaV4 from '@/v4/screens/RadarLojaV4'
import { Plus, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useTheme } from '@/app/contexts/theme'
import { linksFromRows, MAX_LABEL, MAX_STORE_LINKS, MAX_URL, sanitizeStoreLinks } from '@/lib/storeLinks'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'
const MAX_DESCRICAO = 500

interface Linha { label: string; url: string }

export default function IdentidadeLojaV4({ storeSlug }: { storeSlug: string }) {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }

    const [loja, setLoja] = useState<{ id: string; ativa: boolean } | null | undefined>(undefined)
    // endereço da loja (o mesmo que a v3 grava: endereço, número, complemento, coordenadas e o ponto)
    const [endereco, setEndereco] = useState<{ address: string; addressNumber: string; addressComplement: string; lat: number | null; lng: number | null }>({ address: '', addressNumber: '', addressComplement: '', lat: null, lng: null })
    const [escolhendo, setEscolhendo] = useState(false)
    // logo: a foto vai para o bucket store-logos e o caminho entra em stores.logo_url (como a v3)
    const [logoUrl, setLogoUrl] = useState<string | null>(null)
    // nome da loja: é ele que a fachada padrão escreve quando não há logo
    const [nomeLoja, setNomeLoja] = useState('')
    const [arquivoLogo, setArquivoLogo] = useState<File | null>(null)
    const [previaLogo, setPreviaLogo] = useState<string | null>(null)
    const [salvandoLogo, setSalvandoLogo] = useState(false)
    const inputLogo = useRef<HTMLInputElement>(null)
    const [descricao, setDescricao] = useState('')
    const [linhas, setLinhas] = useState<Linha[]>([])
    const [salvoDescricao, setSalvoDescricao] = useState('')
    const [salvoLinks, setSalvoLinks] = useState('')
    const [salvando, setSalvando] = useState(false)

    useEffect(() => {
        if (!arquivoLogo) { setPreviaLogo(null); return }
        const u = URL.createObjectURL(arquivoLogo)
        setPreviaLogo(u)
        return () => URL.revokeObjectURL(u)
    }, [arquivoLogo])

    useEffect(() => {
        let vivo = true
        // my_stores (a loja do dono) não traz os links: eles vêm da própria loja (coluna pública)
        supabase.from('my_stores').select('id, name, description, address, address_number, address_complement, store_lat, store_lng, logo_url, is_active').eq('storeSlug', storeSlug).maybeSingle().then(async ({ data }) => {
            if (!vivo) return
            if (!data) { setLoja(null); return }
            const d = data as { id: string; description: string | null; address: string | null; address_number: string | null; address_complement: string | null; store_lat: number | null; store_lng: number | null; logo_url: string | null; is_active: boolean | null }
            setNomeLoja(String((data as { name?: string }).name || ''))
            if (d.logo_url) setLogoUrl(d.logo_url.startsWith('http') ? d.logo_url : supabase.storage.from('store-logos').getPublicUrl(d.logo_url).data.publicUrl)
            setEndereco({ address: d.address || '', addressNumber: d.address_number || '', addressComplement: d.address_complement || '', lat: d.store_lat != null ? Number(d.store_lat) : null, lng: d.store_lng != null ? Number(d.store_lng) : null })
            const { data: pub } = await supabase.from('stores').select('links').eq('id', d.id).maybeSingle()
            if (!vivo) return
            const links = sanitizeStoreLinks((pub as { links?: unknown } | null)?.links).map((l) => ({ label: l.label, url: l.url }))
            setLoja({ id: d.id, ativa: d.is_active !== false })
            setDescricao(d.description || '')
            setSalvoDescricao(d.description || '')
            setLinhas(links)
            setSalvoLinks(JSON.stringify(links))
        })
        return () => { vivo = false }
    }, [storeSlug])

    if (loja === undefined) return <div className="flex flex-col gap-3 mt-4"><Esqueleto className="h-[120px] w-full rounded-3xl" /><Esqueleto className="h-[180px] w-full rounded-3xl" /></div>
    if (loja === null) {
        return <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Você não tem acesso a esta loja.</p></div>
    }

    const linksMontados = linksFromRows(linhas)
    const descricaoMudou = descricao !== salvoDescricao
    const linksMudaram = linksMontados.ok && JSON.stringify(linksMontados.links) !== salvoLinks
    const podeSalvar = (descricaoMudou || linksMudaram) && descricao.length <= MAX_DESCRICAO && linksMontados.ok && !salvando

    const salvar = async () => {
        if (!linksMontados.ok) { toast.error(linksMontados.error); return }
        if (descricao.length > MAX_DESCRICAO) { toast.error(`A descrição tem no máximo ${MAX_DESCRICAO} caracteres.`); return }
        setSalvando(true)
        const { error } = await supabase.from('stores').update({ description: descricao, links: linksMontados.links }).eq('id', loja.id)
        setSalvando(false)
        if (error) { toast.error('Não deu para salvar: ' + error.message); return }
        setSalvoDescricao(descricao)
        setSalvoLinks(JSON.stringify(linksMontados.links))
        toast.success('Dados da loja salvos')
    }

    const salvarLogo = async () => {
        if (!arquivoLogo || !loja) return
        setSalvandoLogo(true)
        const ext = (arquivoLogo.name.split('.').pop() || 'jpg').toLowerCase()
        const { data, error } = await supabase.storage.from('store-logos').upload(`${Date.now()}.${ext}`, arquivoLogo)
        if (error || !data) { setSalvandoLogo(false); toast.error('Não deu para enviar a foto', { description: error?.message }); return }
        const { error: e2 } = await supabase.from('stores').update({ logo_url: data.path }).eq('id', loja.id)
        setSalvandoLogo(false)
        if (e2) { toast.error('Não deu para trocar o logo', { description: e2.message }); return }
        setLogoUrl(supabase.storage.from('store-logos').getPublicUrl(data.path).data.publicUrl)
        setArquivoLogo(null)
        toast.success('Logo trocado', { description: 'Já aparece na loja, nos cartões e no Radar.' })
    }

    const salvarEndereco = async (loc: { lat: number; lng: number; address: string; addressNumber: string; addressComplement: string }) => {
        const { error } = await supabase.from('stores').update({
            address: loc.address,
            address_number: loc.addressNumber || null,
            address_complement: loc.addressComplement || null,
            store_lat: loc.lat,
            store_lng: loc.lng,
            location: `POINT(${loc.lng} ${loc.lat})`,
        }).eq('id', loja.id)
        if (error) { toast.error('Erro ao salvar a localização: ' + error.message); return }
        setEndereco({ address: loc.address, addressNumber: loc.addressNumber, addressComplement: loc.addressComplement, lat: loc.lat, lng: loc.lng })
        setEscolhendo(false)
        toast.success('Localização da loja salva!')
    }

    const atualizar = (i: number, campo: keyof Linha, valor: string) => setLinhas((ls) => ls.map((l, k) => (k === i ? { ...l, [campo]: valor } : l)))

    return (
        <div className="flex flex-col gap-3 mt-2">
            <p className="text-[16px] font-black px-1">Dados da loja</p>

            <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Logo da loja</p>
                <div className="flex items-center gap-3">
                    <span className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-[12px] font-black" style={{ background: cor.borda, color: cor.sub }}>
                        <LogoLojaV4 src={previaLogo || logoUrl} nome={nomeLoja} className="w-full h-full" />
                    </span>
                    <span className="min-w-0 flex-1 flex flex-col gap-2">
                        <button type="button" onClick={() => inputLogo.current?.click()} className="h-10 rounded-xl text-[13px] font-black" style={{ background: cor.borda, color: cor.texto }}>Escolher foto</button>
                        {arquivoLogo && (
                            <button type="button" onClick={salvarLogo} disabled={salvandoLogo} className="h-10 rounded-xl text-[13px] font-black text-white disabled:opacity-50" style={{ background: DEGRADE_LARANJA_VERMELHO }}>{salvandoLogo ? 'Enviando…' : 'Salvar logo'}</button>
                        )}
                    </span>
                </div>
                <input ref={inputLogo} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setArquivoLogo(f); e.target.value = '' }} />
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Endereço da loja</p>
                <p className="text-[13.5px] font-bold">{endereco.address ? `${endereco.address}${endereco.addressNumber ? `, ${endereco.addressNumber}` : ''}${endereco.addressComplement ? ` · ${endereco.addressComplement}` : ''}` : 'Nenhum endereço definido'}</p>
                <button type="button" onClick={() => setEscolhendo(true)} className="h-10 rounded-xl text-[13px] font-black" style={{ background: cor.borda, color: cor.texto }}>
                    {endereco.address ? 'Mudar endereço' : 'Definir endereço'}
                </button>
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <label className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }} htmlFor="descricao-loja">Descrição</label>
                <textarea id="descricao-loja" value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={5} maxLength={MAX_DESCRICAO + 50}
                    placeholder="Conte o que a loja faz, o que vende e o que a torna especial."
                    className="w-full rounded-2xl px-3 py-2.5 text-[13.5px] font-semibold outline-none resize-none" style={{ background: cor.borda, color: cor.texto }} />
                <p className="text-[11px] font-semibold text-right" style={{ color: descricao.length > MAX_DESCRICAO ? '#dc2626' : cor.sub }}>{descricao.length}/{MAX_DESCRICAO} caracteres</p>
            </section>

            <QuemVendeV4 storeId={loja.id} cor={cor} />

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Links da loja</p>
                <p className="text-[12px] font-semibold" style={{ color: cor.sub }}>Escreva o texto e o endereço. Eles aparecem embaixo da descrição, na página da loja.</p>
                {linhas.map((l, i) => (
                    <div key={i} className="rounded-2xl p-2.5 flex flex-col gap-2" style={{ background: cor.borda }}>
                        <div className="flex gap-2">
                            <input value={l.label} maxLength={MAX_LABEL} onChange={(e) => atualizar(i, 'label', e.target.value)} placeholder="Texto (ex.: Cardápio)"
                                className="min-w-0 flex-1 h-10 rounded-xl px-3 text-[13px] font-semibold outline-none" style={{ background: cor.cinza, color: cor.texto }} />
                            <button type="button" onClick={() => setLinhas((ls) => ls.filter((_, k) => k !== i))} aria-label="Remover link" className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: '#dc2626' }}>
                                <Trash2 size={15} />
                            </button>
                        </div>
                        <input value={l.url} maxLength={MAX_URL} onChange={(e) => atualizar(i, 'url', e.target.value)} placeholder="Endereço (ex.: meusite.com.br)"
                            className="h-10 rounded-xl px-3 text-[13px] font-semibold outline-none" style={{ background: cor.cinza, color: cor.texto }} />
                    </div>
                ))}
                {linhas.length < MAX_STORE_LINKS && (
                    <button type="button" onClick={() => setLinhas((ls) => [...ls, { label: '', url: '' }])} className="h-10 rounded-xl text-[13px] font-black flex items-center justify-center gap-1.5" style={{ background: cor.borda, color: cor.texto }}>
                        <Plus size={15} /> Adicionar link
                    </button>
                )}
                {!linksMontados.ok && <p className="text-[12px] font-bold" style={{ color: '#dc2626' }}>{linksMontados.error}</p>}
            </section>

            {escolhendo && createPortal(
                <LocationPicker
                    subject="store"
                    allowDriverSync={false}
                    initialLocation={endereco.lat != null && endereco.lng != null && endereco.address
                        ? { lat: endereco.lat, lng: endereco.lng, address: endereco.address, addressNumber: endereco.addressNumber, addressComplement: endereco.addressComplement }
                        : null}
                    onSave={salvarEndereco}
                    onClose={() => setEscolhendo(false)}
                />,
                document.body,
            )}

            <RadarLojaV4 storeId={loja.id} cor={cor} />

            <PausarLojaV4 storeId={loja.id} ativaInicial={loja.ativa} cor={cor} />

            <ExcluirLojaV4 storeId={loja.id} storeName={storeSlug} cor={cor} />

            <button type="button" disabled={!podeSalvar} onClick={salvar}
                className="h-12 rounded-full text-[14px] font-black text-white disabled:opacity-40" style={{ background: `linear-gradient(135deg, ${LARANJA}, #dc2626)` }}>
                {salvando ? 'Salvando…' : 'Salvar dados da loja'}
            </button>
        </div>
    )
}
