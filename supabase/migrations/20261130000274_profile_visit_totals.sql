-- Totais de visitas do perfil feitos no banco (total e visitantes únicos), sem baixar as linhas.
-- SECURITY INVOKER: quem chama só conta o que a regra de leitura de profile_visits já permite.
CREATE OR REPLACE FUNCTION public.profile_visit_totals(p_profile uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'total', count(*),
        'unique', count(DISTINCT COALESCE(viewer_id::text, anonymous_id::text))
    )
    FROM public.profile_visits
    WHERE profile_id = p_profile;
$$;
GRANT EXECUTE ON FUNCTION public.profile_visit_totals(uuid) TO anon, authenticated;
