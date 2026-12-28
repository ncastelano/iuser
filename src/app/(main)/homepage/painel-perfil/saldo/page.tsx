'use client'
// saldo — Saldo iUser (v4).
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import SaldoPerfilV4 from '@/v4/screens/SaldoPerfilV4'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '@/v4/Esqueleto'

function SaldoComUsuario() {
    const { userId, loading } = useProfile()
    if (loading) return <Esqueleto className="h-40 w-full rounded-3xl" />
    return userId ? <SaldoPerfilV4 userId={userId} /> : <p className="text-sm text-center py-8">Entre na sua conta para ver o seu saldo.</p>
}

export default function Pagina() {
    return (
        <SecaoPainelV4 titulo="Saldo iUser">
            <SaldoComUsuario />
        </SecaoPainelV4>
    )
}
