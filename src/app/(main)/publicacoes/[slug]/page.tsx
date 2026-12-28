// /publicacoes/<slug> — as publicações agora são flash: o endereço leva ao Flash.
import { redirect } from 'next/navigation'

export default function PublicacaoRedirect() {
    redirect('/flash')
}
