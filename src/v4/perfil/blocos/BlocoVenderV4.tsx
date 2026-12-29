'use client'
// Bloco VENDER PRODUTO: produtos que a pessoa vende pelo perfil, novos ou usados, tratados igual na publicação.
// Não tem carrinho: a compra combina com o vendedor na página do produto.
import { useRouter } from '@/v4/useRouterV4'
import { BlocoPerfilV4, TrilhoV4, TileV4, ConviteV4, LARANJA, precoPerfil } from '../BlocoPerfilV4'
import type { ItemPerfil } from '../useDadosPerfil'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
export function BlocoVenderV4({ produtos, ownerSlug, dono }: { produtos: ItemPerfil[]; ownerSlug: string; dono: boolean }) {
    const router = useRouter()
    const temConteudo = produtos.length > 0
    return (
        <BlocoPerfilV4
            titulo="Vender produto"
            sub={temConteudo ? `${produtos.length} à venda · combine a compra com o vendedor` : undefined}
            ativo={temConteudo}
            temConteudo={temConteudo}
            dono={dono}
            convite="Tem algo para vender? Anuncie um produto novo ou usado. A compra é combinada direto com você."
            acao={{ label: 'Vender um produto', href: '/criar-desapego' }}
        >
            <TrilhoV4>
                {produtos.map((p) => (
                    <TileV4
                        key={p.id}
                        imagem={p.imagem}
                        nome={p.name}
                        detalhe={precoPerfil(p.price)}
                        selo={p.usado ? <span className="text-[9.5px] font-black px-1.5 py-0.5 rounded-full text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Usado</span> : undefined}
                        onClick={() => router.push(`/${ownerSlug}/${p.slug}`)}
                    />
                ))}
                {dono && <ConviteV4 texto="Venda mais um item, novo ou usado." acao={{ label: 'Vender um produto', href: '/criar-desapego' }} />}
            </TrilhoV4>
        </BlocoPerfilV4>
    )
}
