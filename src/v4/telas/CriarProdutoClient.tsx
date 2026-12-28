// Tela/peça da v4 (CriarProdutoClient). Antes morava em src/app/(main)/[ownerSlug]/criar-produto/CriarProdutoClient.tsx; o arquivo antigo agora só reexporta.
// src/app/(main)/[ownerSlug]/criar-produto/CriarProdutoClient.tsx
'use client'

import MoneyInput from '@/components/MoneyInput'
import CategorySuggestions from '@/components/StoreDashboard/CategorySuggestions'
import { useState, useRef, useEffect } from 'react'
import DigitalKindPicker from '@/components/digital/DigitalKindPicker'
import type { DigitalProductKind } from '@/modules/digital'
import { useRouter, useParams, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import { ArrowLeft, Save, ImageIcon, Trash2 } from 'lucide-react'
import AnimatedBackgroundiUser from '@/components/AnimatedBackground'
import Header from '@/components/Header'
import { Spinner } from '@/components/Spinner'
import { generateUniqueGlobalSlug } from '@/lib/slugUtils'
import { useActivePlans } from '@/hooks/useActivePlans'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

export function CriarProdutoClient({ v4 = false }: { v4?: boolean } = {}) {
    const router = useRouter()
    const params = useParams()
    const searchParams = useSearchParams()
    const ownerSlug = (Array.isArray(params.ownerSlug) ? params.ownerSlug[0] : params.ownerSlug) ?? ''
    const { colors } = useTheme()
    // v4: só o desenho muda (laranja sólido no lugar do degradê; cartões no cinza v4)
    const claro4 = useTheme((s) => s.current) === 'claro-v4'
    const surf = v4 ? (claro4 ? '#f4f5f7' : '#161a20') : colors.surface
    const grad = v4 ? '#f97316' : GRADIENT
    const { userId, avatarUrl, bgMode, customBgUrl, profileSlug, loading: profileLoading } = useProfile()
    const { hasStore } = useActivePlans(userId)

    // ===== RESOLVE A LOJA E CONFERE SE QUEM ESTÁ LOGADO É O DONO =====
    const [checkingStore, setCheckingStore] = useState(true)
    const [storeId, setStoreId] = useState<string | null>(null)
    const [authorized, setAuthorized] = useState(false)

    useEffect(() => {
        if (profileLoading || !ownerSlug) return
        let isMounted = true

        supabase
            .from('stores')
            .select('id, owner_id')
            .eq('storeSlug', ownerSlug)
            .maybeSingle()
            .then(({ data: store }) => {
                if (!isMounted) return
                if (store) {
                    setStoreId(store.id)
                    setAuthorized(!!userId && userId === store.owner_id)
                }
                setCheckingStore(false)
            })

        return () => { isMounted = false }
    }, [ownerSlug, userId, profileLoading])

    const fileInputRef = useRef<HTMLInputElement>(null)
    const [saving, setSaving] = useState(false)
    const [imageFile, setImageFile] = useState<File | null>(null)
    const [imagePreview, setImagePreview] = useState<string | null>(null)

    const [name, setName] = useState('')
    const [description, setDescription] = useState('')
    const [price, setPrice] = useState('')
    const [deliveryUnits, setDeliveryUnits] = useState('1')
    const [priceType, setPriceType] = useState('fixed')
    // produto precisa de valor, ou ser gratuito; sem nada, a pessoa é avisada antes de criar
    const [gratuito, setGratuito] = useState(false)
    // aparece no Flash (ações que disparam no feed): a pessoa escolhe ao publicar; padrão ligado
    const [mostrarNoFlash, setMostrarNoFlash] = useState(true)
    const [pulsaPreco, setPulsaPreco] = useState(false)
    const [perguntaSemValor, setPerguntaSemValor] = useState(false)
    const [category, setCategory] = useState('')
    // Desapego: item USADO que a loja vende (continua 'sale', marcado is_used); vem de ?desapego=1 no diálogo de vender
    const desapego = searchParams.get('desapego') === '1'
    const [productType, setProductType] = useState(searchParams.get('type') === 'service' ? 'service' : searchParams.get('type') === 'digital' ? 'digital' : 'physical')
    const [digitalKind, setDigitalKind] = useState<DigitalProductKind | null>(null)   // o tipo de conteúdo digital que o lojista escolhe
    const [hasAddons, setHasAddons] = useState(false)

    useEffect(() => {
        if (!imageFile) return
        const url = URL.createObjectURL(imageFile)
        setImagePreview(url)
        return () => URL.revokeObjectURL(url)
    }, [imageFile])

    const precoNumero = price ? parseFloat(price.replace(',', '.')) : 0
    // produto (não serviço) sem valor e não gratuito: não se compra; a loja só recebe contato
    const semValor = productType !== 'service' && !gratuito && !(precoNumero > 0)

    const irParaPreco = () => {
        setPulsaPreco(true)
        document.getElementById('campo-preco')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        setTimeout(() => setPulsaPreco(false), 2500)
    }

    const handleSave = async (semValorConfirmado = false) => {
        if (!name.trim()) {
            toast.error('Nome do produto é obrigatório')
            return
        }
        if (!storeId) return
        if (semValor && !semValorConfirmado) {
            irParaPreco()
            setPerguntaSemValor(true)
            return
        }
        setPerguntaSemValor(false)
        if (!hasStore) {
            toast.error('Assine o plano Loja pra poder vender.')
            router.push('/planos?plan=loja')
            return
        }

        setSaving(true)
        try {
            let imagePath: string | null = null
            if (imageFile) {
                const fileExt = imageFile.name.split('.').pop()
                const fileName = `${Date.now()}.${fileExt}`
                const { data: uploadData, error: uploadError } = await supabase.storage
                    .from('product-images')
                    .upload(fileName, imageFile)
                if (uploadError) throw uploadError
                imagePath = uploadData?.path ?? null
            }

            if (productType === 'digital' && !digitalKind) { toast.error('Escolha que tipo de conteúdo digital é (curso, música, audiolivro, filme...).'); setSaving(false); return }

            const slug = await generateUniqueGlobalSlug(name)

            const { data: inserted, error: insertError } = await supabase
                .from('products')
                .insert({
                    name: name.trim(),
                    slug,
                    description: description.trim() || null,
                    price: gratuito ? 0 : (precoNumero > 0 ? precoNumero : 0),
                    price_unset: semValor,
                    is_free: gratuito,
                    category: category.trim() || null,
                    type: productType,
                    price_type: priceType,
                    listing_type: 'sale',
                    is_used: desapego,
                    image_url: imagePath,
                    store_id: storeId,
                    has_addons: hasAddons,
                    delivery_units: parseFloat(deliveryUnits) || 1,
                    digital_kind: productType === 'digital' ? digitalKind : null,
                    flash_visible: mostrarNoFlash,
                })
                .select('slug')
                .single()

            if (insertError) throw insertError

            toast.success('Produto criado com sucesso!')

            if (hasAddons) {
                toast.info('Agora você pode cadastrar os adicionais e seus preços na tela de edição.')
                router.push(`/${ownerSlug}/${inserted.slug}/editar`)
            } else {
                router.push(`/${ownerSlug}/${inserted.slug}`)
            }
        } catch (err: any) {
            console.error('Erro ao criar produto:', err)
            toast.error('Erro ao criar: ' + (err.message || 'Tente novamente'))
        } finally {
            setSaving(false)
        }
    }

    if (profileLoading || checkingStore) {
        return (
            <div className="min-h-dvh flex items-center justify-center" style={{ background: colors.background }}>
                <Spinner size={32} color={colors.accent} />
            </div>
        )
    }

    if (!authorized) {
        return (
            <div className="min-h-dvh flex items-center justify-center px-4" style={{ background: colors.background }}>
                <div className="text-center">
                    <h1 className="text-xl font-black" style={{ color: '#ef4444' }}>Loja não encontrada ou não autorizado</h1>
                    <p className="text-sm mt-2" style={{ color: colors.textSecondary }}>
                        Você não tem permissão para criar produtos nessa loja.
                    </p>
                </div>
            </div>
        )
    }

    return (
        <div className="relative min-h-dvh" style={{ background: colors.background }}>
            <div className="fixed inset-0 z-0">
                <AnimatedBackgroundiUser bgMode={bgMode} customBgUrl={customBgUrl} />
            </div>

            <main className="relative z-10 min-h-dvh pb-28">
                <Header
                    title={desapego ? 'Desapegar um item' : productType === 'service' ? 'Criar Serviço' : productType === 'digital' ? 'Criar produto digital' : 'Criar Produto'}
                    showBack={true}
                    onBack={() => router.back()}
                />

                <div className="w-full px-4 md:px-6 py-6">
                    <div className="rounded-2xl p-6" style={{
                        background: `rgba(255, 255, 255, 0.05)`,
                        backdropFilter: 'blur(12px)',
                        border: `1px solid ${colors.border}`
                    }}>
                        <div className="flex items-center justify-between mb-6">
                            <div>
                                <h1 className="text-2xl font-black" style={{ color: colors.textPrimary }}>
                                    {desapego ? 'Desapegar um item' : productType === 'service' ? 'Criar Serviço' : productType === 'digital' ? 'Criar produto digital' : 'Criar Produto'}
                                </h1>
                                {productType === 'service' && (
                                    <p className="text-[13px] mt-1" style={{ color: colors.textSecondary }}>Descreva o que você faz. Quem precisar pode conversar com você ou marcar um horário.</p>
                                )}
                                {productType === 'digital' && (
                                    <p className="text-[13px] mt-1" style={{ color: colors.textSecondary }}>Curso, música, audiolivro, e-book ou programa. Você sobe o conteúdo depois; o acesso abre quando o pagamento é confirmado (ou logo, se for grátis).</p>
                                )}
                            </div>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => router.back()}
                                    className="px-4 py-2 rounded-xl font-bold text-sm flex items-center gap-2 transition-all hover:scale-105"
                                    style={{
                                        background: 'rgba(255,255,255,0.1)',
                                        color: colors.textSecondary,
                                        border: `1px solid ${colors.border}`
                                    }}
                                >
                                    <ArrowLeft size={16} />
                                    Cancelar
                                </button>
                                <button
                                    onClick={() => handleSave()}
                                    disabled={saving}
                                    className="px-6 py-2 rounded-xl font-bold text-sm flex items-center gap-2 transition-all hover:scale-105 disabled:opacity-50"
                                    style={{
                                        background: grad,
                                        color: '#ffffff',
                                        boxShadow: `0 4px 14px #f9731660`
                                    }}
                                >
                                    {saving ? (
                                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    ) : (
                                        <Save size={16} />
                                    )}
                                    Criar
                                </button>
                            </div>
                        </div>

                        <div className="space-y-6">
                            {/* Imagem */}
                            <div className="space-y-2">
                                <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                    {productType === 'service' ? 'Foto do serviço (opcional)' : productType === 'digital' ? 'Capa (opcional)' : 'Imagem'}
                                </label>
                                <div className="flex items-center gap-4">
                                    <div
                                        onClick={() => fileInputRef.current?.click()}
                                        className="w-32 h-32 rounded-xl overflow-hidden cursor-pointer border-2 border-dashed flex items-center justify-center transition-all hover:border-orange-400"
                                        style={{ borderColor: colors.border, background: surf }}
                                    >
                                        {imagePreview ? (
                                            <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="text-center">
                                                <ImageIcon size={32} style={{ color: colors.textSecondary }} />
                                                <p className="text-xs mt-1" style={{ color: colors.textSecondary }}>Adicionar</p>
                                            </div>
                                        )}
                                    </div>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0]
                                            if (file) setImageFile(file)
                                        }}
                                    />
                                    {imagePreview && (
                                        <button
                                            onClick={() => {
                                                setImageFile(null)
                                                setImagePreview(null)
                                                if (fileInputRef.current) fileInputRef.current.value = ''
                                            }}
                                            className="p-2 rounded-lg hover:bg-red-50 transition-colors"
                                            style={{ color: '#ef4444' }}
                                        >
                                            <Trash2 size={20} />
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Nome */}
                            <div className="space-y-2">
                                <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                    {productType === 'service' ? 'Nome do serviço *' : productType === 'digital' ? 'Nome do produto digital *' : 'Nome *'}
                                </label>
                                <input
                                    type="text"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder={productType === 'service' ? 'Ex.: Corte de cabelo, instalação de ar-condicionado' : productType === 'digital' ? 'Ex.: Curso de fotografia, álbum de estreia, e-book de receitas' : 'Digite o nome do produto'}
                                    className="w-full px-4 py-3 rounded-xl border focus:outline-none focus:ring-2 transition-all"
                                    style={{
                                        background: surf,
                                        borderColor: colors.border,
                                        color: colors.textPrimary,
                                        '--tw-ring-color': '#f97316',
                                    } as React.CSSProperties}
                                />
                            </div>

                            {/* Descrição */}
                            <div className="space-y-2">
                                <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                    {productType === 'service' ? 'O que está incluso' : productType === 'digital' ? 'Sobre o conteúdo' : 'Descrição'}
                                </label>
                                <textarea
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder={productType === 'service' ? 'Ex.: o que é feito, o que está incluso, quanto tempo leva, onde atende...' : productType === 'digital' ? 'Ex.: quantas aulas ou faixas, formato, o que a pessoa vai receber...' : 'Descreva seu produto...'}
                                    rows={4}
                                    className="w-full px-4 py-3 rounded-xl border focus:outline-none focus:ring-2 transition-all resize-none"
                                    style={{
                                        background: surf,
                                        borderColor: colors.border,
                                        color: colors.textPrimary,
                                        '--tw-ring-color': '#f97316',
                                    } as React.CSSProperties}
                                />
                            </div>

                            {/* Preço */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                        {productType === 'service' ? 'Valor (R$) — opcional, vazio = a combinar' : <>Preço (R$) <span style={{ color: '#dc2626' }}>*</span></>}
                                    </label>
                                    <div id="campo-preco" className={`rounded-xl ${pulsaPreco ? 'animate-pulse ring-2 ring-red-500' : ''} ${gratuito ? 'opacity-50 pointer-events-none' : ''}`}>
                                        <MoneyInput
                                            value={price}
                                            onChange={setPrice}
                                            className="w-full px-4 py-3 rounded-xl border focus:outline-none focus:ring-2 transition-all"
                                            style={{
                                                background: surf,
                                                borderColor: pulsaPreco ? '#dc2626' : colors.border,
                                                color: colors.textPrimary,
                                                '--tw-ring-color': '#f97316',
                                            } as React.CSSProperties}
                                        />
                                    </div>
                                    {productType !== 'service' && (
                                        <label className="flex items-center gap-2 text-sm font-semibold pt-1" style={{ color: colors.textPrimary }}>
                                            <input type="checkbox" checked={gratuito} onChange={(e) => { setGratuito(e.target.checked); if (e.target.checked) setPrice('') }} />
                                            Gratuito (sem cobrança)
                                        </label>
                                    )}
                                    <label className="flex items-start gap-2 text-sm font-semibold pt-1" style={{ color: colors.textPrimary }}>
                                        <input type="checkbox" className="mt-1" checked={mostrarNoFlash} onChange={(e) => setMostrarNoFlash(e.target.checked)} />
                                        <span>Mostrar no Flash<span className="block text-xs font-medium opacity-70">Pode aparecer para as pessoas no feed do Flash. Desmarque para ficar fora.</span></span>
                                    </label>
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                        Tipo de Preço
                                    </label>
                                    <select
                                        value={priceType}
                                        onChange={(e) => setPriceType(e.target.value)}
                                        className="w-full px-4 py-3 rounded-xl border focus:outline-none focus:ring-2 transition-all"
                                        style={{
                                            background: surf,
                                            borderColor: colors.border,
                                            color: colors.textPrimary,
                                            '--tw-ring-color': '#f97316',
                                        } as React.CSSProperties}
                                    >
                                        <option value="fixed">Fixo</option>
                                        <option value="hourly">Por Hora</option>
                                    </select>
                                </div>
                            </div>

                            {/* Volume na entrega: quanto UMA unidade ocupa na mochila do motorista (a loja define; o motorista vê o total do pedido e só aceita o que cabe) */}
                            {productType === 'physical' && (
                                <div className="space-y-2">
                                    <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                        Volume na entrega
                                    </label>
                                    <select
                                        value={deliveryUnits}
                                        onChange={(e) => setDeliveryUnits(e.target.value)}
                                        className="w-full px-4 py-3 rounded-xl border focus:outline-none focus:ring-2 transition-all"
                                        style={{
                                            background: surf,
                                            borderColor: colors.border,
                                            color: colors.textPrimary,
                                            '--tw-ring-color': '#f97316',
                                        } as React.CSSProperties}
                                    >
                                        <option value="0.25">Pequeno — lata, bebida, doce (¼)</option>
                                        <option value="0.5">Médio — porção, sobremesa (½)</option>
                                        <option value="1">Grande — pizza, prato, marmita (1)</option>
                                        <option value="2">Extra grande — combo, bolo (2)</option>
                                    </select>
                                    <p className="text-xs" style={{ color: colors.textSecondary }}>Serve para o motorista saber quanto cabe na mochila dele.</p>
                                </div>
                            )}

                            {/* Categoria e Tipo */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                        Categoria
                                    </label>
                                    <input
                                        type="text"
                                        value={category}
                                        onChange={(e) => setCategory(e.target.value)}
                                        placeholder={productType === 'service' ? 'Ex: Beleza, reparos, consultoria' : productType === 'digital' ? 'Ex: Música, cursos, programas' : 'Ex: Lanches'}
                                        className="w-full px-4 py-3 rounded-xl border focus:outline-none focus:ring-2 transition-all"
                                        style={{
                                            background: surf,
                                            borderColor: colors.border,
                                            color: colors.textPrimary,
                                            '--tw-ring-color': '#f97316',
                                        } as React.CSSProperties}
                                    />
                                    <CategorySuggestions storeId={storeId} value={category} onPick={setCategory} colors={colors} />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>
                                        Tipo
                                    </label>
                                    <select
                                        value={productType}
                                        onChange={(e) => setProductType(e.target.value)}
                                        className="w-full px-4 py-3 rounded-xl border focus:outline-none focus:ring-2 transition-all"
                                        style={{
                                            background: surf,
                                            borderColor: colors.border,
                                            color: colors.textPrimary,
                                            '--tw-ring-color': '#f97316',
                                        } as React.CSSProperties}
                                    >
                                        <option value="physical">Produto</option>
                                        <option value="service">Serviço</option>
                                        <option value="digital">Digital</option>
                                    </select>
                                </div>
                            </div>

                            {productType === 'digital' && (
                                <div className="space-y-2">
                                    <label className="text-sm font-bold" style={{ color: colors.textPrimary }}>Que tipo de conteúdo é?</label>
                                    <DigitalKindPicker value={digitalKind} onChange={setDigitalKind} />
                                </div>
                            )}

                            {/* Adicionais */}
                            <div className="flex items-center gap-3 pt-2 border-t" style={{ borderColor: colors.border }}>
                                <label className="relative inline-flex items-center cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={hasAddons}
                                        onChange={(e) => setHasAddons(e.target.checked)}
                                        className="sr-only peer"
                                    />
                                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                                </label>
                                <div>
                                    <span className="text-sm font-bold block" style={{ color: colors.textPrimary }}>
                                        Oferecer adicional para os produtos?
                                    </span>
                                    <span className="text-xs" style={{ color: colors.textSecondary }}>
                                        Ofereça mais itens para adicionar, com o preço que você quiser. Você cadastra cada um logo depois de criar, e eles ficam salvos na loja para oferecer em outros produtos.
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </main>

            {perguntaSemValor && (
                <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setPerguntaSemValor(false)}>
                    <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl p-5 space-y-3" style={{ background: colors.surface ?? '#fff', color: colors.textPrimary }}>
                        <p className="text-lg font-black">Você não definiu valor</p>
                        <p className="text-sm" style={{ color: colors.textSecondary }}>
                            Sem valor, este produto não pode ser comprado: quem ver vai ter só o botão <strong>Entrar em contato</strong>. Para vender, defina o preço ou marque <strong>Gratuito</strong>.
                        </p>
                        <div className="flex gap-2 pt-1">
                            <button type="button" onClick={() => setPerguntaSemValor(false)} className="flex-1 h-11 rounded-xl font-bold border" style={{ borderColor: colors.border, color: colors.textPrimary }}>Definir valor</button>
                            <button type="button" onClick={() => handleSave(true)} className="flex-1 h-11 rounded-xl font-bold text-white" style={{ background: '#f97316' }}>Criar sem valor</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
