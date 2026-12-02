-- iUser Conquistas, etapa 2 — TRILHAS E XP POR TRILHA
--
-- UM livro de pontos (profile_points_events) com a dimensão TRILHA: consumidor, comerciante, motorista, prestador, recrutador
-- (xp_tracks; trilha nova = linha nova). Cada regra (point_rules) tem a sua trilha; cada lançamento guarda a trilha e se
-- "conta como ponto de pessoa" no momento em que foi lançado (estorno e devolução herdam do lançamento original).
--   • profile_track_points (pessoa + trilha) = XP da trilha.        XP geral = soma das trilhas.
--   • profile_points.total = "pontos de pessoa" (o mesmo número de sempre: Outdoor iUser, Melhores perfis, placar). As atividades
--     novas das trilhas profissionais (venda, corrida, entrega, serviço feito) NÃO entram nele, porque o placar já conta isso
--     nas áreas lojas/motoristas/serviços do Outdoor — sem contar duas vezes.
--   • Os totais passam a ser mantidos num lugar só: o gatilho profile_points_events_totals (as 3 funções do motor só lançam).
-- Atividades novas (só contam daqui para frente; a atividade antiga não vira XP):
--   comerciante: venda paga (sale_completed) · motorista: corrida concluída (ride_completed_driver) e entrega concluída
--   (delivery_completed_driver) · prestador: serviço concluído (service_completed_provider) · consumidor: corrida feita como
--   passageiro (ride_completed_passenger). Nunca com a própria conta nem no mesmo aparelho do outro lado; estornam quando a
--   atividade deixa de valer (pedido sai de pago, disputa com culpa, corrida/serviço que sai de concluído).
-- Rollback: supabase/rollbacks/xp_tracks_rollback.sql

