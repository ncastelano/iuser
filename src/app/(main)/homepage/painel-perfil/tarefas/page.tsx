'use client'
// tarefas — Tarefas (v4).
import SecaoPainelV4 from '@/v4/screens/SecaoPainelV4'
import TarefasV4 from '@/v4/screens/TarefasV4'

export default function Pagina() {
    return (
        <SecaoPainelV4 titulo="Tarefas">
            <TarefasV4 />
        </SecaoPainelV4>
    )
}
