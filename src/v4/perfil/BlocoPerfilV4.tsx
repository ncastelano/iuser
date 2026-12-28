'use client'
// Moldura de UM bloco do perfil, no padrão da home v4: título pequeno, divisor fino e o conteúdo logo abaixo.
// Nada de cartão: as listas são sempre fileiras horizontais (TrilhoV4), com os itens em TileV4.
// Dono: vê a situação ("No ar" / "Sem cadastro") e, quando está vazio, a ação para ativar o bloco.
// Visitante: bloco sem conteúdo some.
import { createContext, useContext, type ReactNode } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { useCoresV4 } from '@/v4/paletaV4'

export const LARANJA = '#f97316'
export const VERDE = '#16a34a'

/**
 * Controle "mostrar para visitantes" de UM bloco. O dono liga e desliga pelo interruptor do cabeçalho do bloco;
 * a escolha fica em profile_blocks (a mesma guardada pela v3): chave = false quer dizer oculto.
 * Oculto: o visitante não vê o bloco; o dono continua vendo, marcado como oculto, para poder ligar de novo.
 */
export interface ControleBloco { chave: string; oculto: boolean; alternar: () => void }
const ControleBlocoCtx = createContext<ControleBloco | null>(null)

/** Envolve um bloco com o seu controle. Para o visitante, um bloco oculto não existe na página. */
export function ControleBlocoProvider({ value, dono, children }: { value: ControleBloco | null; dono: boolean; children: ReactNode }) {
    if (value && !dono && value.oculto) return null
    return <ControleBlocoCtx.Provider value={value}>{children}</ControleBlocoCtx.Provider>
}

/** O interruptor do dono: "Visível para visitantes" / "Oculto para visitantes". Sem controle no contexto, não aparece. */
export function ChaveMostrar() {
    const ctrl = useContext(ControleBlocoCtx)
    if (!ctrl) return null
    const ligado = !ctrl.oculto
    return (
        <button type="button" role="switch" aria-checked={ligado} onClick={ctrl.alternar}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-full text-[12px] font-black text-white whitespace-nowrap active:scale-[0.98] transition"
            style={{ background: ligado ? VERDE : '#9ca3af' }}>
            <span>{ligado ? 'Visível para visitantes' : 'Oculto para visitantes'}</span>
            <span className="relative inline-block w-8 h-[18px] rounded-full" style={{ background: 'rgba(255,255,255,0.35)' }}>
                <span className="absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-all" style={{ left: ligado ? 16 : 2 }} />
            </span>
        </button>
    )
}

export const precoPerfil = (v: number | null) => (v == null ? 'A combinar' : `R$ ${Number(v).toFixed(2).replace('.', ',')}`)

export interface AcaoBloco { label: string; href?: string; onClick?: () => void }

/** Fileira horizontal que sangra até a borda (padrão da home v4). */
export function TrilhoV4({ children }: { children: ReactNode }) {
    // centralizada quando cabe; quando não cabe, rola para o lado sem cortar o começo ("safe")
    return <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto snap-x pb-2 v4-rail" style={{ justifyContent: 'safe center' }}>{children}</div>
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
        <div className="snap-start flex-shrink-0 flex flex-col justify-between items-center text-center rounded-3xl p-5" style={{ width: 260, minHeight: 170, background: colors.surface, boxShadow: `0 1px 2px ${colors.border}, 0 8px 24px -12px ${colors.border}` }}>
            <p className="text-[14px] font-semibold leading-snug text-center" style={{ color: colors.textPrimary }}>{texto}</p>
            <button
                onClick={() => (acao.onClick ? acao.onClick() : acao.href && router.push(acao.href))}
                className="mt-4 h-10 px-6 rounded-full text-[13px] font-black text-white active:scale-[0.98] transition"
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
    /** sem o interruptor do bloco (o bloco cuida da visibilidade de cada item, como as lojas) */
    semChave?: boolean
    /** ação que aparece no título (ex.: "Ver todos") */
    acaoTitulo?: AcaoBloco
    children?: ReactNode
    /** convite do dono quando o bloco está vazio */
    convite?: string
    acao?: AcaoBloco
}

export function BlocoPerfilV4({ titulo, sub, ativo, temConteudo, dono, semChave, acaoTitulo, children, convite, acao }: Props) {
    const router = useRouter()
    const { colors } = useCoresV4()
    if (!dono && !temConteudo) return null
    const vazioDoDono = dono && !temConteudo

    // título no padrão da home v4 (esquerda, 16px, sub embaixo); o interruptor de visibilidade fica na MESMA linha, à direita
    return (
        // cada bloco é um painel próprio: a superfície e a borda separam o título e os cards dos outros blocos
        <section className="mt-5 rounded-3xl p-4 pb-3" style={{ background: colors.surface, border: `1px solid ${colors.border}`, boxShadow: '0 1px 2px rgba(0,0,0,0.04), 0 10px 28px -18px rgba(0,0,0,0.25)' }}>
            <div className="px-1 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[16px] font-bold leading-tight truncate" style={{ color: colors.textPrimary }}>{titulo}</span>
                    {dono && ativo && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full flex-shrink-0" style={{ color: VERDE, background: colors.surface }}>
                            No ar
                        </span>
                    )}
                </div>
                {sub && <div className="text-[12px] leading-snug mt-0.5" style={{ color: colors.textSecondary }}>{sub}</div>}
                {((acaoTitulo && temConteudo) || (dono && temConteudo && !semChave)) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {acaoTitulo && temConteudo && (
                            <button onClick={() => (acaoTitulo.onClick ? acaoTitulo.onClick() : acaoTitulo.href && router.push(acaoTitulo.href))} className="h-9 px-4 rounded-full text-[12px] font-black text-white inline-flex items-center transition active:scale-[0.98]" style={{ background: LARANJA }}>
                                {acaoTitulo.label}
                            </button>
                        )}
                        {dono && temConteudo && !semChave && <ChaveMostrar />}
                    </div>
                )}
            </div>

            {temConteudo && children}
            {vazioDoDono && <LinhaVaziaDono texto={convite} acao={acao || { label: 'Ativar' }} />}
        </section>
    )
}

/** Quando o bloco está vazio, o dono vê uma linha simples (sem cartão flutuante): o texto e o botão de ativar. */
function LinhaVaziaDono({ texto, acao }: { texto?: string; acao: AcaoBloco }) {
    const router = useRouter()
    const { colors } = useCoresV4()
    if (!texto) return null
    return (
        <div className="px-1 mt-2 flex items-center justify-between gap-3">
            <p className="text-[13px] leading-snug" style={{ color: colors.textSecondary }}>{texto}</p>
            <button
                onClick={() => (acao.onClick ? acao.onClick() : acao.href && router.push(acao.href))}
                className="h-9 px-4 rounded-full text-[12px] font-black text-white flex-shrink-0 active:scale-[0.98] transition"
                style={{ background: LARANJA }}
            >
                {acao.label}
            </button>
        </div>
    )
}