-- ── Trilhas ────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.xp_tracks (
    code        text PRIMARY KEY CHECK (code ~ '^[a-z_]{3,30}$'),
    name        text NOT NULL,
    description text,
    icon        text NOT NULL DEFAULT 'star',
    color       text NOT NULL DEFAULT '#f97316',
    sort_order  int NOT NULL DEFAULT 0,
    is_active   boolean NOT NULL DEFAULT true,
    updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.xp_tracks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.xp_tracks FROM PUBLIC, anon, authenticated;

INSERT INTO public.xp_tracks (code, name, description, icon, color, sort_order) VALUES
    ('consumidor',  'Comunidade',  'Comprar, avaliar, seguir, publicar e andar com o iUser', 'heart',     '#ec4899', 1),
    ('comerciante', 'Comerciante', 'Vender na sua loja do iUser',                           'store',     '#f97316', 2),
    ('motorista',   'Motorista',   'Corridas e entregas concluídas',                         'car',       '#16a34a', 3),
    ('prestador',   'Prestador',   'Publicar e concluir serviços',                           'briefcase', '#0ea5e9', 4),
    ('recrutador',  'Recrutador',  'Trazer pessoas ativas para o iUser',                     'users',     '#7c3aed', 5)
ON CONFLICT (code) DO NOTHING;

-- ── Eventos e regras ganham trilha e "conta como pessoa" ─────────────────────────────────────────────────────────────
ALTER TABLE public.point_events ADD COLUMN IF NOT EXISTS track text REFERENCES public.xp_tracks(code) ON UPDATE CASCADE;
ALTER TABLE public.point_events ADD COLUMN IF NOT EXISTS counts_person boolean NOT NULL DEFAULT true;
UPDATE public.point_events SET track = CASE event
        WHEN 'invite_signup' THEN 'recrutador'
        WHEN 'service_published' THEN 'prestador'
        ELSE 'consumidor' END
 WHERE track IS NULL;

INSERT INTO public.point_events (event, label, description, sort_order, track, counts_person) VALUES
    ('sale_completed',             'Vender na sua loja',          'Um pedido da sua loja foi pago',                        20, 'comerciante', false),
    ('ride_completed_driver',      'Concluir uma corrida',        'Você levou um passageiro até o destino',                21, 'motorista',   false),
    ('delivery_completed_driver',  'Concluir uma entrega',        'Você entregou um pedido de loja',                       22, 'motorista',   false),
    ('service_completed_provider', 'Concluir um serviço',         'Um serviço que você presta foi marcado como feito',     23, 'prestador',   false),
    ('ride_completed_passenger',   'Fazer uma corrida',           'Você chegou ao destino numa corrida do iUser',          24, 'consumidor',  true)
ON CONFLICT (event) DO NOTHING;

UPDATE public.point_events SET track = 'consumidor' WHERE track IS NULL;
ALTER TABLE public.point_events ALTER COLUMN track SET DEFAULT 'consumidor';
ALTER TABLE public.point_events ALTER COLUMN track SET NOT NULL;

ALTER TABLE public.point_rules ADD COLUMN IF NOT EXISTS track text REFERENCES public.xp_tracks(code) ON UPDATE CASCADE;
ALTER TABLE public.point_rules ADD COLUMN IF NOT EXISTS counts_person boolean;
UPDATE public.point_rules r SET track = COALESCE(r.track, e.track), counts_person = COALESCE(r.counts_person, e.counts_person)
  FROM public.point_events e WHERE e.event = r.event;
UPDATE public.point_rules SET track = 'consumidor' WHERE track IS NULL;
UPDATE public.point_rules SET counts_person = true WHERE counts_person IS NULL;

-- Regra criada pelo painel sem trilha herda a do evento.
CREATE OR REPLACE FUNCTION public.point_rules_fill_track()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.track IS NULL OR (TG_OP = 'UPDATE' AND NEW.event IS DISTINCT FROM OLD.event AND NEW.track IS NOT DISTINCT FROM OLD.track) THEN
        SELECT track INTO NEW.track FROM public.point_events WHERE event = NEW.event;
    END IF;
    IF NEW.counts_person IS NULL THEN
        SELECT counts_person INTO NEW.counts_person FROM public.point_events WHERE event = NEW.event;
    END IF;
    NEW.track := COALESCE(NEW.track, 'consumidor');
    NEW.counts_person := COALESCE(NEW.counts_person, true);
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS point_rules_fill_track ON public.point_rules;
CREATE TRIGGER point_rules_fill_track BEFORE INSERT OR UPDATE ON public.point_rules
    FOR EACH ROW EXECUTE FUNCTION public.point_rules_fill_track();

ALTER TABLE public.point_rules ALTER COLUMN track SET NOT NULL;
ALTER TABLE public.point_rules ALTER COLUMN counts_person SET NOT NULL;

-- Regras das atividades novas (pontos e limites são PROPOSTA: o admin ajusta em Pontuação).
INSERT INTO public.point_rules (action, event, label, description, points, daily_limit, is_active, sort_order, track, counts_person) VALUES
    ('sale_completed',             'sale_completed',             'Vender na sua loja',      'Um pedido da sua loja foi pago',                    20, 20, true, 20, 'comerciante', false),
    ('ride_completed_driver',      'ride_completed_driver',      'Concluir uma corrida',    'Você levou um passageiro até o destino',            20, 20, true, 21, 'motorista',   false),
    ('delivery_completed_driver',  'delivery_completed_driver',  'Concluir uma entrega',    'Você entregou um pedido de loja',                   15, 30, true, 22, 'motorista',   false),
    ('service_completed_provider', 'service_completed_provider', 'Concluir um serviço',     'Um serviço que você presta foi marcado como feito', 30, 10, true, 23, 'prestador',   false),
    ('ride_completed_passenger',   'ride_completed_passenger',   'Fazer uma corrida',       'Você chegou ao destino numa corrida do iUser',      10, 5,  true, 24, 'consumidor',  true)
ON CONFLICT (action) DO NOTHING;

-- ── Lançamentos guardam a trilha e se contam como pessoa ─────────────────────────────────────────────────────────────
ALTER TABLE public.profile_points_events ADD COLUMN IF NOT EXISTS track text;
ALTER TABLE public.profile_points_events ADD COLUMN IF NOT EXISTS counts_person boolean;
UPDATE public.profile_points_events e SET track = r.track FROM public.point_rules r WHERE r.action = e.action AND e.track IS NULL;
UPDATE public.profile_points_events SET track = 'consumidor' WHERE track IS NULL;
UPDATE public.profile_points_events SET counts_person = true WHERE counts_person IS NULL;
CREATE INDEX IF NOT EXISTS profile_points_events_track_idx ON public.profile_points_events (profile_id, track);

-- Trilha e "conta como pessoa" do lançamento: o original segue a regra; estorno e devolução seguem o original.
CREATE OR REPLACE FUNCTION public.profile_points_events_fill()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.kind IS DISTINCT FROM 'award' THEN
        SELECT o.track, o.counts_person INTO NEW.track, NEW.counts_person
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
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profile_points_events_fill ON public.profile_points_events;
CREATE TRIGGER profile_points_events_fill BEFORE INSERT ON public.profile_points_events
    FOR EACH ROW EXECUTE FUNCTION public.profile_points_events_fill();

ALTER TABLE public.profile_points_events ALTER COLUMN track SET NOT NULL;
ALTER TABLE public.profile_points_events ALTER COLUMN counts_person SET NOT NULL;

-- ── XP por trilha ──────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profile_track_points (
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    track      text NOT NULL REFERENCES public.xp_tracks(code) ON UPDATE CASCADE,
    total      integer NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, track)
);
CREATE INDEX IF NOT EXISTS profile_track_points_rank_idx ON public.profile_track_points (track, total DESC);
ALTER TABLE public.profile_track_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_track_points FROM PUBLIC, anon, authenticated;

