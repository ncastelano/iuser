// src/components/LoginAndRegister.tsx
'use client'

import { normalizeReferralSlug } from '@/lib/referralCapture'
import { useState, useEffect, Suspense, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { MaintenanceCard } from '@/components/MaintenanceNotice'
import { hexToRgb } from '@/lib/color'
import {
    User,
    Link as LinkIcon,
    Mail,
    Lock,
    ArrowRight,
    CheckCircle2,
    Store,
    Zap,
    Sparkles,
    Eye,
    EyeOff,
    LogIn,
    Camera,
    IdCard,
} from 'lucide-react'
import { Spinner } from '@/components/Spinner'
import { toast } from '@/lib/toast'
import RecoverPassword from './RecoverPassword'
import { checkSlugAvailability } from '@/lib/slugUtils'
import { getDeviceId } from '@/lib/deviceId'
import { isCpfCnpjTaken, CPF_CNPJ_TAKEN_MESSAGE } from '@/lib/checkCpfCnpjAvailable'

import { saveOwnProfile } from '@/lib/saveOwnProfile'
import { signUpWithDevice, DEVICE_SIGNUP_NOTE } from '@/lib/signupDevice'
interface LoginAndRegisterProps {
    onLoginSuccess?: () => void
    // Abre direto na tela de cadastro (ex.: "Ser motorista")
    initialMode?: 'login' | 'register'
}

function LoginAndRegisterContent({ onLoginSuccess, initialMode = 'login' }: LoginAndRegisterProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const { colors } = useTheme()
    const surfaceRgb = hexToRgb(colors.surface)

    // States para Login
    const [loginEmail, setLoginEmail] = useState('')
    const [loginPassword, setLoginPassword] = useState('')
    const [loginError, setLoginError] = useState<string | null>(null)
    const [loginLoading, setLoginLoading] = useState(false)
    const [showLoginPassword, setShowLoginPassword] = useState(false)

    // States para Register
    const [name, setName] = useState('')
    const [profileSlug, setProfileSlug] = useState('')
    const [registerEmail, setRegisterEmail] = useState('')
    const [cpfCnpj, setCpfCnpj] = useState('')
    const [registerPassword, setRegisterPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [registerError, setRegisterError] = useState<string | null>(null)
    const [registerLoading, setRegisterLoading] = useState(false)
    const [registered, setRegistered] = useState(false)
    const [showRegisterPassword, setShowRegisterPassword] = useState(false)
    const [avatarFile, setAvatarFile] = useState<File | null>(null)
    const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
    const avatarInputRef = useRef<HTMLInputElement>(null)

    const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        setAvatarFile(file)
        const reader = new FileReader()
        reader.onloadend = () => setAvatarPreview(reader.result as string)
        reader.readAsDataURL(file)
    }
    const profileSlugRef = useRef<string>('')

    // Estado para controlar qual tela mostrar
    const [isLogin, setIsLogin] = useState(initialMode !== 'register')
    const [showRecoverPassword, setShowRecoverPassword] = useState(false)

    const accentColor = colors.accent
    const textPrimary = colors.textPrimary
    const textSecondary = colors.textSecondary
    const borderColor = colors.border

    // HANDLE LOGIN
    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault()
        setLoginLoading(true)
        setLoginError(null)

        try {
            const { error: authError } = await supabase.auth.signInWithPassword({
                email: loginEmail,
                password: loginPassword,
            })
            if (authError) throw authError

            toast.success('Login realizado com sucesso!')

            // Fecha a tela de login e vai para home com refresh
            if (onLoginSuccess) {
                onLoginSuccess()
            } else {
                window.location.href = '/'
            }
        } catch (err: any) {
            setLoginError(err.message)
        } finally {
            setLoginLoading(false)
        }
    }

    // HANDLE REGISTER
    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault()
        setRegisterLoading(true)
        setRegisterError(null)

        // Validações
        if (registerPassword !== confirmPassword) {
            setRegisterError('As senhas não coincidem')
            setRegisterLoading(false)
            return
        }

        if (registerPassword.length < 6) {
            setRegisterError('A senha deve ter pelo menos 6 caracteres')
            setRegisterLoading(false)
            return
        }

        if (!avatarFile) {
            setRegisterError('Adicione uma foto de perfil para continuar')
            setRegisterLoading(false)
            return
        }

        if (!profileSlug || !/^[a-z0-9-]+$/.test(profileSlug)) {
            setRegisterError('O link deve conter apenas letras minúsculas, números e hifens (-)')
            setRegisterLoading(false)
            return
        }

        const cleanCpfCnpj = cpfCnpj.replace(/\D/g, '')
        if (cleanCpfCnpj.length !== 11 && cleanCpfCnpj.length !== 14) {
            setRegisterError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido')
            setRegisterLoading(false)
            return
        }

        try {
            // Verificar disponibilidade do slug de conta (perfis, lojas, rotas reservadas —
            // produtos/publicações são ignorados, pois vivem numa URL aninhada e não competem)
            const slugCheck = await checkSlugAvailability(profileSlug, { skipProductCheck: true })
            if (!slugCheck.available) {
                setRegisterError(slugCheck.message || 'Este link já está em uso.')
                setRegisterLoading(false)
                return
            }

            if (await isCpfCnpjTaken(cleanCpfCnpj)) {
                setRegisterError(CPF_CNPJ_TAKEN_MESSAGE)
                setRegisterLoading(false)
                return
            }

            // Buscar referral
            let referralSlug = null
            const refParam = searchParams.get('ref')
            if (refParam) {
                referralSlug = normalizeReferralSlug(refParam)
            } else {
                try {
                    const res = await fetch('/api/get-referral-cookie')
                    const data = await res.json()
                    referralSlug = normalizeReferralSlug(data.referralSlug)
                } catch (error) {
                    console.error('Erro ao ler cookie:', error)
                }
            }

            // Buscar upline
            let uplineId = null
            if (referralSlug) {
                const { data: upline } = await supabase
                    .from('profiles')
                    .select('id')
                    .eq('profileSlug', referralSlug)
                    .maybeSingle()

                if (upline) {
                    uplineId = upline.id
                }
            }

            // Quem entra direto (sem link de convite de ninguém) vira
            // indicado do admin por padrão — assim toda conta cadastrada
            // tem um upline, em vez de a comissão de indicação simplesmente
            // não existir pra quem chegou sem link.
            if (!uplineId) {
                const { data: defaultUpline } = await supabase.rpc('get_default_upline_id')
                if (defaultUpline) uplineId = defaultUpline as string
            }

            // Criar usuário no Auth
            const { data: authData, error: authError } = await signUpWithDevice(supabase, {
                email: registerEmail,
                password: registerPassword,
                options: {
                    data: { name },
                }
            })

            if (authError) throw authError
            if (!authData.user) throw new Error('Usuário não criado')

            // Salvar slug no ref
            profileSlugRef.current = profileSlug

            // Upload da foto de perfil (obrigatória)
            let avatarUrl: string | null = null
            if (avatarFile) {
                const fileExt = avatarFile.name.split('.').pop()
                const fileName = `${authData.user.id}-${Date.now()}.${fileExt}`
                const { error: uploadError } = await supabase.storage
                    .from('avatars')
                    .upload(fileName, avatarFile, { upsert: true })
                if (uploadError) throw new Error(`Erro ao enviar foto de perfil: ${uploadError.message}`)
                avatarUrl = supabase.storage.from('avatars').getPublicUrl(fileName).data.publicUrl
            }

            // Criar perfil
            const profileData = {
                id: authData.user.id,
                name: name,
                profileSlug: profileSlug,
                upline_id: uplineId,
                email: registerEmail,
                cpf_cnpj: cleanCpfCnpj,
                avatar_url: avatarUrl,
                updated_at: new Date().toISOString()
            }

            const { error: profileError } = await saveOwnProfile(supabase, authData.user.id, profileData)

            if (profileError) {
                if (profileError.code === '23505' && profileError.message.includes('cpf_cnpj')) {
                    throw new Error(CPF_CNPJ_TAKEN_MESSAGE)
                }
                throw new Error(`Erro ao criar perfil: ${profileError.message}`)
            }

            // Limpar cookie
            try {
                await fetch('/api/clear-referral-cookie', { method: 'POST' })
            } catch (error) {
                console.error('Erro ao limpar cookie:', error)
            }

            // 🔥 FAZER LOGIN AUTOMÁTICO
            const { error: loginError } = await supabase.auth.signInWithPassword({
                email: registerEmail,
                password: registerPassword,
            })

            if (loginError) {
                console.error('Erro ao fazer login automático:', loginError)
                toast.error('Conta criada, mas não foi possível fazer login automático. Faça login manualmente.')
                setRegistered(true)
                return
            }

            // Ativa o plano Pós-pago automaticamente — todo mundo já começa
            // nele, sem precisar passar por /planos antes de criar loja ou
            // ativar motorista/prestador. CPF e aparelho (mesma trava
            // anti-fraude de sempre) já foram coletados acima.
            try {
                const { data: { session: newSession } } = await supabase.auth.getSession()
                const { data: posPagoPlan } = await supabase.from('plans').select('id').eq('code', 'pos_pago').maybeSingle()
                if (newSession && posPagoPlan) {
                    const activateRes = await fetch('/api/subscriptions/purchase', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${newSession.access_token}` },
                        body: JSON.stringify({ planId: posPagoPlan.id, cpfCnpj: cleanCpfCnpj, deviceId: getDeviceId() }),
                    })
                    if (!activateRes.ok) {
                        const activateJson = await activateRes.json().catch(() => ({}))
                        toast.error(activateJson.error || 'Não deu pra ativar o Pós-pago agora — você pode ativar depois em /planos.')
                    }
                }
            } catch (postpaidErr) {
                console.error('Erro ao ativar Pós-pago automaticamente:', postpaidErr)
                // Não bloqueia o cadastro — a conta já foi criada, dá pra
                // ativar depois em /planos.
            }

            // ✅ Login automático bem sucedido!
            setRegistered(true)
            toast.success('🎉 Conta criada e logado com sucesso!')
            window.scrollTo({ top: 0, behavior: 'smooth' })

        } catch (err: any) {
            console.error('❌ Erro no registro:', err)
            setRegisterError(err.message || 'Erro ao criar conta. Tente novamente.')
        } finally {
            setRegisterLoading(false)
        }
    }

    // Redirecionar após registro
    useEffect(() => {
        if (!registered) return

        const timer = setTimeout(() => {
            // Como já estamos logados, podemos redirecionar direto
            if (onLoginSuccess) {
                onLoginSuccess()
            } else {
                window.location.href = '/'
            }
        }, 2000)

        return () => clearTimeout(timer)
    }, [registered, onLoginSuccess])

    // Tela de sucesso do registro
    if (registered) {
        return (
            <div
                className="relative flex flex-col min-h-screen pb-32"
                style={{ background: colors.background }}
            >
                <div className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
                    <div
                        className="w-full max-w-md rounded-3xl p-8 text-center"
                        style={{
                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
                            backdropFilter: 'blur(12px)',
                            border: `1px solid ${borderColor}`,
                            boxShadow: colors.shadow,
                        }}
                    >
                        <div
                            className="w-20 h-20 mx-auto rounded-full flex items-center justify-center shadow-xl mb-4"
                            style={{
                                background: 'linear-gradient(135deg, #f97316, #dc2626)',
                                color: '#ffffff',
                            }}
                        >
                            <CheckCircle2 className="w-10 h-10" />
                        </div>

                        <h2 className="text-2xl font-black mb-2" style={{ color: textPrimary }}>
                            Conta criada! 🎉
                        </h2>
                        <p className="text-sm" style={{ color: textSecondary }}>
                            Bem-vindo ao iUser! Seu perfil está pronto.
                        </p>

                        <button
                            onClick={() => {
                                window.location.href = '/'
                            }}
                            className="w-full mt-6 py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all hover:scale-[1.02]"
                            style={{
                                background: 'linear-gradient(135deg, #f97316, #dc2626)',
                                color: '#ffffff',
                                boxShadow: `0 4px 14px #f9731640`,
                            }}
                        >
                            <User className="w-4 h-4" />
                            ir para o início...
                        </button>
                    </div>
                </div>
            </div>
        )
    }

    // Tela de recuperação de senha
    if (showRecoverPassword) {
        return (
            <RecoverPassword
                onBack={() => setShowRecoverPassword(false)}
                onSuccess={() => {
                    setShowRecoverPassword(false)
                    // Volta para o login
                    setIsLogin(true)
                }}
            />
        )
    }

    // TELA PRINCIPAL (Login ou Register)
    return (
        <div
            className="relative flex flex-col min-h-screen pb-32"
            style={{ background: colors.background }}
        >
            <div className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
                <div className="w-full max-w-md">
                    <MaintenanceCard />
                    <div
                        className="rounded-3xl p-8 flex flex-col gap-6"
                        style={{
                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
                            backdropFilter: 'blur(12px)',
                            border: `1px solid ${borderColor}`,
                            boxShadow: colors.shadow,
                        }}
                    >
                        {/* Logo e Título */}
                        <div className="text-center">
                            <div
                                className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4"
                                style={{
                                    background: 'linear-gradient(135deg, #f97316, #dc2626)',
                                    color: '#ffffff',
                                }}
                            >
                                <img src="/logotransparente.png" alt="iUser" className="w-12 h-12 object-contain" />
                            </div>

                            <h1 className="text-2xl font-black" style={{ color: textPrimary }}>
                                {isLogin ? 'Acesse sua conta' : 'Crie seu perfil'}
                            </h1>
                            <p className="text-sm" style={{ color: textSecondary }}>
                                {isLogin
                                    ? 'Entre e mostre o que você tem de melhor!'
                                    : 'Comece a vender em minutos. Taxa do iUser 0%! '
                                }
                            </p>

                            {!isLogin && (
                                <div className="flex items-center justify-center gap-2 mt-4 flex-wrap">
                                    <div
                                        className="flex items-center gap-1.5 text-[10px] font-bold px-3 py-1 rounded-full"
                                        style={{
                                            background: `${accentColor}20`,
                                            color: accentColor,
                                        }}
                                    >
                                        <Store className="w-3 h-3" />
                                        <span>Sua loja</span>
                                    </div>
                                    <div
                                        className="flex items-center gap-1.5 text-[10px] font-bold px-3 py-1 rounded-full"
                                        style={{
                                            background: `${accentColor}15`,
                                            color: accentColor,
                                        }}
                                    >
                                        <Zap className="w-3 h-3" />
                                        <span>Venda em tempo real</span>
                                    </div>
                                    <div
                                        className="flex items-center gap-1.5 text-[10px] font-bold px-3 py-1 rounded-full"
                                        style={{
                                            background: `${accentColor}10`,
                                            color: accentColor,
                                        }}
                                    >
                                        <Sparkles className="w-3 h-3" />
                                        <span>Grátis</span>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* FORMULÁRIO DE LOGIN */}
                        {isLogin ? (
                            <form onSubmit={handleLogin} className="space-y-5">
                                {loginError && (
                                    <div
                                        className="p-3 text-xs font-bold rounded-xl"
                                        style={{
                                            background: '#ef444420',
                                            border: `1px solid #ef444430`,
                                            color: '#ef4444',
                                        }}
                                    >
                                        ⚠️ {loginError}
                                    </div>
                                )}

                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider flex items-center gap-2" style={{ color: textSecondary }}>
                                        <Mail className="w-3.5 h-3.5" style={{ color: accentColor }} />
                                        E-MAIL
                                    </label>
                                    <input
                                        type="email"
                                        className="w-full px-4 py-3 rounded-xl text-sm transition-all focus:outline-none focus:ring-2"
                                        style={{
                                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                            border: `2px solid ${borderColor}`,
                                            color: textPrimary,
                                            '--tw-ring-color': accentColor,
                                        } as React.CSSProperties}
                                        placeholder="seu@email.com"
                                        value={loginEmail}
                                        onChange={(e) => setLoginEmail(e.target.value)}
                                        required
                                        disabled={loginLoading}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] font-black uppercase tracking-wider flex items-center gap-2" style={{ color: textSecondary }}>
                                            <Lock className="w-3.5 h-3.5" style={{ color: accentColor }} />
                                            SENHA
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() => setShowRecoverPassword(true)}
                                            className="text-[10px] font-bold hover:underline bg-transparent border-none cursor-pointer"
                                            style={{ color: accentColor }}
                                        >
                                            Esqueceu?
                                        </button>
                                    </div>
                                    <div className="relative">
                                        <input
                                            type={showLoginPassword ? 'text' : 'password'}
                                            className="w-full px-4 py-3 rounded-xl text-sm transition-all focus:outline-none focus:ring-2 pr-10"
                                            style={{
                                                background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                                border: `2px solid ${borderColor}`,
                                                color: textPrimary,
                                                '--tw-ring-color': accentColor,
                                            } as React.CSSProperties}
                                            placeholder="••••••••"
                                            value={loginPassword}
                                            onChange={(e) => setLoginPassword(e.target.value)}
                                            required
                                            disabled={loginLoading}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowLoginPassword(!showLoginPassword)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
                                            style={{ color: textSecondary }}
                                        >
                                            {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loginLoading}
                                    className="w-full py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all hover:scale-[1.02] disabled:opacity-50"
                                    style={{
                                        background: 'linear-gradient(135deg, #f97316, #dc2626)',
                                        color: '#ffffff',
                                        boxShadow: `0 4px 14px #f9731640`,
                                    }}
                                >
                                    {loginLoading ? (
                                        <Spinner size={20} />
                                    ) : (
                                        <>
                                            Entrar
                                            <LogIn className="w-4 h-4" />
                                        </>
                                    )}
                                </button>

                                <div className="relative">
                                    <div className="absolute inset-0 flex items-center">
                                        <div className="w-full border-t" style={{ borderColor: `${borderColor}50` }} />
                                    </div>
                                    <div className="relative flex justify-center text-xs">
                                        <span
                                            className="px-2 text-[9px] font-bold"
                                            style={{
                                                background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
                                                color: textSecondary,
                                            }}
                                        >
                                            Ainda não tem conta?
                                        </span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setIsLogin(false)}
                                    className="w-full py-3.5 rounded-xl font-bold text-sm transition-all hover:scale-[1.02]"
                                    style={{
                                        background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.3)`,
                                        border: `2px solid ${borderColor}`,
                                        color: textSecondary,
                                    }}
                                >
                                    Criar conta grátis
                                </button>
                            </form>
                        ) : (
                            /* FORMULÁRIO DE REGISTRO */
                            <form onSubmit={handleRegister} className="space-y-4">
                                {registerError && (
                                    <div
                                        className="p-3 text-xs font-bold rounded-xl"
                                        style={{
                                            background: '#ef444420',
                                            border: `1px solid #ef444430`,
                                            color: '#ef4444',
                                        }}
                                    >
                                        ⚠️ {registerError}
                                    </div>
                                )}

                                <div className="flex flex-col items-center gap-1.5">
                                    <div className="relative">
                                        <div className="w-20 h-20 rounded-full p-[2px]" style={{ background: accentColor }}>
                                            <div className="w-full h-full rounded-full overflow-hidden bg-white flex items-center justify-center">
                                                {avatarPreview ? (
                                                    <img src={avatarPreview} alt="Foto de perfil" className="w-full h-full object-cover" />
                                                ) : (
                                                    <User className="w-8 h-8" style={{ color: accentColor, opacity: 0.4 }} />
                                                )}
                                            </div>
                                        </div>
                                        <input
                                            type="file"
                                            ref={avatarInputRef}
                                            onChange={handleAvatarChange}
                                            accept="image/*"
                                            style={{ display: 'none' }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => avatarInputRef.current?.click()}
                                            disabled={registerLoading}
                                            className="absolute -bottom-1 -right-1 p-1.5 rounded-full transition-all hover:scale-110"
                                            style={{ background: accentColor, color: '#fff' }}
                                        >
                                            <Camera size={14} />
                                        </button>
                                    </div>
                                    <span className="text-[10px] font-bold" style={{ color: textSecondary }}>
                                        Foto de perfil (obrigatória)
                                    </span>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider flex items-center gap-2" style={{ color: textSecondary }}>
                                        <User className="w-3.5 h-3.5" style={{ color: accentColor }} />
                                        SEU NOME
                                    </label>
                                    <input
                                        type="text"
                                        className="w-full px-4 py-3 rounded-xl text-sm transition-all focus:outline-none focus:ring-2"
                                        style={{
                                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                            border: `2px solid ${borderColor}`,
                                            color: textPrimary,
                                            '--tw-ring-color': accentColor,
                                        } as React.CSSProperties}
                                        placeholder="Como você quer ser chamado?"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        required
                                        disabled={registerLoading}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider flex items-center gap-2" style={{ color: textSecondary }}>
                                        <LinkIcon className="w-3.5 h-3.5" style={{ color: accentColor }} />
                                        SEU LINK
                                    </label>
                                    <div
                                        className="flex items-center rounded-xl transition-all overflow-hidden focus-within:ring-2"
                                        style={{
                                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                            border: `2px solid ${borderColor}`,
                                            '--tw-ring-color': accentColor,
                                        } as React.CSSProperties}
                                    >
                                        <span className="pl-4 pr-1 text-xs font-mono py-3" style={{ color: textSecondary }}>
                                            iuser.com.br/
                                        </span>
                                        <input
                                            type="text"
                                            className="flex-1 py-3 pl-0 pr-4 outline-none text-sm font-mono"
                                            style={{
                                                background: 'transparent',
                                                color: textPrimary,
                                            }}
                                            placeholder="seu-nome"
                                            value={profileSlug}
                                            onChange={(e) => setProfileSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                                            required
                                            disabled={registerLoading}
                                        />
                                    </div>
                                    <p className="text-[10px]" style={{ color: textSecondary }}>
                                        🔗 Seu link público: <span className="font-mono font-bold" style={{ color: accentColor }}>/{profileSlug || "seu-nome"}</span>
                                    </p>
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider flex items-center gap-2" style={{ color: textSecondary }}>
                                        <Mail className="w-3.5 h-3.5" style={{ color: accentColor }} />
                                        E-MAIL
                                    </label>
                                    <input
                                        type="email"
                                        className="w-full px-4 py-3 rounded-xl text-sm transition-all focus:outline-none focus:ring-2"
                                        style={{
                                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                            border: `2px solid ${borderColor}`,
                                            color: textPrimary,
                                            '--tw-ring-color': accentColor,
                                        } as React.CSSProperties}
                                        placeholder="seu@email.com"
                                        value={registerEmail}
                                        onChange={(e) => setRegisterEmail(e.target.value)}
                                        required
                                        disabled={registerLoading}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="text-[10px] font-black uppercase tracking-wider flex items-center gap-2" style={{ color: textSecondary }}>
                                        <IdCard className="w-3.5 h-3.5" style={{ color: accentColor }} />
                                        CPF OU CNPJ
                                    </label>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        className="w-full px-4 py-3 rounded-xl text-sm transition-all focus:outline-none focus:ring-2"
                                        style={{
                                            background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                            border: `2px solid ${borderColor}`,
                                            color: textPrimary,
                                            '--tw-ring-color': accentColor,
                                        } as React.CSSProperties}
                                        placeholder="Só números"
                                        value={cpfCnpj}
                                        onChange={(e) => setCpfCnpj(e.target.value)}
                                        required
                                        disabled={registerLoading}
                                    />
                                    <p className="text-[10px]" style={{ color: textSecondary }}>
                                        Necessário para ativar o plano Pós-pago (sem mensalidade).
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black uppercase tracking-wider flex items-center gap-2" style={{ color: textSecondary }}>
                                            <Lock className="w-3.5 h-3.5" style={{ color: accentColor }} />
                                            SENHA
                                        </label>
                                        <div className="relative">
                                            <input
                                                type={showRegisterPassword ? 'text' : 'password'}
                                                className="w-full px-4 py-3 rounded-xl text-sm transition-all focus:outline-none focus:ring-2 pr-10"
                                                style={{
                                                    background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                                    border: `2px solid ${borderColor}`,
                                                    color: textPrimary,
                                                    '--tw-ring-color': accentColor,
                                                } as React.CSSProperties}
                                                placeholder="••••••••"
                                                value={registerPassword}
                                                onChange={(e) => setRegisterPassword(e.target.value)}
                                                required
                                                disabled={registerLoading}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowRegisterPassword(!showRegisterPassword)}
                                                className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
                                                style={{ color: textSecondary }}
                                            >
                                                {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                            </button>
                                        </div>
                                    </div>

                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black uppercase tracking-wider flex items-center gap-2" style={{ color: textSecondary }}>
                                            <Lock className="w-3.5 h-3.5" style={{ color: accentColor }} />
                                            CONFIRMAR
                                        </label>
                                        <input
                                            type={showRegisterPassword ? 'text' : 'password'}
                                            className="w-full px-4 py-3 rounded-xl text-sm transition-all focus:outline-none focus:ring-2"
                                            style={{
                                                background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.4)`,
                                                border: `2px solid ${borderColor}`,
                                                color: textPrimary,
                                                '--tw-ring-color': accentColor,
                                            } as React.CSSProperties}
                                            placeholder="••••••••"
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            required
                                            disabled={registerLoading}
                                        />
                                    </div>
                                </div>

                                <p className="text-[11px] text-center opacity-70">{DEVICE_SIGNUP_NOTE}</p>
                                <button
                                    type="submit"
                                    disabled={registerLoading || !avatarFile}
                                    className="w-full py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all hover:scale-[1.02] disabled:opacity-50"
                                    style={{
                                        background: 'linear-gradient(135deg, #f97316, #dc2626)',
                                        color: '#ffffff',
                                        boxShadow: `0 4px 14px #f9731640`,
                                    }}
                                >
                                    {registerLoading ? (
                                        <Spinner size={20} />
                                    ) : (
                                        <>
                                            Criar meu perfil
                                            <ArrowRight className="w-4 h-4" />
                                        </>
                                    )}
                                </button>

                                <div className="text-center">
                                    <p className="text-[10px]" style={{ color: textSecondary }}>
                                        Ao criar uma conta, você concorda com nossos{' '}
                                        <a href="/termos" className="font-bold hover:underline" style={{ color: accentColor }}>
                                            Termos de Uso
                                        </a>
                                    </p>
                                </div>

                                <div className="relative">
                                    <div className="absolute inset-0 flex items-center">
                                        <div className="w-full border-t" style={{ borderColor: `${borderColor}50` }} />
                                    </div>
                                    <div className="relative flex justify-center text-xs">
                                        <span
                                            className="px-2 text-[9px] font-bold"
                                            style={{
                                                background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.6)`,
                                                color: textSecondary,
                                            }}
                                        >
                                            Já tem perfil?
                                        </span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setIsLogin(true)}
                                    className="w-full py-3.5 rounded-xl font-bold text-sm transition-all hover:scale-[1.02]"
                                    style={{
                                        background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.3)`,
                                        border: `2px solid ${borderColor}`,
                                        color: textSecondary,
                                    }}
                                >
                                    Fazer login
                                </button>

                                <div
                                    className="rounded-2xl p-4 border"
                                    style={{
                                        background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.2)`,
                                        borderColor: `${borderColor}30`,
                                    }}
                                >
                                    <p className="text-[10px] text-center leading-relaxed" style={{ color: textSecondary }}>
                                        ✨ <span className="font-bold" style={{ color: accentColor }}>Mostre para todos ao redor</span> o que você tem de melhor.<br />
                                        Sua loja, suas vendas, seu sucesso.
                                    </p>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}

export default function LoginAndRegister({ onLoginSuccess, initialMode }: LoginAndRegisterProps) {
    return (
        <Suspense fallback={
            <div
                className="min-h-screen flex items-center justify-center"
                style={{ background: '#000' }}
            >
                <div className="w-8 h-8 border-2 border-orange-200 border-t-orange-500 rounded-full animate-spin" />
            </div>
        }>
            <LoginAndRegisterContent onLoginSuccess={onLoginSuccess} initialMode={initialMode} />
        </Suspense>
    )
}