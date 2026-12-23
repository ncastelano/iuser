'use client'
// Padrão visual dos blocos da home v4: cada tipo de coisa tem UMA cor e UM ícone, usados no título do bloco
// e no rótulo do outdoor. O outdoor é sempre o mesmo: uma etiqueta "OUTDOOR · TIPO" na cor do tipo e a fileira.
import { Briefcase, Car, ChevronRight, Gift, Package, Grid3x3, Radar, Home as HomeIcon, BookOpen, MessageCircle, Newspaper, ShoppingBag, Store, Tag, Users, Wrench, Zap, type LucideIcon } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import Outdoor from '@/components/outdoor/Outdoor'
import { OUTDOOR_INFO, type OutdoorKind } from '@/modules/outdoor'

export type TipoBloco = 'mapa' | 'loja' | 'produto' | 'publicacao' | 'servico' | 'imovel' | 'motorista' | 'pessoa' | 'social' | 'flash' | 'comunidade' | 'digital' | 'pedido' | 'promo' | 'categoria' | 'ganhar' | 'desapego'

// Mesmas cores dos outdoors (OUTDOOR_INFO) para o que já tem outdoor; o resto tem a sua cor fixa.
export const TIPOS: Record<TipoBloco, { cor: string; Icon: LucideIcon }> = {
    loja: { cor: OUTDOOR_INFO.lojas.color, Icon: Store },
    produto: { cor: OUTDOOR_INFO.produtos.color, Icon: ShoppingBag },
    servico: { cor: OUTDOOR_INFO.servicos.color, Icon: Wrench },
    imovel: { cor: OUTDOOR_INFO.imoveis.color, Icon: HomeIcon },
    motorista: { cor: OUTDOOR_INFO.motoristas.color, Icon: Car },
    pessoa: { cor: OUTDOOR_INFO.pessoas.color, Icon: Users },
    digital: { cor: OUTDOOR_INFO.digitais.color, Icon: BookOpen },
    publicacao: { cor: '#ec4899', Icon: Newspaper },
    social: { cor: '#ec4899', Icon: Users },
    flash: { cor: '#eab308', Icon: Zap },
    comunidade: { cor: '#0d9488', Icon: MessageCircle },
    pedido: { cor: '#ea580c', Icon: Briefcase },
    promo: { cor: '#dc2626', Icon: Tag },
    categoria: { cor: '#64748b', Icon: Grid3x3 },
    mapa: { cor: '#0891b2', Icon: Radar },
    ganhar: { cor: '#16a34a', Icon: Gift },
    desapego: { cor: '#16a34a', Icon: Package },
}

/** Cabeçalho de bloco da home v4 (o padrão do "Ver ao redor"): ícone do tipo, título, subtítulo e uma ação à direita. */
export function TituloV4({ tipo, children, sub, acao }: { tipo?: TipoBloco; children: React.ReactNode; sub?: string; acao?: { label: string; onClick: () => void } }) {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const t = tipo ? TIPOS[tipo] : null
    return (
        <div className="px-1 mb-2 flex items-center gap-3 min-w-0 select-none">
            {t && (
                <span className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: t.cor }}>
                    <t.Icon size={16} color="#ffffff" />
                </span>
            )}
            <div className="min-w-0 flex-1">
                <div className="text-[16px] font-bold leading-tight" style={{ color: claro ? '#0b0d10' : '#f4f6f0' }}>{children}</div>
                {sub && <div className="text-[12px] leading-snug" style={{ color: claro ? '#71717a' : '#9ca3af' }}>{sub}</div>}
            </div>
            {acao && (
                <button onClick={acao.onClick} className="flex items-center gap-0.5 text-[12px] font-black flex-shrink-0 transition active:opacity-70" style={{ color: t?.cor ?? '#f97316' }}>
                    {acao.label} <ChevronRight size={14} />
                </button>
            )}
        </div>
    )
}

/** Outdoor padrão da home v4: etiqueta "OUTDOOR · TIPO" na cor do tipo e, abaixo, a fileira de itens. */
/** Fileira do outdoor na home v4: só os cartões (sem a etiqueta "OUTDOOR · ..."). */
export function OutdoorFaixaV4({ kind }: { kind: OutdoorKind }) {
    return <Outdoor kind={kind} v4 />
}
