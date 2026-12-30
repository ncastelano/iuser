'use client'
import { origemSeItem } from '@/lib/itemVisit'
// Campo "Buscar" da v4. Parado e vazio: escreve e apaga exemplos reais em loop.
// Ao focar, a busca ocupa a tela toda: últimas buscas, em alta e, por tipo, uma fileira horizontal com a imagem de cada coisa
// (logo da loja, foto do produto ou do serviço, foto do imóvel, avatar da pessoa).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Search, X, Store, Package, Wrench, KeyRound, Users, TrendingUp, Clock, ArrowUpRight } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { getRecent, recordSearch, loadTrends, searchEverything, forgetSearch, type SearchHit } from '@/modules/search'

const LARANJA = '#f97316'

export type Item = { nome: string; img: string | null; href: string }
export type Exemplos = { lojas: Item[]; produtos: Item[]; servicos: Item[]; imoveis: Item[]; pessoas: Item[] }
type Grupo = keyof Exemplos
const ORDEM: Grupo[] = ['lojas', 'produtos', 'servicos', 'imoveis']

// redonda = pessoas e lojas (avatar/logo); quadrada = o resto
const TIPOS: { key: Grupo; titulo: string; cor: string; Icone: typeof Store; href: string; redonda: boolean }[] = [
    { key: 'lojas', titulo: 'Lojas', cor: '#f97316', Icone: Store, href: '/lojas', redonda: true },
    { key: 'produtos', titulo: 'Produtos', cor: '#ef4444', Icone: Package, href: '/produtos', redonda: false },
    { key: 'servicos', titulo: 'Serviços', cor: '#0d9488', Icone: Wrench, href: '/servicos-disponiveis', redonda: false },
    { key: 'imoveis', titulo: 'Aluguéis', cor: '#2563eb', Icone: KeyRound, href: '/imoveis', redonda: false },
    { key: 'pessoas', titulo: 'Pessoas', cor: '#8b5cf6', Icone: Users, href: '/social', redonda: true },
]

// Escolhe um nome que ainda não apareceu. Quando o grupo acaba, recomeça (sem repetir o último mostrado).
function escolher(pool: string[], usados: Set<string>, ultimo: string): string | null {
    if (pool.length === 0) return null
    let livres = pool.filter((n) => !usados.has(n) && n !== ultimo)
    if (livres.length === 0) {
        usados.clear()
        livres = pool.filter((n) => n !== ultimo)
        if (livres.length === 0) livres = pool
    }
    const escolhido = livres[Math.floor(Math.random() * livres.length)]
    usados.add(escolhido)
    return escolhido
}

function Miniatura({ item, cor, redonda }: { item: Item; cor: string; redonda: boolean }) {
    const tamanho = redonda ? 'w-[68px] h-[68px] rounded-full' : 'w-[118px] h-[88px] rounded-2xl'
    return (
        <span className={`${tamanho} overflow-hidden flex items-center justify-center font-black text-[22px]`} style={{ background: `${cor}26`, color: cor, border: `2px solid ${cor}`, boxSizing: 'border-box' }}>
            {item.img
                ? <img src={item.img} alt="" loading="lazy" className="w-full h-full object-cover" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
                : item.nome.replace('@', '').charAt(0).toUpperCase()}
        </span>
    )
}

function Fileira({ children }: { children: React.ReactNode }) {
    return <div className="-mx-4 px-4 flex gap-3 overflow-x-auto snap-x pb-2 v4-rail">{children}</div>
}

