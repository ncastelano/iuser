// Sentry no servidor (auditoria A3). Só liga se SENTRY_DSN (ou NEXT_PUBLIC_SENTRY_DSN) existir.
import * as Sentry from '@sentry/nextjs'
import { scrubSentryEvent } from '@/lib/sentryScrub'

export async function register() {
    const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN
    if (!dsn) return
    Sentry.init({
        dsn,
        enabled: true,
        tracesSampleRate: 0,
        beforeSend: (event) => scrubSentryEvent(event as never) as never,
    })
}

export const onRequestError = Sentry.captureRequestError
