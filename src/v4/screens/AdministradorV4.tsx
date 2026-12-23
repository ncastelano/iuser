'use client'
// Administrador na v4: cabeçalho próprio da v4 + o painel de administração. Não depende mais da página da versão antiga.
// Só o administrador geral vê o conteúdo: o AdminDashboard confirma no servidor (/api/admin/whoami).
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import AdminDashboard from '@/components/AdminDashboard/AdminDashboard'

export default function AdministradorV4() {
    const router = useRouter()
    const { loading } = useProfile()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', cinza: '#f4f5f7' }
        : { texto: '#ffffff', cinza: '#161a20' }

    return (
        <div className="flex flex-col gap-4 pb-6" style={{ color: cor.texto }}>
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <h1 className="text-[20px] font-black">Administrador</h1>
            </div>
            {loading ? null : <AdminDashboard />}
        </div>
    )
}
