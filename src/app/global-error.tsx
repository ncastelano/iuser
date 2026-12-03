'use client'

// Erro na própria raiz do app (quando até o layout quebra). Precisa de <html> e <body> próprios.
import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        Sentry.captureException(error)
        try {
            void fetch('/api/client-error', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                keepalive: true,
                body: JSON.stringify({ message: error.message, stack: error.stack, digest: error.digest, url: window.location.href }),
            })
        } catch { /* ignora */ }
    }, [error])

    return (
        <html lang="pt-BR">
            <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#fff', color: '#111' }}>
                <main style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
                    <h1 style={{ fontSize: 22, fontWeight: 800 }}>O iUser teve um problema</h1>
                    <p style={{ maxWidth: '48ch' }}>Já registramos o erro. Tente de novo em instantes.</p>
                    <button onClick={() => reset()} style={{ padding: '10px 16px', borderRadius: 10, fontWeight: 700, background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff', border: 0 }}>Tentar de novo</button>
                </main>
            </body>
        </html>
    )
}