INSERT INTO public.profile_track_points (profile_id, track, total)
SELECT e.profile_id, e.track, sum(e.points)::int FROM public.profile_points_events e
  JOIN public.profiles p ON p.id = e.profile_id
 GROUP BY e.profile_id, e.track
ON CONFLICT (profile_id, track) DO UPDATE SET total = EXCLUDED.total, updated_at = now();

-- Totais num lugar só: XP da trilha sempre; pontos de pessoa só se o lançamento conta como pessoa.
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
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profile_points_events_totals ON public.profile_points_events;
CREATE TRIGGER profile_points_events_totals AFTER INSERT ON public.profile_points_events
    FOR EACH ROW EXECUTE FUNCTION public.profile_points_events_totals();

-- ── Motor: as 3 funções só lançam (os totais são do gatilho acima) ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._award_points(p_profile uuid, p_action text, p_ref text, p_at timestamp with time zone DEFAULT now(), p_enforce_limit boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE r public.point_rules; v_today int; v_total int;
BEGIN
    IF p_profile IS NULL THEN RETURN; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_profile) THEN RETURN; END IF;
    FOR r IN SELECT * FROM public.point_rules
              WHERE event = p_action AND is_active AND points <> 0
                AND (starts_at IS NULL OR p_at >= starts_at) AND (ends_at IS NULL OR p_at <= ends_at)
                AND EXISTS (SELECT 1 FROM public.xp_tracks t WHERE t.code = point_rules.track AND t.is_active)
              ORDER BY action LOOP
        IF p_enforce_limit THEN
            IF r.daily_limit IS NOT NULL THEN
                SELECT count(*) INTO v_today FROM public.profile_points_events
                 WHERE profile_id = p_profile AND action = r.action AND kind = 'award' AND created_at >= public._iuser_day_start();
                IF v_today >= r.daily_limit THEN CONTINUE; END IF;
            END IF;
            IF r.max_total IS NOT NULL THEN
                SELECT count(*) INTO v_total FROM public.profile_points_events WHERE profile_id = p_profile AND action = r.action AND kind = 'award';
                IF v_total >= r.max_total THEN CONTINUE; END IF;
            END IF;
        END IF;
        INSERT INTO public.profile_points_events (profile_id, action, points, ref, created_at, kind, base_ref, track, counts_person)
        VALUES (p_profile, r.action, r.points, p_ref, p_at, 'award', p_ref, r.track, r.counts_person)
        ON CONFLICT (profile_id, action, ref) DO NOTHING;
    END LOOP;
END; $function$;

