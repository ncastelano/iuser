-- Auditoria de 30/11/2026, item M2: qualquer pessoa (até sem login) gravava linhas em tabelas de visita sem limite,
-- por políticas de INSERT com condição sempre verdadeira (true) em site_visits, profile_views, profile_visits,
-- store_views e store_visits. Agora:
--   · o registro de visitas de loja e perfil já passa por record_store_visit / record_profile_visit (SECURITY DEFINER,
--     com limite de tempo entre visitas) — as políticas abertas saem;
--   · a página vista (site_visits) passa a ser gravada por record_site_visit, que valida o caminho, o tamanho do id
--     anônimo e limita gravações por visitante anônimo e por pessoa logada na hora;
--   · tabelas legadas sem uso (profile_views, store_views) ficam sem INSERT para o app.
-- Rollback: supabase/rollbacks/visit_inserts_closed_rollback.sql · Cenários: supabase/tests/visit_inserts_scenarios.sql

CREATE OR REPLACE FUNCTION public.record_site_visit(p_path text, p_anonymous_id text DEFAULT NULL, p_referrer text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_anon text := left(NULLIF(trim(p_anonymous_id), ''), 64);
    v_path text := left(COALESCE(p_path, ''), 300);
    v_recent int;
BEGIN
    IF v_path = '' OR left(v_path, 1) <> '/' THEN RETURN false; END IF;
    -- site_visits.anonymous_id é UUID: id que não for UUID é recusado (anônimo) ou trocado por um novo (logado)
    IF v_anon IS NOT NULL AND v_anon !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        IF v_uid IS NULL THEN RETURN false; END IF;
        v_anon := NULL;
    END IF;
    IF v_uid IS NULL AND v_anon IS NULL THEN RETURN false; END IF;

    -- teto por hora: 200 para um visitante anônimo, 600 para uma pessoa logada
    IF v_uid IS NOT NULL THEN
        SELECT count(*) INTO v_recent FROM public.site_visits WHERE user_id = v_uid AND created_at > now() - interval '1 hour';
        IF v_recent >= 600 THEN RETURN false; END IF;
    ELSE
        SELECT count(*) INTO v_recent FROM public.site_visits WHERE user_id IS NULL AND anonymous_id = v_anon::uuid AND created_at > now() - interval '1 hour';
        IF v_recent >= 200 THEN RETURN false; END IF;
    END IF;

    INSERT INTO public.site_visits (path, user_id, anonymous_id, referrer)
    VALUES (v_path, v_uid, COALESCE(v_anon::uuid, gen_random_uuid()), left(NULLIF(p_referrer, ''), 300));
    RETURN true;
END; $$;

REVOKE ALL ON FUNCTION public.record_site_visit(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_site_visit(text, text, text) TO anon, authenticated, service_role;

-- fecha as inserções diretas abertas (as funções acima continuam gravando, por serem SECURITY DEFINER)
DROP POLICY IF EXISTS "Anyone can insert site visits" ON public.site_visits;
DROP POLICY IF EXISTS "Permitir registrar visitas" ON public.profile_visits;
DROP POLICY IF EXISTS "Qualquer um registra visita" ON public.profile_visits;
DROP POLICY IF EXISTS "allow_insert_store_visits" ON public.store_visits;
DROP POLICY IF EXISTS "Anyone can insert profile views" ON public.profile_views;
DROP POLICY IF EXISTS "Permitir inserção de views para todos" ON public.store_views;
DROP POLICY IF EXISTS "Permitir inserção para todos" ON public.store_views;
DROP POLICY IF EXISTS "Users can insert their own views" ON public.store_views;
