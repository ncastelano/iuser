// Tela/peça da v4 (CatalogBag). Antes morava em src/app/(main)/[ownerSlug]/catalogo/CatalogBag.tsx; o arquivo antigo agora só reexporta.
// src/app/(main)/[ownerSlug]/catalogo/CatalogBag.tsx
'use client'

import { ReactNode } from 'react'
import { ShoppingCart, Minus, Plus, Trash2, MessageCircle, ChevronDown, ArrowRight } from 'lucide-react'
import { toast } from '@/lib/toast'
import { cartItemUnitPrice, cartItemLineTotal, type CartAddon } from '@/store/useCartStore'
import FallbackImage from '@/components/FallbackImage'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

export interface CartItemWithComment {
    product: any
    quantity: number
    comment?: string
    addons?: CartAddon[]
}

interface CatalogBagProps {
    bagItems: CartItemWithComment[]
    isExpanded: boolean
    onToggleExpanded: () => void
    onIncrease: (product: any, comment?: string, addons?: CartAddon[]) => void
    onDecrease: (productId: string, comment?: string, addons?: CartAddon[]) => void
    onRemove: (productId: string, comment?: string, addons?: CartAddon[]) => void
    onCheckout: () => void
    colors: any
    isStoreOpen?: boolean
    /** Quando presente, substitui a lista de itens pelo passo de finalização (recebimento/pagamento) embutido no carrinho. */
    checkoutContent?: ReactNode | null
    /** Foto da loja: usada como imagem de fallback dos produtos sem foto própria. */
    storeImageUrl?: string | null
    /** Quando true, o ícone dos círculos (fechado/expandido) mostra a foto da loja em vez do carrinho - usado quando cada CatalogBag já representa uma loja específica (ex.: página /carrinho com várias lojas). */
    useStoreIconInBadge?: boolean
    /** Quando true, remove o cartão/borda/sombra próprios - para quando o CatalogBag é embutido dentro de outro cartão que já tem esse estilo. */
    bare?: boolean
    /** Quando true, ocupa 100% da largura do container em vez do tamanho fixo do widget flutuante. */
    fullWidth?: boolean
    /** Quando true, esconde o botão "Finalizar" (e o aviso de loja fechada) da barra de baixo - para quando a finalização já tem seu próprio botão fora do CatalogBag. */
    hideFooterAction?: boolean
    /** Nome da loja - usado pra mostrar a inicial dela quando não há foto do produto nem logo da loja. */
    storeName?: string
    /** Quando true, esconde os controles de recolher (seta acima da lista e clique no ícone de baixo) - para quando os produtos devem ficar sempre visíveis, sem opção de recolher. */
    hideCollapseControls?: boolean
    /** 3.0: sólida, da cor do fundo das páginas, ocupando a largura (no desenho da ilha e da barra) */
    v3?: boolean
    /** Barra fixa embaixo da página (catálogo): sempre mostra itens, total e o botão Finalizar; a lista abre ACIMA da barra e o Finalizar não some. O quadro (fundo, borda) é do container de fora. */
    dock?: boolean
}

