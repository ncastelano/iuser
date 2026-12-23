// Ícone de loja em 3D para os cartões de "Lojas para conhecer" (home v4), no lugar da foto quando a loja ainda não tem imagem.
// Modelo 3D licenciado pelo iUser (arquivo em public/lojas/loja-iuser-3d.png), com as cores do iUser (laranja, vermelho, preto e branco).
// A placa de cima mostra o NOME da loja, escrito por cima da imagem na posição da placa:
// - nome com mais de uma palavra quebra em duas linhas (as palavras são divididas para as duas linhas ficarem parecidas);
// - a letra cresce o máximo que couber na placa, sem sair das bordas.
// Chamado por OutdoorLojasCardsV4 com o nome do item do outdoor, então o nome é automático.

// posição e espaço da placa no desenho (coordenadas da própria imagem, 444 x 441)
// desenho espelhado (a loja olha para a esquerda; a base é a mesma do original): a placa fica do lado esquerdo
// o nome fica escrito na faixa vermelha do telhado (a que percorre o topo da loja), no meio dela.
// Medido no desenho espelhado: a borda de cima da faixa vai de (~10, 70) até (~300, 14), e ela tem uns 50 px de altura.
// banner amarelo: fica do tamanho do toldo, em cima dele, e o nome é escrito nele (cor escura para ler bem no amarelo)
// o banner cobre também o espaço vazio em cima da fachada (onde saiu o bloco), até a altura do toldo
const BANNER = { x: 30, y: 8, largura: 240, altura: 100, raio: 10 }
const PLACA = { cx: BANNER.x + BANNER.largura / 2, cy: BANNER.y + BANNER.altura / 2, largura: BANNER.largura - 28, altura: BANNER.altura - 8 }
// inclinação do toldo (sobe para a direita), que o banner acompanha
const INCLINACAO_BANNER = -4
// tamanho e posição do desenho dentro do cartão: um pouco menor e descido/encostado para a direita,
// para o selo de colocação (canto de cima à esquerda) não cobrir o nome da placa
const ESCALA = 0.88
const DESLOCA = { x: 30, y: 26 }

// prédios de fundo do cenário de rua (posições no desenho de 444 x 441)
const PREDIOS_DE_FUNDO = [
    { x: -12, y: 70, w: 96, h: 240, cor: '#fde68a' },
    { x: 78, y: 36, w: 104, h: 280, cor: '#fdba74' },
    { x: 296, y: 56, w: 104, h: 250, cor: '#fca5a5' },
    { x: 384, y: 100, w: 80, h: 206, cor: '#fde68a' },
]
const LARGURA_LETRA = 0.62 // largura média de uma letra maiúscula em negrito, em múltiplos do tamanho da fonte

// divide o nome em até duas linhas, pelo espaço que deixa as duas partes mais parecidas
function linhasDoNome(nome: string): string[] {
    const palavras = (nome || '').trim().replace(/\s+/g, ' ').toUpperCase().split(' ').filter(Boolean)
    if (palavras.length === 0) return ['LOJA']
    if (palavras.length === 1) return [palavras[0].length > 18 ? palavras[0].slice(0, 17) + '…' : palavras[0]]
    let melhor: string[] = [palavras.join(' ')]
    let melhorDif = Infinity
    for (let i = 1; i < palavras.length; i++) {
        const a = palavras.slice(0, i).join(' ')
        const b = palavras.slice(i).join(' ')
        const dif = Math.abs(a.length - b.length)
        if (dif < melhorDif) { melhorDif = dif; melhor = [a, b] }
    }
    // nome muito comprido nas duas linhas: corta a segunda com "…"
    return melhor.map((l) => (l.length > 16 ? l.slice(0, 15).trimEnd() + '…' : l))
}

