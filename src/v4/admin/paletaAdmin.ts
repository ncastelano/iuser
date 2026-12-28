// Cores e funções de apresentação do Administrador da v4 (tema claro ou escuro da v4).
'use client'
import { useTheme } from '@/app/contexts/theme'

export const LARANJA = '#f97316'
export const GRADIENTE = 'linear-gradient(135deg, #f97316, #dc2626)'

export function useCorAdmin() {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    return claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7', fundo: '#ffffff', verde: '#16a34a', vermelho: '#dc2626' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c', fundo: '#0b0d10', verde: '#22c55e', vermelho: '#ef4444' }
}

// "há 5 min", "ontem às 21:05", "05/10 às 14:00"
export function quandoAcon(iso: string): string {
    const d = new Date(iso)
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0)
    const dia = new Date(d); dia.setHours(0, 0, 0, 0)
    const diff = Math.round((hoje.getTime() - dia.getTime()) / 86400000)
    const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    if (diff === 0) return `hoje às ${hm}`
    if (diff === 1) return `ontem às ${hm}`
    return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hm}`
}

export const reais = (n: number) => `R$ ${Number(n || 0).toFixed(2).replace('.', ',')}`
