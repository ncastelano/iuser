'use client'
// Página do perfil na v4 (/homepage/perfil/<@>), no padrão da home: cabeçalho, depois seções com título pequeno,
// divisor e fileiras horizontais. Dono vê todos os blocos com a situação; visitante só os que têm conteúdo.
import { useProfile } from '@/app/contexts/ProfileContext'
import { useCoresV4 } from '@/v4/paletaV4'
import { useDadosPerfil } from './useDadosPerfil'
import { CabecalhoPerfilV4 } from './CabecalhoPerfilV4'
import { BlocoMotoristaV4 } from './blocos/BlocoMotoristaV4'
import { BlocoServicosV4 } from './blocos/BlocoServicosV4'
import { BlocoVenderV4 } from './blocos/BlocoVenderV4'
import { BlocoLojasV4 } from './blocos/BlocoLojasV4'
import { BlocoAgendaV4 } from './blocos/BlocoAgendaV4'
import { BlocoPublicacoesV4 } from './blocos/BlocoPublicacoesV4'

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

    return (
        <div className="px-4 pt-4">
            <CabecalhoPerfilV4 perfil={perfil} dono={dono} verComoCliente={d.verComoCliente} setVerComoCliente={d.setVerComoCliente} userId={userId} />

            <BlocoMotoristaV4 veiculo={d.veiculo} dono={dono} />
            <BlocoServicosV4 servicos={d.servicos} ownerSlug={perfil.profileSlug} dono={dono} />
            <BlocoVenderV4 produtos={d.aVenda} ownerSlug={perfil.profileSlug} dono={dono} />
            <BlocoLojasV4 lojas={d.lojas} dono={dono} />
            <BlocoAgendaV4 ativa={!!perfil.allow_scheduling} dono={dono} userId={userId} recarregar={d.recarregar} />
            <BlocoPublicacoesV4 publicacoes={d.publicacoes} dono={dono} />
            <div className="h-6" />
        </div>
    )
}
