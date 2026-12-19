'use client'
// "Quem está procurando serviço" da home v4: cópia da vitrine da home v3 (mesmos pedidos abertos, mesma inscrição),
// com o desenho da v4. Tocar no cartão abre o pedido em /procurar-servico; "Quero me inscrever" inscreve a pessoa.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronRight, MapPin } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { fetchOpenBoardItems, askedAgo, shortAddress, notifyServiceRequestsChanged, SERVICE_REQUESTS_CHANGED, type BoardItem } from '@/lib/serviceBoard'
import { notifyServiceApplication } from '@/lib/notifyRideStatus'
import { getRequestTitle } from '@/lib/serviceTypes'
import { toast } from '@/lib/toast'
import ServiceRequestShareButton from '@/components/ServiceRequestShareButton'
import { useCoresV4 } from './paletaV4'
import { TituloV4 } from './BlocoV4'

const ROXO = '#7c3aed'

export default function ProcuraServicoV4() {
    const router = useRouter()
    const { colors } = useCoresV4()
    const { userId } = useProfile()
    const [requests, setRequests] = useState<BoardItem[] | null>(null)
    const [applied, setApplied] = useState<Set<string>>(new Set())
    const [applying, setApplying] = useState<string | null>(null)

    useEffect(() => {
        let vivo = true
        const load = () => fetchOpenBoardItems(10).then((r) => vivo && setRequests(r)).catch(() => vivo && setRequests([]))
        load()
        window.addEventListener(SERVICE_REQUESTS_CHANGED, load)
        return () => { vivo = false; window.removeEventListener(SERVICE_REQUESTS_CHANGED, load) }
    }, [])

    useEffect(() => {
        if (!userId) { setApplied(new Set()); return }
        supabase.from('service_applications').select('service_request_id').eq('applicant_id', userId)
            .then(({ data }) => setApplied(new Set(((data as any[]) || []).map((r) => r.service_request_id))))
    }, [userId])

    // Mesma regra da home v3: visitante vai ao login; quem não pode se inscrever vê o motivo
    const applyTo = async (requestId: string) => {
        if (!userId) { router.push(`/login?redirect=${encodeURIComponent('/')}`); return }
        setApplying(requestId)
        const { error } = await supabase.from('service_applications').insert({ service_request_id: requestId, applicant_id: userId })
        setApplying(null)
        if (error) {
            toast.error(error.code === '42501' || error.code === 'PGRST301'
                ? 'Não foi possível se inscrever agora. Se você tem uma dívida do Pós-pago, quite para continuar.'
                : 'Erro ao se inscrever: ' + (error.message || 'tente novamente'))
            return
        }
        setApplied((prev) => new Set(prev).add(requestId))
        notifyServiceApplication(requestId)
        notifyServiceRequestsChanged()
        toast.success('Inscrição enviada! Acompanhe em "Me inscrevi".')
    }

    if (requests !== null && requests.length === 0) return null

    return (
        <section className="flex flex-col gap-3">
            <TituloV4 tipo="pedido" sub="Ganhe dinheiro fazendo serviços" acao={{ label: 'Ver todos', onClick: () => router.push('/procurar-servico') }}>Quem está procurando serviço</TituloV4>
            {requests === null ? (
                <div className="flex gap-2.5 overflow-hidden">{[0, 1, 2].map((i) => <div key={i} className="flex-shrink-0 rounded-2xl" style={{ width: 200, height: 210, background: colors.surface }} />)}</div>
            ) : (
                <div className="-mx-4 px-4 flex gap-2.5 overflow-x-auto snap-x pb-2 v4-rail">
                    {requests.map((r) => {
                        const mine = r.requester_id === userId
                        const done = applied.has(r.id)
                        return (
                            <div key={r.id} onClick={() => router.push(`/procurar-servico?ver=${r.id}`)} role="button" tabIndex={0}
                                className="snap-start flex-shrink-0 rounded-2xl overflow-hidden border flex flex-col cursor-pointer transition active:scale-[0.98]"
                                style={{ width: 200, background: colors.surface, borderColor: colors.border }}>
                                {r.photo_urls?.[0] ? (
                                    <img src={r.photo_urls[0]} alt="" className="w-full h-[96px] object-cover" loading="lazy" />
                                ) : (
                                    <div className="w-full h-[96px] flex items-center justify-center text-[28px] font-black" style={{ background: `${ROXO}33`, color: ROXO }}>
                                        {getRequestTitle(r.description, r.service_type, r.custom_service).charAt(0).toUpperCase()}
                                    </div>
                                )}
                                <div className="p-3 flex flex-col gap-1.5 flex-1">
                                    <span className="text-[13.5px] font-black leading-tight line-clamp-2" style={{ color: colors.textPrimary }}>{getRequestTitle(r.description, r.service_type, r.custom_service)}</span>
                                    <span className="flex items-center gap-1 text-[11px] min-w-0" style={{ color: colors.textSecondary }}>
                                        <MapPin size={10} className="flex-shrink-0" />
                                        <span className="truncate">{shortAddress(r.location_address).replace(/[,\s]+\d+\s*\w*$/, '')}</span>
                                        <span className="flex-shrink-0">· {askedAgo(r.created_at).replace('pediu ', '').replace('há ', '')}</span>
                                    </span>
                                    <div className="mt-auto w-full flex items-center gap-1.5 pt-1">
                                        {mine ? (
                                            <span className="flex-1 h-8 rounded-full flex items-center justify-center text-[12px] font-black" style={{ background: `${colors.border}66`, color: colors.textSecondary }}>Seu pedido</span>
                                        ) : (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); if (!done) applyTo(r.id) }}
                                                disabled={done || applying === r.id}
                                                className="flex-1 min-w-0 h-8 rounded-full text-[12px] font-black transition active:scale-95 disabled:opacity-70"
                                                style={done ? { background: `${colors.border}66`, color: colors.textSecondary } : { background: `linear-gradient(135deg, ${ROXO}, #6d28d9)`, color: '#fff' }}
                                            >
                                                {applying === r.id ? '...' : done ? 'Inscrição enviada' : 'Quero me inscrever'}
                                            </button>
                                        )}
                                        <ServiceRequestShareButton item={r} size={32} />
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </section>
    )
}