CREATE OR REPLACE FUNCTION public._revoke_points(p_profile uuid, p_event text, p_ref text, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE a record;
BEGIN
    IF p_profile IS NULL OR p_ref IS NULL THEN RETURN; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('points:' || p_profile::text || ':' || p_event || ':' || p_ref, 0));
    FOR a IN
        SELECT e.action, sum(e.points)::int AS net, count(*) FILTER (WHERE e.kind = 'reversal')::int AS reversals
          FROM public.profile_points_events e JOIN public.point_rules r ON r.action = e.action
         WHERE e.profile_id = p_profile AND r.event = p_event AND e.base_ref = p_ref
         GROUP BY e.action
    LOOP
        IF a.net <= 0 THEN CONTINUE; END IF;
        INSERT INTO public.profile_points_events (profile_id, action, points, ref, kind, base_ref, reason)
        VALUES (p_profile, a.action, -a.net, p_ref || '#estorno' || (a.reversals + 1), 'reversal', p_ref, left(p_reason, 120))
        ON CONFLICT (profile_id, action, ref) DO NOTHING;
    END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public._restore_points(p_profile uuid, p_event text, p_ref text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE a record;
BEGIN
    IF p_profile IS NULL OR p_ref IS NULL THEN RETURN; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('points:' || p_profile::text || ':' || p_event || ':' || p_ref, 0));
    FOR a IN
        SELECT e.action,
               sum(e.points) FILTER (WHERE e.kind = 'award')::int AS awarded,
               sum(e.points)::int AS net,
               count(*) FILTER (WHERE e.kind = 'restore')::int AS restores
          FROM public.profile_points_events e JOIN public.point_rules r ON r.action = e.action
         WHERE e.profile_id = p_profile AND r.event = p_event AND e.base_ref = p_ref
         GROUP BY e.action
    LOOP
        IF a.awarded IS NULL OR a.awarded <= 0 OR a.net >= a.awarded THEN CONTINUE; END IF;
        INSERT INTO public.profile_points_events (profile_id, action, points, ref, kind, base_ref, reason)
        VALUES (p_profile, a.action, a.awarded - a.net, p_ref || '#volta' || (a.restores + 1), 'restore', p_ref, 'atividade voltou a valer')
        ON CONFLICT (profile_id, action, ref) DO NOTHING;
    END LOOP;
END;
$$;

-- ── Atividades das trilhas ─────────────────────────────────────────────────────────────────────────────────────────
-- Pedidos: compra (consumidor) e venda (comerciante); estorno quando sai de pago.
CREATE OR REPLACE FUNCTION public.trg_points_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_owner uuid;
BEGIN
    IF NEW.buyer_id IS NULL THEN RETURN NEW; END IF;
    SELECT owner_id INTO v_owner FROM public.stores WHERE id = NEW.store_id;
    IF NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' AND v_owner IS DISTINCT FROM NEW.buyer_id THEN
        BEGIN
            PERFORM public._award_points(NEW.buyer_id, 'purchase_completed', NEW.id::text);
            PERFORM public._award_invite_activity(NEW.buyer_id, v_owner);
            IF v_owner IS NOT NULL AND NOT public._same_device(NEW.buyer_id, v_owner) THEN
                PERFORM public._award_points(v_owner, 'sale_completed', NEW.id::text);
            END IF;
        EXCEPTION WHEN OTHERS THEN NULL; END;
    ELSIF OLD.status = 'paid' AND NEW.status IS DISTINCT FROM 'paid' THEN
        BEGIN
            PERFORM public._revoke_points(NEW.buyer_id, 'purchase_completed', NEW.id::text, 'o pedido deixou de estar pago');
            PERFORM public._revoke_invite_if_inactive(NEW.buyer_id, NEW.id);
            PERFORM public._revoke_points(v_owner, 'sale_completed', NEW.id::text, 'o pedido deixou de estar pago');
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END; $function$;

