-- O dono da plataforma deixa de ser um e-mail escrito dentro de funções do banco (08/12/2026).
-- Antes: 'ncastelano@gmail.com' literal em get_active_plan_grants, _actor_status,
-- get_default_upline_id e get_plan_ring_users (e em src/lib/adminAuth.ts).
-- Agora: a tabela platform_owners (uma linha por dono; sem acesso do app) e duas funções:
--   _is_platform_owner_email(e)  -> usada dentro das funções (texto do e-mail vem da tabela)
--   is_platform_owner(user_id)   -> usada pelo servidor (service role) em vez de comparar e-mail
-- Quem é dono se muda com INSERT/DELETE em platform_owners, sem deploy.
-- Rollback: supabase/rollbacks/platform_owner_table_rollback.sql

CREATE TABLE IF NOT EXISTS public.platform_owners (
    user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_owners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_owners FROM PUBLIC, anon, authenticated;

-- Dono atual: o administrador geral (dado, não código).
INSERT INTO public.platform_owners (user_id)
SELECT id FROM auth.users WHERE lower(email) = 'ncastelano@gmail.com'
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public._is_platform_owner_email(p_email text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.platform_owners po
        JOIN auth.users u ON u.id = po.user_id
        WHERE p_email IS NOT NULL AND lower(u.email) = lower(p_email)
    );
$$;
REVOKE ALL ON FUNCTION public._is_platform_owner_email(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_platform_owner(p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT EXISTS (SELECT 1 FROM public.platform_owners WHERE user_id = p_user);
$$;
REVOKE ALL ON FUNCTION public.is_platform_owner(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_owner(uuid) TO service_role;

-- Troca o literal nas funções que o tinham. Cada uma passa pelo mesmo padrão:
--   <expr> = 'ncastelano@gmail.com'  ->  public._is_platform_owner_email(<expr>)
-- Se sobrar qualquer ocorrência, a migração para (nada fica pela metade).
DO $$
DECLARE
    fn text;
    def text;
    new_def text;
    names text[] := ARRAY['get_active_plan_grants', '_actor_status', 'get_default_upline_id', 'get_plan_ring_users'];
    r record;
BEGIN
    FOR r IN
        SELECT p.oid, p.proname
        FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.proname = ANY (names)
          AND p.prosrc LIKE '%ncastelano@gmail.com%'
    LOOP
        def := pg_get_functiondef(r.oid);
        new_def := regexp_replace(
            def,
            '(lower\(u\.email\)|u\.email|v_email)\s*=\s*''ncastelano@gmail\.com''',
            'public._is_platform_owner_email(\1)',
            'g'
        );
        IF new_def LIKE '%ncastelano@gmail.com%' THEN
            RAISE EXCEPTION 'ocorrência do e-mail sobrou em %', r.proname;
        END IF;
        EXECUTE new_def;
        RAISE NOTICE 'dono por tabela em: %', r.proname;
    END LOOP;
END $$;
