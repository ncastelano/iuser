'use client'
// Moldura de UM bloco do perfil, no padrão da home v4: título pequeno, divisor fino e o conteúdo logo abaixo.
// Nada de cartão: as listas são sempre fileiras horizontais (TrilhoV4), com os itens em TileV4.
// Dono: vê a situação ("No ar" / "Sem cadastro") e, quando está vazio, a ação para ativar o bloco.
// Visitante: bloco sem conteúdo some.
import type { ReactNode } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { useCoresV4 } from '@/v4/paletaV4'

export const LARANJA = '#f97316'
export const VERDE = '#16a34a'

export const precoPerfil = (v: number | null) => (v == null ? 'A combinar' : `R$ ${Number(v).toFixed(2).replace('.', ',')}`)

export interface AcaoBloco { label: string; href?: string; onClick?: () => void }

/** Fileira horizontal que sangra até a borda (padrão da home v4). */
export function TrilhoV4({ children }: { children: ReactNode }) {
    return <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto snap-x pb-2 v4-rail">{children}</div>
}

/** Item da fileira: foto em cima e texto embaixo. `circulo` para logos; `legenda` escreve o nome dentro quando não há foto. */
export function TileV4({ imagem, nome, detalhe, selo, onClick, largura = 150, circulo, fallback, legenda }: {
    imagem: string | null; nome: string; detalhe?: string; selo?: ReactNode; onClick: () => void; largura?: number; circulo?: boolean; fallback?: string; legenda?: boolean
}) {
    const { colors } = useCoresV4()
    return (
        <button onClick={onClick} className="snap-start flex-shrink-0 text-left active:scale-[0.98] transition" style={{ width: largura }}>
            <span className={`relative block overflow-hidden flex items-center justify-center text-white text-xl font-black ${circulo ? 'rounded-full mx-auto' : 'rounded-2xl'}`}
                style={{ width: circulo ? Math.min(largura, 96) : largura, height: circulo ? Math.min(largura, 96) : largura * 1.1, background: LARANJA }}>
                {imagem ? <img src={imagem} alt="" className="absolute inset-0 w-full h-full object-cover" /> : legenda ? <span className="p-3 text-[12.5px] font-black leading-tight text-center line-clamp-5">{nome}</span> : (fallback || nome.charAt(0).toUpperCase())}
                {selo && <span className="absolute top-2 left-2">{selo}</span>}
            </span>
            <span className={`block mt-2 text-[13px] font-bold leading-tight line-clamp-2 ${circulo ? 'text-center' : ''}`} style={{ color: colors.textPrimary }}>{nome}</span>
            {detalhe && <span className={`block text-[11.5px] font-semibold truncate ${circulo ? 'text-center' : ''}`} style={{ color: colors.textSecondary }}>{detalhe}</span>}
        </button>
    )
}

/** Cartão-convite na fileira: é o que o dono vê quando o bloco está vazio. */
export function ConviteV4({ texto, acao }: { texto: string; acao: AcaoBloco }) {
    const router = useRouter()
    const { colors } = useCoresV4()
    return (
        <div className="snap-start flex-shrink-0 flex flex-col justify-between rounded-2xl p-3" style={{ width: 220, minHeight: 150, border: `1px dashed ${colors.textSecondary}` }}>
            <p className="text-[13px] font-semibold leading-snug" style={{ color: colors.textSecondary }}>{texto}</p>
            <button
                onClick={() => (acao.onClick ? acao.onClick() : acao.href && router.push(acao.href))}
                className="mt-3 h-9 rounded-full text-[12.5px] font-black text-white active:scale-[0.98] transition"
                style={{ background: LARANJA }}
            >
                {acao.label}
            </button>
        </div>
    )
}

interface Props {
    titulo: string
    sub?: string
    /** dono: "No ar" (verde) ou "Sem cadastro" */
    ativo: boolean
    /** o bloco tem conteúdo (sem ele o visitante não vê o bloco) */
    temConteudo: boolean
    dono: boolean
    /** ação que aparece no título (ex.: "Ver todos") */
    acaoTitulo?: AcaoBloco
    children?: ReactNode
    /** convite do dono quando o bloco está vazio */
    convite?: string
    acao?: AcaoBloco
}

export function BlocoPerfilV4({ titulo, sub, ativo, temConteudo, dono, acaoTitulo, children, convite, acao }: Props) {
    const router = useRouter()
    const { colors } = useCoresV4()
    if (!dono && !temConteudo) return null
    const vazioDoDono = dono && !temConteudo

    return (
        <section className="mt-7">
            <div className="h-px mb-3" style={{ background: colors.border }} />
            <div className="flex items-end justify-between gap-3 px-1">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold tracking-[0.08em] uppercase" style={{ color: colors.textSecondary }}>{titulo}</span>
                        {dono && (
                            <span className="text-[10px] font-bold" style={{ color: ativo ? VERDE : colors.textSecondary }}>
                                {ativo ? '· No ar' : '· Sem cadastro'}
                            </span>
                        )}
                    </div>
                    {sub && <div className="text-[12px] leading-snug mt-0.5" style={{ color: colors.textSecondary }}>{sub}</div>}
                </div>
                {acaoTitulo && temConteudo && (
                    <button onClick={() => (acaoTitulo.onClick ? acaoTitulo.onClick() : acaoTitulo.href && router.push(acaoTitulo.href))} className="text-[12px] font-black flex-shrink-0" style={{ color: LARANJA }}>
                        {acaoTitulo.label}
                    </button>
                )}
            </div>

            {temConteudo && children}
            {vazioDoDono && (
                <TrilhoV4>
                    {convite && <ConviteV4 texto={convite} acao={acao || { label: 'Ativar' }} />}
                </TrilhoV4>
            )}
        </section>
    )
}
