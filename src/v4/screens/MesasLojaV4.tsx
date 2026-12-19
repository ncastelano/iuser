'use client'
// QR na mesa na v4 (/homepage/painel-loja/<slug>/mesas): só a dona. Gera o PDF dos cartões (logo + QR para o cardápio) e mostra as
// leituras do QR (hoje, 7 e 30 dias e as mesas que mais leem). A regra é a mesma da v3 (get_store_qr_stats, lib/printCards).
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import QRCode from 'qrcode'
import { ChevronLeft, Minus, Plus, Printer, QrCode } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '@/v4/Esqueleto'
import { toast } from '@/lib/toast'
import { proxyImageUrl } from '@/lib/imageProxy'
import { tableCardsPdf } from '@/lib/printCards'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
type Estatisticas = { today: number; week: number; month: number; tables: { table_no: number; scans: number }[] }

export default function MesasLojaV4() {
    const router = useRouter()
    const params = useParams()
    const slug = (Array.isArray(params.storeSlug) ? params.storeSlug[0] : params.storeSlug) || ''
    const { userId, loading: perfilCarregando } = useProfile()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }

    const [loja, setLoja] = useState<{ id: string; name: string; logo: string | null } | null | undefined>(undefined)
    const [mesas, setMesas] = useState(10)
    const [balcao, setBalcao] = useState(true)
    const [preview, setPreview] = useState<string | null>(null)
    const [stats, setStats] = useState<Estatisticas | null>(null)
    const [gerando, setGerando] = useState(false)

    useEffect(() => {
        if (perfilCarregando) return
        if (!userId) { setLoja(null); return }
        let vivo = true
        Promise.resolve(supabase.from('my_stores').select('id, name, logo_url, storeSlug').eq('storeSlug', slug).eq('owner_id', userId).maybeSingle())
            .then(({ data }) => {
                if (!vivo) return
                const d = data as { id: string; name: string; logo_url: string | null } | null
                if (!d) { setLoja(null); return }
                const logo = d.logo_url ? (d.logo_url.startsWith('http') ? proxyImageUrl(d.logo_url) : proxyImageUrl(supabase.storage.from('store-logos').getPublicUrl(d.logo_url).data.publicUrl)) : null
                setLoja({ id: d.id, name: d.name, logo })
            })
            .catch(() => { if (vivo) setLoja(null) })
        return () => { vivo = false }
    }, [slug, userId, perfilCarregando])

    useEffect(() => {
        if (!loja) return
        supabase.rpc('get_store_qr_stats', { p_store: loja.id }).then(({ data }) => { if (data) setStats(data as Estatisticas) })
        QRCode.toDataURL(linkMesa(1), { margin: 0, width: 220 }).then(setPreview).catch(() => {})
    }, [loja]) // eslint-disable-line react-hooks/exhaustive-deps

    const linkMesa = (n: number) => `${window.location.origin}/${encodeURIComponent(slug)}/catalogo?mesa=${n}`

    const imprimir = async () => {
        if (!loja) return
        const lista: { label: string; url: string }[] = []
        if (balcao) lista.push({ label: 'Balcão', url: linkMesa(0) })
        for (let i = 1; i <= mesas; i++) lista.push({ label: `Mesa ${i}`, url: linkMesa(i) })
        if (!lista.length) { toast.info('Escolha ao menos uma mesa ou o balcão.'); return }
        setGerando(true)
        try { await tableCardsPdf({ storeName: loja.name, logoUrl: loja.logo, items: lista }); toast.success('PDF baixado: é só imprimir') }
        catch { toast.error('Não deu para gerar o PDF. Tente de novo.') }
        finally { setGerando(false) }
    }

    const cartao = { background: cor.cinza }

    if (loja === undefined) {
        return (
            <FrameV4>
                <div className="flex flex-col gap-3 mt-4">
                    <Esqueleto className="h-[120px] w-full rounded-3xl" />
                    <Esqueleto className="h-[180px] w-full rounded-3xl" />
                </div>
            </FrameV4>
        )
    }
    if (!loja) {
        return (
            <FrameV4>
                <div className="mt-6 rounded-3xl p-6 text-center" style={cartao}>
                    <p className="text-sm font-bold">Esta loja não é sua</p>
                    <p className="text-xs mt-1" style={{ color: cor.sub }}>Só a dona da loja imprime o QR da mesa.</p>
                </div>
            </FrameV4>
        )
    }

    return (
        <FrameV4>
            <div className="flex items-center gap-3 mb-3">
                <button type="button" onClick={() => router.push(`/homepage/painel-loja/${encodeURIComponent(slug)}`)} aria-label="Voltar para o painel"
                    className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}>
                    <ChevronLeft size={20} />
                </button>
                <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-black leading-tight truncate">QR na mesa</p>
                    <p className="text-[12px] font-semibold truncate" style={{ color: cor.sub }}>{loja.name}</p>
                </div>
            </div>

            {/* o cardápio com QR: explica e mostra o código */}
            <div className="rounded-3xl p-4 flex gap-4 items-center" style={cartao}>
                {preview && <img src={preview} alt="QR do cardápio" className="w-24 h-24 rounded-2xl p-1.5 bg-white flex-shrink-0" />}
                <div className="min-w-0">
                    <p className="text-[15px] font-black flex items-center gap-1.5"><QrCode size={17} style={{ color: LARANJA }} /> Cardápio com QR, com a sua logo</p>
                    <p className="text-[12px] mt-1 leading-snug" style={{ color: cor.sub }}>
                        O cliente aponta a câmera, vê o cardápio da {loja.name} e pede pelo celular, sem baixar nada. Cada cartão tem o número da mesa e as leituras aparecem aqui.
                    </p>
                </div>
            </div>

            {/* quantas mesas e a impressão */}
            <div className="rounded-3xl p-4 mt-3" style={cartao}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Quantas mesas?</p>
                <div className="mt-3 flex items-center gap-3">
                    <button type="button" onClick={() => setMesas((n) => Math.max(0, n - 1))} aria-label="Menos mesas" className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: cor.borda, color: cor.texto }}><Minus size={18} /></button>
                    <span className="text-[24px] font-black w-14 text-center">{mesas}</span>
                    <button type="button" onClick={() => setMesas((n) => Math.min(60, n + 1))} aria-label="Mais mesas" className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: cor.borda, color: cor.texto }}><Plus size={18} /></button>
                </div>
                <label className="mt-3 flex items-center gap-2 text-[13px] font-semibold">
                    <input type="checkbox" checked={balcao} onChange={(e) => setBalcao(e.target.checked)} className="w-4 h-4 accent-orange-500" /> Também um cartão para o balcão / vitrine
                </label>
                <button type="button" onClick={imprimir} disabled={gerando} className="disabled:opacity-60 mt-4 w-full h-12 rounded-full text-[14px] font-black text-white flex items-center justify-center gap-2" style={{ background: GRADIENT }}>
                    <Printer size={17} /> {gerando ? 'Gerando o PDF…' : `Baixar ${mesas + (balcao ? 1 : 0)} cartões em PDF`}
                </button>
                <p className="text-[11px] mt-2" style={{ color: cor.sub }}>Dica: imprima em papel mais grosso e dobre ao meio, ou use um display de acrílico.</p>
            </div>

            {/* leituras do QR */}
            {stats && (
                <div className="rounded-3xl p-4 mt-3" style={cartao}>
                    <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Leituras do QR</p>
                    <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                        {([['Hoje', stats.today], ['7 dias', stats.week], ['30 dias', stats.month]] as const).map(([l, v]) => (
                            <div key={l} className="rounded-2xl p-2.5" style={{ background: cor.borda }}>
                                <p className="text-[20px] font-black">{v}</p>
                                <p className="text-[11px] font-semibold" style={{ color: cor.sub }}>{l}</p>
                            </div>
                        ))}
                    </div>
                    {stats.tables.length > 0 && (
                        <p className="text-[12px] mt-3 font-semibold" style={{ color: cor.sub }}>
                            Mais lidas: {stats.tables.slice(0, 5).map((t) => `${t.table_no === 0 ? 'balcão' : `mesa ${t.table_no}`} (${t.scans})`).join(' · ')}
                        </p>
                    )}
                </div>
            )}
        </FrameV4>
    )
}
