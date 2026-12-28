// /homepage/painel-perfil/plano — o plano da pessoa e o que cada plano ativo inclui (v4).
'use client'
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import PlanoPerfilV4 from '@/v4/screens/PlanoPerfilV4'

export default function V4PlanoPerfil() {
    return (
        <SecaoPainelV4 titulo="Meu plano">
            <PlanoPerfilV4 />
        </SecaoPainelV4>
    )
}
