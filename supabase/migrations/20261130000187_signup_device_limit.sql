-- iUser Conquistas, etapa 1 — UMA CONTA POR APARELHO (contra fazenda de contas falsas)
--
-- O app cria um código aleatório para o aparelho (fica guardado no navegador/app; não é número de telefone nem dado pessoal) e o
-- manda junto ao criar a conta (raw_user_meta_data.device_id). O banco guarda só o HASH (sha256) desse código.
--   • Criar conta: se o aparelho já criou o número máximo de contas (padrão 1), a criação é RECUSADA (gatilho em auth.users).
--     O app pergunta antes (signup_device_allowed) para mostrar a explicação em vez do erro cru.
--   • Entrar na conta: o app registra o aparelho (register_my_device), assim o banco sabe que duas contas usam o mesmo aparelho.
--   • Convite: convidado que usa o mesmo aparelho de quem convidou NÃO dá pontos (_same_device, usado na 20261130000188).
-- Isentos: aparelhos usados pelo dono do iUser (get_default_upline_id) ou por quem tem status Administrador (nível 4) — para
-- cadastrar lojas e pessoas presencialmente. Criar conta sem o código (scripts, versões antigas do app) continua funcionando.
-- LIMITE HONESTO: o código vive no aparelho; quem limpa os dados do navegador, usa aba anônima ou outro navegador ganha código novo.
-- Por isso esta regra é a 1ª barreira; a principal é o convite só contar com atividade real (20261130000188).
-- Liga/desliga e limite: signup_device_settings (sem tela por enquanto; virá no painel do Conquistas).
-- Rollback: supabase/rollbacks/signup_device_limit_rollback.sql

CREATE TABLE IF NOT EXISTS public.account_devices (
    user_id     uuid NOT NULL,
    device_hash text NOT NULL CHECK (device_hash ~ '^[0-9a-f]{64}$'),
    signup      boolean NOT NULL DEFAULT false,
    first_seen  timestamptz NOT NULL DEFAULT now(),
    last_seen   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, device_hash)
);
CREATE INDEX IF NOT EXISTS account_devices_hash_idx ON public.account_devices (device_hash);
ALTER TABLE public.account_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_devices FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.signup_device_settings (
    id                  int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled             boolean NOT NULL DEFAULT true,
    max_accounts        int NOT NULL DEFAULT 1 CHECK (max_accounts BETWEEN 1 AND 20),
    updated_at          timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.signup_device_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.signup_device_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.signup_device_settings FROM PUBLIC, anon, authenticated;

-- Código do aparelho (uuid gerado pelo app) → hash. Qualquer outra coisa vira NULL (não conta).
CREATE OR REPLACE FUNCTION public._device_hash(p_device text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE WHEN p_device ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN encode(sha256(convert_to(lower(p_device), 'UTF8')), 'hex') END
$$;

-- Aparelho do dono do iUser ou de um Administrador: sem limite.
CREATE OR REPLACE FUNCTION public._device_exempt(p_hash text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.account_devices d
        LEFT JOIN public.profiles p ON p.id = d.user_id
        LEFT JOIN public.user_statuses s ON s.id = p.status_id
        WHERE d.device_hash = p_hash
          AND (d.user_id = public.get_default_upline_id() OR COALESCE(s.level, 0) >= 4)
    )
$$;

-- Quantas contas que ainda existem foram CRIADAS neste aparelho.
CREATE OR REPLACE FUNCTION public._device_signup_count(p_hash text)
RETURNS int
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $$
    SELECT count(DISTINCT d.user_id)::int FROM public.account_devices d JOIN auth.users u ON u.id = d.user_id
    WHERE d.device_hash = p_hash AND d.signup
$$;

CREATE OR REPLACE FUNCTION public._device_allows_signup(p_hash text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT p_hash IS NULL
        OR NOT COALESCE((SELECT enabled FROM public.signup_device_settings WHERE id = 1), true)
        OR public._device_exempt(p_hash)
        OR public._device_signup_count(p_hash) < COALESCE((SELECT max_accounts FROM public.signup_device_settings WHERE id = 1), 1)
$$;

-- Gatilho ANTES de criar a conta: tira o código do aparelho dos metadados (não fica guardado na conta), recusa se o aparelho
-- já passou do limite e registra o aparelho da conta nova.
CREATE OR REPLACE FUNCTION public.auth_users_device_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_hash text;
BEGIN
    -- O serviço de login cria a conta e logo depois regrava os metadados (com o código que ele recebeu): por isso o código
    -- também é tirado em toda atualização. O limite só é conferido na criação.
    IF TG_OP = 'UPDATE' THEN
        IF NEW.raw_user_meta_data ? 'device_id' THEN
            NEW.raw_user_meta_data := NEW.raw_user_meta_data - 'device_id';
        END IF;
        RETURN NEW;
    END IF;
    v_hash := public._device_hash(NEW.raw_user_meta_data->>'device_id');
    IF NEW.raw_user_meta_data ? 'device_id' THEN
        NEW.raw_user_meta_data := NEW.raw_user_meta_data - 'device_id';
    END IF;
    IF v_hash IS NULL THEN
        RETURN NEW;
    END IF;
    IF NOT public._device_allows_signup(v_hash) THEN
        RAISE EXCEPTION 'device_limit: este aparelho já criou uma conta no iUser' USING ERRCODE = '23514', HINT = 'device_limit';
    END IF;
    INSERT INTO public.account_devices (user_id, device_hash, signup) VALUES (NEW.id, v_hash, true)
    ON CONFLICT (user_id, device_hash) DO UPDATE SET signup = true, last_seen = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS auth_users_device_guard ON auth.users;
CREATE TRIGGER auth_users_device_guard
    BEFORE INSERT OR UPDATE OF raw_user_meta_data ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.auth_users_device_guard();

-- Contas criadas antes desta correção: tira o código que ficou nos metadados.
UPDATE auth.users SET raw_user_meta_data = raw_user_meta_data - 'device_id' WHERE raw_user_meta_data ? 'device_id';

-- O app pergunta ANTES de criar a conta, para explicar a regra em vez de mostrar erro (só sim/não; nada sobre as contas).
CREATE OR REPLACE FUNCTION public.signup_device_allowed(p_device text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$ SELECT public._device_allows_signup(public._device_hash(p_device)) $$;

-- Ao entrar na conta: registra o aparelho da pessoa (para a regra do convite). Só a própria pessoa, só o próprio registro.
CREATE OR REPLACE FUNCTION public.register_my_device(p_device text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_hash text := public._device_hash(p_device);
BEGIN
    IF auth.uid() IS NULL OR v_hash IS NULL THEN RETURN; END IF;
    INSERT INTO public.account_devices (user_id, device_hash) VALUES (auth.uid(), v_hash)
    ON CONFLICT (user_id, device_hash) DO UPDATE SET last_seen = now();
END;
$$;

-- Duas contas já usaram o mesmo aparelho?
CREATE OR REPLACE FUNCTION public._same_device(p_a uuid, p_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.account_devices a JOIN public.account_devices b ON b.device_hash = a.device_hash
        WHERE a.user_id = p_a AND b.user_id = p_b
    )
$$;

REVOKE ALL ON FUNCTION public._device_exempt(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._device_signup_count(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._device_allows_signup(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.auth_users_device_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._same_device(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.signup_device_allowed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.signup_device_allowed(text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.register_my_device(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_my_device(text) TO authenticated;
