'use client'
// "Quem visitou" do PAINEL (v4): visitas às lojas, perfis, produtos e flash, por ONDE chegaram (flash, catálogo,
// link direto, busca...) e quem colocou o produto na sacola. Lê o mapa de visitas do dono (migração 20261230000207):
//   · com storeId: a loja (suas visitas, produtos e flash) — usado no painel da loja;
//   · sem storeId: tudo que é do dono logado — usado no painel do perfil (semPerfil = só produtos, flash e sacola).
import { useEffect, useState, type CSSProperties } from 'react'
import { supabase } from '@/lib/supabase/client'
import { ORIGEM_LABEL, type VisitSource } from '@/lib/itemVisit'
import { avatarPublico } from '@/lib/avatarPublico'

type Visita = {
    id: number; created_at: string; target_type: 'store' | 'profile' | 'product' | 'flash'; target_id: string
    target_name: string | null; source: VisitSource; action: 'view' | 'cart_add'
    viewer_id: string | null; viewer_name: string | null; viewer_slug: string | null; viewer_avatar: string | null; anonymous: boolean
}
type Resumo = { product_id: string; product_name: string | null; views: number; flash: number; catalogo: number; link: number; busca: number; radar: number; social: number; outro: number; cart_adds: number }

const ALVO: Record<Visita['target_type'], string> = { store: 'a loja', profile: 'o perfil', product: 'o produto', flash: 'o flash' }
const ORIGENS: VisitSource[] = ['flash', 'catalogo', 'link', 'busca', 'radar', 'social', 'outro']

function quando(iso: string) {
    const d = new Date(iso)
    const min = Math.round((Date.now() - d.getTime()) / 60000)
    if (min < 1) return 'agora'
    if (min < 60) return `há ${min} min`
    const hoje = new Date().toDateString() === d.toDateString()
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    const dia = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    return hoje ? `hoje, ${hora}` : `${dia}, ${hora}`
}

