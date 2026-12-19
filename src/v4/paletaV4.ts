'use client'
// Cores da v4 para os componentes copiados da v3: seguem o tema escolhido nas configurações (Escuro v4 / Claro v4).
// Mesmas chaves do `colors` do tema (surface, border, textPrimary, textSecondary, background, accent, shadow),
// então a cópia troca só a origem da cor, não o desenho.
import { useTheme } from '@/app/contexts/theme'

const ESCURO = { background: '#0b0d10', surface: '#161a20', border: '#2a2f38', textPrimary: '#f4f6f0', textSecondary: '#9ca3af', accent: '#f97316', shadow: 'none' }
const CLARO = { background: '#ffffff', surface: '#f4f5f7', border: '#e4e4e7', textPrimary: '#0b0d10', textSecondary: '#71717a', accent: '#f97316', shadow: 'none' }

export function useCoresV4() {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    return { colors: claro ? CLARO : ESCURO }
}
