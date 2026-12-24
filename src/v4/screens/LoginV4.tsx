'use client'
// Entrar na conta, na v4 (/homepage/login). Remodelado a partir da tela de entrar da v3 (LoginAndRegister, aba Entrar):
// mesma chamada de login (signInWithPassword) e mesmo destino seguro depois (?redirect=, via safeInternalPath).
// O cadastro continua no fluxo da v3 por enquanto (tem CPF, foto e aparelho).
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@/v4/useRouterV4'
import Link from 'next/link'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { safeInternalPath } from '@/lib/safeRedirect'
import { traduzirErroAuth } from '@/lib/authErrors'
import { useTheme } from '@/app/contexts/theme'

const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

function LoginV4Conteudo() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const tema = useTheme((s) => s.current)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { fundo: '#ffffff', texto: '#0b0d10', sub: '#71717a', campo: '#f4f5f7', borda: '#e4e4e7' }
        : { fundo: '#0b0d10', texto: '#ffffff', sub: '#9ca3af', campo: '#161a20', borda: '#1f242c' }

    const [email, setEmail] = useState('')
    const [senha, setSenha] = useState('')
    const [verSenha, setVerSenha] = useState(false)
    const [erro, setErro] = useState<string | null>(null)
    const [enviando, setEnviando] = useState(false)

    const entrar = async (e: React.FormEvent) => {
        e.preventDefault()
        setErro(null)
        setEnviando(true)
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
        setEnviando(false)
        if (error) { setErro(traduzirErroAuth(error.message)); return }
        toast.success('Login realizado com sucesso!')
        router.push(safeInternalPath(searchParams.get('redirect')))
    }

    const campo = { background: cor.campo, color: cor.texto, border: `1px solid ${cor.borda}` } as const

    return (
        <main className="min-h-screen flex items-center justify-center px-5 py-10" style={{ background: cor.fundo, color: cor.texto }}>
            <div className="w-full max-w-[400px] flex flex-col gap-5">
                <div className="text-center">
                    <p className="text-[28px] font-black tracking-tight" style={{ background: GRADIENT, WebkitBackgroundClip: 'text', color: 'transparent' }}>iUser</p>
                    <h1 className="text-[20px] font-black mt-2">Entre na sua conta</h1>
                    <p className="text-[13px] mt-1" style={{ color: cor.sub }}>Use o e-mail e a senha do seu cadastro.</p>
                </div>

                <form onSubmit={entrar} className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1.5">
                        <span className="text-[12px] font-black" style={{ color: cor.sub }}>E-mail</span>
                        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
                            className="h-12 rounded-2xl px-4 text-[15px] outline-none" style={campo} />
                    </label>
                    <label className="flex flex-col gap-1.5">
                        <span className="text-[12px] font-black" style={{ color: cor.sub }}>Senha</span>
                        <span className="relative">
                            <input type={verSenha ? 'text' : 'password'} required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)}
                                className="h-12 w-full rounded-2xl pl-4 pr-12 text-[15px] outline-none" style={campo} />
                            <button type="button" onClick={() => setVerSenha((v) => !v)} aria-label={verSenha ? 'Esconder senha' : 'Mostrar senha'}
                                className="absolute right-1 top-1 h-10 w-10 rounded-full flex items-center justify-center" style={{ color: cor.sub }}>
                                {verSenha ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                        </span>
                    </label>

                    {erro && <p role="alert" className="text-[13px] font-semibold rounded-2xl px-4 py-3" style={{ background: '#ef444420', color: '#ef4444' }}>{erro}</p>}

                    <button type="submit" disabled={enviando} className="h-12 rounded-full text-[15px] font-black text-white flex items-center justify-center gap-2 disabled:opacity-70" style={{ background: GRADIENT }}>
                        {enviando && <Loader2 size={18} className="animate-spin" />} Entrar
                    </button>
                </form>

                <p className="text-center text-[13px]" style={{ color: cor.sub }}>
                    Ainda não tem conta?{' '}
                    <Link href="/login?modo=cadastro" className="font-black" style={{ color: '#f97316' }}>Criar conta</Link>
                </p>
            </div>
        </main>
    )
}

export default function LoginV4() {
    return (
        <Suspense fallback={null}>
            <LoginV4Conteudo />
        </Suspense>
    )
}
