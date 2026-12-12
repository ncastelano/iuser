'use client'
// Lista vertical de 3 missões que troca sozinha a cada 5 s (como a vitrine da home); cada uma leva a fazer a missão.
import { useEffect, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCartStore } from '@/store/useCartStore'
import { usePagedRotation } from '@/hooks/usePagedRotation'
import { CAMINHO } from '@/components/credit/MissoesMarcos'

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
type Missao = { code: string; label: string; amount_cents: number; done: boolean }

export // Lista vertical de 3 missões que troca sozinha a cada 5 s; cada uma leva a fazer a missão.
function ListaMissoesRotativa({ missoes, destaque = null, todas = false, extras, semFazer = [], substituicoes = {} }: { missoes: Missao[]; destaque?: string | null; todas?: boolean; extras?: Record<string, ReactNode>; semFazer?: string[]; substituicoes?: Record<string, ReactNode> }) {
    const { colors } = useTheme()
    // Sempre de 3 em 3: a última página completa com o início da lista, e cada missão aparece na sua vez
    const { page, dir, pages, goTo, handlers } = usePagedRotation(todas ? 1 : Math.ceil(missoes.length / 3), 1, 5000)
    // Missão pedida pelo link (?missao=): mostra a página dela e a faz pulsar (suave)
    useEffect(() => {
        if (!destaque) return
        const i = missoes.findIndex((m) => m.code === destaque)
        if (i >= 0) goTo(Math.floor(i / 3))
    }, [destaque, missoes, goTo])
    const visiveis = todas || missoes.length <= 3
        ? missoes
        : Array.from({ length: 3 }, (_, k) => missoes[(page * 3 + k) % missoes.length])
    return (
        <div className="flex flex-col gap-2" {...handlers}>
            <style>{`@keyframes iuserMissaoEntra { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } } @keyframes iuserPulso { 0% { box-shadow: 0 0 0 0 rgba(249,115,22,0.45); } 100% { box-shadow: 0 0 0 10px rgba(249,115,22,0); } }`}</style>
            <div key={`${page}-${dir}`} className="flex flex-col gap-2" style={{ animation: 'iuserMissaoEntra 0.4s ease both' }}>
                {visiveis.map((m) => (
                    substituicoes[m.code] ? <div key={m.code} data-missao={m.code}>{substituicoes[m.code]}</div> : <div key={m.code} data-missao={m.code} className="rounded-xl p-3 flex flex-col" style={{ background: colors.background, border: `1px solid ${colors.border}`, animation: m.code === destaque ? 'iuserPulso 1.2s ease-out 2' : undefined }}>
                    <div className="flex items-center gap-3">
                        {m.done && (
                            <span className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#16a34a' }}>
                                <Check size={15} color="#fff" strokeWidth={3} />
                            </span>
                        )}
                        <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-black leading-tight" style={{ color: m.done ? colors.textSecondary : colors.textPrimary, textDecoration: m.done ? 'line-through' : 'none' }}>{m.label}</p>
                            <p className="text-[12px] font-black" style={{ color: '#16a34a' }}>{m.done ? `Feito · ${brl(m.amount_cents)} conquistados` : `+ ${brl(m.amount_cents)}`}</p>
                        </div>
                        {!m.done && !semFazer.includes(m.code) && (
                            <FazerMissao code={m.code} />
                        )}
                    </div>
                    {extras?.[m.code] && (
                        <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${colors.border}` }}>{extras[m.code]}</div>
                    )}
                    </div>
                ))}
            </div>
            {pages > 1 && (
                <div className="flex justify-center gap-1.5">
                    {Array.from({ length: pages }, (_, i) => (
                        <button key={i} type="button" aria-label={`Página ${i + 1}`} onClick={() => goTo(i)}
                            className="h-1.5 rounded-full transition-all"
                            style={{ width: i === page ? 16 : 6, background: i === page ? '#7c3aed' : colors.border }} />
                    ))}
                </div>
            )}
        </div>
    )
}

// Botão "Fazer": leva à ação da missão. "Primeira compra": vai à página de compras, ou ao carrinho com o cartão
// da última loja pulsando se a pessoa já colocou algo na sacola.
function FazerMissao({ code }: { code: string }) {
    const router = useRouter()
    const classe = 'h-9 px-4 rounded-full flex items-center text-[12px] font-black text-white flex-shrink-0'
    if (code !== 'primeira_compra') {
        return <Link href={CAMINHO[code] ?? '/'} className={classe} style={{ background: '#f97316' }}>Fazer</Link>
    }
    return (
        <a href="/comprar" className={classe} style={{ background: '#f97316' }}
            onClick={(e) => {
                e.preventDefault()
                const c = useCartStore.getState()
                const temItens = Object.values(c.itemsByStore).some((lista) => lista.length > 0)
                router.push(temItens && c.ultimaLoja ? `/carrinho?pulso=${encodeURIComponent(c.ultimaLoja)}` : '/comprar')
            }}>
            Fazer
        </a>
    )
}

// Uma missão por vez, escolhida ao acaso e trocada a cada 5 s. Mesmo desenho do cartão da lista; tocar leva ao /saldo
// já destacando a missão (?missao=<código>). Sem missão pendente, mostra o aviso e leva ao /saldo.
export function MissaoRotativa({ missoes }: { missoes: Missao[] }) {
    const { colors } = useTheme()
    const [atual, setAtual] = useState<number>(0)
    useEffect(() => {
        if (missoes.length <= 1) return
        // Começa numa missão ao acaso (depois de montar, para não divergir do servidor) e troca a cada 5 s
        setAtual(Math.floor(Math.random() * missoes.length))
        const t = setInterval(() => {
            setAtual((a) => {
                if (missoes.length <= 1) return 0
                let n = a
                while (n === a) n = Math.floor(Math.random() * missoes.length)
                return n
            })
        }, 5000)
        return () => clearInterval(t)
    }, [missoes.length])

    if (missoes.length === 0) {
        return (
            <Link href="/saldo" className="rounded-xl p-3 flex items-center gap-3" style={{ background: colors.background, border: `1px solid ${colors.border}` }}>
                <span className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Você fez as missões pagas deste nível. Ver o saldo</span>
            </Link>
        )
    }
    const m = missoes[Math.min(atual, missoes.length - 1)]
    return (
        <Link href={`/saldo?missao=${encodeURIComponent(m.code)}`} data-missao-card={m.code} className="rounded-xl p-3 flex items-center gap-3" style={{ background: colors.background, border: `1px solid ${colors.border}` }}>
            <div className="flex-1 min-w-0">
                <p className="text-[13px] font-black leading-tight" style={{ color: colors.textPrimary }}>{m.label}</p>
                <p className="text-[12px] font-black" style={{ color: '#16a34a' }}>{`+ ${brl(m.amount_cents)}`}</p>
            </div>
            <span className="h-9 px-4 rounded-full flex items-center text-[12px] font-black text-white flex-shrink-0" style={{ background: '#f97316' }}>Fazer</span>
        </Link>
    )
}
