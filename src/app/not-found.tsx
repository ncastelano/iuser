// Página "não encontrado" do app (auditoria de 30/11/2026, item A3): antes era a padrão do Next, sem saída.
import Link from 'next/link'

export default function NotFound() {
    return (
        <main style={{ minHeight: '60dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
            <p style={{ fontSize: 14, fontWeight: 700, opacity: 0.6 }}>404</p>
            <h1 style={{ fontSize: 22, fontWeight: 800 }}>Não encontramos esta página</h1>
            <p style={{ maxWidth: '48ch', opacity: 0.8 }}>O endereço pode estar errado ou a página mudou de lugar.</p>
            <Link href="/" style={{ padding: '10px 16px', borderRadius: 10, fontWeight: 700, background: '#f97316', color: '#fff', textDecoration: 'none' }}>Ir para o início</Link>
        </main>
    )
}
