-- iUser Conquistas, etapa 3 — PATENTES POR TRILHA, PLATINA NA GRADUAÇÃO e BORDAS POR PATENTE
--
-- Patentes (Bronze, Prata, Ouro, Platina, Diamante) por trilha, pelo XP da trilha (track_ranks; XP mínimo configurável).
-- Na trilha RECRUTADOR a patente é a própria graduação (network_levels): a escada de graduação é a mesma escada de patentes (decisão do dono).
--   • O CRITÉRIO da graduação NÃO muda aqui (continua por indicados diretos). Trocar o critério muda comissão de quem já está na
--     escada; isso fica como decisão do dono.
-- Platina entra na escada da graduação com comissão 65% (entre Ouro 60% e Diamante 70%), DESLIGADA, com 18 indicados (proposta).
--   Ativar = decisão do dono (muda quem ganha 65%).
-- Bordas por patente: avatar_borders.required_track + required_rank (um sem o outro não vale). Quem não tem a patente não resgata.
-- Rollback: supabase/rollbacks/track_ranks_rollback.sql

-- ── Patentes ──────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.track_ranks (
    track      text NOT NULL REFERENCES public.xp_tracks(code) ON UPDATE CASCADE,
    code       text NOT NULL CHECK (code ~ '^[a-z]{3,12}$'),
    name       text NOT NULL,
    min_xp     integer NOT NULL CHECK (min_xp >= 0),
    sort_order integer NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (track, code),
    UNIQUE (track, sort_order)
);
ALTER TABLE public.track_ranks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.track_ranks FROM PUBLIC, anon, authenticated;

-- Recrutador NÃO tem patente por XP (usa a graduação).
INSERT INTO public.track_ranks (track, code, name, min_xp, sort_order) VALUES
    ('consumidor',  'bronze',   'Bronze',   0,     1),
    ('consumidor',  'prata',    'Prata',    1000,  2),
    ('consumidor',  'ouro',     'Ouro',     5000,  3),
    ('consumidor',  'platina',  'Platina',  15000, 4),
    ('consumidor',  'diamante', 'Diamante', 40000, 5),
    ('comerciante', 'bronze',   'Bronze',   0,     1),
    ('comerciante', 'prata',    'Prata',    100,   2),
    ('comerciante', 'ouro',     'Ouro',     500,   3),
    ('comerciante', 'platina',  'Platina',  1500,  4),
    ('comerciante', 'diamante', 'Diamante', 4000,  5),
    ('motorista',   'bronze',   'Bronze',   0,     1),
    ('motorista',   'prata',    'Prata',    100,   2),
    ('motorista',   'ouro',     'Ouro',     500,   3),
    ('motorista',   'platina',  'Platina',  1500,  4),
    ('motorista',   'diamante', 'Diamante', 4000,  5),
    ('prestador',   'bronze',   'Bronze',   0,     1),
    ('prestador',   'prata',    'Prata',    100,   2),
    ('prestador',   'ouro',     'Ouro',     500,   3),
    ('prestador',   'platina',  'Platina',  1500,  4),
    ('prestador',   'diamante', 'Diamante', 4000,  5)
ON CONFLICT (track, code) DO NOTHING;

-- ── Platina na graduação (desligada até o dono decidir) ────────────────────────────────────────────────────────────
UPDATE public.network_levels SET level_order = 6, updated_at = now() WHERE name = 'Diamante' AND level_order = 5;
INSERT INTO public.network_levels (name, level_order, commission_prepaid_bp, commission_postpaid_bp, min_direct_referrals, requirements,
                                   is_active, border_style, border_color, border_colors, background_style, badge_style, icon, description)
SELECT 'Platina', 5, 6500, 6500, 18, requirements, false, border_style, border_color, border_colors, background_style, badge_style, icon,
       'Nível entre Ouro e Diamante. Desligado até o administrador decidir o número de indicados.'
  FROM public.network_levels WHERE name = 'Ouro'
   AND NOT EXISTS (SELECT 1 FROM public.network_levels WHERE lower(btrim(name)) = 'platina');

-- ── Bordas por patente ─────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.avatar_borders ADD COLUMN IF NOT EXISTS required_track text REFERENCES public.xp_tracks(code) ON UPDATE CASCADE;
ALTER TABLE public.avatar_borders ADD COLUMN IF NOT EXISTS required_rank text;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'avatar_borders_rank_pair_check') THEN
        ALTER TABLE public.avatar_borders ADD CONSTRAINT avatar_borders_rank_pair_check
            CHECK ((required_track IS NULL) = (required_rank IS NULL));
    END IF;
