// /homepage/publicacoes/<slug> — as publicações agora são flash: o endereço leva ao Flash.
import { redirect } from 'next/navigation'

export default function V4PublicacaoRedirect() {
    redirect('/flash')
}
