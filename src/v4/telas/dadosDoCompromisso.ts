// Tela/peça da v4 (dadosDoCompromisso). Antes morava em src/app/(main)/compromissos/dadosDoCompromisso.ts; o arquivo antigo agora só reexporta.
// app/(main)/compromissos/dadosDoCompromisso.ts
import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import { notifyAppointmentUpdate } from '@/lib/notifyRideStatus'

export type AppointmentStatus = 'confirmed' | 'pending' | 'cancelled' | 'completed'
export type AppointmentDirection = 'outgoing' | 'incoming' | 'other'
export type ServiceType = 'restaurant' | 'barbershop' | 'hotel' | 'service'

export interface Appointment {
    id: string
    store_id?: string | null           // agora opcional
    store_slug?: string | null
    store_name?: string | null
    store_logo_url?: string | null
    customer_id: string
    customer_slug: string
    customer_avatar_url: string
    owner_id: string
    owner_slug: string
    date: string
    time: string
    duration_minutes?: number
    service_name: string
    service_type: ServiceType
    people_count: number
    status: AppointmentStatus
    created_at: string
    updated_at?: string
    direction: AppointmentDirection
    is_public?: boolean
    provider_profile_id?: string | null   // NOVO
    service_id?: string | null            // NOVO (opcional)
    // Entrada (sinal) pedida pela loja — migration 20261116; quem decide e muda é o banco
    deposit_amount?: number
    deposit_status?: 'none' | 'awaiting' | 'reported' | 'paid' | 'refunded' | 'expired'
    deposit_due_at?: string | null
    // Agendamento de loja aparece na agenda pessoal de quem atende (migration 20261214000000)
    show_on_profile_agenda?: boolean
}

export function useAppointments() {
    const { userId, loading: profileLoading } = useProfile()
    const [appointments, setAppointments] = useState<Appointment[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetchAppointments = useCallback(async () => {
        try {
            setLoading(true)
            if (!userId) throw new Error('Usuário não autenticado')

            // Busca compromissos onde o usuário é:
            // - customer_id (compromissos que ele criou)
            // - owner_id (compromissos que ele é dono, legado)
            // - provider_profile_id (agenda como prestador de serviço)
            const { data, error } = await supabase
                .from('appointments')
                .select('*')
                .or(`customer_id.eq.${userId},owner_id.eq.${userId},provider_profile_id.eq.${userId}`)
                .order('date', { ascending: true })
                .order('time', { ascending: true })

            if (error) throw error

            setError(null)
            setAppointments(data as Appointment[])
        } catch (err: any) {
            setError(err.message)
        } finally {
            setLoading(false)
        }
    }, [userId])

    useEffect(() => {
        if (profileLoading) return
        fetchAppointments()
    }, [profileLoading, fetchAppointments])

    return { appointments, loading: loading || profileLoading, error, refetch: fetchAppointments }
}

// ... (useUpdateAppointmentStatus e useDeleteAppointment permanecem iguais) ...
export function useUpdateAppointmentStatus() {
    const [loading, setLoading] = useState(false)

    const updateStatus = useCallback(async (appointmentId: string, newStatus: AppointmentStatus) => {
        setLoading(true)
        try {
            const { error } = await supabase
                .from('appointments')
                .update({ status: newStatus, updated_at: new Date().toISOString() })
                .eq('id', appointmentId)

            if (error) throw error
            notifyAppointmentUpdate(appointmentId)
            return true
        } catch (err: any) {
            console.error('Erro ao atualizar status:', err.message)
            // Dono travado por dívida do pós-pago: mostra o motivo em vez de falhar calado.
            if (String(err.message).includes('pós-pago')) toast.error(err.message)
            return false
        } finally {
            setLoading(false)
        }
    }, [])

    return { updateStatus, loading }
}

export function useDeleteAppointment() {
    const [loading, setLoading] = useState(false)

    const deleteAppointment = useCallback(async (appointmentId: string) => {
        setLoading(true)
        try {
            // .select() devolve as linhas apagadas: com RLS, apagar algo que não é seu NÃO dá erro, só apaga 0 linhas
            const { data, error } = await supabase
                .from('appointments')
                .delete()
                .eq('id', appointmentId)
                .select('id')

            if (error) throw error
            if (!data || data.length === 0) throw new Error('Você não tem permissão para excluir este compromisso')
            toast.success('Compromisso excluído')
            return true
        } catch (err: any) {
            console.error('Erro ao deletar:', err.message)
            toast.error(`Não foi possível excluir: ${err.message}`)
            return false
        } finally {
            setLoading(false)
        }
    }, [])

    return { deleteAppointment, loading }
}