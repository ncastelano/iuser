-- De onde vêm as pessoas: origem do Flash e métricas do dono — passo 1 (banco).
-- Regras: docs/decisions/0011-origem-do-flash-metricas-do-dono.md
-- O app grava só pelas funções abaixo. A origem de um pedido é conferida nos eventos guardados.
-- Guarda tudo (sem prazo de exclusão), como decidido. Quem desliga a medição no perfil não gera eventos.

-- 1. Preferência de medição (privada). Padrão: ligada.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS origin_tracking boolean NOT NULL DEFAULT true;

-- 2. Eventos (sem acesso do app: só pelas funções)
CREATE TABLE IF NOT EXISTS public.flash_origin_events (
    id bigserial PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    event text NOT NULL CHECK (event IN ('view', 'dwell', 'open_profile', 'open_store', 'add_cart')),
    flash_id uuid NOT NULL REFERENCES public.flashes(id) ON DELETE CASCADE,
    author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    store_id uuid REFERENCES public.stores(id) ON DELETE CASCADE,
    viewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    session_id text NOT NULL CHECK (char_length(session_id) BETWEEN 8 AND 64),
    ms integer NOT NULL DEFAULT 0 CHECK (ms BETWEEN 0 AND 600000)
);
CREATE INDEX IF NOT EXISTS flash_origin_events_flash_idx ON public.flash_origin_events (flash_id, event, created_at);
CREATE INDEX IF NOT EXISTS flash_origin_events_session_idx ON public.flash_origin_events (session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS flash_origin_events_store_idx ON public.flash_origin_events (store_id, created_at) WHERE store_id IS NOT NULL;
ALTER TABLE public.flash_origin_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flash_origin_events FROM PUBLIC, anon, authenticated;

-- pedido ligado à origem (a ligação é conferida antes de gravar)
CREATE TABLE IF NOT EXISTS public.order_flash_origin (
    order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
    flash_id uuid NOT NULL REFERENCES public.flashes(id) ON DELETE CASCADE,
    session_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.order_flash_origin ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_flash_origin FROM PUBLIC, anon, authenticated;

-- 3. Registrar um passo do caminho (o app chama esta função)
CREATE OR REPLACE FUNCTION public.record_flash_origin(
    p_event text, p_flash uuid, p_session text, p_store uuid DEFAULT NULL, p_ms integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_author uuid;
    v_author_ok boolean;
    v_hidden boolean;
    v_recent int;
BEGIN
    IF p_event NOT IN ('view', 'dwell', 'open_profile', 'open_store', 'add_cart') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'bad_event');
    END IF;
    IF p_session IS NULL OR char_length(p_session) NOT BETWEEN 8 AND 64 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'bad_session');
    END IF;

    -- o flash precisa existir, estar visível e o autor ativo
    SELECT f.author_id,
           (COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)),
           public._is_hidden('flash', f.id)
      INTO v_author, v_author_ok, v_hidden
      FROM public.flashes f JOIN public.profiles p ON p.id = f.author_id
     WHERE f.id = p_flash;
    IF v_author IS NULL OR NOT v_author_ok OR v_hidden THEN
        RETURN jsonb_build_object('ok', false, 'error', 'flash_unavailable');
    END IF;

    -- quem está logado e desligou a medição não gera nada; o próprio autor também não conta
    IF v_uid IS NOT NULL AND (v_uid = v_author OR EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND NOT origin_tracking)) THEN
        RETURN jsonb_build_object('ok', true, 'recorded', false);
    END IF;

    -- evento de loja: a loja precisa existir e estar ativa
    IF p_event IN ('open_store', 'add_cart') THEN
        IF p_store IS NULL OR NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = p_store AND s.is_active AND NOT COALESCE(s.is_private, false)) THEN
            RETURN jsonb_build_object('ok', false, 'error', 'store_unavailable');
        END IF;
    END IF;

    -- limite por sessão: 300 registros por hora (anti-robô)
    SELECT count(*) INTO v_recent FROM public.flash_origin_events e
     WHERE e.session_id = p_session AND e.created_at > now() - interval '1 hour';
    IF v_recent >= 300 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
    END IF;

    -- uma visualização por sessão e flash a cada 10 minutos
    IF p_event = 'view' AND EXISTS (SELECT 1 FROM public.flash_origin_events e
            WHERE e.event = 'view' AND e.flash_id = p_flash AND e.session_id = p_session
              AND e.created_at > now() - interval '10 minutes') THEN
        RETURN jsonb_build_object('ok', true, 'recorded', false);
    END IF;

    INSERT INTO public.flash_origin_events (event, flash_id, author_id, store_id, viewer_id, session_id, ms)
    VALUES (p_event, p_flash, v_author, CASE WHEN p_event IN ('open_store', 'add_cart') THEN p_store END,
            v_uid, p_session, GREATEST(0, LEAST(COALESCE(p_ms, 0), 120000)));
    RETURN jsonb_build_object('ok', true, 'recorded', true);
