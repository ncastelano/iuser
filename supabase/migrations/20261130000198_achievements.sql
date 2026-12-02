-- iUser Conquistas, etapa 6 — MEDALHAS, TÍTULOS e PLACAS (catálogo, concessão automática e manual, vitrine)
--
-- Catálogo (achievements): kind = medalha | titulo | placa. Regra:
--   • track_xp      → XP da trilha ≥ rule_value (ex.: comerciante ≥ 500)
--   • action_count  → nº de atividades que deram pontos (rule_action) ≥ rule_value (ex.: primeira venda)
--   • manual        → só o administrador concede (ex.: Embaixador)
-- Concessão automática: _check_achievements roda a cada lançamento do livro (gatilho), é idempotente (chave pessoa + conquista).
-- CONQUISTAS SÃO PERMANENTES: um estorno de pontos não tira a medalha (como as patentes). Quem sai da regra mantém.
-- Títulos: a pessoa escolhe UM para exibir (equip_title). Placas físicas (physical = true) são entregues por você: admin_ship_plate marca como enviada.
-- Nada disso é escrito pelo app: só funções (e o serviço, pelo painel do administrador). Os catálogos são públicos; as concessões só aparecem pela vitrine.
-- Rollback: supabase/rollbacks/achievements_rollback.sql

CREATE TABLE IF NOT EXISTS public.achievements (
    code        text PRIMARY KEY CHECK (code ~ '^[a-z0-9-]{3,40}$'),
    kind        text NOT NULL CHECK (kind IN ('medalha', 'titulo', 'placa')),
    name        text NOT NULL,
    description text,
    icon        text NOT NULL DEFAULT 'award',
    color       text NOT NULL DEFAULT '#f97316',
    rule_type   text NOT NULL CHECK (rule_type IN ('track_xp', 'action_count', 'manual')),
    rule_track  text REFERENCES public.xp_tracks(code) ON UPDATE CASCADE,
    rule_action text,
    rule_value  integer CHECK (rule_value IS NULL OR rule_value >= 0),
    physical    boolean NOT NULL DEFAULT false,
    is_active   boolean NOT NULL DEFAULT true,
    sort_order  integer NOT NULL DEFAULT 0,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (physical = false OR kind = 'placa'),
    CHECK (rule_type <> 'track_xp' OR (rule_track IS NOT NULL AND rule_value IS NOT NULL)),
    CHECK (rule_type <> 'action_count' OR (rule_action IS NOT NULL AND rule_value IS NOT NULL)),
    CHECK (rule_type <> 'manual' OR (rule_track IS NULL AND rule_action IS NULL AND rule_value IS NULL))
);
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.achievements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.achievements TO anon, authenticated;
DROP POLICY IF EXISTS achievements_read ON public.achievements;
CREATE POLICY achievements_read ON public.achievements FOR SELECT TO anon, authenticated USING (is_active);

