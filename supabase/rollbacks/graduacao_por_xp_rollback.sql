-- Rollback de 20261130000195_graduacao_por_xp.sql: volta a graduação a subir por indicados diretos (defs tiradas do banco antes da E4),
-- desliga a Platina, tira a coluna min_track_xp. NÃO desfaz as subidas de nível já feitas (a graduação nunca desce: é o mesmo comportamento de sempre).

CREATE OR REPLACE FUNCTION public._level_requirements_met(p_user uuid, p_level network_levels)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT public._count_valid_directs(p_user) >= p_level.min_direct_referrals;
$function$

;

CREATE OR REPLACE FUNCTION public.profile_points_events_totals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    INSERT INTO public.profile_track_points (profile_id, track, total) VALUES (NEW.profile_id, NEW.track, NEW.points)
    ON CONFLICT (profile_id, track) DO UPDATE SET total = public.profile_track_points.total + EXCLUDED.total, updated_at = now();
    IF NEW.counts_person THEN
        INSERT INTO public.profile_points (profile_id, total) VALUES (NEW.profile_id, NEW.points)
        ON CONFLICT (profile_id) DO UPDATE SET total = public.profile_points.total + EXCLUDED.total, updated_at = now();
    END IF;
    RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION public.get_my_graduation()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_me uuid := auth.uid();
    v_s public.user_network_state;
    v_level public.network_levels;
    v_high public.network_levels;
    v_next public.network_levels;
    v_pre jsonb; v_pos jsonb;
    v_directs integer;
    v_settings public.network_settings;
BEGIN
    IF v_me IS NULL THEN RAISE EXCEPTION 'Faça login para ver a sua graduação.' USING ERRCODE = '42501'; END IF;
    PERFORM public.check_and_upgrade_user_level(v_me);   -- garante que o nível está em dia
    SELECT * INTO v_s FROM public.user_network_state WHERE user_id = v_me;
    SELECT * INTO v_settings FROM public.network_settings WHERE id;
    v_pre := public.get_effective_commission(v_me, 'prepaid');
    v_pos := public.get_effective_commission(v_me, 'postpaid');
    SELECT * INTO v_level FROM public.network_levels WHERE id = (v_pre ->> 'level_id')::uuid;
    SELECT * INTO v_high FROM public.network_levels WHERE id = COALESCE(v_s.highest_level_id, public._initial_level_id());
    SELECT * INTO v_next FROM public.network_levels WHERE is_active AND level_order > v_level.level_order ORDER BY level_order LIMIT 1;
    v_directs := public._count_valid_directs(v_me);

    RETURN jsonb_build_object(
        'level', to_jsonb(v_level),
        'highest_level', to_jsonb(v_high),
        'level_achieved_at', v_s.level_achieved_at,
        'direct_referrals', v_directs,
        'total_network', public._count_network(v_me),
        'standard_prepaid_bp', v_level.commission_prepaid_bp,
        'standard_postpaid_bp', v_level.commission_postpaid_bp,
        'has_custom', COALESCE(v_s.custom_commission_enabled, false),
        'custom_prepaid_bp', v_s.custom_commission_prepaid_bp,
        'custom_postpaid_bp', v_s.custom_commission_postpaid_bp,
        'effective_prepaid', v_pre,
        'effective_postpaid', v_pos,
        'next_level', CASE WHEN v_next.id IS NULL THEN NULL ELSE to_jsonb(v_next) END,
        'progress_percent', CASE WHEN v_next.id IS NULL THEN 100
                                 WHEN v_next.min_direct_referrals <= 0 THEN 100
                                 ELSE LEAST(100, floor(v_directs * 100.0 / v_next.min_direct_referrals)) END,
        'levels', COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.level_order) FROM public.network_levels l WHERE l.is_active), '[]'::jsonb),
        'prepaid_price_cents', (SELECT round(price * 100)::bigint FROM public.plans WHERE code = 'pre_pago'),
        'postpaid_reference_cents', v_settings.postpaid_reference_cents,
        'history', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('type', h.change_type, 'reason', h.reason, 'at', h.created_at, 'previous', pl.name, 'new', nl.name) ORDER BY h.created_at DESC)
            FROM (SELECT * FROM public.user_level_history WHERE user_id = v_me ORDER BY created_at DESC LIMIT 10) h
            LEFT JOIN public.network_levels pl ON pl.id = h.previous_level_id
            LEFT JOIN public.network_levels nl ON nl.id = h.new_level_id
        ), '[]'::jsonb)
    );
END $function$

;

CREATE OR REPLACE FUNCTION public.track_rank_info(p_profile uuid, p_track text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_xp integer; v_cur public.track_ranks; v_next public.track_ranks; v_lvl public.network_levels;
BEGIN
    IF p_profile IS NULL THEN RETURN NULL; END IF;
    IF p_track = 'recrutador' THEN
        SELECT * INTO v_lvl FROM public.network_levels WHERE id = public._effective_level_id(p_profile);
        RETURN jsonb_build_object('kind', 'graduacao', 'code', lower(v_lvl.name), 'name', COALESCE(v_lvl.name, 'Inicial'),
                                  'min_xp', NULL, 'xp', NULL, 'next_name', NULL, 'next_min_xp', NULL, 'xp_to_next', NULL);
    END IF;
    SELECT COALESCE(total, 0) INTO v_xp FROM public.profile_track_points WHERE profile_id = p_profile AND track = p_track;
    v_xp := COALESCE(v_xp, 0);
    SELECT * INTO v_cur FROM public.track_ranks WHERE track = p_track AND min_xp <= v_xp ORDER BY min_xp DESC LIMIT 1;
    SELECT * INTO v_next FROM public.track_ranks WHERE track = p_track AND min_xp > v_xp ORDER BY min_xp ASC LIMIT 1;
    IF v_cur.code IS NULL THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('kind', 'xp', 'code', v_cur.code, 'name', v_cur.name, 'min_xp', v_cur.min_xp, 'xp', v_xp,
                              'next_name', v_next.name, 'next_min_xp', v_next.min_xp,
                              'xp_to_next', CASE WHEN v_next.min_xp IS NULL THEN NULL ELSE v_next.min_xp - v_xp END);
END $function$

;

UPDATE public.network_levels SET is_active = false WHERE name = 'Platina';
ALTER TABLE public.network_levels DROP CONSTRAINT IF EXISTS network_levels_min_track_xp_check;
ALTER TABLE public.network_levels DROP COLUMN IF EXISTS min_track_xp;
DROP FUNCTION IF EXISTS public._recruiter_xp(uuid);
