'use client'
// compras — Compras do perfil (v4).
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import ComprasPerfilV4 from '@/v4/screens/ComprasPerfilV4'

export default function Pagina() {
    return (
        <SecaoPainelV4 titulo="Compras">
            <ComprasPerfilV4 />
        </SecaoPainelV4>
    )
}
