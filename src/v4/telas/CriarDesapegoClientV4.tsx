// Tela da v4 (CriarDesapegoClientV4). Antes morava em src/app/(main)/criar-desapego/CriarDesapegoClient.tsx; o arquivo antigo agora só reexporta.
'use client'
// Desapego do perfil (v4): a pessoa vende um item USADO sem precisar de loja.
// Grava em products com listing_type 'desapego', owner_id = a própria pessoa e store_id vazio (como o serviço de perfil).
// A compra combina pela conversa; não entra no carrinho.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ImageIcon } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { generateUniqueGlobalSlug } from '@/lib/slugUtils'
import { toast } from '@/lib/toast'
import { useCoresV4 } from '@/v4/paletaV4'

export default function CriarDesapegoClient() {
    const router = useRouter()
    const { colors } = useCoresV4()
    const { userId, profileSlug, loading } = useProfile()
    const [nome, setNome] = useState('')
    const [descricao, setDescricao] = useState('')
    const [preco, setPreco] = useState('')
    const [foto, setFoto] = useState<File | null>(null)
    const [salvando, setSalvando] = useState(false)

    useEffect(() => {
        if (!loading && !userId) router.replace(`/login?redirect=${encodeURIComponent('/criar-desapego')}`)
    }, [loading, userId, router])

    const campo = { background: colors.surface, borderColor: colors.border, color: colors.textPrimary }

    const salvar = async () => {
        if (!userId || !profileSlug) return
        if (!nome.trim()) { toast.error('Diga o que você está desapegando.'); return }
        const valor = parseFloat(preco.replace(',', '.'))
        if (!Number.isFinite(valor) || valor <= 0) { toast.error('Coloque o preço do item.'); return }
        setSalvando(true)
        try {
            let imagem: string | null = null
            if (foto) {
                const ext = foto.name.split('.').pop()
                const { data, error } = await supabase.storage.from('product-images').upload(`${Date.now()}.${ext}`, foto)
                if (error) throw error
                imagem = data?.path ?? null
            }
            const slug = await generateUniqueGlobalSlug(nome)
            const { error } = await supabase.from('products').insert({
                name: nome.trim(),
                slug,
                description: descricao.trim() || null,
                price: valor,
                type: 'physical',
                price_type: 'fixed',
                listing_type: 'desapego',
                owner_id: userId,
                store_id: null,
                image_url: imagem,
            })
            if (error) throw error
            toast.success('Desapego publicado!', { description: 'Quem quiser comprar conversa com você.' })
            router.push(`/${profileSlug}/${slug}`)
        } catch (e: any) {
            toast.error('Não foi possível publicar agora', { description: e?.message })
        } finally {
            setSalvando(false)
        }
    }

    return (
        <main className="min-h-dvh px-4 pt-4 pb-28" style={{ background: colors.background, color: colors.textPrimary }}>
            <div className="mx-auto max-w-[560px] flex flex-col gap-4">
                <button onClick={() => router.back()} className="flex items-center gap-2 text-[13px] font-black self-start" style={{ color: colors.textSecondary }}>
                    <ArrowLeft size={16} /> Voltar
                </button>
                <div>
                    <h1 className="text-[22px] font-black leading-tight">Desapegar um item</h1>
                    <p className="text-[13px] mt-1" style={{ color: colors.textSecondary }}>
                        Venda algo usado do seu perfil. Quem se interessar conversa com você e combina a entrega e o pagamento.
                    </p>
                </div>

                <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-black">O que você está desapegando *</span>
                    <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder="Ex.: Bicicleta aro 29 usada"
                        className="h-11 rounded-xl px-3 text-[14px] border outline-none" style={campo} />
                </label>

                <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-black">Preço *</span>
                    <input value={preco} onChange={(e) => setPreco(e.target.value)} inputMode="decimal" placeholder="0,00"
                        className="h-11 rounded-xl px-3 text-[14px] border outline-none" style={campo} />
                </label>

                <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-black">Descrição, estado e detalhes</span>
                    <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={500} rows={4} placeholder="Estado de uso, tamanho, o que vem junto..."
                        className="rounded-xl px-3 py-2 text-[14px] border outline-none resize-none" style={campo} />
                </label>

                <label className="flex items-center gap-3 rounded-xl border p-3 cursor-pointer" style={campo}>
                    <span className="w-12 h-12 rounded-lg flex items-center justify-center" style={{ background: colors.border }}>
                        <ImageIcon size={18} />
                    </span>
                    <span className="text-[13px] font-bold">{foto ? foto.name : 'Colocar uma foto (opcional)'}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
                </label>

                <button onClick={salvar} disabled={salvando} className="h-12 rounded-full text-[15px] font-black text-white disabled:opacity-60 transition active:scale-[0.98]"
                    style={{ background: 'linear-gradient(90deg,#f97316,#dc2626)' }}>
                    {salvando ? 'Publicando...' : 'Publicar desapego'}
                </button>
            </div>
        </main>
    )
}
