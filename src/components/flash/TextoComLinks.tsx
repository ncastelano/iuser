'use client'
// Texto de um flash com os links clicáveis. NADA abre sozinho: o link só mostra a folha de confirmação,
// e o site só abre depois de um toque da pessoa, com o endereço inteiro à vista (sem redirecionamento automático).
import { useRouter } from 'next/navigation'
import { useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { caminhoDoIuser, quebrarLinks } from '@/modules/flash/links'
import { reportContent, resultText, type ReportTarget } from '@/modules/moderation'
import { toast } from '@/lib/toast'

/** rotulo: o que aparece no lugar do endereço (ex.: o site, numa figurinha de link); o toque continua abrindo a confirmação. */
export function TextoComLinks({ texto, style, denunciar, rotulo, conteudo }: { texto: string; style?: CSSProperties; denunciar?: { tipo: ReportTarget; id: string }; rotulo?: string; conteudo?: React.ReactNode }) {
    const [destino, setDestino] = useState<{ url: string; host: string } | null>(null)
    const [denunciando, setDenunciando] = useState(false)
    const router = useRouter()
    const trechos = quebrarLinks(texto)

    return (
        <>
            <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', ...style }}>
                {trechos.map((t, i) => t.tipo === 'texto' ? (
                    <span key={i}>{t.valor}</span>
                ) : (
                    <button
                        key={i}
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation()
                            // endereço do próprio iUser: abre dentro do app, sem o aviso de site de fora
                            const dentro = caminhoDoIuser(t.url, typeof window !== 'undefined' ? window.location.hostname : '')
                            if (dentro) { router.push(dentro); return }
                            setDestino({ url: t.url, host: t.host })
                        }}
                        style={conteudo ? { color: 'inherit', background: 'none', border: 'none', padding: 0, font: 'inherit', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left' } : { color: 'inherit', background: 'none', border: 'none', padding: 0, font: 'inherit', textDecoration: 'underline', cursor: 'pointer', overflowWrap: 'anywhere' }}
                    >
                        {conteudo ?? rotulo ?? t.valor}
                    </button>
                ))}
            </span>
            {destino && createPortal(
                <div role="dialog" aria-modal="true" aria-label="Abrir um site de fora"
                    onClick={(e) => { e.stopPropagation(); setDestino(null) }}
                    style={{ position: 'fixed', inset: 0, zIndex: 130, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                    <div onClick={(e) => e.stopPropagation()}
                        style={{ width: '100%', maxWidth: 520, background: '#111827', color: '#ffffff', borderRadius: '24px 24px 0 0', padding: '20px 20px calc(env(safe-area-inset-bottom) + 20px)' }}>
                        <p style={{ fontSize: 17, fontWeight: 900 }}>Você vai sair do iUser</p>
                        <p style={{ marginTop: 6, fontSize: 14, opacity: 0.9 }}>Este link leva para <b>{destino.host}</b>, um site de fora. Abra só se confiar no endereço:</p>
                        <p style={{ marginTop: 10, fontSize: 12, opacity: 0.75, wordBreak: 'break-all', background: 'rgba(255,255,255,0.08)', borderRadius: 12, padding: '8px 10px' }}>{destino.url}</p>
                        {denunciar && (
                            <button type="button" disabled={denunciando}
                                onClick={async () => {
                                    setDenunciando(true)
                                    try {
                                        const r = await reportContent(denunciar.tipo, denunciar.id, 'scam', `Link para ${destino.url}`.slice(0, 300))
                                        toast.success(resultText(r))
                                    } catch (err) {
                                        toast.error(err instanceof Error ? err.message : 'Não foi possível denunciar.')
                                    } finally { setDenunciando(false); setDestino(null) }
                                }}
                                style={{ marginTop: 12, width: '100%', height: 42, borderRadius: 14, border: 'none', background: 'transparent', color: '#fca5a5', fontWeight: 800, textDecoration: 'underline' }}>Denunciar este link como golpe</button>
                        )}
                        <div style={{ marginTop: 16, display: 'flex', gap: 10 }}>
                            <button type="button" onClick={() => setDestino(null)}
                                style={{ flex: 1, height: 46, borderRadius: 14, border: '1px solid rgba(255,255,255,0.25)', background: 'transparent', color: '#ffffff', fontWeight: 800 }}>Cancelar</button>
                            <button type="button" onClick={() => { window.open(destino.url, '_blank', 'noopener,noreferrer'); setDestino(null) }}
                                style={{ flex: 1, height: 46, borderRadius: 14, border: 'none', background: '#f97316', color: '#ffffff', fontWeight: 900 }}>Abrir site</button>
                        </div>
                    </div>
                </div>,
                document.body,
            )}
        </>
    )
}
