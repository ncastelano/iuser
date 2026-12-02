-- iUser Conquistas, etapa 2 — resumo do painel do administrador (Admin → Conquistas).
-- A conta é feita no banco (a API devolve no máximo 1.000 linhas por consulta: somar no servidor daria número errado com muita gente).
-- Só o serviço chama (a rota /api/admin/conquistas confere que é o administrador geral). Rollback: supabase/rollbacks/conquistas_admin_rollback.sql

CREATE OR REPLACE FUNCTION public.admin_conquistas_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'tracks', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'code', t.code, 'name', t.name, 'description', t.description, 'icon', t.icon, 'color', t.color, 'isActive', t.is_active,
                       'people', COALESCE(x.people, 0), 'xp', COALESCE(x.xp, 0)) ORDER BY t.sort_order)
              FROM public.xp_tracks t
              LEFT JOIN (SELECT track, count(*) FILTER (WHERE total > 0) AS people, sum(GREATEST(total, 0)) AS xp
                           FROM public.profile_track_points GROUP BY track) x ON x.track = t.code), '[]'::jsonb),
        'devices', jsonb_build_object(
            'enabled', COALESCE((SELECT enabled FROM public.signup_device_settings WHERE id = 1), true),
            'maxAccounts', COALESCE((SELECT max_accounts FROM public.signup_device_settings WHERE id = 1), 1),
            'devices', (SELECT count(DISTINCT device_hash) FROM public.account_devices),
            'sharedDevices', (SELECT count(*) FROM (SELECT device_hash FROM public.account_devices GROUP BY device_hash HAVING count(DISTINCT user_id) > 1) s))
    )
$$;

REVOKE ALL ON FUNCTION public.admin_conquistas_overview() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_conquistas_overview() TO service_role;