-- Disputa de entrega com culpa: compra e venda não valeram; com culpa do entregador, a entrega também não.
CREATE OR REPLACE FUNCTION public.trg_points_dispute()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_owner uuid;
BEGIN
    IF NEW.status = 'decided' AND OLD.status IS DISTINCT FROM 'decided' AND NEW.outcome IN ('driver_at_fault', 'store_at_fault') AND NEW.order_id IS NOT NULL THEN
        BEGIN
            IF NEW.customer_id IS NOT NULL THEN
                PERFORM public._revoke_points(NEW.customer_id, 'purchase_completed', NEW.order_id::text, 'disputa de entrega decidida');
                PERFORM public._revoke_invite_if_inactive(NEW.customer_id, NEW.order_id);
            END IF;
            SELECT owner_id INTO v_owner FROM public.stores WHERE id = NEW.store_id;
            PERFORM public._revoke_points(v_owner, 'sale_completed', NEW.order_id::text, 'disputa de entrega decidida');
            IF NEW.outcome = 'driver_at_fault' AND NEW.driver_id IS NOT NULL AND NEW.ride_id IS NOT NULL THEN
                PERFORM public._revoke_points(NEW.driver_id, 'delivery_completed_driver', NEW.ride_id::text, 'disputa: culpa do entregador');
            END IF;
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$$;

-- Corridas e entregas: motorista (corrida/entrega concluída), passageiro (corrida feita) e o convite do passageiro.
CREATE OR REPLACE FUNCTION public.trg_points_ride_invite()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_ok boolean;
BEGIN
    v_ok := NEW.driver_id IS NOT NULL AND NEW.requester_id IS NOT NULL AND NEW.driver_id <> NEW.requester_id
            AND NOT public._same_device(NEW.driver_id, NEW.requester_id);
    IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
        BEGIN
            IF NEW.order_id IS NULL THEN
                PERFORM public._award_invite_activity(NEW.requester_id, NEW.driver_id);
                IF v_ok THEN
                    PERFORM public._award_points(NEW.driver_id, 'ride_completed_driver', NEW.id::text);
                    PERFORM public._award_points(NEW.requester_id, 'ride_completed_passenger', NEW.id::text);
                END IF;
            ELSIF v_ok THEN
                PERFORM public._award_points(NEW.driver_id, 'delivery_completed_driver', NEW.id::text);
            END IF;
        EXCEPTION WHEN OTHERS THEN NULL; END;
    ELSIF OLD.status = 'completed' AND NEW.status IS DISTINCT FROM 'completed' THEN
        BEGIN
            PERFORM public._revoke_points(OLD.driver_id, 'ride_completed_driver', NEW.id::text, 'a corrida deixou de estar concluída');
            PERFORM public._revoke_points(OLD.requester_id, 'ride_completed_passenger', NEW.id::text, 'a corrida deixou de estar concluída');
            PERFORM public._revoke_points(OLD.driver_id, 'delivery_completed_driver', NEW.id::text, 'a entrega deixou de estar concluída');
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$$;

-- Serviços: quem presta (serviço concluído) e o convite do cliente.
CREATE OR REPLACE FUNCTION public.trg_points_appointment_invite()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_provider uuid := COALESCE(NEW.provider_profile_id, NEW.owner_id);
BEGIN
    IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
        BEGIN
            PERFORM public._award_invite_activity(NEW.customer_id, v_provider);
            IF v_provider IS NOT NULL AND NEW.customer_id IS NOT NULL AND v_provider <> NEW.customer_id
               AND NOT public._same_device(v_provider, NEW.customer_id) THEN
                PERFORM public._award_points(v_provider, 'service_completed_provider', NEW.id::text);
            END IF;
        EXCEPTION WHEN OTHERS THEN NULL; END;
    ELSIF OLD.status = 'completed' AND NEW.status IS DISTINCT FROM 'completed' THEN
        BEGIN
            PERFORM public._revoke_points(COALESCE(OLD.provider_profile_id, OLD.owner_id), 'service_completed_provider', NEW.id::text, 'o serviço deixou de estar concluído');
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$$;

-- ── Placar: "pessoa" continua sendo os pontos de pessoa (sem as atividades profissionais, que o Outdoor já conta) ───
-- (refresh_outdoor_scores segue lendo profile_points.total, que agora só recebe lançamentos que contam como pessoa.)

-- ── Leitura: "Minha pontuação" com as trilhas ──────────────────────────────────────────────────────────────────────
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
$function$;

REVOKE ALL ON FUNCTION public.point_rules_fill_track() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.profile_points_events_fill() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.profile_points_events_totals() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._award_points(uuid, text, text, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._revoke_points(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._restore_points(uuid, text, text) FROM PUBLIC, anon, authenticated;
