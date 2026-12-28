'use client'
// Administrador da v4: lista vertical de cards (como o painel do perfil). Cada card abre a seção na própria página.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, ShieldOff } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { callAdminApi } from '@/lib/callAdminApi'
import { Esqueleto } from '../Esqueleto'
import { SECOES_ADMIN } from './secoes'

export default function AdminV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [verificando, setVerificando] = useState(true)
    const [autorizado, setAutorizado] = useState(false)

    useEffect(() => {
        callAdminApi<{ isSuperAdmin: boolean }>('/api/admin/whoami')
            .then((r) => setAutorizado(r.isSuperAdmin))
            .catch(() => setAutorizado(false))
            .finally(() => setVerificando(false))
    }, [])

    if (verificando) return <Esqueleto className="h-40 w-full rounded-3xl" />
    if (!autorizado) {
        return (
            <div className="rounded-3xl p-6 flex flex-col items-center gap-2 text-center" style={{ background: cor.cinza }}>
                <ShieldOff size={28} style={{ color: cor.sub }} />
                <p className="text-sm font-black" style={{ color: cor.texto }}>Sem permissão</p>
            </div>
        )
    }

    return (
        <div className="flex flex-col gap-2">
            {SECOES_ADMIN.map((s) => {
                const Icone = s.icone
                return (
                    <button key={s.id} onClick={() => router.push(`/homepage/painel-perfil/administrador/${s.id}`)}
                        className="flex items-center gap-3 rounded-2xl p-3.5 text-left transition active:scale-[0.99]" style={{ background: cor.cinza }}>
                        <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: '#f9731626', color: '#f97316' }}><Icone size={18} /></span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[14px] font-black leading-tight" style={{ color: cor.texto }}>{s.rotulo}</span>
                            <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: cor.sub }}>{s.sub}</span>
                        </span>
                        <ChevronRight size={16} style={{ color: cor.sub }} />
                    </button>
                )
            })}
        </div>
    )
}
