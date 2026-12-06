// src/lib/signupDevice.ts
//
// UMA CONTA POR APARELHO (iUser Conquistas, etapa 1; migration 20261130000187_signup_device_limit).
// O app cria um código aleatório para o aparelho (não é telefone nem dado pessoal), guarda no navegador/app e manda junto ao criar
// a conta. Quem decide é o BANCO (gatilho em auth.users): aqui só perguntamos antes, para explicar a regra em vez de mostrar erro.
// Toda tela que cria conta usa signUpWithDevice no lugar de supabase.auth.signUp.
import { AuthError, type AuthResponse, type SignUpWithPasswordCredentials, type SupabaseClient } from '@supabase/supabase-js'

const KEY = 'iuser_device_id'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const DEVICE_SIGNUP_NOTE = 'Cada aparelho pode criar uma conta no iUser. Se já existe uma conta criada neste aparelho, entre nela.'
export const DEVICE_LIMIT_MESSAGE = 'Este aparelho já criou uma conta no iUser. Cada aparelho pode criar uma conta: entre na conta que já existe.'

export const isDeviceId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

function readCookie(): string | null {
    try {
        const m = document.cookie.match(new RegExp(`(?:^|; )${KEY}=([^;]+)`))
        return m ? decodeURIComponent(m[1]) : null
    } catch { return null }
}

/** Código do aparelho (cria na 1ª vez). Guardado no armazenamento do navegador e em um cookie de 1 ano. */
export function getDeviceId(): string | null {
    if (typeof window === 'undefined') return null
    try {
        let id: string | null = null
        try { id = window.localStorage.getItem(KEY) } catch { /* armazenamento bloqueado */ }
        if (!isDeviceId(id)) id = readCookie()
        if (!isDeviceId(id)) id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : null
        if (!isDeviceId(id)) return null
        try { window.localStorage.setItem(KEY, id) } catch { /* ok */ }
        try { document.cookie = `${KEY}=${encodeURIComponent(id)}; max-age=31536000; path=/; samesite=lax` } catch { /* ok */ }
        return id
    } catch { return null }
}

const limitResponse = (): AuthResponse => ({ data: { user: null, session: null }, error: new AuthError(DEVICE_LIMIT_MESSAGE, 409, 'device_limit') })

async function deviceAllowed(client: SupabaseClient, id: string): Promise<boolean | null> {
    try {
        const { data, error } = await client.rpc('signup_device_allowed', { p_device: id })
        if (error || typeof data !== 'boolean') return null
        return data
    } catch { return null }
}

/** Igual a supabase.auth.signUp, com a regra do aparelho. Mesma entrada e mesma resposta. */
export async function signUpWithDevice(client: SupabaseClient, params: SignUpWithPasswordCredentials): Promise<AuthResponse> {
    const id = getDeviceId()
    if (id && (await deviceAllowed(client, id)) === false) return limitResponse()
    const options = (params as { options?: { data?: Record<string, unknown> } }).options || {}
    const withDevice = {
        ...params,
        options: { ...options, data: { ...(options.data || {}), ...(id ? { device_id: id } : {}) } },
    } as SignUpWithPasswordCredentials
    const res = await client.auth.signUp(withDevice)
    // O banco recusou no último instante (o aparelho encheu entre a pergunta e a criação): explica em vez do erro cru.
    if (res.error && id && /database error/i.test(res.error.message) && (await deviceAllowed(client, id)) === false) return limitResponse()
    return res
}

/** Depois de entrar: registra o aparelho na conta (o convite feito no mesmo aparelho não pontua). Uma vez por sessão. */
export async function registerMyDevice(client: SupabaseClient, userId: string): Promise<void> {
    if (typeof window === 'undefined' || !userId) return
    const flag = `iuser_device_registered_${userId}`
    try { if (window.sessionStorage.getItem(flag)) return } catch { /* ok */ }
    const id = getDeviceId()
    if (!id) return
    try {
        const { error } = await client.rpc('register_my_device', { p_device: id })
        if (!error) { try { window.sessionStorage.setItem(flag, '1') } catch { /* ok */ } }
    } catch { /* sem a função no banco: só não registra */ }
}
