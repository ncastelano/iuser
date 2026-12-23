// /homepage/comissoes — endereço antigo: a página agora é /saldo (o mesmo redirecionamento da versão antiga).
import { redirect } from 'next/navigation'

export default function V4ComissoesRedirect() {
    redirect('/saldo')
}
