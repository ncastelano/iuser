// app/(main)/(shell)/convidados/page.tsx — endereço antigo: a página agora é /comissoes. Mantido para links e avisos antigos.
import { redirect } from 'next/navigation'

export default function ConvidadosRedirect() {
    redirect('/comissoes')
}
