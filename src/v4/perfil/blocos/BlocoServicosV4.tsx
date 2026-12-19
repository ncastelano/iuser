'use client'
// Bloco SERVIÇOS: os serviços que a pessoa publicou. Serviço não vai ao carrinho: a página do serviço tem conversa e agenda.
import { useRouter } from '@/v4/useRouterV4'
import { BlocoPerfilV4, TrilhoV4, TileV4, ConviteV4 } from '../BlocoPerfilV4'
import type { ItemPerfil } from '../useDadosPerfil'

export function BlocoServicosV4({ servicos, ownerSlug, dono }: { servicos: ItemPerfil[]; ownerSlug: string; dono: boolean }) {
    const router = useRouter()
    const temConteudo = servicos.length > 0
    return (
        <BlocoPerfilV4
            titulo="Serviços"
            sub={temConteudo ? `${servicos.length} ${servicos.length === 1 ? 'serviço' : 'serviços'} para contratar` : undefined}
            ativo={temConteudo}
            temConteudo={temConteudo}
            dono={dono}
            convite="Ofereça o seu serviço: quem procura aqui pode conversar com você e marcar horário."
            acao={{ label: 'Publicar serviço', href: '/meus-servicos' }}
        >
            <TrilhoV4>
                {servicos.map((s) => (
                    <TileV4 key={s.id} imagem={s.imagem} nome={s.name} detalhe="A combinar" onClick={() => router.push(`/${ownerSlug}/${s.slug}`)} />
                ))}
                {dono && <ConviteV4 texto="Quer mais um serviço no seu perfil?" acao={{ label: 'Publicar serviço', href: '/meus-servicos' }} />}
            </TrilhoV4>
        </BlocoPerfilV4>
    )
}
