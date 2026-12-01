// src/lib/sentryScrub.ts — tira dados pessoais de cada erro antes de sair do aparelho/servidor (auditoria A3).
// Sem cookies, sem a query string da URL (pode ter token ou dado), sem IP e sem dados de usuário.
type Ev = { request?: { cookies?: unknown; url?: string; headers?: Record<string, string> }; user?: unknown; breadcrumbs?: unknown }

export function scrubSentryEvent<T extends Ev>(event: T): T {
    if (event.request) {
        delete event.request.cookies
        if (event.request.headers) {
            for (const h of ['cookie', 'authorization', 'x-forwarded-for', 'x-real-ip']) delete event.request.headers[h]
        }
        if (typeof event.request.url === 'string') event.request.url = event.request.url.split('?')[0]
    }
    delete event.user
    return event
}
