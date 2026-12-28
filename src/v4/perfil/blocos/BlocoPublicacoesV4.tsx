'use client'
// Bloco PUBLICAÇÕES: o que a pessoa publica (cópias em flash, ver useDadosPerfil). Tocar abre o flash.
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
            acao={{ label: 'Novo flash', href: '/flash?novo=1' }}
        >
            <TrilhoV4>
                {publicacoes.map((p) => (
                    <TileV4 key={p.id} largura={132} imagem={p.imagem} nome={p.name} legenda onClick={() => router.push(`/flash?de=${p.id}`)} />
                ))}
                {dono && <ConviteV4 texto="Poste o próximo flash para quem segue você." acao={{ label: 'Novo flash', href: '/flash?novo=1' }} />}
            </TrilhoV4>
        </BlocoPerfilV4>
    )
}
