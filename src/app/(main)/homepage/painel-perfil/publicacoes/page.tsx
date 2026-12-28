// /homepage/painel-perfil/publicacoes — as publicações agora são flashes: o endereço antigo leva para o Meu Flash.
import { redirect } from 'next/navigation'

export default function V4PublicacoesPerfil() {
    redirect('/homepage/painel-perfil/flash')
}
