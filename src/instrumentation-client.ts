// Sentry no navegador (auditoria A3). Só liga se NEXT_PUBLIC_SENTRY_DSN existir; sem ele o app não muda nada.
// Build novo: a variável NEXT_PUBLIC_SENTRY_DSN é gravada no código no momento do build (redeploy com cache não pega).
import * as Sentry from '@sentry/nextjs'
import { scrubSentryEvent } from '@/lib/sentryScrub'

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN
if (dsn) {
    Sentry.init({
        dsn,
        enabled: true,
        tracesSampleRate: 0,
        beforeSend: (event) => scrubSentryEvent(event as never) as never,
    })
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
