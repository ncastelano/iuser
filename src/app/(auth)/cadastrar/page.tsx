// app/(auth)/register/page.tsx

'use client'

import { cropOnPick } from '@/lib/imageCrop'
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
  AlertCircle,
  Briefcase,
  BookOpen,
  ShoppingCart,
  Share2,
  Compass,
  TrendingUp,
  Gauge,
  Percent,
  Home,
  Camera,
  IdCard,
  Car,
  ArrowLeft,
} from 'lucide-react'
import { Spinner } from '@/components/Spinner'
import { toast } from '@/lib/toast'
import { checkSlugAvailability, sanitizeSlug, RESERVED_SLUGS } from '@/lib/slugUtils'
import { getDeviceId } from '@/lib/deviceId'
import { isCpfCnpjTaken, CPF_CNPJ_TAKEN_MESSAGE } from '@/lib/checkCpfCnpjAvailable'

import { saveOwnProfile } from '@/lib/saveOwnProfile'
import { safeInternalPath } from '@/lib/safeRedirect'
import { signUpWithDevice, DEVICE_SIGNUP_NOTE } from '@/lib/signupDevice'
function RegisterContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  // depois de criar a conta vai para onde a pessoa queria (ex.: criar a loja, cadastrar o veículo); só caminho interno
  const afterSignup = safeInternalPath(searchParams.get('redirect'))
  const { colors } = useTheme()
  const surfaceRgb = hexToRgb(colors.surface)

  const [name, setName] = useState('')
  const [profileSlug, setProfileSlug] = useState('')
  const [email, setEmail] = useState('')
  const [cpfCnpj, setCpfCnpj] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [registered, setRegistered] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  // O link acompanha o nome enquanto a pessoa não mexer nele; depois que ela edita, deixamos em paz.
  const [slugTouched, setSlugTouched] = useState(false)
  const [slugState, setSlugState] = useState<'idle' | 'checking' | 'ok' | 'taken'>('idle')
  const [slugMessage, setSlugMessage] = useState<string | null>(null)
  const [slugSuggestions, setSlugSuggestions] = useState<string[]>([])
  const [slugSimilar, setSlugSimilar] = useState<string[]>([])
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]
    if (!picked) return
    const file = await cropOnPick(picked, 'avatar')   // recorte da foto já na escolha
    setAvatarFile(file)
    const reader = new FileReader()
    reader.onloadend = () => setAvatarPreview(reader.result as string)
    reader.readAsDataURL(file)
  }

  const profileSlugRef = useRef<string>('')

  const accentColor = colors.accent
  const textPrimary = colors.textPrimary
  const textSecondary = colors.textSecondary
  const borderColor = colors.border

  // Disponibilidade do link: se já existir (perfil, loja ou palavra reservada) — ou se houver links PARECIDOS
  // (o mesmo texto sem hífen, ou começando igual) — mostra o aviso e sugestões livres
  useEffect(() => {
    const slug = profileSlug.trim()
    if (!slug) {
      setSlugState('idle')
      setSlugMessage(null)
      setSlugSuggestions([])
      setSlugSimilar([])
      return
    }
    setSlugState('checking')
    let cancelled = false
    const timer = setTimeout(async () => {
      const noHyphen = slug.replace(/-/g, '')
      const [result, profs, stores] = await Promise.all([
        checkSlugAvailability(slug, { skipProductCheck: true }),
        supabase.from('profiles').select('profileSlug').or(`profileSlug.ilike.${noHyphen}*,profileSlug.ilike.${slug}*`).limit(5),
        supabase.from('stores').select('storeSlug').or(`storeSlug.ilike.${noHyphen}*,storeSlug.ilike.${slug}*`).limit(5),
      ])
      if (cancelled) return
      const similar = Array.from(new Set([
        ...(profs.data || []).map((r: any) => r.profileSlug as string),
        ...(stores.data || []).map((r: any) => r.storeSlug as string),
      ])).filter((x) => x && x !== slug).slice(0, 3)
      setSlugSimilar(similar)

      if (result.available) {
        setSlugState('ok')
        setSlugMessage(null)
      } else {
        setSlugState('taken')
        setSlugMessage(result.message || 'Este link já está em uso.')
      }
      if (result.available && similar.length === 0) {
        setSlugSuggestions([])
        return
      }

      // Sugestões livres: sem hífen, inicial do sobrenome, nome+sobrenome colado e números (-1, -2...).
      // Tudo conferido de uma vez só (uma consulta por tabela), não uma sugestão por vez.
      const parts = sanitizeSlug(name).split('-').filter(Boolean)
      const candidates = Array.from(new Set([
        noHyphen,
        parts.length > 1 ? `${parts[0]}-${parts[parts.length - 1][0]}` : '',
        parts.length > 1 ? `${parts[0]}${parts[parts.length - 1]}` : '',
        ...[1, 2, 3, 4, 5, 6].map((n) => `${slug}-${n}`),
      ])).filter((c) => c && c !== slug && !similar.includes(c) && !RESERVED_SLUGS.has(c))
      const [takenProfs, takenStores] = await Promise.all([
        supabase.from('profiles').select('profileSlug').in('profileSlug', candidates),
        supabase.from('stores').select('storeSlug').in('storeSlug', candidates),
      ])
      if (cancelled) return
      const taken = new Set([
        ...(takenProfs.data || []).map((r: any) => r.profileSlug as string),
        ...(takenStores.data || []).map((r: any) => r.storeSlug as string),
      ])
      setSlugSuggestions(candidates.filter((c) => !taken.has(c)).slice(0, 5))
    }, 500)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [profileSlug, name])

  // O que é OBRIGATÓRIO, na ordem em que aparece na tela. Ao tocar em "Criar minha conta" a página rola até o primeiro que
  // falta, marca o campo em vermelho e diz o que fazer (nada de botão desligado sem explicação).
  type FieldKey = 'foto' | 'nome' | 'link' | 'email' | 'cpf' | 'senha' | 'confirmar'
  const [invalid, setInvalid] = useState<{ key: FieldKey; message: string } | null>(null)
  const cpfDigits = cpfCnpj.replace(/\D/g, '').length
  const missing: { key: FieldKey; label: string; message: string }[] = [
    !avatarFile && { key: 'foto' as const, label: 'Foto', message: 'Toque no círculo e escolha uma foto sua.' },
    name.trim().length < 2 && { key: 'nome' as const, label: 'Nome', message: 'Escreva como você quer ser chamado.' },
    (!/^[a-z0-9-]+$/.test(profileSlug) || slugState === 'taken') && { key: 'link' as const, label: 'Link', message: slugState === 'taken' ? 'Esse link já existe. Escolha outro (veja as sugestões).' : 'Escolha o seu link: só letras minúsculas, números e hífen.' },
    !/\S+@\S+\.\S+/.test(email) && { key: 'email' as const, label: 'E-mail', message: 'Escreva um e-mail válido.' },
    ![11, 14].includes(cpfDigits) && { key: 'cpf' as const, label: 'CPF/CNPJ', message: 'Escreva o CPF (11 números) ou o CNPJ (14 números).' },
    password.length < 6 && { key: 'senha' as const, label: 'Senha', message: 'A senha precisa ter pelo menos 6 caracteres.' },
    (confirmPassword.length === 0 || password !== confirmPassword) && { key: 'confirmar' as const, label: 'Confirmar senha', message: 'Repita a mesma senha.' },
  ].filter(Boolean) as { key: FieldKey; label: string; message: string }[]
  const showMissing = (key: FieldKey, message: string) => {
    setInvalid({ key, message })
    const el = document.getElementById(`campo-${key}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setTimeout(() => (el?.querySelector('input:not([type=file])') as HTMLInputElement | null)?.focus({ preventScroll: true }), 350)
  }
  // o aviso do campo some assim que ele fica certo
  useEffect(() => {
    if (invalid && !missing.some((m) => m.key === invalid.key) && invalid.key !== 'cpf' && invalid.key !== 'link') setInvalid(null)
  })
  const isBad = (k: FieldKey) => invalid?.key === k
  // o próximo passo, quando a pessoa veio de "Criar minha loja" ou "Ser motorista"
  const nextStep = afterSignup.startsWith('/criar-loja') ? { icon: Store, text: 'Depois de criar a conta você já cadastra a sua loja.' }
    : afterSignup.startsWith('/canal-do-motorista') ? { icon: Car, text: 'Depois de criar a conta você já cadastra o seu veículo.' }
    : null

  // Item da lista de obrigatoriedades (mesmo desenho do "Criar loja"): verde = ok, vermelho = falta
  const rule = (label: string, ok: boolean) => (
    <span key={label} className="flex items-center gap-1">
      {ok ? <CheckCircle2 className="w-3 h-3 text-green-500" /> : <AlertCircle className="w-3 h-3 text-red-400" />}
      {label}
    </span>
  )

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    // o que falta, NA ORDEM da tela: rola até o primeiro, marca o campo e diz o que fazer
    const firstMissing = missing[0]
    if (firstMissing) {
      setLoading(false)
      showMissing(firstMissing.key, firstMissing.message)
      return
    }
    const cleanCpfCnpj = cpfCnpj.replace(/\D/g, '')

    try {
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('id')
        .eq('profileSlug', profileSlug)
        .maybeSingle()

      if (existingProfile) {
        setLoading(false)
        showMissing('link', 'Este link já está em uso por outra pessoa. Escolha outro.')
        return
      }

      if (await isCpfCnpjTaken(cleanCpfCnpj)) {
        setLoading(false)
        showMissing('cpf', CPF_CNPJ_TAKEN_MESSAGE)
        return
      }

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

      // Quem entra direto (sem link de convite de ninguém) vira indicado
      // do admin por padrão — assim toda conta cadastrada tem um upline.
      if (!uplineId) {
        const { data: defaultUpline } = await supabase.rpc('get_default_upline_id')
        if (defaultUpline) uplineId = defaultUpline as string
      }

      const { data: authData, error: authError } = await signUpWithDevice(supabase, {
        email,
        password,
        options: {
          data: {
            name: name,
          }
        }
      })

      if (authError) throw authError
      if (!authData.user) throw new Error('Usuário não criado')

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

      const profileData = {
        id: authData.user.id,
        name: name,
        profileSlug: profileSlug,
        upline_id: uplineId,
        email: email,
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

      try {
        await fetch('/api/clear-referral-cookie', { method: 'POST' })
      } catch (error) {
        console.error('Erro ao limpar cookie:', error)
      }

      const { error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (loginError) {
        console.error('Erro ao fazer login automático:', loginError)
        toast.error('Conta criada, mas não foi possível fazer login automático. Faça login manualmente.')
        setRegistered(true)
        return
      }

      // Ativa o plano Pós-pago automaticamente — todo mundo já começa
      // nele, sem precisar passar por /planos antes de criar loja ou
      // ativar motorista/prestador.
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
      }

      setRegistered(true)
      toast.success('🎉 Conta criada com sucesso!')
      window.scrollTo({ top: 0, behavior: 'smooth' })

    } catch (err: any) {
      console.error('❌ Erro no registro:', err)
      setError(err.message || 'Erro ao criar conta. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!registered) return

    const timer = setTimeout(() => {
      window.location.href = afterSignup
    }, 2000)

    return () => clearTimeout(timer)
  }, [registered])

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
              WebkitBackdropFilter: 'blur(12px)',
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
                window.location.href = afterSignup
              }}
              className="w-full mt-6 py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all hover:scale-[1.02]"
              style={{
                background: 'linear-gradient(135deg, #f97316, #dc2626)',
                color: '#ffffff',
                boxShadow: `0 4px 14px #f9731640`,
              }}
            >
              <User className="w-4 h-4" />
              Ir para o início
            </button>

            <button
              onClick={() => router.push(afterSignup === '/' ? '/login' : `/login?redirect=${encodeURIComponent(afterSignup)}`)}
              className="w-full mt-3 py-3.5 rounded-xl font-bold text-sm transition-all hover:scale-[1.02]"
              style={{
                background: `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, 0.3)`,
                border: `2px solid ${borderColor}`,
                color: textSecondary,
              }}
            >
              Fazer login
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Desenho da 3.0 (como a home): cartões sólidos, cantos grandes, laranja sólido, sem vidro nem degradê
  const ORANGE = '#f97316'
  const RED = '#ef4444'
  const card = { background: colors.surface, border: `1px solid ${borderColor}` }
  const fieldStyle = (k: FieldKey) => ({
    background: colors.background,
    border: `1.5px solid ${isBad(k) ? RED : borderColor}`,
    color: textPrimary,
  }) as React.CSSProperties
  const inputCls = 'w-full h-12 px-4 rounded-2xl text-[15px] outline-none transition focus:border-[#f97316]'
  const Label = ({ k, children }: { k: FieldKey; children: React.ReactNode }) => (
    <label htmlFor={`in-${k}`} className="block text-[12px] font-black mb-1.5" style={{ color: isBad(k) ? RED : textPrimary }}>{children}</label>
  )
  const Hint = ({ k }: { k: FieldKey }) => isBad(k) ? (
    <p className="mt-1.5 text-[12px] font-bold flex items-center gap-1" style={{ color: RED }}><AlertCircle size={13} /> {invalid?.message}</p>
  ) : null

  return (
    <div className="min-h-screen pb-24" style={{ background: colors.background }}>
      <form onSubmit={handleRegister} noValidate className="w-full max-w-md mx-auto px-3 pt-3 flex flex-col gap-3">
        <MaintenanceCard />

        {/* Topo: voltar, título e o próximo passo */}
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))} aria-label="Voltar"
            className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-90" style={{ background: `${borderColor}40`, color: textPrimary }}>
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-[20px] font-black leading-tight" style={{ color: textPrimary }}>Criar conta</h1>
            <p className="text-[12.5px]" style={{ color: textSecondary }}>Grátis, leva um minuto</p>
          </div>
          <span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: ORANGE }}>
            <img src="/logotransparente.png" alt="iUser" className="w-6 h-6 object-contain" />
          </span>
        </div>

        {nextStep && (
          <div className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5" style={{ background: `${ORANGE}14`, border: `1px solid ${ORANGE}40` }}>
            <nextStep.icon size={18} style={{ color: ORANGE }} className="flex-shrink-0" />
            <p className="text-[12.5px] font-bold" style={{ color: textPrimary }}>{nextStep.text}</p>
          </div>
        )}

        {error && (
          <div className="rounded-2xl px-3 py-2.5 text-[12.5px] font-bold flex items-start gap-2" style={{ background: `${RED}14`, border: `1px solid ${RED}40`, color: RED }}>
            <AlertCircle size={15} className="flex-shrink-0 mt-px" /> <span>{error}</span>
          </div>
        )}

        {/* Você: foto e nome lado a lado, e o link */}
        <section className="rounded-[28px] p-4 flex flex-col gap-3.5" style={card}>
          <div className="flex items-start gap-3">
            <div id="campo-foto" className="flex flex-col items-center gap-1 flex-shrink-0">
              <button type="button" onClick={() => avatarInputRef.current?.click()} disabled={loading} aria-label="Escolher foto de perfil"
                className="relative w-[72px] h-[72px] rounded-full transition active:scale-95"
                style={{ border: `2px ${avatarPreview ? 'solid' : 'dashed'} ${isBad('foto') ? RED : ORANGE}`, background: `${ORANGE}0d` }}>
                <span className="absolute inset-[3px] rounded-full overflow-hidden flex items-center justify-center">
                  {avatarPreview ? <img src={avatarPreview} alt="Foto de perfil" className="w-full h-full object-cover" /> : <User size={28} style={{ color: ORANGE, opacity: 0.55 }} />}
                </span>
                <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff', border: `2px solid ${colors.surface}` }}>
                  <Camera size={13} />
                </span>
              </button>
              <input type="file" ref={avatarInputRef} onChange={handleAvatarChange} accept="image/*" style={{ display: 'none' }} />
              <span className="text-[11px] font-black" style={{ color: isBad('foto') ? RED : textSecondary }}>Sua foto</span>
            </div>
            <div id="campo-nome" className="flex-1 min-w-0">
              <Label k="nome">Nome</Label>
              <input id="in-nome" type="text" className={inputCls} style={fieldStyle('nome')} placeholder="Como você quer ser chamado?"
                value={name} disabled={loading} autoComplete="name"
                onChange={(e) => { setName(e.target.value); if (!slugTouched) setProfileSlug(sanitizeSlug(e.target.value)) }} />
              <Hint k="nome" />
            </div>
          </div>
          {isBad('foto') && <p className="-mt-1 text-[12px] font-bold flex items-center gap-1" style={{ color: RED }}><AlertCircle size={13} /> {invalid?.message}</p>}

          <div id="campo-link">
            <Label k="link">Seu link</Label>
            <div className="flex items-center h-12 rounded-2xl overflow-hidden transition focus-within:border-[#f97316]" style={fieldStyle('link')}>
              <span className="pl-4 text-[14px] font-mono flex-shrink-0" style={{ color: textSecondary }}>iuser.com.br/</span>
              <input id="in-link" type="text" className="flex-1 min-w-0 h-full pr-4 bg-transparent outline-none text-[14px] font-mono" style={{ color: textPrimary }}
                placeholder="seu-nome" value={profileSlug} disabled={loading} autoCapitalize="none"
                onChange={(e) => { setSlugTouched(true); setProfileSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')) }} />
              {slugState === 'ok' && <CheckCircle2 size={18} className="mr-3 flex-shrink-0 text-green-500" />}
            </div>
            {slugState === 'checking' && <p className="mt-1.5 text-[11.5px]" style={{ color: textSecondary }}>Conferindo…</p>}
            <Hint k="link" />
            {!isBad('link') && slugState === 'taken' && <p className="mt-1.5 text-[12px] font-bold" style={{ color: RED }}>{slugMessage}</p>}
            {slugState !== 'taken' && slugSimilar.length > 0 && (
              <p className="mt-1.5 text-[11.5px]" style={{ color: textSecondary }}>Já existem parecidos: {slugSimilar.map((x) => `/${x}`).join(', ')}.</p>
            )}
            {slugSuggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {slugSuggestions.map((sug) => (
                  <button key={sug} type="button" onClick={() => { setSlugTouched(true); setProfileSlug(sug) }}
                    className="h-8 px-3 rounded-full text-[12px] font-mono font-bold transition active:scale-95" style={{ background: `${ORANGE}14`, border: `1px solid ${ORANGE}40`, color: ORANGE }}>
                    /{sug}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Acesso: e-mail, CPF/CNPJ e senha */}
        <section className="rounded-[28px] p-4 flex flex-col gap-3.5" style={card}>
          <div id="campo-email">
            <Label k="email">E-mail</Label>
            <input id="in-email" type="email" className={inputCls} style={fieldStyle('email')} placeholder="seu@email.com"
              value={email} onChange={(e) => setEmail(e.target.value)} disabled={loading} autoComplete="email" autoCapitalize="none" />
            <Hint k="email" />
          </div>
          <div id="campo-cpf">
            <Label k="cpf">CPF ou CNPJ</Label>
            <input id="in-cpf" type="text" inputMode="numeric" className={inputCls} style={fieldStyle('cpf')} placeholder="Só números"
              value={cpfCnpj} onChange={(e) => { setCpfCnpj(e.target.value); if (invalid?.key === 'cpf') setInvalid(null) }} disabled={loading} />
            {isBad('cpf') ? <Hint k="cpf" /> : <p className="mt-1.5 text-[11.5px]" style={{ color: textSecondary }}>Para usar o plano Pós-pago, sem mensalidade.</p>}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div id="campo-senha" className="min-w-0">
              <Label k="senha">Senha</Label>
              <div className="relative">
                <input id="in-senha" type={showPassword ? 'text' : 'password'} className={`${inputCls} pr-10`} style={fieldStyle('senha')} placeholder="6 ou mais"
                  value={password} onChange={(e) => setPassword(e.target.value)} disabled={loading} autoComplete="new-password" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: textSecondary }}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
            <div id="campo-confirmar" className="min-w-0">
              <Label k="confirmar">Repita a senha</Label>
              <div className="relative">
                <input id="in-confirmar" type={showConfirm ? 'text' : 'password'} className={`${inputCls} pr-10`} style={fieldStyle('confirmar')} placeholder="A mesma"
                  value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={loading} autoComplete="new-password" />
                <button type="button" onClick={() => setShowConfirm(!showConfirm)} aria-label={showConfirm ? 'Ocultar a senha repetida' : 'Mostrar a senha repetida'}
                  className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: textSecondary }}>
                  {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
          </div>
          {(isBad('senha') || isBad('confirmar')) && <p className="-mt-1.5 text-[12px] font-bold flex items-center gap-1" style={{ color: RED }}><AlertCircle size={13} /> {invalid?.message}</p>}
        </section>

        {/* Criar: o botão sempre funciona e leva ao que falta */}
        <div className="flex flex-col gap-2 pt-1">
          {missing.length > 0 && (
            <p className="text-[12px] text-center" style={{ color: textSecondary }}>
              Falta: <span className="font-bold" style={{ color: textPrimary }}>{missing.map((m) => m.label).join(' · ')}</span>
            </p>
          )}
          <button type="submit" disabled={loading}
            className="w-full h-12 rounded-full font-black text-[15px] flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-60"
            style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' }}>
            {loading ? <Spinner size={20} /> : <>Criar minha conta <ArrowRight size={17} /></>}
          </button>
          <p className="text-[11.5px] text-center" style={{ color: textSecondary }}>
            Ao criar a conta você concorda com os <a href="/termos" className="font-bold underline" style={{ color: ORANGE }}>Termos de Uso</a>.
          </p>
          <p className="text-[11.5px] text-center" style={{ color: textSecondary }}>{DEVICE_SIGNUP_NOTE}</p>
          <p className="text-[13px] text-center pt-1" style={{ color: textSecondary }}>
            Já tem conta?{' '}
            <button type="button" onClick={() => router.push(afterSignup === '/' ? '/login' : `/login?redirect=${encodeURIComponent(afterSignup)}`)} className="font-black" style={{ color: ORANGE }}>Entrar</button>
          </p>
        </div>
      </form>
    </div>
  )
}

export default function Register() {
  return (
    <Suspense fallback={
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: '#000' }}
      >
        <div className="text-center">
          <Spinner size={48} color="#f97316" className="mx-auto mb-4" />
          <p className="text-sm font-bold" style={{ color: '#ffffff' }}>Carregando...</p>
        </div>
      </div>
    }>
      <RegisterContent />
    </Suspense>
  )
}