CREATE TABLE IF NOT EXISTS public.profile_achievements (
    profile_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code        text NOT NULL REFERENCES public.achievements(code) ON UPDATE CASCADE,
    granted_at  timestamptz NOT NULL DEFAULT now(),
    source      text NOT NULL CHECK (source IN ('rule', 'admin')),
    granted_by  uuid,
    shipped_at  timestamptz,
    PRIMARY KEY (profile_id, code)
);
CREATE INDEX IF NOT EXISTS profile_achievements_code_idx ON public.profile_achievements (code);
ALTER TABLE public.profile_achievements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_achievements FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.profile_title_equipped (
    profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    code       text NOT NULL REFERENCES public.achievements(code) ON UPDATE CASCADE,
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profile_title_equipped ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_title_equipped FROM PUBLIC, anon, authenticated;

-- ── Catálogo inicial (PROPOSTA; o administrador ajusta, liga/desliga e cria as próximas) ─────────────────────────
INSERT INTO public.achievements (code, kind, name, description, icon, color, rule_type, rule_track, rule_action, rule_value, physical, sort_order) VALUES
    ('primeira-compra',   'medalha', 'Primeira compra',     'Concluiu a primeira compra no iUser',                 'bag',      '#ec4899', 'action_count', NULL, 'purchase_completed', 1, false, 10),
    ('primeira-venda',    'medalha', 'Primeira venda',      'Vendeu pela primeira vez na sua loja',                'store',    '#f97316', 'action_count', NULL, 'sale_completed', 1, false, 11),
    ('primeira-corrida',  'medalha', 'Primeira corrida',    'Fez a primeira corrida com o iUser',                  'car',      '#ec4899', 'action_count', NULL, 'ride_completed_passenger', 1, false, 12),
    ('primeira-entrega',  'medalha', 'Primeira entrega',    'Fez a primeira entrega como motorista',               'bike',     '#16a34a', 'action_count', NULL, 'delivery_completed_driver', 1, false, 13),
    ('primeiro-servico',  'medalha', 'Primeiro serviço',    'Concluiu o primeiro serviço',                         'briefcase','#0ea5e9', 'action_count', NULL, 'service_completed_provider', 1, false, 14),
    ('convidou-3',        'medalha', 'Três convidados',     'Três pessoas que você convidou fizeram a 1ª atividade', 'users',  '#7c3aed', 'action_count', NULL, 'invite_signup', 3, false, 15),
    ('vendedor-prata',    'titulo',  'Vendedor Prata',      'Chegou à patente Prata em Comerciante',               'store',    '#94a3b8', 'track_xp', 'comerciante', NULL, 100, false, 20),
    ('vendedor-ouro',     'titulo',  'Vendedor Ouro',       'Chegou à patente Ouro em Comerciante',                'store',    '#f59e0b', 'track_xp', 'comerciante', NULL, 500, false, 21),
    ('motorista-prata',   'titulo',  'Motorista Prata',     'Chegou à patente Prata em Motorista',                 'car',      '#94a3b8', 'track_xp', 'motorista', NULL, 100, false, 22),
    ('recrutador-ouro',   'titulo',  'Recrutador Ouro',     'Chegou ao nível Ouro da graduação',                   'users',    '#f59e0b', 'track_xp', 'recrutador', NULL, 3000, false, 23),
    ('embaixador',        'titulo',  'Embaixador',          'Reconhecimento do iUser (concedido pela equipe)',     'award',    '#7c3aed', 'manual', NULL, NULL, NULL, false, 24),
    ('placa-diamante-comerciante', 'placa', 'Placa Diamante · Comerciante', 'Chegou ao Diamante em Comerciante. Placa física.', 'award', '#38bdf8', 'track_xp', 'comerciante', NULL, 4000, true, 30),
    ('placa-diamante-recrutador',  'placa', 'Placa Diamante · Recrutador',  'Chegou ao nível Diamante da graduação. Placa física.', 'award', '#38bdf8', 'track_xp', 'recrutador', NULL, 4000, true, 31)
ON CONFLICT (code) DO NOTHING;

-- ── Verificação automática (idempotente) ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._check_achievements(p_profile uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE a public.achievements; v_have integer; v_ok boolean;
BEGIN
    IF p_profile IS NULL THEN RETURN; END IF;
    FOR a IN SELECT * FROM public.achievements WHERE is_active AND rule_type <> 'manual' ORDER BY sort_order LOOP
        IF EXISTS (SELECT 1 FROM public.profile_achievements WHERE profile_id = p_profile AND code = a.code) THEN CONTINUE; END IF;
        IF a.rule_type = 'track_xp' THEN
            SELECT COALESCE(total, 0) INTO v_have FROM public.profile_track_points WHERE profile_id = p_profile AND track = a.rule_track;
            v_ok := COALESCE(v_have, 0) >= a.rule_value;
        ELSE   -- action_count: atividades que ainda valem (com pontos líquidos > 0)
            SELECT count(*) INTO v_have FROM (
                SELECT base_ref FROM public.profile_points_events
                 WHERE profile_id = p_profile AND action = a.rule_action
                 GROUP BY base_ref HAVING sum(points) > 0) x;
            v_ok := v_have >= a.rule_value;
        END IF;
        IF v_ok THEN
            INSERT INTO public.profile_achievements (profile_id, code, source) VALUES (p_profile, a.code, 'rule')
            ON CONFLICT (profile_id, code) DO NOTHING;
        END IF;
    END LOOP;
END $$;

-- Cada lançamento no livro verifica as conquistas da pessoa (além do que o livro já faz).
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
    IF NEW.track = 'recrutador' THEN
        BEGIN PERFORM public.check_and_upgrade_user_level(NEW.profile_id); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    BEGIN PERFORM public._check_achievements(NEW.profile_id); EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN NEW;
END;
$$;

-- ── Leitura ──────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Vitrine pública (pelo @ do perfil): só o que foi concedido e a conquista ativa. Nenhuma data de envio, nenhum dado de conta.
CREATE OR REPLACE FUNCTION public.get_profile_achievements(p_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'equipped', (SELECT te.code FROM public.profile_title_equipped te JOIN public.profiles p ON p.id = te.profile_id
                      WHERE p."profileSlug" = p_slug LIMIT 1),
        'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', a.code, 'kind', a.kind, 'name', a.name, 'icon', a.icon, 'color', a.color, 'physical', a.physical)
                                            ORDER BY a.sort_order)
                             FROM public.profile_achievements pa
                             JOIN public.profiles p ON p.id = pa.profile_id AND p."profileSlug" = p_slug
                             JOIN public.achievements a ON a.code = pa.code AND a.is_active), '[]'::jsonb))
$$;

-- Minhas conquistas (o catálogo inteiro, com o que já tenho) para a tela da pessoa.
CREATE OR REPLACE FUNCTION public.my_achievements()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE jsonb_build_object(
        'equipped', (SELECT code FROM public.profile_title_equipped WHERE profile_id = auth.uid()),
        'catalog', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', a.code, 'kind', a.kind, 'name', a.name, 'description', a.description,
                              'icon', a.icon, 'color', a.color, 'physical', a.physical, 'rule_type', a.rule_type,
                              'rule_track', a.rule_track, 'rule_value', a.rule_value, 'rule_action', a.rule_action,
                              'got', pa.code IS NOT NULL, 'got_at', pa.granted_at, 'shipped_at', pa.shipped_at, 'source', pa.source)
                              ORDER BY a.sort_order)
                              FROM public.achievements a
                              LEFT JOIN public.profile_achievements pa ON pa.code = a.code AND pa.profile_id = auth.uid()
                             WHERE a.is_active), '[]'::jsonb)) END