export default function SearchV4({ value, onChange, exemplos, compacta = false }: { value: string; onChange: (v: string) => void; exemplos: Exemplos; compacta?: boolean }) {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const P = claro
        ? { fundo: '#ffffff', campo: '#f4f5f7', texto: '#0b0d10', suave: '#0b0d1014' }
        : { fundo: '#0b0d10', campo: '#161a20', texto: '#ffffff', suave: '#ffffff14' }
    const router = useRouter()
    const { userId } = useProfile()
    const [focado, setFocado] = useState(false)
    const [texto, setTexto] = useState('')
    const [recentes, setRecentes] = useState<string[]>([])
    const [emAlta, setEmAlta] = useState<string[]>([])
    const [resultados, setResultados] = useState<SearchHit[] | null>(null)
    const ativo = !value && !focado
    const exemplosRef = useRef(exemplos)
    exemplosRef.current = exemplos
    const inputRef = useRef<HTMLInputElement>(null)
    const labelRef = useRef<HTMLLabelElement>(null)
    const ultimoTopo = useRef<number | null>(null)
    const wrapRef = useRef<HTMLDivElement>(null)

    // digitação automática (só com o campo parado e vazio)
    useEffect(() => {
        if (!ativo) { setTexto(''); return }
        const usados: Record<string, Set<string>> = { lojas: new Set(), produtos: new Set(), servicos: new Set(), imoveis: new Set() }
        let passo = 0
        let ultimo = ''
        let alvo = ''
        let i = 0
        let fase: 'digitando' | 'segurando' | 'apagando' = 'digitando'
        let t: ReturnType<typeof setTimeout>
        const tick = () => {
            if (fase === 'digitando') {
                if (!alvo) {
                    const grupo = ORDEM[passo % ORDEM.length]
                    passo++
                    alvo = escolher(exemplosRef.current[grupo].map((x) => x.nome), usados[grupo] ?? new Set(), ultimo) ?? ''
                    if (!alvo) { t = setTimeout(tick, 800); return }
                    ultimo = alvo
                }
                i++
                setTexto(alvo.slice(0, i))
                if (i >= alvo.length) { fase = 'segurando'; t = setTimeout(tick, 1700) }
                else t = setTimeout(tick, 55 + Math.random() * 45)
            } else if (fase === 'segurando') {
                fase = 'apagando'
                t = setTimeout(tick, 40)
            } else {
                i--
                setTexto(alvo.slice(0, Math.max(i, 0)))
                if (i <= 0) { alvo = ''; i = 0; fase = 'digitando'; t = setTimeout(tick, 400) }
                else t = setTimeout(tick, 28)
            }
        }
        t = setTimeout(tick, 400)
        return () => clearTimeout(t)
    }, [ativo])

    // duplo toque em "Procurar" na barra: a página sobe até o campo, ele pulsa de leve e abre a busca
    useEffect(() => {
        const onFoco = () => {
            const alvo = wrapRef.current
            if (!alvo) return
            alvo.scrollIntoView({ behavior: 'smooth', block: 'center' })
            labelRef.current?.classList.remove('v4-pulso')
            void labelRef.current?.offsetWidth
            labelRef.current?.classList.add('v4-pulso')
        }
        window.addEventListener('v4-foco-busca', onFoco)
        return () => window.removeEventListener('v4-foco-busca', onFoco)
    }, [])

    // ao focar: histórico do aparelho e o que está em alta
    useEffect(() => {
        if (!focado) return
        setRecentes(getRecent())
        let vivo = true
        loadTrends('global', 8).then((r) => vivo && setEmAlta((r ?? []).map((t) => t.term))).catch(() => vivo && setEmAlta([]))
        return () => { vivo = false }
    }, [focado])


    // digitando: busca real, com um pequeno atraso
    useEffect(() => {
        const termo = value.trim()

        if (termo.length < 2) { setResultados(null); return }
        let vivo = true
        const t = setTimeout(() => {
            searchEverything(termo, 4).then((r) => vivo && setResultados(r ?? [])).catch(() => vivo && setResultados([]))
        }, 280)
        return () => { vivo = false; clearTimeout(t) }
    }, [value])

    const escolhido = (termo: string) => {
        onChange(termo)
        recordSearch(termo, !!userId)
        setRecentes(getRecent())
        inputRef.current?.blur()
        setFocado(false)
    }

    const abrirItem = (item: Item) => {
        recordSearch(item.nome, !!userId)
        router.push(origemSeItem(item.href, 'busca'))
    }

    const enviar = () => {
        const termo = value.trim()
        if (!termo) return
        recordSearch(termo, !!userId)
        inputRef.current?.blur()
    }

    const aberto = focado
    // onde começa o painel de resultados: logo abaixo do campo (que fica no lugar)
    const [topoPainel, setTopoPainel] = useState(0)
    useLayoutEffect(() => {
        if (aberto && labelRef.current) setTopoPainel(labelRef.current.getBoundingClientRect().bottom + 8)
    }, [aberto])

    // a linha do campo desliza da posição antiga até a nova (abrir sobe, fechar desce), em vez de pular
    useLayoutEffect(() => {
        const el = labelRef.current
        if (!el) return
        const novo = el.getBoundingClientRect().top
        const antes = ultimoTopo.current
        ultimoTopo.current = novo
        if (antes === null || Math.abs(antes - novo) < 1) return
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
        el.style.transition = 'none'
        el.style.transform = `translateY(${antes - novo}px)`
        void el.offsetHeight
        el.style.transition = 'transform 340ms cubic-bezier(.2,.8,.2,1)'
        el.style.transform = 'translateY(0)'
    }, [aberto])
    const grupos = TIPOS.map((tp) => ({ ...tp, itens: exemplos[tp.key].slice(0, 12) })).filter((g) => g.itens.length > 0)
    const termo = value.trim()

    return (
        <>
            {/* espaço que o campo ocupa na página, para nada pular quando a busca abre */}
            <div ref={wrapRef} className="relative">
                <div>
                    <label ref={labelRef} className={`relative flex items-center rounded-full ${compacta ? 'gap-2 h-10 px-3.5' : 'gap-3 h-14 px-5'}`} style={{ background: P.campo, border: `${compacta ? 1.5 : 2}px solid ${LARANJA}`, ...(compacta && aberto ? { paddingRight: 6 } : {}) }}>
                        <Search size={compacta ? 16 : 20} style={{ color: LARANJA }} />
                        <span className="relative flex-1 min-w-0 h-full">
                            <input
                                ref={inputRef}
                                value={value}
                                onChange={(e) => onChange(e.target.value)}
                                onFocus={() => setFocado(true)}
                                onBlur={() => setFocado(false)}
                                onKeyDown={(e) => { if (e.key === 'Enter') enviar() }}
                                aria-label="Buscar lojas, produtos, serviços"
                                className="absolute inset-0 w-full h-full bg-transparent outline-none text-[15px] font-bold"
                                style={{ color: P.texto }}
                            />
                            {ativo && (
                                <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center text-[15px] font-bold whitespace-nowrap overflow-hidden" style={{ color: P.texto }}>
                                    {texto}
                                    <span className="inline-block w-[2px] h-[18px] ml-0.5 animate-pulse" style={{ background: P.texto }} />
                                </span>
                            )}
                        </span>
                        {value && (
                            <button onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(''); inputRef.current?.focus() }} aria-label="Limpar busca" className="w-7 h-7 rounded-full flex items-center justify-center" style={{ background: P.suave, color: P.texto }}>
                                <X size={14} />
                            </button>
                        )}
                        {aberto && (
                            <button onMouseDown={(e) => e.preventDefault()} onClick={() => inputRef.current?.blur()} aria-label="Fechar busca" className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#dc2626', color: '#ffffff' }}>
                                <X size={14} strokeWidth={3} />
                            </button>
                        )}
                    </label>
                </div>

                {aberto && (
                    <div onMouseDown={(e) => e.preventDefault()} className="fixed inset-x-0 z-[60] overflow-y-auto px-4 pb-10 v4-busca-abrir" style={{ top: topoPainel, background: P.fundo, bottom: 'calc(var(--staging-banner-h,0px) + 76px + env(safe-area-inset-bottom))' }}>
                        {termo.length >= 2 ? (
                            <>
                                <p className="text-[15px] font-bold mb-3" style={{ color: P.texto }}>Resultados para “{termo}”</p>
                                {resultados === null && <p className="text-[13px]" style={{ color: P.texto }}>Buscando…</p>}
                                {resultados && resultados.length === 0 && <p className="text-[13px]" style={{ color: P.texto }}>Nada encontrado. Tente outra palavra.</p>}
                                {resultados && resultados.length > 0 && (
                                    <Fileira>
                                        {resultados.map((h) => (
                                            <button key={`${h.kind}-${h.id}`} onClick={() => { recordSearch(termo, !!userId); router.push(origemSeItem(h.href, 'busca')) }} className="snap-start flex-shrink-0 w-[118px] flex flex-col items-center gap-2 text-center">
                                                <Miniatura item={{ nome: h.title, img: h.image, href: h.href }} cor={LARANJA} redonda={h.kind === 'loja' || h.kind === 'pessoa'} />
                                                <span className="text-[12px] font-bold leading-tight line-clamp-2" style={{ color: P.texto }}>{h.title}</span>
                                            </button>
                                        ))}
                                    </Fileira>
                                )}
                            </>
                        ) : (
                            <div className="flex flex-col gap-7 pt-2">
                                {recentes.length > 0 && (
                                    <section>
                                        <div className="flex items-center gap-2 mb-3"><Clock size={16} style={{ color: P.texto }} /><span className="text-[15px] font-bold" style={{ color: P.texto }}>Últimas buscas</span></div>
                                        <Fileira>
                                            {recentes.slice(0, 10).map((r) => (
                                                <span key={r} className="snap-start flex-shrink-0 inline-flex items-center gap-1 rounded-full pl-4 pr-1.5 py-2 text-[13px] font-semibold whitespace-nowrap" style={{ background: P.suave, color: P.texto }}>
                                                    <button onClick={() => escolhido(r)}>{r}</button>
                                                    <button onClick={() => { forgetSearch(r); setRecentes(getRecent()) }} aria-label={`Apagar ${r}`} className="w-6 h-6 rounded-full flex items-center justify-center"><X size={12} /></button>
                                                </span>
                                            ))}
                                        </Fileira>
                                    </section>
                                )}

                                {emAlta.length > 0 && (
                                    <section>
                                        <div className="flex items-center gap-2 mb-3"><TrendingUp size={16} style={{ color: LARANJA }} /><span className="text-[15px] font-bold" style={{ color: P.texto }}>Em alta no iUser</span></div>
                                        <Fileira>
                                            {emAlta.map((t) => (
                                                <button key={t} onClick={() => escolhido(t)} className="snap-start flex-shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold whitespace-nowrap" style={{ background: `${LARANJA}22`, color: P.texto }}>{t}</button>
                                            ))}
                                        </Fileira>
                                    </section>
                                )}

                                {grupos.map((g) => (
                                    <section key={g.key}>
                                        <div className="flex items-center justify-between mb-3">
                                            <div className="flex items-center gap-2">
                                                <g.Icone size={16} style={{ color: g.cor }} />
                                                <span className="text-[15px] font-bold" style={{ color: P.texto }}>{g.titulo}</span>
                                            </div>
                                            <button onClick={() => router.push(g.href)} className="flex items-center gap-1 text-[12px] font-bold" style={{ color: g.cor }}>Ver todos <ArrowUpRight size={13} /></button>
                                        </div>
                                        <Fileira>
                                            {g.itens.map((it) => (
                                                <button key={it.href + it.nome} onClick={() => abrirItem(it)} className={`snap-start flex-shrink-0 flex flex-col items-center gap-2 text-center ${g.redonda ? 'w-[84px]' : 'w-[118px]'}`}>
                                                    <Miniatura item={it} cor={g.cor} redonda={g.redonda} />
                                                    <span className="text-[12px] font-bold leading-tight line-clamp-2" style={{ color: P.texto }}>{it.nome}</span>
                                                </button>
                                            ))}
                                        </Fileira>
                                    </section>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </>
    )
}
