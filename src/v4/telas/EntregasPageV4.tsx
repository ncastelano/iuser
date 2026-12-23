// Tela da v4 (EntregasPageV4). Antes morava em src/app/(main)/(shell)/entregas/page.tsx; o arquivo antigo agora só reexporta.
// app/(main)/(shell)/entregas/page.tsx — Central de entregas do motorista: entregas de loja, mochila, rota guiada (interface 3.0)
import DriverDeliveriesScreen from '@/v4/telas/DriverDeliveriesV4'

export default function EntregasPage({ v4 = false }: { v4?: boolean } = {}) {
    return <DriverDeliveriesScreen v4={v4} />
}