$$;

-- Escolher o título que aparece no perfil (ou tirar, com null). Só títulos que a pessoa tem.
CREATE OR REPLACE FUNCTION public.equip_title(p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para escolher o título' USING ERRCODE = '42501'; END IF;
    IF p_code IS NULL THEN
        DELETE FROM public.profile_title_equipped WHERE profile_id = auth.uid();
        RETURN;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.profile_achievements pa JOIN public.achievements a ON a.code = pa.code
         WHERE pa.profile_id = auth.uid() AND pa.code = p_code AND a.kind = 'titulo' AND a.is_active) THEN
        RAISE EXCEPTION 'Você ainda não tem esse título' USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.profile_title_equipped (profile_id, code) VALUES (auth.uid(), p_code)
    ON CONFLICT (profile_id) DO UPDATE SET code = EXCLUDED.code, updated_at = now();
END
$$;

-- ── Administrador (só o serviço chama; cada mudança é auditada) ───────────────────────────────────────────────────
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
                     ORDER BY pa.granted_at DESC LIMIT 30) r), '[]'::jsonb)
    )
$$;

CREATE OR REPLACE FUNCTION public.admin_set_achievement(p_admin uuid, p_code text, p_active boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_old boolean;
BEGIN
    SELECT is_active INTO v_old FROM public.achievements WHERE code = p_code;
    IF NOT FOUND THEN RAISE EXCEPTION 'Conquista não encontrada' USING ERRCODE = 'P0002'; END IF;
    UPDATE public.achievements SET is_active = p_active, updated_at = now() WHERE code = p_code;
    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('conquistas', 'achievement_active:' || p_code, jsonb_build_object('is_active', v_old), jsonb_build_object('is_active', p_active), p_admin);
END
$$;

CREATE OR REPLACE FUNCTION public.admin_grant_achievement(p_admin uuid, p_profile uuid, p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_new integer;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.achievements WHERE code = p_code AND is_active) THEN
        RAISE EXCEPTION 'Conquista não encontrada ou desligada' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.profile_achievements (profile_id, code, source, granted_by) VALUES (p_profile, p_code, 'admin', p_admin)
    ON CONFLICT (profile_id, code) DO NOTHING;
    GET DIAGNOSTICS v_new = ROW_COUNT;
    IF v_new > 0 THEN
        INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
        VALUES ('conquistas', 'grant:' || p_code, NULL, jsonb_build_object('profile_id', p_profile), p_admin);
    END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.admin_revoke_achievement(p_admin uuid, p_profile uuid, p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_del integer;
BEGIN
    DELETE FROM public.profile_achievements WHERE profile_id = p_profile AND code = p_code;
    GET DIAGNOSTICS v_del = ROW_COUNT;
    IF v_del > 0 THEN
        DELETE FROM public.profile_title_equipped WHERE profile_id = p_profile AND code = p_code;
        INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
        VALUES ('conquistas', 'revoke:' || p_code, jsonb_build_object('profile_id', p_profile), NULL, p_admin);
    END IF;
END
$$;

-- Placa física: marca como enviada (não desfaz).
CREATE OR REPLACE FUNCTION public.admin_ship_plate(p_admin uuid, p_profile uuid, p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_cur timestamptz;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.achievements WHERE code = p_code AND physical) THEN
        RAISE EXCEPTION 'Essa conquista não é uma placa física' USING ERRCODE = '22023';
    END IF;
    SELECT shipped_at INTO v_cur FROM public.profile_achievements WHERE profile_id = p_profile AND code = p_code;
    IF NOT FOUND THEN RAISE EXCEPTION 'A pessoa não tem essa placa' USING ERRCODE = 'P0002'; END IF;
    IF v_cur IS NOT NULL THEN RAISE EXCEPTION 'Essa placa já foi marcada como enviada' USING ERRCODE = '22023'; END IF;
    UPDATE public.profile_achievements SET shipped_at = now() WHERE profile_id = p_profile AND code = p_code;
    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('conquistas', 'ship:' || p_code, NULL, jsonb_build_object('profile_id', p_profile), p_admin);
END
$$;

-- Permissões: o app lê pelas funções; a escrita é só do serviço.
REVOKE ALL ON FUNCTION public._check_achievements(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.profile_points_events_totals() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_profile_achievements(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_profile_achievements(text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.my_achievements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_achievements() TO authenticated;
REVOKE ALL ON FUNCTION public.equip_title(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.equip_title(text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_achievements_overview() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_achievement(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_grant_achievement(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_revoke_achievement(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_ship_plate(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