END $$;

-- A pessoa já alcançou a patente? Recrutador: a graduação (pelo nível efetivo). Demais: o XP da trilha ≥ XP mínimo da patente.
CREATE OR REPLACE FUNCTION public._rank_reached(p_profile uuid, p_track text, p_rank text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_need integer; v_xp integer; v_my_order integer; v_req_order integer;
BEGIN
    IF p_profile IS NULL OR p_track IS NULL OR p_rank IS NULL THEN RETURN false; END IF;
    IF p_track = 'recrutador' THEN
        SELECT l.level_order INTO v_req_order FROM public.network_levels l WHERE lower(btrim(l.name)) = lower(btrim(p_rank));
        SELECT l.level_order INTO v_my_order FROM public.network_levels l WHERE l.id = public._effective_level_id(p_profile);
        RETURN COALESCE(v_my_order, 0) >= COALESCE(v_req_order, 1000000);
    END IF;
    SELECT min_xp INTO v_need FROM public.track_ranks WHERE track = p_track AND code = p_rank;
    IF v_need IS NULL THEN RETURN false; END IF;
    SELECT COALESCE(total, 0) INTO v_xp FROM public.profile_track_points WHERE profile_id = p_profile AND track = p_track;
    RETURN COALESCE(v_xp, 0) >= v_need;
END $$;

-- Patente atual da trilha, a próxima e o quanto falta (para a tela).
CREATE OR REPLACE FUNCTION public.track_rank_info(p_profile uuid, p_track text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
END $$;

-- Bloqueio de borda por patente: entra ANTES do "RETURN NULL" final de _avatar_border_block_reason (a checagem de graduação segue).
DO $$
DECLARE v text;
BEGIN
    SELECT pg_get_functiondef('public._avatar_border_block_reason'::regproc) INTO v;
    IF position('-- E3: patente da trilha' IN v) = 0 THEN
        v := replace(v, E'    RETURN NULL;\nEND; $function$',
            E'    -- E3: patente da trilha\n'
            || E'    IF v_b.required_track IS NOT NULL AND NOT public._rank_reached(p_user, v_b.required_track, v_b.required_rank) THEN\n'
            || E'        RETURN ''Chegue à patente '' || v_b.required_rank || '' em '' || v_b.required_track || '' pra resgatar'';\n'
            || E'    END IF;\n'
            || E'    RETURN NULL;\nEND; $function$');
        IF position('-- E3: patente da trilha' IN v) = 0 THEN
            RAISE EXCEPTION 'não achei o fim de _avatar_border_block_reason para a E3';
        END IF;
        EXECUTE v;
    END IF;
END $$;

-- ── "Minha pontuação": cada trilha com a patente, a próxima e o quanto falta ───────────────────────────────────────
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
                    'icon', t.icon, 'color', t.color, 'xp', COALESCE(tp.total, 0),
                    'rank', public.track_rank_info(auth.uid(), t.code)) ORDER BY t.sort_order)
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
$function$;

-- ── Admin: as patentes entram no resumo ────────────────────────────────────────────────────────────────────────────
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
        'ranks', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('track', r.track, 'code', r.code, 'name', r.name, 'minXp', r.min_xp, 'order', r.sort_order)
                              ORDER BY r.track, r.sort_order)
              FROM public.track_ranks r), '[]'::jsonb),
        'devices', jsonb_build_object(
            'enabled', COALESCE((SELECT enabled FROM public.signup_device_settings WHERE id = 1), true),
            'maxAccounts', COALESCE((SELECT max_accounts FROM public.signup_device_settings WHERE id = 1), 1),
            'devices', (SELECT count(DISTINCT device_hash) FROM public.account_devices),
            'sharedDevices', (SELECT count(*) FROM (SELECT device_hash FROM public.account_devices GROUP BY device_hash HAVING count(DISTINCT user_id) > 1) s))
    )
$$;

REVOKE ALL ON FUNCTION public._rank_reached(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.track_rank_info(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_conquistas_overview() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_conquistas_overview() TO service_role;
-- track_rank_info NÃO é chamada pelo app: get_my_points a usa (a função roda como dona, então não precisa de permissão própria).
-- Liberar para o app deixaria qualquer pessoa ver a patente de outra pela chave de login.
