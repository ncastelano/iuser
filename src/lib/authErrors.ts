// Mensagens de erro do login e do cadastro em português. O Supabase devolve o texto em inglês; aqui ele vira
// uma frase que a pessoa entende. O texto original continua no console para quem for investigar.
const TRADUCOES: [RegExp, string][] = [
    [/invalid login credentials/i, 'E-mail ou senha incorretos. Confira e tente de novo.'],
    [/email not confirmed/i, 'Confirme seu e-mail antes de entrar. O link de confirmação está na sua caixa de entrada.'],
    [/user already registered|already been registered|already exists/i, 'Já existe uma conta com este e-mail. Tente entrar.'],
    [/password should be at least/i, 'A senha precisa ter pelo menos 6 caracteres.'],
    [/new password should be different/i, 'A nova senha precisa ser diferente da anterior.'],
    [/weak password|known to be weak|pwned/i, 'Escolha uma senha mais difícil de adivinhar.'],
    [/unable to validate email address|invalid format|email address .* is invalid/i, 'Esse e-mail não está em um formato válido.'],
    [/email link is invalid or has expired|otp_expired|token has expired/i, 'Este link expirou ou já foi usado. Peça um novo.'],
    [/rate limit|too many requests|over_email_send_rate_limit|over_request_rate_limit/i, 'Muitas tentativas. Espere alguns minutos e tente de novo.'],
    [/for security purposes, you can only request this after (\d+) seconds?/i, 'Por segurança, espere alguns segundos e tente de novo.'],
    [/signups? (are )?not allowed|signup_disabled/i, 'O cadastro está indisponível no momento. Tente mais tarde.'],
    [/failed to fetch|network|fetch failed|load failed/i, 'Sem conexão com o iUser. Confira a internet e tente de novo.'],
]

export function traduzirErroAuth(mensagem: string | null | undefined, padrao = 'Não foi possível concluir agora. Tente de novo.'): string {
    if (!mensagem) return padrao
    for (const [padrao_, texto] of TRADUCOES) {
        if (padrao_.test(mensagem)) return texto
    }
    if (typeof console !== 'undefined') console.warn('[auth] erro sem tradução:', mensagem)
    return padrao
}