END;
$$;
REVOKE ALL ON FUNCTION public.record_flash_origin(text, uuid, text, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_flash_origin(text, uuid, text, uuid, integer) TO anon, authenticated;

-- 4. Ligar um pedido à origem: só quem fez o pedido, e só se a mesma sessão passou pela loja vindo do flash (até 7 dias)
CREATE OR REPLACE FUNCTION public.attach_flash_origin_to_order(p_order uuid, p_session text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_order public.orders%ROWTYPE;
    v_flash uuid;
BEGIN
    IF p_session IS NULL OR char_length(p_session) NOT BETWEEN 8 AND 64 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'bad_session');
    END IF;
    SELECT * INTO v_order FROM public.orders WHERE id = p_order;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'order_not_found'); END IF;
    IF v_uid IS NULL OR v_order.buyer_id IS DISTINCT FROM v_uid THEN
        RETURN jsonb_build_object('ok', false, 'error', 'not_buyer');
    END IF;
    IF EXISTS (SELECT 1 FROM public.order_flash_origin o WHERE o.order_id = p_order) THEN
        RETURN jsonb_build_object('ok', true, 'attached', false);
    END IF;

    -- a origem é o último flash que levou esta sessão a esta loja
    SELECT e.flash_id INTO v_flash
      FROM public.flash_origin_events e
     WHERE e.session_id = p_session
       AND e.store_id = v_order.store_id
       AND e.event IN ('open_store', 'add_cart')
       AND e.created_at > now() - interval '7 days'
     ORDER BY e.created_at DESC
     LIMIT 1;
    IF v_flash IS NULL THEN
        RETURN jsonb_build_object('ok', true, 'attached', false);
    END IF;
    INSERT INTO public.order_flash_origin (order_id, flash_id, session_id) VALUES (p_order, v_flash, p_session);
    RETURN jsonb_build_object('ok', true, 'attached', true, 'flash', v_flash);
END;
$$;
REVOKE ALL ON FUNCTION public.attach_flash_origin_to_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_flash_origin_to_order(uuid, text) TO authenticated;

