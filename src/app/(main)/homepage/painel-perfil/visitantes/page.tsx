// /homepage/painel-perfil/visitantes — Quem visitou o seu perfil (v4). A tela fica em src/v4/screens.
// Vem do aviso de visita (?quem=<id>&quando=<hora> destaca a visita) e do atalho "Quem visitou" do painel do perfil.
import { Suspense } from 'react'
import VisitantesPerfilV4 from '@/v4/screens/VisitantesPerfilV4'

export default function VisitantesPerfilV4Page() {
    return (
        <Suspense fallback={null}>
            <VisitantesPerfilV4 />
        </Suspense>
    )
}
