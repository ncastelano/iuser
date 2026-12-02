-- iUser Conquistas, etapa 1 — PONTO SÓ POR ATIVIDADE REAL (estorno + convite ativo)
--
-- 1) ESTORNO. O livro de pontos (profile_points_events) nunca apaga nada: quando a atividade que deu pontos deixa de valer, entra um
--    lançamento NEGATIVO que compensa o original (kind = 'reversal'), com o motivo. Se ela volta a valer (moderação restaurou),
--    entra um lançamento de volta (kind = 'restore'). O total da pessoa (profile_points.total) acompanha na mesma transação.
--    Estornam: pedido que saiu de "pago" ou disputa decidida com culpa (loja ou entregador) → compra; avaliação apagada ou ocultada
--    pela moderação → avaliação; deixou de seguir → seguir/ganhar seguidor; publicação ou serviço apagado (ou publicação ocultada)
--    → publicar. Seguir de novo NÃO devolve os pontos (o mesmo par já pontuou uma vez).
-- 2) CONVITE ATIVO. Cadastrar pelo link não dá mais pontos na hora: o convite conta quando o convidado faz a 1ª atividade real —
--    compra paga, corrida concluída ou serviço concluído — e:
--      • não com o próprio convidador (comprar na loja dele, corrida com ele, serviço com ele);
--      • não no mesmo aparelho do convidador (_same_device, 20261130000187);
--      • não para o dono do iUser como "convidador padrão" de quem entrou sem link (get_default_upline_id).
--    Se a única atividade do convidado deixa de valer (estorno da compra), o convite também é estornado.
--    Convites que já pontuaram antes desta migration continuam valendo (mesma chave pessoa + ação + convidado: não pontua 2 vezes).
-- 3) _award_points usa o fuso do iUser (_iuser_day_start, 20261130000186) e o limite diário/total conta só lançamentos originais.
-- Rollback: supabase/rollbacks/points_reversal_invite_rollback.sql

ALTER TABLE public.profile_points_events
    ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'award',
    ADD COLUMN IF NOT EXISTS base_ref text,
    ADD COLUMN IF NOT EXISTS reason text;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profile_points_events_kind_check') THEN
        ALTER TABLE public.profile_points_events ADD CONSTRAINT profile_points_events_kind_check CHECK (kind IN ('award', 'reversal', 'restore'));
    END IF;
END $$;

UPDATE public.profile_points_events SET base_ref = ref WHERE base_ref IS NULL;
CREATE INDEX IF NOT EXISTS profile_points_events_base_idx ON public.profile_points_events (profile_id, action, base_ref);

-- ── Motor: dar pontos ──────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._award_points(p_profile uuid, p_action text, p_ref text, p_at timestamp with time zone DEFAULT now(), p_enforce_limit boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE r public.point_rules; v_today int; v_total int; v_new int;
BEGIN
    IF p_profile IS NULL THEN RETURN; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_profile) THEN RETURN; END IF;
    FOR r IN SELECT * FROM public.point_rules
              WHERE event = p_action AND is_active AND points <> 0
                AND (starts_at IS NULL OR p_at >= starts_at) AND (ends_at IS NULL OR p_at <= ends_at)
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
        INSERT INTO public.profile_points_events (profile_id, action, points, ref, created_at, kind, base_ref)
        VALUES (p_profile, r.action, r.points, p_ref, p_at, 'award', p_ref)
        ON CONFLICT (profile_id, action, ref) DO NOTHING;
        GET DIAGNOSTICS v_new = ROW_COUNT;
        IF v_new > 0 THEN
            INSERT INTO public.profile_points (profile_id, total) VALUES (p_profile, r.points)
            ON CONFLICT (profile_id) DO UPDATE SET total = public.profile_points.total + EXCLUDED.total, updated_at = now();
        END IF;
    END LOOP;
END; $function$;

