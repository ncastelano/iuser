'use client'
// Agenda da loja na v4 (painel da loja → Agenda, /homepage/painel-loja/<loja>/configurar?secao=agenda): liga e desliga a agenda de
// serviços (stores.allow_scheduling, como a v3) e mostra os pedidos de horário que esperam a loja. Ativar pede confirmação porque a
// ativação pode ter cobrança no plano Pós-pago (o banco cuida dela). A tela de compromissos, os horários e as regras continuam na v3.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { CalendarDays, ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { Esqueleto } from '@/v4/Esqueleto'

import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
const LARANJA = '#f97316'

export default function AgendaLojaV4({ storeSlug, cor }: { storeSlug: string; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const router = useRouter()
    const [loja, setLoja] = useState<{ id: string; ligada: boolean } | null | undefined>(undefined)
    const [pendentes, setPendentes] = useState(0)
    const [confirmando, setConfirmando] = useState(false)
    const [ocupado, setOcupado] = useState(false)

    useEffect(() => {
        let vivo = true
        supabase.from('my_stores').select('id, allow_scheduling').eq('storeSlug', storeSlug).maybeSingle().then(async ({ data }) => {
            if (!vivo) return
            if (!data) { setLoja(null); return }
            const d = data as { id: string; allow_scheduling: boolean | null }
            setLoja({ id: d.id, ligada: !!d.allow_scheduling })
            const { count } = await supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('store_id', d.id).eq('status', 'pending')
            if (vivo) setPendentes(count || 0)
        })
        return () => { vivo = false }
    }, [storeSlug])

    const mudar = async (ligar: boolean) => {
        if (!loja) return
        setOcupado(true)
        const { error } = await supabase.from('stores').update({ allow_scheduling: ligar }).eq('id', loja.id)
        setOcupado(false)
        setConfirmando(false)
        if (error) { toast.error(error.message); return }
        setLoja({ ...loja, ligada: ligar })
        toast.success(ligar ? 'Agenda ativada!' : 'Agenda desativada')
    }

    if (loja === undefined) return <Esqueleto className="h-[160px] w-full rounded-3xl" />
    if (loja === null) return <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Você não tem acesso a esta loja.</p></div>

    return (
        <div className="flex flex-col gap-3 mt-2">
            <p className="text-[16px] font-black px-1 pr-14">Agenda</p>

            <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${LARANJA}22`, color: LARANJA }}><CalendarDays size={18} /></span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-black">Agenda de serviços</span>
                        <span className="block text-[12px] font-semibold" style={{ color: cor.sub }}>{loja.ligada ? 'Ligada: os clientes podem marcar horário.' : 'Desligada: nenhum horário pode ser marcado.'}</span>
                    </span>
                    {confirmando ? null : (
                        <button type="button" role="switch" aria-checked={loja.ligada} aria-label={loja.ligada ? 'Desligar a agenda' : 'Ligar a agenda'} disabled={ocupado}
                            onClick={() => (loja.ligada ? mudar(false) : setConfirmando(true))}
                            className="h-7 w-12 rounded-full relative flex-shrink-0 disabled:opacity-50" style={{ background: loja.ligada ? '#16a34a' : cor.borda }}>
                            <span className="absolute top-0.5 w-6 h-6 rounded-full bg-white transition-all" style={{ left: loja.ligada ? 22 : 2 }} />
                        </button>
                    )}
                </div>
                {confirmando && (
                    <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                        <p className="text-[12.5px] font-semibold">Ligar a agenda pode gerar cobrança no seu plano (Pós-pago). Confirma?</p>
                        <div className="grid grid-cols-2 gap-2">
                            <button type="button" onClick={() => setConfirmando(false)} className="h-10 rounded-full text-[13px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Cancelar</button>
                            <button type="button" onClick={() => mudar(true)} disabled={ocupado} className="h-10 rounded-full text-[13px] font-black text-white disabled:opacity-50" style={{ background: DEGRADE_LARANJA_VERMELHO }}>{ocupado ? 'Ligando…' : 'Ligar a agenda'}</button>
                        </div>
                    </div>
                )}
            </section>

            <button type="button" onClick={() => router.push(`/homepage/painel-loja/${storeSlug}/configurar?secao=horarios`)} className="rounded-3xl p-4 flex items-center gap-3 text-left" style={{ background: cor.cinza, color: cor.texto }}>Horário de atendimento da loja</button>
            <button type="button" onClick={() => router.push(`/compromissos/${storeSlug}?secao=pendentes`)} className="rounded-3xl p-4 flex items-center gap-3 text-left" style={{ background: cor.cinza }}>
                <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-black">Pedidos de horário</span>
                    <span className="block text-[12px] font-semibold" style={{ color: cor.sub }}>{pendentes === 0 ? 'Nenhum pedido esperando a loja.' : `${pendentes} ${pendentes === 1 ? 'pedido espera' : 'pedidos esperam'} a sua resposta.`}</span>
                </span>
                <ChevronRight size={18} style={{ color: cor.sub }} />
            </button>

            <p className="text-[11.5px] font-semibold px-1" style={{ color: cor.sub }}>Horários, regras e a agenda do dia continuam na tela de compromissos.</p>
        </div>
    )
}
