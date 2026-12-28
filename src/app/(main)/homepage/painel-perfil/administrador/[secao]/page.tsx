// /homepage/painel-perfil/administrador/<seção> — uma seção do Administrador, na v4.
'use client'
import { use } from 'react'
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import SecaoAdminV4 from '@/v4/admin/SecaoAdminV4'
import { SECOES_ADMIN, type SecaoAdmin } from '@/v4/admin/secoes'

export default function V4SecaoAdmin({ params }: { params: Promise<{ secao: string }> }) {
    const { secao } = use(params)
    const info = SECOES_ADMIN.find((s) => s.id === secao)
    return (
        <SecaoPainelV4 titulo={info?.rotulo || 'Administrador'}>
            <SecaoAdminV4 secao={secao as SecaoAdmin} />
        </SecaoPainelV4>
    )
}
