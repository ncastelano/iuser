'use client'
// Bloco MOTORISTA: aparece quando a pessoa tem veículo. Sem veículo, o dono vê o convite para dirigir pelo iUser.
import { useRouter } from '@/v4/useRouterV4'
import { BlocoPerfilV4, TrilhoV4, TileV4 } from '../BlocoPerfilV4'
import type { VeiculoPerfil } from '../useDadosPerfil'

const NOME_TIPO: Record<string, string> = { carro: 'Carro', moto: 'Moto', bicicleta: 'Bicicleta', van: 'Van' }

export function BlocoMotoristaV4({ veiculo, dono }: { veiculo: VeiculoPerfil | null; dono: boolean }) {
    const router = useRouter()
    const temConteudo = !!veiculo
    return (
        <BlocoPerfilV4
            titulo="Motorista"
            sub={veiculo ? `${NOME_TIPO[veiculo.tipo || ''] || 'Veículo'} · faz corridas e entregas pelo iUser` : undefined}
            ativo={temConteudo}
            temConteudo={temConteudo}
            dono={dono}
            convite="Dirija pelo iUser: cadastre seu veículo e receba corridas e entregas perto de você."
            acao={{ label: 'Ser motorista', href: '/homepage/aceitar-corridas' }}
        >
            <TrilhoV4>
                {veiculo && (
                    <TileV4
                        largura={200}
                        imagem={veiculo.foto}
                        nome={[veiculo.marca, veiculo.modelo].filter(Boolean).join(' ') || 'Veículo'}
                        detalhe={veiculo.cor || undefined}
                        onClick={() => router.push('/homepage/aceitar-corridas')}
                    />
                )}
            </TrilhoV4>
        </BlocoPerfilV4>
    )
}
