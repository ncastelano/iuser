// /homepage/painel-perfil/administrador — o Administrador do iUser, na v4: lista de cards.
'use client'
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import AdminV4 from '@/v4/admin/AdminV4'

export default function V4AdministradorPainel() {
    return (
        <SecaoPainelV4 titulo="Administrador">
            <AdminV4 />
        </SecaoPainelV4>
    )
}