-- ── Motor: estornar (atividade deixou de valer) ────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._revoke_points(p_profile uuid, p_event text, p_ref text, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE a record; v_new int;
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
        GET DIAGNOSTICS v_new = ROW_COUNT;
        IF v_new > 0 THEN
            UPDATE public.profile_points SET total = total - a.net, updated_at = now() WHERE profile_id = p_profile;
        END IF;
    END LOOP;
END;
$$;

-- ── Motor: devolver (a atividade voltou a valer, ex.: moderação restaurou) ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._restore_points(p_profile uuid, p_event text, p_ref text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE a record; v_new int;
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
        GET DIAGNOSTICS v_new = ROW_COUNT;
        IF v_new > 0 THEN
            UPDATE public.profile_points SET total = total + (a.awarded - a.net), updated_at = now() WHERE profile_id = p_profile;
        END IF;
    END LOOP;
END;
$$;

-- ── Convite ativo ──────────────────────────────────────────────────────────────────────────────────────────────────
-- p_counterpart = quem esteve do outro lado da atividade (dono da loja, motorista, quem prestou o serviço).
CREATE OR REPLACE FUNCTION public._award_invite_activity(p_invitee uuid, p_counterpart uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_up uuid;
BEGIN
    IF p_invitee IS NULL THEN RETURN; END IF;
    SELECT upline_id INTO v_up FROM public.profiles WHERE id = p_invitee;
    IF v_up IS NULL OR v_up = p_invitee THEN RETURN; END IF;
    IF v_up = public.get_default_upline_id() THEN RETURN; END IF;
    IF p_counterpart IS NOT NULL AND p_counterpart = v_up THEN RETURN; END IF;
    IF public._same_device(p_invitee, v_up) THEN RETURN; END IF;
    PERFORM public._award_points(v_up, 'invite_signup', p_invitee::text);
END;
$$;

-- O convidado ainda tem alguma atividade real que conta (fora a que está sendo estornada)?
CREATE OR REPLACE FUNCTION public._invitee_has_activity(p_invitee uuid, p_except_order uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    WITH up AS (SELECT upline_id AS id FROM public.profiles WHERE id = p_invitee)
    SELECT EXISTS (
               SELECT 1 FROM public.orders o JOIN public.stores s ON s.id = o.store_id, up
                WHERE o.buyer_id = p_invitee AND o.status = 'paid' AND o.id IS DISTINCT FROM p_except_order
                  AND s.owner_id IS DISTINCT FROM up.id
                  AND NOT EXISTS (SELECT 1 FROM public.delivery_disputes d WHERE d.order_id = o.id AND d.status = 'decided'
                                    AND d.outcome IN ('driver_at_fault', 'store_at_fault')))
        OR EXISTS (SELECT 1 FROM public.ride_requests r, up
                    WHERE r.requester_id = p_invitee AND r.status = 'completed' AND r.order_id IS NULL AND r.driver_id IS DISTINCT FROM up.id)
        OR EXISTS (SELECT 1 FROM public.appointments a, up
                    WHERE a.customer_id = p_invitee AND a.status = 'completed'
                      AND COALESCE(a.provider_profile_id, a.owner_id) IS DISTINCT FROM up.id)
$$;

CREATE OR REPLACE FUNCTION public._revoke_invite_if_inactive(p_invitee uuid, p_except_order uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_up uuid;
BEGIN
    SELECT upline_id INTO v_up FROM public.profiles WHERE id = p_invitee;
    IF v_up IS NULL THEN RETURN; END IF;
    IF NOT public._invitee_has_activity(p_invitee, p_except_order) THEN
        PERFORM public._revoke_points(v_up, 'invite_signup', p_invitee::text, 'a atividade do convidado deixou de valer');
    END IF;
END;
$$;

-- Cadastro pelo link não pontua mais sozinho (o gatilho fica, sem efeito, para não mexer na ordem dos gatilhos de profiles).
CREATE OR REPLACE FUNCTION public.trg_points_invite()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    RETURN NEW;   -- o convite pontua na 1ª atividade real do convidado (_award_invite_activity)
END; $function$;

-- ── Pedidos: compra paga dá pontos e conta o convite; saiu de "pago", estorna ───────────────────────────────────────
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
        EXCEPTION WHEN OTHERS THEN NULL; END;
    ELSIF OLD.status = 'paid' AND NEW.status IS DISTINCT FROM 'paid' THEN
        BEGIN
            PERFORM public._revoke_points(NEW.buyer_id, 'purchase_completed', NEW.id::text, 'o pedido deixou de estar pago');
            PERFORM public._revoke_invite_if_inactive(NEW.buyer_id, NEW.id);
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END; $function$;

-- ── Disputa de entrega decidida com culpa: a compra não valeu ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_points_dispute()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.status = 'decided' AND OLD.status IS DISTINCT FROM 'decided' AND NEW.outcome IN ('driver_at_fault', 'store_at_fault')
       AND NEW.customer_id IS NOT NULL AND NEW.order_id IS NOT NULL THEN
        BEGIN
            PERFORM public._revoke_points(NEW.customer_id, 'purchase_completed', NEW.order_id::text, 'disputa de entrega decidida');
            PERFORM public._revoke_invite_if_inactive(NEW.customer_id, NEW.order_id);
        EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS delivery_disputes_points ON public.delivery_disputes;
CREATE TRIGGER delivery_disputes_points AFTER UPDATE OF status ON public.delivery_disputes
    FOR EACH ROW EXECUTE FUNCTION public.trg_points_dispute();

-- ── Avaliação apagada ───────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_points_review_revoke()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    BEGIN PERFORM public._revoke_points(OLD.profile_id, 'review_given', OLD.id::text, 'avaliação apagada'); EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS product_reviews_points_revoke ON public.product_reviews;
CREATE TRIGGER product_reviews_points_revoke AFTER DELETE ON public.product_reviews
    FOR EACH ROW EXECUTE FUNCTION public.trg_points_review_revoke();

-- ── Deixou de seguir ────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_points_follow_revoke()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    BEGIN
        PERFORM public._revoke_points(OLD.follower_id, 'follow_given', OLD.following_id::text, 'deixou de seguir');
        PERFORM public._revoke_points(OLD.following_id, 'follow_received', OLD.follower_id::text, 'perdeu o seguidor');
    EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS follows_points_revoke ON public.follows;
CREATE TRIGGER follows_points_revoke AFTER DELETE ON public.follows
    FOR EACH ROW EXECUTE FUNCTION public.trg_points_follow_revoke();

-- ── Publicação ou serviço apagado ───────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_points_product_revoke()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_owner uuid;
BEGIN
    BEGIN
        IF OLD.listing_type = 'publication' AND OLD.store_id IS NULL AND OLD.owner_id IS NOT NULL THEN
            PERFORM public._revoke_points(OLD.owner_id, 'publication_created', OLD.id::text, 'publicação apagada');
        ELSIF OLD.listing_type = 'service_offer' AND OLD.owner_id IS NOT NULL THEN
            PERFORM public._revoke_points(OLD.owner_id, 'service_published', OLD.id::text, 'serviço apagado');
        ELSIF OLD.type = 'service' AND OLD.store_id IS NOT NULL THEN
            SELECT owner_id INTO v_owner FROM public.stores WHERE id = OLD.store_id;
            PERFORM public._revoke_points(v_owner, 'service_published', OLD.id::text, 'serviço apagado');
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS products_points_revoke ON public.products;
CREATE TRIGGER products_points_revoke AFTER DELETE ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.trg_points_product_revoke();

-- ── Moderação: conteúdo ocultado perde os pontos; restaurado, ganha de volta ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_points_moderation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_event text; v_profile uuid;
BEGIN
    IF NEW.target_type = 'product_review' THEN
        v_event := 'review_given';
        SELECT profile_id INTO v_profile FROM public.product_reviews WHERE id = NEW.target_id;
    ELSIF NEW.target_type = 'publication' THEN
        v_event := 'publication_created';
        SELECT owner_id INTO v_profile FROM public.products WHERE id = NEW.target_id;
    ELSE
        RETURN NEW;
    END IF;
    v_profile := COALESCE(v_profile, NEW.author_id);
    BEGIN
        IF NEW.status = 'hidden' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'hidden') THEN
            PERFORM public._revoke_points(v_profile, v_event, NEW.target_id::text, 'conteúdo ocultado pela moderação');
        ELSIF TG_OP = 'UPDATE' AND OLD.status = 'hidden' AND NEW.status IS DISTINCT FROM 'hidden' THEN
            PERFORM public._restore_points(v_profile, v_event, NEW.target_id::text);
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL; END;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS content_moderation_points ON public.content_moderation;
CREATE TRIGGER content_moderation_points AFTER INSERT OR UPDATE OF status ON public.content_moderation
    FOR EACH ROW EXECUTE FUNCTION public.trg_points_moderation();

-- ── Corrida concluída e serviço concluído contam o convite ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trg_points_ride_invite()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' AND NEW.order_id IS NULL THEN
        BEGIN PERFORM public._award_invite_activity(NEW.requester_id, NEW.driver_id); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS ride_requests_points_invite ON public.ride_requests;
CREATE TRIGGER ride_requests_points_invite AFTER UPDATE OF status ON public.ride_requests
    FOR EACH ROW EXECUTE FUNCTION public.trg_points_ride_invite();

CREATE OR REPLACE FUNCTION public.trg_points_appointment_invite()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
        BEGIN PERFORM public._award_invite_activity(NEW.customer_id, COALESCE(NEW.provider_profile_id, NEW.owner_id)); EXCEPTION WHEN OTHERS THEN NULL; END;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS appointments_points_invite ON public.appointments;
CREATE TRIGGER appointments_points_invite AFTER UPDATE OF status ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public.trg_points_appointment_invite();

-- ── "Minha pontuação": vezes e pontos já descontam os estornos ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_my_points()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'total', COALESCE((SELECT total FROM public.profile_points WHERE profile_id = auth.uid()), 0),
        'rules', COALESCE((SELECT jsonb_agg(jsonb_build_object('action', r.action, 'label', r.label, 'description', r.description,
                    'points', r.points, 'daily_limit', r.daily_limit) ORDER BY r.sort_order) FROM public.point_rules r
                    WHERE r.is_active AND r.points > 0 AND (r.starts_at IS NULL OR r.starts_at <= now()) AND (r.ends_at IS NULL OR r.ends_at >= now())), '[]'::jsonb),
        'by_action', COALESCE((SELECT jsonb_agg(jsonb_build_object('action', e.action, 'times', e.times, 'points', e.pts)) FROM (
                    SELECT action, count(*) FILTER (WHERE net <> 0) AS times, sum(net) AS pts
                      FROM (SELECT action, base_ref, sum(points) AS net FROM public.profile_points_events
                             WHERE profile_id = auth.uid() GROUP BY action, base_ref) b
                     GROUP BY action) e), '[]'::jsonb)
    ) WHERE auth.uid() IS NOT NULL;
$function$;

-- Texto da regra (aparece em "Como pontua").
UPDATE public.point_events
   SET label = 'Convidar alguém ativo',
       description = 'Quem entrou pelo seu convite fez a 1ª compra, corrida ou serviço com outra pessoa'
 WHERE event = 'invite_signup';
UPDATE public.point_rules
   SET label = 'Convidar alguém ativo',
       description = 'Quem entrou pelo seu convite fez a 1ª compra, corrida ou serviço com outra pessoa'
 WHERE action = 'invite_signup';

REVOKE ALL ON FUNCTION public._revoke_points(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._restore_points(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._award_invite_activity(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._invitee_has_activity(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._revoke_invite_if_inactive(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._award_points(uuid, text, text, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_points_dispute() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_points_review_revoke() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_points_follow_revoke() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_points_product_revoke() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_points_moderation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_points_ride_invite() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_points_appointment_invite() FROM PUBLIC, anon, authenticated;
