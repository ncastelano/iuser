-- Varredura de segurança antes de produção (08/12/2026).
-- 1) TRUNCATE ignora RLS: quem tiver TRUNCATE apaga a tabela inteira. O app nunca trunca.
--    Tira de anon e authenticated em todas as tabelas de public (service_role continua).
-- 2) anon não altera nem apaga linhas diretamente (o app grava como usuário logado; as
--    gravações de visitante passam por funções SECURITY DEFINER com validação).
-- 3) REVOKE ... FROM PUBLIC não tira o EXECUTE que o anon recebe direto: por isso revogamos
--    explicitamente. get_live_location_for é só para quem está logado (localização de perfil
--    visível); get_active_plan_grants fica para usuário logado (useActivePlans), não visitante.
-- 4) Funções de trigger não são chamadas por RPC: nenhum acesso precisa de EXECUTE nelas.
-- Rollback: supabase/rollbacks/security_sweep_grants_rollback.sql

REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM anon;

REVOKE EXECUTE ON FUNCTION public.get_live_location_for(uuid[]) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_active_plan_grants(uuid) FROM anon;

DO $$
DECLARE r record;
BEGIN
    FOR r IN
        SELECT p.oid::regprocedure AS fn
        FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.prorettype = 'trigger'::regtype
    LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.fn);
    END LOOP;
END $$;
