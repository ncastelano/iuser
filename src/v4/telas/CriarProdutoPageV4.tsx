// Tela da v4 (CriarProdutoPageV4). Antes morava em src/app/(main)/[ownerSlug]/criar-produto/page.tsx; o arquivo antigo agora só reexporta.
// src/app/(main)/[ownerSlug]/criar-produto/page.tsx
//
// Client component (não dá pra checar dono no servidor aqui - o cliente
// supabase do projeto é o de browser, sem sessão disponível em Server
// Component; ver CriarProdutoClient.tsx, que resolve a loja e confere o
// dono usando a sessão do próprio navegador, igual todo o resto do app).
import { Suspense } from 'react'
import { CriarProdutoClient } from '@/v4/telas/CriarProdutoClient'

export default function CriarProdutoPage({ v4 = false }: { v4?: boolean } = {}) {
    return (
        <Suspense fallback={null}>
            <CriarProdutoClient v4={v4} />
        </Suspense>
    )
}
