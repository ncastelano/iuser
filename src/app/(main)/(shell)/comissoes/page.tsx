// app/(main)/(shell)/comissoes/page.tsx — endereço antigo: a página agora é /saldo. Mantido para links e avisos antigos.
import { redirect } from 'next/navigation'

export default function ComissoesRedirect() {
    redirect('/saldo')
}