// a letra é a maior que cabe: a linha mais comprida na largura da placa e o bloco inteiro na altura da placa
function tamanhoDaLetra(linhas: string[]): number {
    const maior = Math.max(...linhas.map((l) => l.length))
    const porLargura = PLACA.largura / (maior * LARGURA_LETRA)
    const porAltura = linhas.length === 1 ? PLACA.altura * 0.82 : (PLACA.altura / linhas.length) * 0.95
    return Math.max(14, Math.min(porLargura, porAltura, 64))
}

export default function LojaIlustracaoV4({ nome = '', className = '' }: { nome?: string; className?: string }) {
    const linhas = linhasDoNome(nome)
    const tamanho = tamanhoDaLetra(linhas)
    const entrelinha = tamanho * 1.05
    const inicio = PLACA.cy - ((linhas.length - 1) * entrelinha) / 2 + tamanho * 0.36
    return (
        <svg viewBox="0 0 444 441" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label={nome || 'Loja'} style={{ width: '100%', height: '100%' }}>
            {/* cenário de rua: céu, prédios de fundo, calçada, meio-fio e a rua com a faixa amarela */}
            <defs>
                <linearGradient id="lv4r-ceu" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#7dd3fc" />
                    <stop offset="1" stopColor="#fef3c7" />
                </linearGradient>
            </defs>
            <rect x="0" y="0" width="444" height="330" fill="url(#lv4r-ceu)" />
            {PREDIOS_DE_FUNDO.map((p, i) => (
                <g key={i}>
                    <rect x={p.x} y={p.y} width={p.w} height={p.h} rx="6" fill={p.cor} />
                    {Array.from({ length: Math.floor((p.h - 30) / 34) }).map((_, j) =>
                        [0, 1].map((k) => (
                            <rect key={`${j}-${k}`} x={p.x + 12 + k * 28} y={p.y + 16 + j * 34} width="16" height="18" rx="2" fill="#fff7ed" opacity="0.85" />
                        )))}
                </g>
            ))}
            <rect x="0" y="300" width="444" height="88" fill="#e7e5e4" />
            <rect x="0" y="300" width="444" height="6" fill="#d6d3d1" />
            <rect x="0" y="386" width="444" height="8" fill="#a8a29e" />
            <rect x="0" y="394" width="444" height="47" fill="#3f3f46" />
            <line x1="0" y1="420" x2="444" y2="420" stroke="#facc15" strokeWidth="5" strokeDasharray="40 28" />

            {/* o desenho fica um pouco menor e deslocado (o selo da colocação fica livre no canto de cima) */}
            <g transform={`translate(${DESLOCA.x} ${DESLOCA.y}) scale(${ESCALA})`}>
                <image href="/lojas/loja-iuser-3d-espelhado.png" x="0" y="0" width="444" height="441" preserveAspectRatio="xMidYMid meet" />
                {/* a letra acompanha a inclinação da placa (ela desce da esquerda para a direita) */}
                <g transform={`rotate(${INCLINACAO_BANNER} ${PLACA.cx} ${PLACA.cy})`}>
                    {/* banner amarelo, do tamanho do toldo, com contorno mais escuro */}
                    <rect x={BANNER.x} y={BANNER.y} width={BANNER.largura} height={BANNER.altura} rx={BANNER.raio}
                        fill="#facc15" stroke="#ca8a04" strokeWidth={4} />
                    <rect x={BANNER.x + 8} y={BANNER.y + 5} width={BANNER.largura - 16} height={4} rx={2} fill="#fff" opacity="0.5" />
                    {linhas.map((linha, i) => (
                        <text key={i} x={PLACA.cx} y={inicio + i * entrelinha} textAnchor="middle"
                            fontFamily="system-ui, -apple-system, Segoe UI, Arial, sans-serif" fontWeight="900" fontSize={tamanho}
                            fill="#1c1917" stroke="#fef9c3" strokeWidth={tamanho * 0.04} paintOrder="stroke">
                            {linha}
                        </text>
                    ))}
                </g>
            </g>
        </svg>
    )
}
