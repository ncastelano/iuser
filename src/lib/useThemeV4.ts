'use client'
// Cores do tema para as telas da v4 (/homepage): o cartão vira o cinza do tema v4 e os destaques usam o laranja sólido.
// Fora de /homepage devolve o tema de sempre, sem nenhuma mudança.
import { usePathname } from 'next/navigation'
import { useTheme } from '@/app/contexts/theme'

export function useThemeV4() {
    const t = useTheme()
    const pathname = usePathname() || ''
    const claro4 = useTheme((s) => s.current) === 'claro-v4'
    if (!pathname.startsWith('/homepage')) return t
    return { ...t, colors: { ...t.colors, surface: claro4 ? '#f4f5f7' : '#161a20', v4Solid: true } }
}
