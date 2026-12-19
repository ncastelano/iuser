// app/(main)/(shell)/entregas/page.tsx — Central de entregas do motorista: entregas de loja, mochila, rota guiada (interface 3.0)
import DriverDeliveriesScreen from '@/versions/v3/screens/DriverDeliveriesScreen'

export default function EntregasPage({ v4 = false }: { v4?: boolean } = {}) {
    return <DriverDeliveriesScreen v4={v4} />
}
