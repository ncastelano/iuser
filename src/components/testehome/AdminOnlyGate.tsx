// Só o administrador geral vê a página de teste. A checagem é a mesma das rotas /api/admin/* (e-mail do admin no servidor,
// via /api/admin/whoami). Quem não é admin recebe o mesmo "não encontrado" de uma página que não existe.
'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase/client'

export default function AdminOnlyGate({ children }: { children: ReactNode }) {
    const [ok, setOk] = useState<boolean | null>(null)
    useEffect(() => {
        let alive = true
        ;(async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession()
                const token = session?.access_token
                if (!token) { if (alive) setOk(false); return }
                const res = await fetch('/api/admin/whoami', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
                const body = await res.json().catch(() => ({ isSuperAdmin: false }))
                if (alive) setOk(!!body.isSuperAdmin)
            } catch {
                if (alive) setOk(false)
            }
        })()
        return () => { alive = false }
    }, [])

    if (ok === null) return <div className="h-[100dvh] flex items-center justify-center text-[13px] font-black" style={{ background: '#fff', color: '#0b0b0b' }}>Verificando…</div>
    if (!ok) return (
        <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-2 p-6 text-center" style={{ background: '#fff', color: '#0b0b0b' }}>
            <p className="text-[28px] font-black">404</p>
            <p className="text-[14px] font-bold">Esta página não existe.</p>
        </div>
    )
    return <>{children}</>
}
