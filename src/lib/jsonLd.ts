// src/lib/jsonLd.ts — JSON seguro para pôr dentro de <script> (dados estruturados para o Google, application/ld+json).
//
// JSON.stringify NÃO protege um <script>: um nome ou descrição com "</script><script>..." (texto escrito pelo dono da
// loja ou do perfil) fecha o bloco e o resto vira código rodando para todo visitante. Aqui os caracteres que podem
// fechar o bloco ou mudar o sentido do HTML viram escapes \uXXXX, que o JSON continua lendo igual (JSON.parse devolve
// o mesmo objeto). Toda <script type="application/ld+json"> do app usa esta função. Teste: npm run test:json-ld
export function jsonLdHtml(data: unknown): string {
    return JSON.stringify(data)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029')
}