export default function QuemVisitouV4({ storeId, semPerfil, texto, sub, cartao }: { storeId?: string; semPerfil?: boolean; texto: string; sub: string; cartao: CSSProperties }) {
    const [visitas, setVisitas] = useState<Visita[] | null>(null)
    const [resumo, setResumo] = useState<Resumo[]>([])
    const [erro, setErro] = useState(false)

    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data, error } = await supabase.rpc('my_item_visits', { p_store: storeId ?? null, p_limit: 80 })
            if (!vivo) return
            if (error) { setErro(true); setVisitas([]); return }
            setVisitas((data || []) as Visita[])
            if (storeId) {
                const { data: r } = await supabase.rpc('my_product_visit_summary', { p_store: storeId })
                if (vivo) setResumo((r || []) as Resumo[])
            }
        })()
        return () => { vivo = false }
    }, [storeId])

    if (visitas === null) return <div className="rounded-3xl p-4 h-[96px] animate-pulse" style={cartao} />

    const lista = semPerfil ? visitas.filter((v) => v.target_type !== 'profile') : visitas
    const vistas = lista.filter((v) => v.action === 'view')
    const sacola = lista.filter((v) => v.action === 'cart_add').length
    const porOrigem = ORIGENS.map((o) => ({ o, n: vistas.filter((v) => v.source === o).length })).filter((x) => x.n > 0)

    if (erro) return <div className="rounded-3xl p-4 text-[13px]" style={cartao}><span style={{ color: sub }}>Não foi possível carregar as visitas agora.</span></div>

    if (lista.length === 0) {
        return (
            <div className="rounded-3xl p-5 text-center" style={cartao}>
                <p className="text-[14px] font-black" style={{ color: texto }}>Ainda ninguém passou por aqui</p>
                <p className="text-[12px] mt-1" style={{ color: sub }}>Quando alguém abrir um produto, um flash ou sacolar um item, aparece aqui e de onde veio.</p>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-3">
            {/* totais e de onde vieram */}
            <div className="rounded-3xl p-4" style={cartao}>
                <div className="flex items-baseline gap-2">
                    <span className="text-[26px] font-black leading-none" style={{ color: texto }}>{vistas.length}</span>
                    <span className="text-[12.5px] font-semibold" style={{ color: sub }}>{vistas.length === 1 ? 'visita' : 'visitas'}</span>
                    <span className="ml-auto text-[12.5px] font-black" style={{ color: '#f97316' }}>{sacola} na sacola</span>
                </div>
                {porOrigem.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                        {porOrigem.map(({ o, n }) => (
                            <span key={o} className="h-7 px-2.5 rounded-full text-[11.5px] font-black flex items-center" style={{ background: 'rgba(249,115,22,0.14)', color: '#f97316' }}>
                                {ORIGEM_LABEL[o]} · {n}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {/* por produto (só na loja) */}
            {storeId && resumo.length > 0 && (
                <div className="rounded-3xl p-4 flex flex-col gap-2.5" style={cartao}>
                    <p className="text-[12px] font-black uppercase tracking-wider" style={{ color: sub }}>Produtos</p>
                    {resumo.map((r) => (
                        <div key={r.product_id} className="flex flex-col gap-1">
                            <div className="flex items-baseline gap-2">
                                <span className="text-[13.5px] font-black truncate flex-1" style={{ color: texto }}>{r.product_name || 'Produto'}</span>
                                <span className="text-[12px] font-black flex-shrink-0" style={{ color: texto }}>{r.views} {r.views === 1 ? 'visita' : 'visitas'}</span>
                                {r.cart_adds > 0 && <span className="text-[11.5px] font-black flex-shrink-0" style={{ color: '#f97316' }}>{r.cart_adds} na sacola</span>}
                            </div>
                            <span className="text-[11.5px] font-semibold" style={{ color: sub }}>
                                {ORIGENS.filter((o) => Number((r as any)[o]) > 0).map((o) => `${ORIGEM_LABEL[o]} ${(r as any)[o]}`).join(' · ') || 'sem visitas ainda'}
                            </span>
                        </div>
                    ))}
                </div>
            )}

            {/* últimas visitas e sacola, quem e de onde */}
            <div className="rounded-3xl p-4 flex flex-col gap-2.5" style={cartao}>
                <p className="text-[12px] font-black uppercase tracking-wider" style={{ color: sub }}>Últimas</p>
                {lista.slice(0, 25).map((v) => {
                    const foto = avatarPublico(v.viewer_avatar)
                    const nome = v.anonymous ? 'Visitante sem conta' : (v.viewer_name || (v.viewer_slug ? `@${v.viewer_slug}` : 'Pessoa'))
                    return (
                    <div key={v.id} className="flex items-center gap-2.5">
                        <span className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-[13px] font-black" style={{ background: foto ? 'transparent' : cor(v.action), color: '#ffffff' }}>
                            {foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : nome.charAt(0).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[13px] leading-snug" style={{ color: texto }}>
                                <b className="font-black">{v.anonymous ? 'Visitante sem conta' : (v.viewer_name || (v.viewer_slug ? `@${v.viewer_slug}` : 'Pessoa'))}</b>
                                {v.action === 'cart_add' ? ' colocou na sacola ' : ' viu '}
                                <span>{v.target_name || ALVO[v.target_type]}</span>
                            </span>
                            <span className="block text-[11.5px] font-semibold" style={{ color: sub }}>
                                {v.action === 'view' ? `${ORIGEM_LABEL[v.source]} · ` : ''}{ALVO[v.target_type]} · {quando(v.created_at)}
                            </span>
                        </span>
                    </div>
                    )
                })}
            </div>
        </div>
    )
}

const cor = (acao: 'view' | 'cart_add') => (acao === 'cart_add' ? 'linear-gradient(135deg,#f97316,#dc2626)' : '#9ca3af')
