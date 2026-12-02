-- iUser Conquistas, etapa 7 — TEMPORADAS E RANKINGS POR TRILHA
--
-- Temporada = período (padrão 30 dias; o administrador ajusta de 7 a 120). Cada temporada tem um ranking por trilha, com o
-- XP que a pessoa fez DENTRO dela. Ao fechar a temporada, o ranking final é guardado (season_results) e uma nova começa.
--   • O XP PERMANENTE (profile_track_points, patentes, graduação, conquistas) NÃO é zerado nem mexido por temporada. Só o sazonal.
--   • Cada lançamento guarda a temporada em que aconteceu (profile_points_events.season_id). Estorno/devolução herda a temporada
--     do lançamento original: estornar uma compra de março não mexe no ranking de abril.
--   • Fechamento automático: season_roll() (job horário, pg_cron 'season-roll') fecha a temporada vencida e abre a próxima.
-- Rollback: supabase/rollbacks/seasons_rollback.sql

CREATE TABLE IF NOT EXISTS public.seasons (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    number     integer NOT NULL UNIQUE CHECK (number >= 1),
    starts_at  timestamptz NOT NULL,
    ends_at    timestamptz NOT NULL,
    status     text NOT NULL CHECK (status IN ('active', 'closed')),
    closed_at  timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_at > starts_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS seasons_one_active_idx ON public.seasons ((status)) WHERE status = 'active';
ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seasons FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.season_settings (
    id          integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    length_days integer NOT NULL DEFAULT 30 CHECK (length_days BETWEEN 7 AND 120),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.season_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.season_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.season_settings FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.season_track_points (
    season_id  uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    track      text NOT NULL REFERENCES public.xp_tracks(code) ON UPDATE CASCADE,
    total      integer NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (season_id, profile_id, track)
);
CREATE INDEX IF NOT EXISTS season_track_points_rank_idx ON public.season_track_points (season_id, track, total DESC);
ALTER TABLE public.season_track_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.season_track_points FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.season_results (
    season_id  uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
    track      text NOT NULL REFERENCES public.xp_tracks(code) ON UPDATE CASCADE,
    rank       integer NOT NULL CHECK (rank >= 1),
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    total      integer NOT NULL,
    PRIMARY KEY (season_id, track, rank)
);
ALTER TABLE public.season_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.season_results FROM PUBLIC, anon, authenticated;

-- Temporada de partida: começa agora (uma só, ativa).
INSERT INTO public.seasons (number, starts_at, ends_at, status)
SELECT 1, now(), now() + make_interval(days => (SELECT length_days FROM public.season_settings WHERE id = 1)), 'active'
WHERE NOT EXISTS (SELECT 1 FROM public.seasons);

-- Lançamentos guardam a temporada.
ALTER TABLE public.profile_points_events ADD COLUMN IF NOT EXISTS season_id uuid REFERENCES public.seasons(id);
CREATE INDEX IF NOT EXISTS profile_points_events_season_idx ON public.profile_points_events (season_id, track);

CREATE OR REPLACE FUNCTION public._active_season_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$ SELECT id FROM public.seasons WHERE status = 'active' LIMIT 1 $$;

-- Preenchimento do lançamento: trilha, "conta como pessoa" e temporada (estorno/devolução herdam do original).
CREATE OR REPLACE FUNCTION public.profile_points_events_fill()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.kind IS DISTINCT FROM 'award' THEN
        SELECT o.track, o.counts_person, o.season_id INTO NEW.track, NEW.counts_person, NEW.season_id
          FROM public.profile_points_events o
         WHERE o.profile_id = NEW.profile_id AND o.action = NEW.action AND o.base_ref = NEW.base_ref AND o.kind = 'award'
         LIMIT 1;
    END IF;
    IF NEW.track IS NULL OR NEW.counts_person IS NULL THEN
        SELECT COALESCE(NEW.track, r.track), COALESCE(NEW.counts_person, r.counts_person) INTO NEW.track, NEW.counts_person
          FROM public.point_rules r WHERE r.action = NEW.action;
    END IF;
    NEW.track := COALESCE(NEW.track, 'consumidor');
    NEW.counts_person := COALESCE(NEW.counts_person, true);
    IF NEW.season_id IS NULL THEN NEW.season_id := public._active_season_id(); END IF;
    RETURN NEW;
END;
$$;

-- Totais: além do que já fazia (trilha, pessoa, patentes, graduação, conquistas), soma no ranking da temporada.
CREATE OR REPLACE FUNCTION public.profile_points_events_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    INSERT INTO public.profile_track_points (profile_id, track, total) VALUES (NEW.profile_id, NEW.track, NEW.points)
    ON CONFLICT (profile_id, track) DO UPDATE SET total = public.profile_track_points.total + EXCLUDED.total, updated_at = now();
    IF NEW.counts_person THEN
        INSERT INTO public.profile_points (profile_id, total) VALUES (NEW.profile_id, NEW.points)
        ON CONFLICT (profile_id) DO UPDATE SET total = public.profile_points.total + EXCLUDED.total, updated_at = now();
    END IF;
    IF NEW.season_id IS NOT NULL THEN
        INSERT INTO public.season_track_points (season_id, profile_id, track, total) VALUES (NEW.season_id, NEW.profile_id, NEW.track, NEW.points)
        ON CONFLICT (season_id, profile_id, track) DO UPDATE SET total = public.season_track_points.total + EXCLUDED.total, updated_at = now();
    END IF;
    IF NEW.track = 'recrutador' THEN
        BEGIN PERFORM public.check_and_upgrade_user_level(NEW.profile_id); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    BEGIN PERFORM public._check_achievements(NEW.profile_id); EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN NEW;
END;
$$;

-- Fechar a temporada: guarda o ranking de cada trilha e abre a próxima (o XP permanente não muda).
CREATE OR REPLACE FUNCTION public._season_close(p_season uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_len integer; v_num integer;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.seasons WHERE id = p_season AND status = 'active') THEN RETURN; END IF;
    INSERT INTO public.season_results (season_id, track, rank, profile_id, total)
    SELECT p_season, track, row_number() OVER (PARTITION BY track ORDER BY total DESC, profile_id), profile_id, total
      FROM public.season_track_points
     WHERE season_id = p_season AND total > 0
    ON CONFLICT DO NOTHING;
    UPDATE public.seasons SET status = 'closed', closed_at = now(), ends_at = LEAST(ends_at, now()) WHERE id = p_season;
    SELECT length_days INTO v_len FROM public.season_settings WHERE id = 1;
    SELECT COALESCE(max(number), 0) + 1 INTO v_num FROM public.seasons;
    INSERT INTO public.seasons (number, starts_at, ends_at, status)
    VALUES (v_num, now(), now() + make_interval(days => COALESCE(v_len, 30)), 'active');
END;
$$;

-- Job horário: fecha a temporada vencida.
CREATE OR REPLACE FUNCTION public.season_roll()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_id uuid;
BEGIN
    SELECT id INTO v_id FROM public.seasons WHERE status = 'active' AND ends_at <= now();
    IF v_id IS NULL THEN RETURN false; END IF;
    PERFORM public._season_close(v_id);
    RETURN true;
END;
$$;

-- Ranking da temporada atual por trilha (público: só nome, @ e foto, como nas listas do app).
CREATE OR REPLACE FUNCTION public.get_season_ranking(p_track text, p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT COALESCE(jsonb_agg(jsonb_build_object('rank', r.rn, 'slug', r."profileSlug", 'name', r.name, 'avatar_url', r.avatar_url, 'total', r.total)
                              ORDER BY r.rn), '[]'::jsonb)
      FROM (SELECT row_number() OVER (ORDER BY s.total DESC, s.profile_id) AS rn, p."profileSlug", p.name, p.avatar_url, s.total
              FROM public.season_track_points s
              JOIN public.profiles p ON p.id = s.profile_id AND p.is_active AND NOT COALESCE(p.is_blocked, false)
             WHERE s.season_id = public._active_season_id() AND s.track = p_track AND s.total > 0
             ORDER BY s.total DESC, s.profile_id
             LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50)) r
$$;

-- Minha posição na temporada atual, na trilha.
CREATE OR REPLACE FUNCTION public.my_season_position(p_track text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    WITH ranked AS (
        SELECT profile_id, total, row_number() OVER (ORDER BY total DESC, profile_id) AS rn
          FROM public.season_track_points
         WHERE season_id = public._active_season_id() AND track = p_track AND total > 0)
    SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE jsonb_build_object(
        'total', COALESCE((SELECT total FROM ranked WHERE profile_id = auth.uid()), 0),
        'rank', (SELECT rn FROM ranked WHERE profile_id = auth.uid()),
        'players', (SELECT count(*) FROM ranked)) END
$$;

-- Administrador: panorama, tamanho da temporada e reinício (todas auditadas).
CREATE OR REPLACE FUNCTION public.admin_season_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'length_days', (SELECT length_days FROM public.season_settings WHERE id = 1),
        'current', (SELECT jsonb_build_object('id', s.id, 'number', s.number, 'starts_at', s.starts_at, 'ends_at', s.ends_at)
                      FROM public.seasons s WHERE s.status = 'active' LIMIT 1),
        'history', COALESCE((SELECT jsonb_agg(h ORDER BY h->>'number' DESC) FROM (
                      SELECT jsonb_build_object('number', s.number, 'closed_at', s.closed_at, 'starts_at', s.starts_at,
                             'top', (SELECT COALESCE(jsonb_agg(jsonb_build_object('track', r.track, 'rank', r.rank, 'slug', p."profileSlug", 'total', r.total)
                                                               ORDER BY r.track, r.rank), '[]'::jsonb)
                                       FROM public.season_results r JOIN public.profiles p ON p.id = r.profile_id
                                      WHERE r.season_id = s.id AND r.rank <= 3)) AS h
                        FROM public.seasons s WHERE s.status = 'closed' ORDER BY s.number DESC LIMIT 5) x), '[]'::jsonb),
        'live', COALESCE((SELECT jsonb_agg(jsonb_build_object('track', t.code, 'name', t.name, 'players', COALESCE(c.n, 0)) ORDER BY t.sort_order)
                            FROM public.xp_tracks t
                            LEFT JOIN (SELECT track, count(*) AS n FROM public.season_track_points
                                        WHERE season_id = public._active_season_id() AND total > 0 GROUP BY track) c ON c.track = t.code), '[]'::jsonb)
    )
$$;

CREATE OR REPLACE FUNCTION public.admin_season_length(p_admin uuid, p_days integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_old integer;
BEGIN
    IF p_days IS NULL OR p_days < 7 OR p_days > 120 THEN
        RAISE EXCEPTION 'A temporada precisa ter de 7 a 120 dias' USING ERRCODE = '22023';
    END IF;
    SELECT length_days INTO v_old FROM public.season_settings WHERE id = 1;
    UPDATE public.season_settings SET length_days = p_days, updated_at = now() WHERE id = 1;
    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('conquistas', 'season_length_days', jsonb_build_object('days', v_old), jsonb_build_object('days', p_days), p_admin);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_season_restart(p_admin uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_id uuid; v_num integer;
BEGIN
    SELECT id, number INTO v_id, v_num FROM public.seasons WHERE status = 'active';
    IF v_id IS NULL THEN RAISE EXCEPTION 'Não há temporada ativa' USING ERRCODE = 'P0002'; END IF;
    PERFORM public._season_close(v_id);
    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('conquistas', 'season_restart', jsonb_build_object('closed_number', v_num), NULL, p_admin);
END;
$$;

-- Job horário (pg_cron): idempotente.
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule('season-roll') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'season-roll');
        PERFORM cron.schedule('season-roll', '17 * * * *', 'SELECT public.season_roll()');
    END IF;
END $$;

REVOKE ALL ON FUNCTION public._active_season_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._season_close(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.season_roll() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.profile_points_events_fill() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.profile_points_events_totals() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_season_ranking(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_season_ranking(text, integer) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.my_season_position(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_season_position(text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_season_overview() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_season_length(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_season_restart(uuid) FROM PUBLIC, anon, authenticated;
