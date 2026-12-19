'use client'
// Bloco LOJAS: as lojas da pessoa. O dono abre o painel; o visitante abre a loja (só lojas ativas).
import { useRouter } from '@/v4/useRouterV4'
import { BlocoPerfilV4, TrilhoV4, TileV4, ConviteV4 } from '../BlocoPerfilV4'
import type { LojaPerfil } from '../useDadosPerfil'

export function BlocoLojasV4({ lojas, dono }: { lojas: LojaPerfil[]; dono: boolean }) {
    const router = useRouter()
    const temConteudo = lojas.length > 0
    return (
        <BlocoPerfilV4
            titulo="Lojas"
            sub={temConteudo ? `${lojas.length} ${lojas.length === 1 ? 'loja' : 'lojas'}` : undefined}
            ativo={temConteudo}
            temConteudo={temConteudo}
            dono={dono}
            convite="Tem um negócio? Crie uma loja para vender produtos, atender serviços ou receber pedidos."
            acao={{ label: 'Criar minha loja', href: '/homepage/criar-loja' }}
        >
            <TrilhoV4>
                {lojas.map((l) => (
                    <TileV4
                        key={l.id}
                        circulo
                        largura={112}
                        imagem={l.logo}
                        fallback={l.name.charAt(0).toUpperCase()}
                        nome={l.name}
                        detalhe={dono && !l.ativa ? 'Pausada' : (l.category || undefined)}
                        onClick={() => router.push(dono ? `/homepage/painel-loja/${l.storeSlug}` : `/${l.storeSlug}`)}
                    />
                ))}
                {dono && <ConviteV4 texto="Abra mais uma loja para outro negócio." acao={{ label: 'Criar loja', href: '/homepage/criar-loja' }} />}
            </TrilhoV4>
        </BlocoPerfilV4>
    )
}
