'use client'
// configuracoes — Configurações (v4).
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import ConfigPerfilV4 from '@/v4/screens/ConfigPerfilV4'

export default function Pagina() {
    return (
        <SecaoPainelV4 titulo="Configurações">
            <ConfigPerfilV4 />
        </SecaoPainelV4>
    )
}
