// /homepage/administrador — o Administrador agora mora no painel de perfil da v4 (lista de cards, uma página por seção).
import { redirect } from 'next/navigation'

export default function V4AdministradorPage() {
    redirect('/homepage/painel-perfil/administrador')
}
