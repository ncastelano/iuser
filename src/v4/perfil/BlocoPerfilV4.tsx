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
    const { colors } = useCoresV4()
    if (!ctrl) return null
    const ligado = !ctrl.oculto
    return (
        <button type="button" role="switch" aria-checked={ligado} onClick={ctrl.alternar}
            className="inline-flex items-center gap-2 text-[11.5px] font-bold active:scale-[0.97] transition"
            style={{ color: ligado ? colors.textSecondary : '#dc2626' }}>
            <span>{ligado ? 'Visível para visitantes' : 'Oculto para visitantes'}</span>
            <span className="relative inline-block w-9 h-5 rounded-full transition-colors" style={{ background: ligado ? VERDE : colors.border }}>
                <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all" style={{ left: ligado ? 18 : 2 }} />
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
            <div className="flex flex-col items-center text-center gap-1 px-1">
                <div className="min-w-0">
                    <div className="flex items-center justify-center gap-2">
                        <span className="text-[15px] font-black" style={{ color: colors.textPrimary }}>{titulo}</span>
                        {dono && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ color: ativo ? VERDE : colors.textSecondary, background: colors.surface }}>
                                {ativo ? '· No ar' : '· Sem cadastro'}
                            </span>
                        )}
                    </div>
                    {sub && <div className="text-[12px] leading-snug mt-0.5" style={{ color: colors.textSecondary }}>{sub}</div>}
                    {dono && <div className="mt-1.5 flex justify-center"><ChaveMostrar /></div>}
                </div>
                {acaoTitulo && temConteudo && (
                    <button onClick={() => (acaoTitulo.onClick ? acaoTitulo.onClick() : acaoTitulo.href && router.push(acaoTitulo.href))} className="text-[12px] font-black flex-shrink-0" style={{ color: LARANJA }}>
                        {acaoTitulo.label}
                    </button>
                )}
            </div>

            {temConteudo && children}
            {vazioDoDono && (
                <div className="flex justify-center">
                    {convite && <ConviteV4 texto={convite} acao={acao || { label: 'Ativar' }} />}
                </div>
            )}
        </section>
    )
}
