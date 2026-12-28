// /homepage/painel-perfil/comentarios — os comentários que a pessoa fez nas publicações, para apagar (v4).
'use client'
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import MeusComentariosV4 from '@/v4/screens/MeusComentariosV4'

export default function V4ComentariosPerfil() {
    return (
        <SecaoPainelV4 titulo="Meus comentários">
            <MeusComentariosV4 />
        </SecaoPainelV4>
    )
}
