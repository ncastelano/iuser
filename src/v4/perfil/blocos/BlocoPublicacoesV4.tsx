'use client'
// Bloco PUBLICAÇÕES: o que a pessoa publica para os seguidores (products.listing_type 'publication', sem loja).
import { useRouter } from '@/v4/useRouterV4'
import { BlocoPerfilV4, TrilhoV4, TileV4, ConviteV4 } from '../BlocoPerfilV4'
import type { ItemPerfil } from '../useDadosPerfil'

export function BlocoPublicacoesV4({ publicacoes, dono }: { publicacoes: ItemPerfil[]; dono: boolean }) {
    const router = useRouter()
    const temConteudo = publicacoes.length > 0
    return (
        <BlocoPerfilV4
            titulo="Publicações"
            sub={temConteudo ? `${publicacoes.length} ${publicacoes.length === 1 ? 'publicação' : 'publicações'}` : undefined}
            ativo={temConteudo}
            temConteudo={temConteudo}
            dono={dono}
            convite="Compartilhe novidades com quem segue você."
            acao={{ label: 'Nova publicação', href: '/publicacoes' }}
        >
            <TrilhoV4>
                {publicacoes.map((p) => (
                    <TileV4 key={p.id} largura={132} imagem={p.imagem} nome={p.name} legenda onClick={() => router.push(`/homepage/publicacoes/${p.slug}`)} />
                ))}
                {dono && <ConviteV4 texto="Publique a próxima novidade para quem segue você." acao={{ label: 'Nova publicação', href: '/publicacoes' }} />}
            </TrilhoV4>
        </BlocoPerfilV4>
    )
}
