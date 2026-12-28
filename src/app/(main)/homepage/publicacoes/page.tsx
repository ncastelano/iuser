// /homepage/publicacoes — as publicações agora são flash: o endereço leva para o Flash.
import { redirect } from 'next/navigation'

export default function V4PublicacoesRedirect() {
    redirect('/flash')
}
