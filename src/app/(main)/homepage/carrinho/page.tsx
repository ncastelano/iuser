// /homepage/carrinho — o carrinho da v4 mora na página Itens (aba Carrinho). Este endereço só leva para lá.
import { redirect } from 'next/navigation'

export default function V4CarrinhoPage() {
    redirect('/homepage/itens?aba=carrinho')
}
