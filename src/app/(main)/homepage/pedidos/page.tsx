// /homepage/pedidos — os pedidos moram na página Itens da v4 (aba Histórico). Este endereço só leva para lá.
import { redirect } from 'next/navigation'

export default function V4PedidosPage() {
    redirect('/homepage/itens?aba=historico')
}
