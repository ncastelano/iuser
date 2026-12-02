-- iUser Conquistas, etapa 6 — o resumo do administrador traz TODAS as placas físicas ainda não enviadas (não só as 30 últimas).
-- Só o serviço chama. Rollback: supabase/rollbacks/achievements_pending_plates_rollback.sql (volta à definição da 20261130000198).
CREATE OR REPLACE FUNCTION public.admin_achievements_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'catalog', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', a.code, 'kind', a.kind, 'name', a.name, 'description', a.description,
                              'icon', a.icon, 'color', a.color, 'rule_type', a.rule_type, 'rule_track', a.rule_track,
                              'rule_action', a.rule_action, 'rule_value', a.rule_value, 'physical', a.physical, 'isActive', a.is_active,
                              'holders', (SELECT count(*) FROM public.profile_achievements pa WHERE pa.code = a.code),
                              'pendingShip', (SELECT count(*) FROM public.profile_achievements pa WHERE pa.code = a.code AND a.physical AND pa.shipped_at IS NULL))
                              ORDER BY a.sort_order) FROM public.achievements a), '[]'::jsonb),
        'recent', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'granted_at' DESC) FROM (
                    SELECT jsonb_build_object('code', pa.code, 'profile', p."profileSlug", 'source', pa.source, 'granted_at', pa.granted_at, 'shipped_at', pa.shipped_at) AS x,
                           pa.granted_at
                      FROM public.profile_achievements pa JOIN public.profiles p ON p.id = pa.profile_id
                     ORDER BY pa.granted_at DESC LIMIT 30) r), '[]'::jsonb),
        'pendingPlates', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', pa.code, 'profile', p."profileSlug", 'granted_at', pa.granted_at)
                                                    ORDER BY pa.granted_at)
                                     FROM public.profile_achievements pa JOIN public.profiles p ON p.id = pa.profile_id
                                     JOIN public.achievements a ON a.code = pa.code
                                    WHERE a.physical AND pa.shipped_at IS NULL), '[]'::jsonb)
    )
$$;
REVOKE ALL ON FUNCTION public.admin_achievements_overview() FROM PUBLIC, anon, authenticated;

-- Quem já tinha atividade antes desta etapa recebe as conquistas que as regras já permitem (idempotente).
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT DISTINCT profile_id AS id FROM public.profile_points_events
             UNION SELECT DISTINCT profile_id FROM public.profile_track_points WHERE total > 0 LOOP
        BEGIN PERFORM public._check_achievements(r.id); EXCEPTION WHEN OTHERS THEN NULL; END;
    END LOOP;
END $$;
