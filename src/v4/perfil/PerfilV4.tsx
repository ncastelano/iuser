'use client'
// Página do perfil na v4 (/homepage/perfil/<@>), no padrão da home: cabeçalho, depois seções com título pequeno,
// divisor e fileiras horizontais. Dono vê todos os blocos com a situação; visitante só os que têm conteúdo.
import { useProfile } from '@/app/contexts/ProfileContext'
import { useCoresV4 } from '@/v4/paletaV4'
import { useDadosPerfil } from './useDadosPerfil'
import { ControleBlocoProvider, type ControleBloco } from './BlocoPerfilV4'
import { CabecalhoPerfilV4 } from './CabecalhoPerfilV4'
import { BlocoMotoristaV4 } from './blocos/BlocoMotoristaV4'
import { BlocoServicosV4 } from './blocos/BlocoServicosV4'
import { BlocoVenderV4 } from './blocos/BlocoVenderV4'
import { BlocoLojasV4 } from './blocos/BlocoLojasV4'
import { BlocoAgendaV4 } from './blocos/BlocoAgendaV4'
import { BlocoPublicacoesV4 } from './blocos/BlocoPublicacoesV4'
import { BlocoComentariosV4 } from './blocos/BlocoComentariosV4'
import { BlocoConquistasV4 } from './blocos/BlocoConquistasV4'
import { BlocoFlashV4 } from './blocos/BlocoFlashV4'

export default function PerfilV4({ slug }: { slug: string }) {
    const { colors } = useCoresV4()
    const { userId } = useProfile()
    const d = useDadosPerfil(slug)

    if (d.carregando) {
        return <div className="p-6 text-center text-[13px] font-bold" style={{ color: colors.textSecondary }}>Carregando perfil…</div>
    }
    if (d.naoEncontrado || !d.perfil) {
        return <div className="p-6 text-center text-[14px] font-bold" style={{ color: colors.textSecondary }}>Perfil não encontrado.</div>
    }

    const { perfil, dono } = d

    // o controle de um bloco: oculto quando o dono desligou; alternar grava o contrário do estado atual
    const controle = (chave: string): ControleBloco => {
        const oculto = d.blocos[chave] === false
        return { chave, oculto, alternar: () => { void d.alternarBloco(chave, oculto) } }
    }

    return (
        <div className="px-4 pt-4">
            <CabecalhoPerfilV4 perfil={perfil} dono={dono} verComoCliente={d.verComoCliente} setVerComoCliente={d.setVerComoCliente} userId={userId} seguidores={d.seguidores} seguindo={d.seguindo} visitas={d.visitas} />

            {/* o que está ativo fica em cima; o que está sem cadastro vai para baixo (a ordem dos ativos é a mesma de sempre) */}
            {/* cada bloco tem o seu interruptor "mostrar para visitantes" (profile_blocks, a mesma chave da v3) */}
            {[
                { chave: 'motorista', ativo: !!d.veiculo, node: <BlocoMotoristaV4 key="motorista" veiculo={d.veiculo} dono={dono} /> },
                { chave: 'servicos', ativo: (d.servicos?.length ?? 0) > 0, node: <BlocoServicosV4 key="servicos" servicos={d.servicos} ownerSlug={perfil.profileSlug} dono={dono} /> },
                { chave: 'desapegos', ativo: (d.aVenda?.length ?? 0) > 0, node: <BlocoVenderV4 key="vender" produtos={d.aVenda} ownerSlug={perfil.profileSlug} dono={dono} /> },
                { chave: 'loja', ativo: (d.lojas?.length ?? 0) > 0, node: <BlocoLojasV4 key="lojas" lojas={d.lojas} dono={dono} blocos={d.blocos} alternarBloco={d.alternarBloco} /> },
                { chave: 'agenda', ativo: !!perfil.allow_scheduling, node: <BlocoAgendaV4 key="agenda" ativa={!!perfil.allow_scheduling} dono={dono} userId={userId} recarregar={d.recarregar} /> },
                { chave: 'publicacoes', ativo: (d.publicacoes?.length ?? 0) > 0, node: <BlocoPublicacoesV4 key="publicacoes" publicacoes={d.publicacoes} dono={dono} /> },
                { chave: 'flash', ativo: true, node: <BlocoFlashV4 key="flash" ownerId={perfil.id} dono={dono} /> },
            ]
                .map((b, i) => ({ ...b, i }))
                .sort((a, b) => (Number(b.ativo) - Number(a.ativo)) || (a.i - b.i))
                .map((b) => (
                    <ControleBlocoProvider key={b.chave} dono={dono} value={controle(b.chave)}>{b.node}</ControleBlocoProvider>
                ))}
            <ControleBlocoProvider dono={dono} value={controle('conquistas')}>
                <BlocoConquistasV4 slug={perfil.profileSlug} dono={dono} />
            </ControleBlocoProvider>
            {/* "O que falam de mim!": os comentários do perfil, com o mesmo interruptor */}
            <ControleBlocoProvider dono={dono} value={controle('comentarios')}>
                <BlocoComentariosV4 ownerId={perfil.id} userId={userId} dono={dono} />
            </ControleBlocoProvider>
            <div className="h-6" />
        </div>
    )
}
