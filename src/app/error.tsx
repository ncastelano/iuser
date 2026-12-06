'use client'

// Página de erro do app (auditoria de 30/11/2026, item A3): mostra uma saída clara e manda o erro para os logs do servidor.
import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        Sentry.captureException(error)
        try {
            void fetch('/api/client-error', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                keepalive: true,
                body: JSON.stringify({ message: error.message, stack: error.stack, digest: error.digest, url: window.location.href }),
            })
        } catch { /* o aviso de erro nunca quebra a página de erro */ }
    }, [error])

    return (
        <main style={{ minHeight: '60dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
            <h1 style={{ fontSize: 22, fontWeight: 800 }}>Algo deu errado nesta página</h1>
            <p style={{ maxWidth: '48ch', opacity: 0.8 }}>Já registramos o problema. Tente de novo; se continuar, volte para o início.</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button onClick={() => reset()} style={{ padding: '10px 16px', borderRadius: 10, fontWeight: 700, background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff', border: 0 }}>Tentar de novo</button>
                <a href="/" style={{ padding: '10px 16px', borderRadius: 10, fontWeight: 700, border: '1px solid currentColor', color: 'inherit', textDecoration: 'none' }}>Ir para o início</a>
            </div>
        </main>
    )
}
