// src/modules/stories/load.ts — as histórias falando com o banco. Quem pode o quê mora no banco (funções story_* e get_iuser_stories).
import { supabase } from '@/lib/supabase/client'
import { storyFromRow, type BookingDecision, type BookingMode, type StoryItem } from './domain'

export const STORY_PAGE = 12

export interface BookingAsk {
    appointmentId: string
    actorName: string
    serviceName: string
    dia: string
    hora: string
    createdAt: string
}

export async function fetchStories(before?: string | null): Promise<{ items: StoryItem[]; next: string | null; done: boolean }> {
    const { data, error } = await supabase.rpc('get_iuser_stories', { p_limit: STORY_PAGE, p_before: before ?? null })
    if (error) return { items: [], next: null, done: true }
    const items = ((data as any[]) || []).map(storyFromRow).filter((s): s is StoryItem => !!s)
    const ultima = items[items.length - 1]
    return { items, next: ultima ? ultima.createdAt : null, done: items.length < STORY_PAGE }
}

export async function joinIuser(): Promise<{ ok: boolean; error?: string }> {
    const { data, error } = await supabase.rpc('story_join_iuser')
    if (error) return { ok: false, error: error.message }
    return { ok: !!(data as any)?.ok, error: (data as any)?.error }
}

/** esconde (ou mostra de novo) a história: para todos (viewer nulo) ou só para uma pessoa */
export async function setStoryHidden(story: string, hidden: boolean, viewer?: string | null): Promise<boolean> {
    const { data, error } = await supabase.rpc('story_set_visibility', { p_story: story, p_hidden: hidden, p_viewer: viewer ?? null })
    return !error && !!(data as any)?.ok
}

export async function deleteStory(story: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('story_delete', { p_story: story })
    return !error && !!(data as any)?.ok
}

export async function fetchBookingAsks(): Promise<BookingAsk[]> {
    const { data, error } = await supabase.rpc('story_booking_pending')
    if (error) return []
    return ((data as any[]) || []).map((r) => ({
        appointmentId: String(r.appointment_id),
        actorName: r.actor_name || 'Alguém',
        serviceName: r.service_name || 'um serviço',
        dia: String(r.dia),
        hora: String(r.hora),
        createdAt: String(r.created_at),
    }))
}

export async function decideBookingAsk(appointment: string, decision: BookingDecision): Promise<boolean> {
    const { data, error } = await supabase.rpc('story_booking_decide', { p_appointment: appointment, p_decision: decision })
    return !error && !!(data as any)?.ok
}

export async function setBookingMode(mode: BookingMode): Promise<boolean> {
    const { data, error } = await supabase.rpc('story_set_booking_mode', { p_mode: mode })
    return !error && !!(data as any)?.ok
}

export async function setStoreBookingsPublic(store: string, on: boolean): Promise<boolean> {
    const { data, error } = await supabase.rpc('store_set_bookings_public', { p_store: store, p_on: on })
    return !error && !!(data as any)?.ok
}
