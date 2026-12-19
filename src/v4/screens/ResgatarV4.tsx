'use client'
// Cartão iUser na v4 (/homepage/resgatar?codigo=...): confere o código do cartão impresso (check_iuser_credit, não gasta nada), mostra
// quanto vale e guarda o código neste aparelho (CREDIT_CODE_KEY); no carrinho o código já aparece escrito e o desconto entra no pedido.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Check, Gift, LogIn, ShoppingBag, Store } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import { CREDIT_CODE_KEY } from '@/lib/campaignRedemption'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
type Resultado = { ok: true; value: number; minOrder: number; endsAt: string | null } | { ok: false; message: string }

export default function ResgatarV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()
    const [codigo, setCodigo] = useState('')
    const [ocupado, setOcupado] = useState(false)
    const [res, setRes] = useState<Resultado | null>(null)

    const conferir = async (bruto: string) => {
        const c = bruto.trim().toUpperCase()
        if (c.length < 4) return
        setOcupado(true); setRes(null)
        const { data, error } = await supabase.rpc('check_iuser_credit', { p_code: c, p_store: null })
        setOcupado(false)
        const d = data as any
        if (error || !d) { setRes({ ok: false, message: 'Não deu para conferir agora. Tente de novo.' }); return }
        if (!d.found) { setRes({ ok: false, message: 'Este código não é de um cartão do iUser. Confira as letras.' }); return }
        if (!d.ok) { setRes({ ok: false, message: d.error || 'Este cartão não vale mais.' }); return }
        try { localStorage.setItem(CREDIT_CODE_KEY, c) } catch { /* sem armazenamento: a pessoa digita no carrinho */ }
        setRes({ ok: true, value: Number(d.value) || 0, minOrder: Number(d.min_order) || 0, endsAt: d.ends_at || null })
    }

    // o QR do cartão traz ?codigo=
    useEffect(() => {
        const c = new URLSearchParams(window.location.search).get('codigo') || ''
        if (c) setCodigo(c.toUpperCase().slice(0, 20))
    }, [])
    useEffect(() => { if (!loading && userId && codigo && !res && !ocupado) void conferir(codigo) }, [loading, userId]) // eslint-disable-line react-hooks/exhaustive-deps

    const loginPath = `/login?redirect=${encodeURIComponent(`/resgatar${codigo ? `?codigo=${encodeURIComponent(codigo)}` : ''}`)}`
    const cartao = { background: cor.cinza }

    return (
        <FrameV4>
            {/* destaque do cartão */}
            <section className="mt-2 rounded-3xl p-5 text-white" style={{ background: `linear-gradient(140deg, ${LARANJA}, #dc2626)` }}>
                <span className="w-11 h-11 rounded-2xl flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.2)' }}><Gift size={22} /></span>
                <h1 className="text-[20px] font-black mt-3 leading-tight">Você ganhou um desconto no iUser</h1>
                <p className="text-[13px] mt-1" style={{ opacity: 0.92 }}>Vale em qualquer loja do iUser, em um pedido feito pelo app. O desconto sai do iUser: a loja recebe o valor inteiro.</p>
            </section>

            <div className="rounded-3xl p-4 mt-3" style={cartao}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Código do cartão</p>
                <div className="mt-2 flex gap-2">
                    <input value={codigo}
                        onChange={(e) => { setCodigo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)); setRes(null) }}
                        placeholder="IU..." autoCapitalize="characters"
                        className="flex-1 min-w-0 h-12 px-4 rounded-full text-[16px] font-black tracking-[0.15em] outline-none"
                        style={{ background: cor.borda, color: cor.texto }} />
                    {userId && (
                        <button type="button" onClick={() => conferir(codigo)} disabled={ocupado || codigo.length < 4}
                            className="h-12 px-5 rounded-full text-[14px] font-black text-white disabled:opacity-50" style={{ background: GRADIENT }}>
                            {ocupado ? '…' : 'Conferir'}
                        </button>
                    )}
                </div>

                {!loading && !userId && (
                    <button type="button" onClick={() => router.push(loginPath)} className="mt-4 w-full h-12 rounded-full text-[14px] font-black text-white flex items-center justify-center gap-2" style={{ background: GRADIENT }}>
                        <LogIn size={17} /> Entrar para usar o cartão
                    </button>
                )}

                {res && !res.ok && <p className="mt-3 text-[13.5px] font-bold" style={{ color: '#ef4444' }}>{res.message}</p>}

                {res && res.ok && (
                    <div className="mt-4">
                        <p className="text-[15px] font-black flex items-center gap-2" style={{ color: '#16a34a' }}><Check size={18} /> {brl(res.value)} de desconto guardados para você</p>
                        <ul className="mt-2 text-[13px] flex flex-col gap-1" style={{ color: cor.sub }}>
                            {res.minOrder > 0 && <li>• Em pedidos a partir de {brl(res.minOrder)} (sem contar a entrega).</li>}
                            {res.endsAt && <li>• Vale até {new Date(res.endsAt).toLocaleDateString('pt-BR')}.</li>}
                            <li>• No carrinho, o código já vai estar escrito: é só tocar em <b>Aplicar</b>.</li>
                            <li>• Uma vez por pessoa. Não vale na sua própria loja.</li>
                        </ul>
                        <div className="mt-4 grid grid-cols-2 gap-2">
                            <button type="button" onClick={() => router.push('/homepage/comprar')} className="h-11 rounded-full text-[13.5px] font-black text-white flex items-center justify-center gap-1.5" style={{ background: GRADIENT }}>
                                <Store size={15} /> Ver lojas
                            </button>
                            <button type="button" onClick={() => router.push('/homepage/itens?aba=carrinho')} className="h-11 rounded-full text-[13.5px] font-black flex items-center justify-center gap-1.5" style={{ background: cor.borda, color: cor.texto }}>
                                <ShoppingBag size={15} /> Carrinho
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </FrameV4>
    )
}