// ===== Carrinho flutuante do catálogo: mostra os produtos adicionados =====
// O frete não aparece aqui de propósito - só é decidido (e mostrado) na
// Etapa 1 do checkout, quando a pessoa escolhe retirar ou receber em casa.
// Antes disso, o valor do carrinho é só a soma dos itens.
export default function CatalogBag({
    bagItems,
    isExpanded,
    onToggleExpanded,
    onIncrease,
    onDecrease,
    onRemove,
    onCheckout,
    colors,
    isStoreOpen = true,
    checkoutContent = null,
    storeImageUrl = null,
    useStoreIconInBadge = false,
    bare = false,
    fullWidth = false,
    hideFooterAction = false,
    storeName = '',
    hideCollapseControls = false,
    v3 = false,
    dock = false,
}: CatalogBagProps) {
    const totalItems = bagItems.reduce((sum, item) => sum + item.quantity, 0)
    const totalValue = bagItems.reduce((sum, item) => sum + cartItemLineTotal(item), 0)

    const badgeIcon = useStoreIconInBadge ? (
        <FallbackImage
            srcs={[storeImageUrl]}
            alt=""
            name={storeName}
            className="w-full h-full object-cover rounded-full"
            initialClassName="text-sm"
        />
    ) : (
        <ShoppingCart size={18} />
    )

    // Foto do item: a do produto em si, senão a da loja, senão a inicial da
    // loja em um círculo - nunca um ícone genérico, sempre algo identificável.
    // Se a URL guardada estiver quebrada (ex.: carrinho antigo com caminho de
    // storage não resolvido), o FallbackImage detecta o erro de carregamento
    // e passa pra próxima opção sozinho.
    const itemThumb = (item: CartItemWithComment) => (
        <FallbackImage
            srcs={[item.product.image_url, storeImageUrl]}
            alt={item.product.name}
            name={storeName}
            className="w-full h-full object-cover"
        />
    )

    const textColor = colors.textPrimary
    const cardBackground = colors.surface

    const formatPrice = (price: number) => {
        return new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        }).format(price)
    }

    const handleCheckout = () => {
        if (totalItems === 0) {
            toast.info('Seu carrinho está vazio')
            return
        }
        onCheckout()
    }

    // ===== BARRA FIXA (catálogo): [ sacola · itens · total ]  [ Finalizar ], com a lista abrindo acima =====
    if (dock) {
        const sheetOpen = isExpanded || !!checkoutContent
        const lineKey = (item: CartItemWithComment) => `${item.product.id}::${item.comment || ''}::${(item.addons || []).map(a => a.id).sort().join(',')}`
        return (
            <div className="w-full">
                {sheetOpen && (
                    checkoutContent ? (
                        <div className="p-3 max-h-[62vh] overflow-y-auto" style={{ borderBottom: `1px solid ${colors.border}` }}>
                            {checkoutContent}
                        </div>
                    ) : (
                        <div style={{ borderBottom: `1px solid ${colors.border}` }}>
                            <div className="flex items-center justify-between px-4 pt-3 pb-1">
                                <div>
                                    <p className="text-[15px] font-black leading-tight" style={{ color: textColor }}>Sua sacola</p>
                                    {storeName && <p className="text-[11px]" style={{ color: colors.textSecondary }}>{storeName}</p>}
                                </div>
                                <button
                                    onClick={onToggleExpanded}
                                    aria-label="Recolher sacola"
                                    className="w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90"
                                    style={{ background: `${colors.border}40`, color: colors.textSecondary }}
                                >
                                    <ChevronDown size={18} />
                                </button>
                            </div>
                            <div className="px-4 pb-1 max-h-[42vh] overflow-y-auto">
                                {bagItems.map((item, i) => (
                                    <div
                                        key={lineKey(item)}
                                        className="flex items-center gap-3 py-2.5"
                                        style={{ borderTop: i === 0 ? 'none' : `1px solid ${colors.border}55` }}
                                    >
                                        <div className="w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 bg-gray-100">{itemThumb(item)}</div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-[13px] font-bold leading-tight truncate" style={{ color: textColor }}>{item.product.name}</p>
                                            {item.addons && item.addons.length > 0 && (
                                                <p className="text-[10px] truncate" style={{ color: colors.textSecondary }}>+ {item.addons.map(a => a.name).join(', ')}</p>
                                            )}
                                            {item.comment && (
                                                <p className="flex items-center gap-1 text-[10px] italic truncate" style={{ color: colors.textSecondary }}>
                                                    <MessageCircle size={10} className="flex-shrink-0" />{item.comment}
                                                </p>
                                            )}
                                            <p className="text-xs font-black mt-0.5" style={{ color: '#f97316' }}>{formatPrice(cartItemLineTotal(item))}</p>
                                        </div>
                                        <div className="flex items-center gap-0.5 rounded-full p-0.5 flex-shrink-0" style={{ background: `${colors.border}30`, border: `1px solid ${colors.border}` }}>
                                            <button
                                                onClick={() => (item.quantity <= 1 ? onRemove(item.product.id, item.comment, item.addons) : onDecrease(item.product.id, item.comment, item.addons))}
                                                aria-label={item.quantity <= 1 ? 'Tirar da sacola' : 'Diminuir quantidade'}
                                                className="w-7 h-7 rounded-full flex items-center justify-center transition active:scale-90"
                                                style={item.quantity <= 1 ? { background: '#ef444418', color: '#ef4444' } : { background: colors.surface, color: textColor, border: `1px solid ${colors.border}` }}
                                            >
                                                {item.quantity <= 1 ? <Trash2 size={13} /> : <Minus size={14} />}
                                            </button>
                                            <span className="min-w-[24px] text-center text-[13px] font-black" style={{ color: textColor }}>{item.quantity}</span>
                                            <button
                                                onClick={() => onIncrease(item.product, item.comment, item.addons)}
                                                aria-label="Aumentar quantidade"
                                                className="w-7 h-7 rounded-full flex items-center justify-center transition active:scale-90"
                                                style={{ background: GRADIENT, color: '#ffffff' }}
                                            >
                                                <Plus size={14} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )
                )}

                {/* A barra: sempre visível, com o Finalizar à mão (a lista abre acima dela) */}
                <div className="flex items-center gap-3 px-3 py-2.5">
                    <button
                        onClick={onToggleExpanded}
                        aria-expanded={sheetOpen}
                        aria-label={sheetOpen ? 'Recolher sacola' : 'Ver itens da sacola'}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left transition active:opacity-70"
                    >
                        <span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 relative" style={{ background: GRADIENT, color: '#fff' }}>
                            <ShoppingCart size={20} />
                            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full text-[11px] font-black flex items-center justify-center" style={{ background: colors.background, color: '#f97316', boxShadow: `0 0 0 1.5px #f97316` }}>{totalItems}</span>
                        </span>
                        <span className="min-w-0">
                            <span className="block text-[11px] leading-tight" style={{ color: colors.textSecondary }}>
                                {totalItems === 1 ? '1 item na sacola' : `${totalItems} itens na sacola`}
                            </span>
                            <span className="flex items-center gap-1.5">
                                <span className="text-base font-black leading-tight" style={{ color: textColor }}>{formatPrice(totalValue)}</span>
                                <ChevronDown size={15} className="transition-transform duration-300 flex-shrink-0" style={{ color: colors.textSecondary, transform: sheetOpen ? 'none' : 'rotate(180deg)' }} />
                            </span>
                        </span>
                    </button>
                    {checkoutContent || hideFooterAction ? null : !isStoreOpen ? (
                        <span className="px-4 h-11 rounded-full text-xs font-bold flex items-center flex-shrink-0" style={{ background: '#ef444422', color: '#ef4444' }}>
                            Loja fechada
                        </span>
                    ) : (
                        <button
                            onClick={handleCheckout}
                            className="h-11 pl-5 pr-4 rounded-full text-sm font-black flex items-center gap-1.5 flex-shrink-0 transition active:scale-95"
                            style={{ background: GRADIENT, color: '#ffffff', boxShadow: '0 6px 16px #f9731655' }}
                        >
                            Finalizar
                            <ArrowRight size={16} />
                        </button>
                    )}
                </div>
            </div>
        )
    }

    return (
        <div className="relative" style={fullWidth ? { width: '100%' } : undefined}>
            <div
                className={`transition-all duration-300 overflow-hidden ${bare ? '' : v3 ? 'rounded-3xl cursor-pointer' : 'rounded-2xl shadow-2xl cursor-pointer'}`}
                style={v3 && bare ? { background: 'transparent', border: 'none', boxShadow: 'none', width: '100%' } : v3 ? {
                    background: colors.background,
                    border: `1px solid ${totalItems > 0 ? '#f97316' : colors.border}`,
                    boxShadow: '0 10px 28px rgba(0,0,0,0.16)',
                    width: '100%',
                } : {
                    background: bare ? 'transparent' : cardBackground,
                    border: bare ? 'none' : `2px solid ${totalItems > 0 ? colors.accent : colors.border}`,
                    boxShadow: bare ? 'none' : (totalItems > 0 ? `0 8px 32px rgba(0,0,0,0.15)` : `0 4px 16px rgba(0,0,0,0.08)`),
                    minWidth: fullWidth ? undefined : (isExpanded ? 280 : 'auto'),
                    maxWidth: fullWidth ? undefined : (isExpanded ? (checkoutContent ? 380 : 360) : 'auto'),
                    width: fullWidth ? '100%' : undefined,
                }}
            >
                {/* A barra de cima (ícone + total + seta) só aparece fechada ou durante
                    o checkout - quando a lista de itens está expandida, ela vira redundante
                    com a barra de baixo (ícone + total + Finalizar), então some daqui. */}
                {!(isExpanded && !checkoutContent) && (
                    <div
                        className={`flex items-center gap-2 ${v3 ? 'px-3 h-11' : 'p-2'}`}
                        style={v3 ? { background: 'linear-gradient(90deg, rgba(249,115,22,0.16), rgba(220,38,38,0.16))' } : undefined}
                        onClick={onToggleExpanded}
                    >
                        <div
                            className={`${v3 ? 'w-8 h-8' : 'w-10 h-10'} rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden`}
                            style={{ background: totalItems > 0 ? GRADIENT : `${colors.border}50`, color: totalItems > 0 ? '#ffffff' : colors.textSecondary }}
                        >
                            {badgeIcon}
                        </div>

                        <div className="flex flex-col items-start min-w-0">
                            {useStoreIconInBadge && storeName && (
                                <span className="text-xs font-black truncate max-w-[140px]" style={{ color: textColor }}>
                                    {storeName}
                                </span>
                            )}
                            <div className="flex items-center gap-2">
                                {totalItems > 0 ? (
                                    <>
                                        <span className="font-bold text-sm" style={{ color: textColor }}>
                                            {totalItems}
                                        </span>
                                        <span className="text-xs font-medium" style={{ color: colors.textSecondary }}>
                                            {totalItems === 1 ? 'item' : 'itens'}
                                        </span>
                                        <span className="text-xs font-bold ml-1" style={{ color: '#f97316' }}>
                                            {formatPrice(totalValue)}
                                        </span>
                                    </>
                                ) : (
                                    <span className="text-xs font-medium" style={{ color: colors.textSecondary }}>
                                        Vazio
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="ml-auto flex items-center">
                            <svg
                                className={`w-4 h-4 transition-transform duration-300 ${isExpanded ? '' : 'rotate-180'}`}
                                style={{ color: colors.textSecondary }}
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                            >
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                        </div>
                    </div>
                )}

                {isExpanded && checkoutContent && (
                    <div className="border-t p-3 max-h-[75vh] overflow-y-auto" style={{ borderColor: colors.border }}>
                        {checkoutContent}
                    </div>
                )}

                {isExpanded && !checkoutContent && (
                    <div className="border-t px-2 py-2 max-h-64 overflow-y-auto" style={{ borderColor: colors.border }}>
                        {bagItems.length === 0 ? (
                            <p className="text-xs text-center py-4" style={{ color: colors.textSecondary }}>
                                Nenhum item no carrinho
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {!hideCollapseControls && (
                                    <button
                                        onClick={onToggleExpanded}
                                        className="w-full flex items-center justify-center py-1 rounded-lg hover:opacity-70 transition-opacity"
                                        aria-label="Recolher carrinho"
                                    >
                                        <ChevronDown size={16} style={{ color: colors.textSecondary }} />
                                    </button>
                                )}
                                {bagItems.map((item) => (
                                    <div
                                        key={`${item.product.id}::${item.comment || ''}::${(item.addons || []).map(a => a.id).sort().join(',')}`}
                                        className="flex items-center gap-2 p-1.5 rounded-lg"
                                        style={{ background: `${colors.surface}66` }}
                                    >
                                        <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-gray-100">
                                            {itemThumb(item)}
                                        </div>

                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-medium truncate" style={{ color: textColor }}>
                                                {item.product.name}
                                            </p>
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-bold" style={{ color: '#f97316' }}>
                                                    {formatPrice(cartItemUnitPrice(item))}
                                                </span>
                                                <span className="text-[10px]" style={{ color: colors.textSecondary }}>
                                                    x{item.quantity}
                                                </span>
                                            </div>
                                            {item.addons && item.addons.length > 0 && (
                                                <p className="text-[9px] truncate" style={{ color: colors.textSecondary, opacity: 0.85 }}>
                                                    + {item.addons.map(a => a.name).join(', ')}
                                                </p>
                                            )}
                                            {item.comment && (
                                                <div className="flex items-center gap-1 mt-0.5">
                                                    <MessageCircle size={10} style={{ color: colors.textSecondary }} />
                                                    <span className="text-[9px] italic truncate" style={{ color: colors.textSecondary }}>
                                                        {item.comment}
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-1 flex-shrink-0">
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    if (item.quantity <= 1) {
                                                        onRemove(item.product.id, item.comment, item.addons)
                                                    } else {
                                                        onDecrease(item.product.id, item.comment, item.addons)
                                                    }
                                                }}
                                                className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold hover:scale-110 transition-transform"
                                                style={{ background: GRADIENT, color: '#ffffff' }}
                                            >
                                                <Minus size={10} />
                                            </button>
                                            <span className="text-xs font-bold min-w-[16px] text-center" style={{ color: '#f97316' }}>
                                                {item.quantity}
                                            </span>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    onIncrease(item.product, item.comment, item.addons)
                                                }}
                                                className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold hover:scale-110 transition-transform"
                                                style={{ background: GRADIENT, color: '#ffffff' }}
                                            >
                                                <Plus size={10} />
                                            </button>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    onRemove(item.product.id, item.comment, item.addons)
                                                }}
                                                className="w-6 h-6 rounded-full flex items-center justify-center hover:scale-110 transition-transform"
                                                style={{ background: '#ef4444', color: '#ffffff' }}
                                            >
                                                <Trash2 size={10} />
                                            </button>
                                        </div>
                                    </div>
                                ))}

                                <div className="pt-2 border-t" style={{ borderColor: colors.border }}>
                                    <div className="flex items-center justify-between">
                                        <div
                                            className={`flex items-center gap-2 ${hideCollapseControls ? '' : 'cursor-pointer'}`}
                                            onClick={hideCollapseControls ? undefined : onToggleExpanded}
                                        >
                                            <div
                                                className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden"
                                                style={{ background: GRADIENT, color: '#ffffff' }}
                                            >
                                                {badgeIcon}
                                            </div>
                                            <div className="flex flex-col items-start min-w-0">
                                                {useStoreIconInBadge && storeName && (
                                                    <span className="text-xs font-black truncate max-w-[140px]" style={{ color: textColor }}>
                                                        {storeName}
                                                    </span>
                                                )}
                                                <div className="flex items-center gap-1.5">
                                                    <span className="font-bold text-sm" style={{ color: textColor }}>
                                                        {totalItems}
                                                    </span>
                                                    <span className="text-xs font-medium" style={{ color: colors.textSecondary }}>
                                                        {totalItems === 1 ? 'item' : 'itens'}
                                                    </span>
                                                    <span className="text-xs font-bold" style={{ color: '#f97316' }}>
                                                        {formatPrice(totalValue)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        {hideFooterAction ? null : !isStoreOpen ? (
                                            <span
                                                className="px-4 py-1.5 rounded-full text-xs font-bold"
                                                style={{ background: '#ef444422', color: '#ef4444' }}
                                            >
                                                Loja fechada
                                            </span>
                                        ) : (
                                            <button
                                                onClick={handleCheckout}
                                                className="px-4 py-1.5 rounded-full text-xs font-bold transition hover:scale-105 active:scale-95"
                                                style={{ background: GRADIENT, color: '#ffffff' }}
                                            >
                                                Finalizar
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}
