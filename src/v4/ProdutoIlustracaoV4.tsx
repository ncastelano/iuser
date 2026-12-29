'use client'
// Imagem padrão de PRODUTO sem foto (v4): uma embalagem em 3D (SVG) na cor da categoria, com o NOME do produto
// escrito no rótulo branco e, no canto inferior do rótulo, a imagem da loja (a logo, ou a fachada se a loja não tem logo).
// O nome cabe dentro do rótulo: o tamanho da letra é calculado pela largura do rótulo (unidades de container).

import LojaIlustracaoV4 from './LojaIlustracaoV4'

type Tema = { frente: string; lateral: string; topo: string; etiqueta: string; texto: string }

const SEM_ACENTO = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// palavras da categoria → cor da embalagem (a primeira que bater vale)
const TEMAS: { palavras: string[]; tema: Tema }[] = [
    { palavras: ['comida', 'pizza', 'lanche', 'doce', 'bolo', 'padaria', 'restaurante', 'marmita', 'sorvete', 'salgado', 'confeit'], tema: { frente: '#f97316', lateral: '#c2410c', topo: '#fdba74', etiqueta: '#fff7ed', texto: '#7c2d12' } },
    { palavras: ['bebida', 'suco', 'agua', 'refrigerante', 'cerveja', 'cafe'], tema: { frente: '#2563eb', lateral: '#1e40af', topo: '#93c5fd', etiqueta: '#eff6ff', texto: '#1e3a8a' } },
    { palavras: ['roupa', 'moda', 'vestuario', 'camiseta', 'calcado', 'sapato', 'acessorio'], tema: { frente: '#7c3aed', lateral: '#5b21b6', topo: '#c4b5fd', etiqueta: '#f5f3ff', texto: '#4c1d95' } },
    { palavras: ['saude', 'farmacia', 'medicamento', 'suplemento', 'proteina', 'performance', 'vitamina', 'higiene'], tema: { frente: '#16a34a', lateral: '#15803d', topo: '#86efac', etiqueta: '#f0fdf4', texto: '#14532d' } },
    { palavras: ['beleza', 'cosmetico', 'cabelo', 'perfume', 'estetica', 'maquiagem'], tema: { frente: '#db2777', lateral: '#9d174d', topo: '#f9a8d4', etiqueta: '#fdf2f8', texto: '#831843' } },
    { palavras: ['pet', 'animal', 'racao'], tema: { frente: '#d97706', lateral: '#b45309', topo: '#fcd34d', etiqueta: '#fffbeb', texto: '#78350f' } },
    { palavras: ['casa', 'limpeza', 'decoracao', 'moveis', 'cozinha'], tema: { frente: '#0d9488', lateral: '#0f766e', topo: '#5eead4', etiqueta: '#f0fdfa', texto: '#134e4a' } },
    { palavras: ['eletronico', 'informatica', 'celular', 'tecnologia', 'games', 'ferramenta'], tema: { frente: '#334155', lateral: '#1e293b', topo: '#94a3b8', etiqueta: '#f8fafc', texto: '#0f172a' } },
    { palavras: ['digital', 'curso', 'musica', 'livro', 'programa', 'arquivo'], tema: { frente: '#4f46e5', lateral: '#3730a3', topo: '#a5b4fc', etiqueta: '#eef2ff', texto: '#312e81' } },
]
const TEMA_PADRAO: Tema = { frente: '#f97316', lateral: '#c2410c', topo: '#fed7aa', etiqueta: '#ffffff', texto: '#111827' }

export function temaDoProduto(categoria?: string | null): Tema {
    const c = SEM_ACENTO(categoria || '')
    if (!c) return TEMA_PADRAO
    for (const g of TEMAS) if (g.palavras.some((p) => c.includes(p))) return g.tema
    return TEMA_PADRAO
}

// tamanho da letra em % da largura do rótulo: a palavra mais comprida tem de caber na largura,
// e o nome inteiro não pode passar de 3 linhas
function tamanhoDaLetra(nome: string): number {
    const palavras = (nome || 'Produto').trim().split(/\s+/)
    const maiorPalavra = Math.max(...palavras.map((p) => p.length))
    const porLargura = 84 / (maiorPalavra * 0.66)          // % da largura do rótulo
    const porAltura = 100 / (Math.ceil((nome || '').length / 10) * 1.2) // poucas linhas
    return Math.max(7, Math.min(porLargura, porAltura, 15))
}

