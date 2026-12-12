'use client'
// src/components/ProfileDashboard/SaldoPanelCard.tsx — "Saldo iUser" no painel do perfil.
// Minimizado: saldo, quanto dá para sacar e uma missão por vez (troca a cada 5 s; tocar leva ao /saldo com ela destacada).
// Aberto: também as missões do nível atual, 3 por vez em lista vertical, trocando sozinhas a cada 5 s; cada uma com o botão para fazer (a lista já troca, então aqui não há o cartão único).
// Os valores vêm do banco (gamification_status), lidos por modules/gamification/status.ts.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { ListaMissoesRotativa, MissaoRotativa } from '@/components/credit/ListaMissoesRotativa'
import { gamificationTotals, missoesPendentes, type GamificationStatus } from '@/modules/gamification/status'
import DashboardSection from './DashboardSection'

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function SaldoPanelCard({ userId }: { userId: string }) {
    const { colors } = useTheme()
    const [st, setSt] = useState<GamificationStatus | null>(null)
    const [explicando, setExplicando] = useState(false)

    useEffect(() => {
        let alive = true
        supabase.rpc('gamification_status').then(({ data, error }) => {
            if (alive && !error && data) setSt(data as GamificationStatus)
        })
        return () => { alive = false }
    }, [userId])

    const t = st ? gamificationTotals(st) : null
    const pendentes = st ? missoesPendentes(st) : []

    // No lugar do "Ver detalhes": uma missão por vez, trocando sozinha a cada 5 s; tocar leva ao /saldo
    const missaoDoPainel = <MissaoRotativa missoes={pendentes} />

    const verDetalhes = (
        <Link href="/saldo" className="h-10 rounded-full flex items-center justify-center gap-1 text-[13px] font-black text-white" style={{ background: '#7c3aed' }}>
            Ver detalhes <ChevronRight size={16} />
        </Link>
    )

    // O cartão do saldo com o "!" dentro: ao tocar, mostra como funciona o saque
    const resumo = (
        <>
            <div className="relative rounded-xl p-4 flex flex-col gap-2" style={{ background: 'linear-gradient(140deg, #16a34a, #7c3aed)', boxShadow: '0 12px 30px -12px #16a34a88', color: '#fff' }}>
                <button type="button" aria-label="Como funciona o saque" aria-expanded={explicando} onClick={() => setExplicando((v) => !v)}
                    className="absolute top-3 right-3 w-6 h-6 rounded-full flex items-center justify-center text-[13px] font-black"
                    style={{ background: 'rgba(255,255,255,0.25)', color: '#fff' }}>!</button>
                <span className="text-[11px] font-black uppercase opacity-90">Saldo</span>
                <span className="text-[30px] font-black leading-none">{t ? brl(t.total) : '—'}</span>
                {explicando && (
                    <p className="text-[12px] font-bold mt-1">
                        Saque disponível: {t ? brl(t.cashable) : '—'} · a cada nível completo {t ? brl(t.levelBudget) : '—'}
                    </p>
                )}
            </div>
            {verDetalhes}
        </>
    )

    return (
        <DashboardSection
            storageKey={`saldo-${userId}`}
            title="Saldo iUser"
            subtitle="Seu saldo para sacar por Pix"
            collapsedContent={
                <div className="flex flex-col gap-3">
                    {resumo}
                    {missaoDoPainel}
                </div>
            }
        >
            <div className="flex flex-col gap-3">
                {resumo}
                {pendentes.length > 0 && <ListaMissoesRotativa missoes={pendentes} todas />}
            </div>
        </DashboardSection>
    )
}
