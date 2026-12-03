// app/(main)/layout.tsx
//
// Moldura das páginas do app: dentro da casca (AppFrame → ShellFrame), menos as de SHELL_EXCLUDED.
import { ReactNode } from 'react'
import AppFrame from '@/versions/AppFrame'

// CACHE (dez/2026): antes toda página era renderizada no servidor a cada visita, e isso estourou a CPU do plano gratuito da Vercel.
// Agora o HTML de cada página fica guardado por 5 min (revalidate) e é reaproveitado pela CDN. Quem depende de sessão no servidor
// (cookies, parâmetros) continua dinâmico sozinho, porque o Next só guarda o que não lê a pessoa. A sessão e os dados pessoais
// chegam pelo navegador, então não ficam presos no cache.
export const revalidate = 300

export default function MainLayout({ children }: { children: ReactNode }) {
    return <AppFrame>{children}</AppFrame>
}