-- 5. Métricas do dono do perfil: por flash dele (só o próprio dono lê)
CREATE OR REPLACE FUNCTION public.flash_origin_metrics_profile(p_profile uuid, p_days integer DEFAULT 30)
RETURNS TABLE (flash_id uuid, views bigint, identified_viewers bigint, anonymous_viewers bigint,
               avg_seconds numeric, opened_profile bigint, opened_store bigint, added_cart bigint,
               orders bigint, orders_total numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH own AS (
        SELECT f.id FROM public.flashes f WHERE f.author_id = p_profile AND p_profile = auth.uid()
    ),
    ev AS (
        SELECT e.* FROM public.flash_origin_events e
          JOIN own ON own.id = e.flash_id
         WHERE e.created_at > now() - make_interval(days => GREATEST(1, LEAST(COALESCE(p_days, 30), 3650)))
    ),
    pedidos AS (
        SELECT o.flash_id, count(*) AS n, sum(ord.total_amount) AS total
          FROM public.order_flash_origin o
          JOIN public.orders ord ON ord.id = o.order_id
         WHERE ord.status = 'paid' AND o.flash_id IN (SELECT id FROM own)
         GROUP BY o.flash_id
    )
    SELECT f.id,
           count(ev.id) FILTER (WHERE ev.event = 'view'),
           count(DISTINCT ev.viewer_id) FILTER (WHERE ev.event = 'view' AND ev.viewer_id IS NOT NULL),
           count(DISTINCT ev.session_id) FILTER (WHERE ev.event = 'view' AND ev.viewer_id IS NULL),
           round(COALESCE(sum(ev.ms) FILTER (WHERE ev.event = 'dwell'), 0)::numeric / 1000
                 / NULLIF(count(DISTINCT ev.session_id) FILTER (WHERE ev.event = 'view'), 0), 1),
           count(ev.id) FILTER (WHERE ev.event = 'open_profile'),
           count(ev.id) FILTER (WHERE ev.event = 'open_store'),
           count(ev.id) FILTER (WHERE ev.event = 'add_cart'),
           COALESCE(max(pedidos.n), 0),
           COALESCE(max(pedidos.total), 0)
      FROM own f
      LEFT JOIN ev ON ev.flash_id = f.id
      LEFT JOIN pedidos ON pedidos.flash_id = f.id
     GROUP BY f.id;
$$;
REVOKE ALL ON FUNCTION public.flash_origin_metrics_profile(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flash_origin_metrics_profile(uuid, integer) TO authenticated;

-- 6. Métricas do dono da loja: o que veio dos flashes, por flash
CREATE OR REPLACE FUNCTION public.flash_origin_metrics_store(p_store uuid, p_days integer DEFAULT 30)
RETURNS TABLE (flash_id uuid, opened_store bigint, added_cart bigint, orders bigint, orders_total numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH dono AS (
        SELECT s.id FROM public.stores s WHERE s.id = p_store AND s.owner_id = auth.uid()
    ),
    ev AS (
        SELECT e.id, e.flash_id, e.event FROM public.flash_origin_events e
          JOIN dono ON dono.id = e.store_id
         WHERE e.created_at > now() - make_interval(days => GREATEST(1, LEAST(COALESCE(p_days, 30), 3650)))
    ),
    pedidos AS (
        SELECT o.flash_id, count(*) AS n, sum(ord.total_amount) AS total
          FROM public.order_flash_origin o
          JOIN public.orders ord ON ord.id = o.order_id
         WHERE ord.status = 'paid' AND ord.store_id IN (SELECT id FROM dono)
         GROUP BY o.flash_id
    )
    SELECT ev.flash_id,
           count(ev.id) FILTER (WHERE ev.event = 'open_store'),
           count(ev.id) FILTER (WHERE ev.event = 'add_cart'),
           COALESCE(max(pedidos.n), 0),
           COALESCE(max(pedidos.total), 0)
      FROM ev
      LEFT JOIN pedidos ON pedidos.flash_id = ev.flash_id
     GROUP BY ev.flash_id;
$$;
REVOKE ALL ON FUNCTION public.flash_origin_metrics_store(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flash_origin_metrics_store(uuid, integer) TO authenticated;

-- 7. Quem veio pelo flash (com nome só de quem está logado; quem não está logado aparece como não identificado)
CREATE OR REPLACE FUNCTION public.flash_origin_visitors(p_owner_profile uuid, p_store uuid DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS TABLE (created_at timestamptz, event text, flash_id uuid, viewer_name text, viewer_slug text, viewer_avatar text, ms integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT e.created_at, e.event, e.flash_id,
           CASE WHEN e.viewer_id IS NOT NULL THEN p.name END,
           CASE WHEN e.viewer_id IS NOT NULL THEN p."profileSlug" END,
           CASE WHEN e.viewer_id IS NOT NULL THEN p.avatar_url END,
           e.ms
      FROM public.flash_origin_events e
      LEFT JOIN public.profiles p ON p.id = e.viewer_id
     WHERE e.event IN ('open_profile', 'open_store', 'add_cart')
       AND (
            (p_store IS NULL AND e.author_id = p_owner_profile AND p_owner_profile = auth.uid())
         OR (p_store IS NOT NULL AND e.store_id = p_store
             AND EXISTS (SELECT 1 FROM public.stores s WHERE s.id = p_store AND s.owner_id = auth.uid())))
     ORDER BY e.created_at DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
$$;
REVOKE ALL ON FUNCTION public.flash_origin_visitors(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flash_origin_visitors(uuid, uuid, integer) TO authenticated;

-- 8. A pessoa liga ou desliga a medição (desligada: nada mais é gravado com a conta dela)
CREATE OR REPLACE FUNCTION public.set_origin_tracking(p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'login_required'); END IF;
    UPDATE public.profiles SET origin_tracking = p_on WHERE id = auth.uid();
    RETURN jsonb_build_object('ok', true, 'on', p_on);
END;
$$;
REVOKE ALL ON FUNCTION public.set_origin_tracking(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_origin_tracking(boolean) TO authenticated;
