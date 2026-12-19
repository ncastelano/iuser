// /homepage/atividade — endereço antigo da Atividade (v3). A v4 usa a página Itens; os parâmetros (?aba=) são passados e
// a própria Itens entende os endereços antigos (pedidos, avaliacoes, biblioteca, digital, carrinho).
import { redirect } from 'next/navigation'

type Props = { searchParams: Promise<{ aba?: string; ver?: string; sala?: string; c?: string }> }

export default async function V4AtividadePage({ searchParams }: Props) {
    const sp = await searchParams
    const qs = new URLSearchParams()
    if (sp.aba) qs.set('aba', sp.aba)
    if (sp.ver) qs.set('ver', sp.ver)
    const q = qs.toString()
    redirect(`/homepage/itens${q ? `?${q}` : ''}`)
}
