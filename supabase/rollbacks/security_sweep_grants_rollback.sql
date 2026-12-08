-- Rollback de 20261130000237: devolve os privilégios padrão do Supabase (ALL em public para anon/authenticated).
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_live_location_for(uuid[]) TO anon;
GRANT EXECUTE ON FUNCTION public.get_active_plan_grants(uuid) TO anon;
