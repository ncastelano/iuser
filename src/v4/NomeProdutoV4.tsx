'use client'
// Produto SEM foto na v4: em vez de uma imagem, o NOME inteiro aparece em destaque no espaço da foto.
// O tamanho da letra diminui quando o nome é comprido, para caber todo, sem cortar.
export default function NomeProdutoV4({ nome, fundo, texto, className = '' }: { nome: string; fundo: string; texto: string; className?: string }) {
    const comprimento = (nome || '').length
    const maiorPalavra = Math.max(4, ...(nome || '').split(/\s+/).map((p) => p.length))
    // tamanho em % da largura do bloco: cabe a palavra mais longa e o nome em poucas linhas
    const porPalavra = 88 / (maiorPalavra * 0.6)
    const porNome = 100 / (Math.ceil(comprimento / 12) * 1.12)
    const letra = Math.max(9, Math.min(porPalavra, porNome, 22))
    return (
        <span
            className={`flex items-center justify-center text-center ${className}`}
            style={{ background: fundo, containerType: 'inline-size', padding: '7cqw', boxSizing: 'border-box', width: '100%', height: '100%' }}
        >
            <span
                style={{
                    display: 'block', fontWeight: 900, fontSize: `${letra}cqw`, lineHeight: 1.1, color: texto,
                    overflowWrap: 'anywhere', hyphens: 'auto', wordBreak: 'normal',
                }}
            >
                {nome}
            </span>
        </span>
    )
}
