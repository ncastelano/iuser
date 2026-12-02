-- Rollback de 20261130000193_track_ranks.sql: devolve as funções da etapa 2 (definições tiradas do banco antes da E3),
-- tira as patentes, a coluna de patente das bordas e a Platina da escada. Aplique ANTES dos rollbacks das etapas 1 e 2.

CREATE OR REPLACE FUNCTION public.get_my_points()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'total', COALESCE((SELECT total FROM public.profile_points WHERE profile_id = auth.uid()), 0),
        'xp_total', COALESCE((SELECT sum(total) FROM public.profile_track_points WHERE profile_id = auth.uid()), 0),
        'tracks', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name, 'description', t.description,
                    'icon', t.icon, 'color', t.color, 'xp', COALESCE(tp.total, 0)) ORDER BY t.sort_order)
                    FROM public.xp_tracks t
                    LEFT JOIN public.profile_track_points tp ON tp.profile_id = auth.uid() AND tp.track = t.code
                    WHERE t.is_active), '[]'::jsonb),
        'rules', COALESCE((SELECT jsonb_agg(jsonb_build_object('action', r.action, 'label', r.label, 'description', r.description,
                    'points', r.points, 'daily_limit', r.daily_limit, 'track', r.track) ORDER BY r.sort_order) FROM public.point_rules r
                    WHERE r.is_active AND r.points > 0 AND (r.starts_at IS NULL OR r.starts_at <= now()) AND (r.ends_at IS NULL OR r.ends_at >= now())), '[]'::jsonb),
        'by_action', COALESCE((SELECT jsonb_agg(jsonb_build_object('action', e.action, 'times', e.times, 'points', e.pts)) FROM (
                    SELECT action, count(*) FILTER (WHERE net <> 0) AS times, sum(net) AS pts
                      FROM (SELECT action, base_ref, sum(points) AS net FROM public.profile_points_events
                             WHERE profile_id = auth.uid() GROUP BY action, base_ref) b
                     GROUP BY action) e), '[]'::jsonb)
    ) WHERE auth.uid() IS NOT NULL;
$function$

;

CREATE OR REPLACE FUNCTION public._avatar_border_block_reason(p_user uuid, p_border uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_b public.avatar_borders%ROWTYPE;
    v_req public.network_levels%ROWTYPE;
    v_my_order integer;
    v_in_hierarchy boolean;
BEGIN
    SELECT * INTO v_b FROM public.avatar_borders WHERE id = p_border AND is_active;
    IF NOT FOUND THEN RETURN 'Essa borda não está disponível'; END IF;
    IF v_b.grant_mode = 'admin_only' THEN RETURN 'Só o administrador concede'; END IF;
    IF v_b.available_from IS NOT NULL AND now() < v_b.available_from THEN
        RETURN 'Abre em ' || to_char(v_b.available_from AT TIME ZONE public._iuser_tz(), 'DD/MM/YYYY');
    END IF;
    IF v_b.available_until IS NOT NULL AND now() > v_b.available_until THEN
        RETURN 'Prazo encerrado em ' || to_char(v_b.available_until AT TIME ZONE public._iuser_tz(), 'DD/MM/YYYY');
    END IF;

    -- Pré-pago: exigido quando a borda diz que exige, e SEMPRE nas bordas que entram com o Pré-pago (auto_prepaid).
    -- Quem é da hierarquia e a borda vale pra toda a hierarquia também pode, com plano ou sem.
    IF (v_b.requires_prepaid OR v_b.grant_mode = 'auto_prepaid') AND NOT public._has_active_prepaid(p_user) THEN
        SELECT EXISTS (SELECT 1 FROM public.profiles p JOIN public.user_statuses s ON s.id = p.status_id AND s.is_active WHERE p.id = p_user)
          INTO v_in_hierarchy;
        IF NOT (v_b.for_hierarchy AND v_in_hierarchy) THEN
            RETURN 'Pra quem usa o plano Pré-pago';
        END IF;
    END IF;

    IF v_b.required_level_id IS NOT NULL THEN
        SELECT * INTO v_req FROM public.network_levels WHERE id = v_b.required_level_id;
        SELECT l.level_order INTO v_my_order FROM public.network_levels l WHERE l.id = public._effective_level_id(p_user);
        IF COALESCE(v_my_order, 0) < v_req.level_order THEN
            RETURN 'Chegue ao nível ' || v_req.name || ' da graduação pra resgatar';
        END IF;
    END IF;
    RETURN NULL;
END; $function$

;

CREATE OR REPLACE FUNCTION public.admin_conquistas_overview()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$

;

DROP FUNCTION IF EXISTS public._rank_reached(uuid, text, text);
DROP FUNCTION IF EXISTS public.track_rank_info(uuid, text);
ALTER TABLE public.avatar_borders DROP CONSTRAINT IF EXISTS avatar_borders_rank_pair_check;
ALTER TABLE public.avatar_borders DROP COLUMN IF EXISTS required_track, DROP COLUMN IF EXISTS required_rank;
DELETE FROM public.network_levels WHERE name = 'Platina' AND NOT EXISTS (SELECT 1 FROM public.user_network_state u WHERE u.highest_level_id = network_levels.id);
UPDATE public.network_levels SET level_order = 5 WHERE name = 'Diamante' AND level_order = 6;
DROP TABLE IF EXISTS public.track_ranks;
