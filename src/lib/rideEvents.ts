// src/lib/rideEvents.ts
//
// Aviso dentro do app quando uma corrida da PRÓPRIA pessoa muda (pedida, cancelada...).
// A home (cartão "Pedir motorista") e a barra/ilha ouvem este evento e releem a corrida na hora,
// em vez de esperar a próxima leitura de 20–30 s.
export const RIDE_CHANGED_EVENT = 'iuser-ride-changed'

export function notifyRideChanged() {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(RIDE_CHANGED_EVENT))
}
