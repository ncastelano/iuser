// lib/tripRoute.ts — SERVIDOR APENAS: distância e duração da corrida pelas ruas (Mapbox Directions, o mesmo serviço do app).
// O preço fechado sai DAQUI, nunca de um km mandado pelo navegador. Sem resposta do mapa = null (quem chama avisa; não se inventa preço).
import { supabaseAdmin } from '@/lib/supabase/admin'

export interface Ponto { lat: number; lng: number }
const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN
const VALE_MS = 10 * 60_000
const guardadas = new Map<string, { em: number; km: number; minutes: number }>()

export async function tripRoute(a: Ponto, b: Ponto): Promise<{ km: number; minutes: number } | null> {
    if (!TOKEN) return null
    const chave = [a.lng, a.lat, b.lng, b.lat].map((n) => n.toFixed(5)).join(',')
    const g = guardadas.get(chave)
    if (g && Date.now() - g.em < VALE_MS) return { km: g.km, minutes: g.minutes }
    try {
        const r = await fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false&access_token=${TOKEN}`, { signal: AbortSignal.timeout(6000), cache: 'no-store' })
        if (!r.ok) return null
        const rota = (await r.json()).routes?.[0]
        if (!rota || !(rota.distance > 0) || !(rota.duration > 0)) return null
        Promise.resolve(supabaseAdmin.rpc('track_service_usage', { p_service: 'mapbox', p_metric: 'directions' })).catch(() => {})
        const v = { km: rota.distance / 1000, minutes: rota.duration / 60 }
        if (guardadas.size > 500) guardadas.clear()
        guardadas.set(chave, { em: Date.now(), ...v })
        return v
    } catch { return null }
}