// Mapeia a logo (quadrado) sobre uma face da caixa: a face é um paralelogramo com origem O e arestas U e V (em unidades do desenho).
// Recorte: sub-região (u0, v0, uw, vh) da face. Resultado: matriz SVG (a,b,c,d,e,f) que leva o quadrado 100x100 para o paralelogramo,
// então a imagem é DEFORMADA com a perspectiva da face (em cima fica horizontal, na lateral fica vertical).
function faceMatrix(O: [number, number], U: [number, number], V: [number, number], u0: number, v0: number, uw: number, vh: number) {
    const ox = O[0] + u0 * U[0] + v0 * V[0]
    const oy = O[1] + u0 * U[1] + v0 * V[1]
    const a = (uw * U[0]) / 100, b = (uw * U[1]) / 100
    const c = (vh * V[0]) / 100, d = (vh * V[1]) / 100
    return `matrix(${a} ${b} ${c} ${d} ${ox} ${oy})`
}

export default function ProdutoIlustracaoV4({ nome = '', categoria = null, lojaLogo = null, lojaNome = '', className = '' }: {
    nome?: string
    categoria?: string | null
    lojaLogo?: string | null
    lojaNome?: string
    className?: string
}) {
    const t = temaDoProduto(categoria)
    const letra = tamanhoDaLetra(nome)
    const id = t.frente.slice(1)
    // topo: O=(60,70), U=(180,0) na frente-borda, V=(46,-30) para o fundo
    const topo = faceMatrix([60, 70], [180, 0], [46, -30], 0.08, 0.05, 0.84, 0.9)
    // lateral direita: O=(240,70), U=(46,-30) na borda de cima, V=(0,210) para baixo
    const lateral = faceMatrix([240, 70], [46, -30], [0, 210], 0.08, 0.05, 0.84, 0.9)
    // nome da loja escrito na face (bloco de 100 x 100 que a matriz deforma): letra grande, quebra em linhas
    const nomeLoja = (lojaNome || '').trim()
    const maiorPalavra = Math.max(3, ...nomeLoja.split(/\s+/).map((p) => p.length))
    const letraLoja = Math.max(10, Math.min(26, 92 / (maiorPalavra * 0.62)))
    const conteudoNome = (
        <div style={{ width: '100px', height: '100px', overflow: 'hidden', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', padding: '4px' }}>
            <span style={{ display: 'block', textAlign: 'center', fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', fontWeight: 900, fontSize: `${letraLoja}px`, lineHeight: 1.05, color: '#ffffff', textTransform: 'uppercase', overflowWrap: 'anywhere' }}>{nomeLoja}</span>
        </div>
    )
    return (
        <div className={`relative overflow-hidden ${className}`} style={{ width: '100%', height: '100%', background: `linear-gradient(180deg, ${t.topo}8c 0%, ${t.topo}26 100%)` }} role="img" aria-label={nome || 'Produto'}>
            {/* quadrado centralizado: a caixa e a logo ficam sempre na mesma proporção, qualquer que seja o tamanho do cartão */}
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', transform: 'translateX(-50%)', aspectRatio: '1 / 1', height: '100%', maxWidth: '100%' }}>
                <svg viewBox="0 0 300 300" preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden' }} aria-hidden="true">
                    <defs>
                        <linearGradient id={`pv4-frente-${id}`} x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor={t.frente} />
                            <stop offset="1" stopColor={t.lateral} />
                        </linearGradient>
                    </defs>
                    {/* sombra no chão */}
                    <ellipse cx="150" cy="282" rx="118" ry="13" fill="#000" opacity="0.16" />
                    {/* caixa: lateral direita, topo e frente */}
                    <polygon points="240,70 286,40 286,250 240,280" fill={t.lateral} />
                    <polygon points="60,70 106,40 286,40 240,70" fill={t.topo} />
                    <rect x="60" y="70" width="180" height="210" rx="8" fill={`url(#pv4-frente-${id})`} />
                    <rect x="60" y="92" width="180" height="12" fill="#ffffff" opacity="0.25" />
                    <rect x="60" y="70" width="180" height="210" rx="8" fill="#fff" opacity="0.06" />

                    {/* nome da loja deformado na face de cima e na lateral direita */}
                    {nomeLoja && (
                        <>
                            <foreignObject x="0" y="0" width="100" height="100" transform={topo}>{conteudoNome}</foreignObject>
                            <foreignObject x="0" y="0" width="100" height="100" transform={lateral}>{conteudoNome}</foreignObject>
                        </>
                    )}
                </svg>

                {/* rótulo branco com o nome (sem logo) */}
                <div
                    style={{
                        position: 'absolute', left: '25%', top: '42%', width: '50%', height: '40%',
                        background: t.etiqueta, borderRadius: '6%', containerType: 'inline-size',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.12)', overflow: 'hidden',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                >
                    <span
                        style={{
                            display: 'block', width: '100%', padding: '6cqw', boxSizing: 'border-box', textAlign: 'center',
                            fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', fontWeight: 900,
                            fontSize: `${letra}cqw`, lineHeight: 1.08, color: t.texto, textTransform: 'uppercase',
                            overflowWrap: 'anywhere', hyphens: 'auto',
                        }}
                    >
                        {nome || 'Produto'}
                    </span>
                </div>
            </div>
        </div>
    )
}
