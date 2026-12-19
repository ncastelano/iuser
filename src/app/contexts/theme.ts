import { create } from 'zustand'

// Temas das configurações: "Claro v4" e "Escuro v4" (as cores da home v4). Os nomes antigos continuam válidos
// (preferências já salvas) e são trocados pelo tema novo equivalente em setTheme.
export type ThemeName = 'claro-v4' | 'escuro-v4' | 'claro' | 'escuro-laranja' | 'escuro-cinza'

const ALIAS: Partial<Record<ThemeName, ThemeName>> = {
    'claro': 'claro-v4',
    'escuro-laranja': 'escuro-v4',
    'escuro-cinza': 'escuro-v4',
}

export interface ThemeColors {
    name: ThemeName
    background: string
    surface: string
    textPrimary: string
    textSecondary: string
    accent: string
    accentLight: string
    accentText: string
    border: string
    shadow: string
}

const themes: Record<ThemeName, ThemeColors> = {
    'claro-v4': {
        name: 'claro-v4',
        background: '#ffffff',
        surface: '#f4f5f7',
        textPrimary: '#0b0d10',
        textSecondary: '#52525b',
        accent: '#f97316',
        accentLight: '#fdba74',
        accentText: '#ffffff',
        border: '#d4d4d8',
        shadow: '0 8px 24px rgba(0,0,0,0.08)',
    },
    'escuro-v4': {
        name: 'escuro-v4',
        background: '#0b0d10',
        surface: '#161a20',
        textPrimary: '#ffffff',
        textSecondary: '#a1a1aa',
        accent: '#f97316',
        accentLight: '#9a3412',
        accentText: '#ffffff',
        border: '#2a2f38',
        shadow: '0 8px 24px rgba(0,0,0,0.5)',
    },
    'claro': {
        name: 'claro',
        background: '#ffffff',
        surface: '#f9fafb',
        textPrimary: '#111827',
        textSecondary: '#111827',
        accent: '#f97316',
        accentLight: '#fdba74',
        accentText: '#ffffff',
        border: '#d1d5db',
        shadow: '0 8px 32px rgba(0,0,0,0.08)',
    },
    'escuro-laranja': {
        name: 'escuro-laranja',
        background: '#000000',
        surface: '#1a1a1a',
        textPrimary: '#ffffff',
        textSecondary: '#ffffff',
        accent: '#f97316',
        accentLight: '#9a3412',
        accentText: '#ffffff',
        border: '#374151',
        shadow: '0 8px 32px rgba(255,255,255,0.05)',
    },
    'escuro-cinza': {
        name: 'escuro-cinza',
        background: '#000000',
        surface: '#1a1a1a',
        textPrimary: '#ffffff',
        textSecondary: '#ffffff',
        accent: '#6b7280',
        accentLight: '#4b5563',
        accentText: '#ffffff',
        border: '#374151',
        shadow: '0 8px 32px rgba(255,255,255,0.05)',
    },
}

interface Theme {
    current: ThemeName
    colors: ThemeColors
    setTheme: (theme: ThemeName) => void
}

export const useTheme = create<Theme>((set) => ({
    current: 'claro-v4',
    colors: themes['claro-v4'],
    setTheme: (theme: ThemeName) => {
        const real = ALIAS[theme] ?? theme
        if (themes[real]) {
            set({ current: real, colors: themes[real] })
        } else {
            console.warn(`[useTheme] Tema inválido recebido: "${theme}". Mantendo o atual.`)
        }
    },
}))