-- Ranking de VISIBILIDADE (30/11/2026): "quem ou o que foi mais visto ontem" fica no topo do outdoor amarelo.
-- Mistura tudo (loja, produto, serviço, publicação, digital, pessoa, imóvel, flash, pedido de serviço).
--   pontuação = visitas + impressões / 20   (visita pesa 20 vezes mais que impressão de cartão)
--   dia = o dia anterior no horário de Porto Velho; o ranking muda todo dia.
-- Visitas vêm de duas fontes, ambas num só lugar (view_daily):
--   1) os CONTADORES que já existem (products, stores, profiles, service_requests, rental_listings.view_count):
--      um gatilho grava o aumento no dia, sem mexer nas funções que já contam;
--   2) record_views (flash, publicação no feed, digital tocado, impressão de cartão...).
-- Fora do ranking (não são coisas para ver): digital_page (a página do produto já conta em products.view_count),
-- driver_call (a página do motorista já conta em profiles), vehicle, community, conversation, forum_*, outdoor, radar.
-- Não é backfill: começa a contar a partir de agora (o primeiro dia completo é o de amanhã).

CREATE TABLE IF NOT EXISTS public.view_daily (
    day date NOT NULL,
    kind text NOT NULL,
    ref_id uuid NOT NULL,
    visits bigint NOT NULL DEFAULT 0,
    impressions bigint NOT NULL DEFAULT 0,
    PRIMARY KEY (day, kind, ref_id)
);
ALTER TABLE public.view_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.view_daily FROM PUBLIC, anon, authenticated;

-- dia de hoje no horário de Porto Velho (o ranking "ontem" é por este fuso)
CREATE OR REPLACE FUNCTION public._view_today() RETURNS date
LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'America/Porto_Velho')::date $$;

CREATE OR REPLACE FUNCTION public._view_bump(p_kind text, p_ref uuid, p_visits bigint, p_impr bigint) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    INSERT INTO public.view_daily (day, kind, ref_id, visits, impressions)
    VALUES (public._view_today(), p_kind, p_ref, COALESCE(p_visits, 0), COALESCE(p_impr, 0))
    ON CONFLICT (day, kind, ref_id) DO UPDATE
        SET visits = view_daily.visits + EXCLUDED.visits,
            impressions = view_daily.impressions + EXCLUDED.impressions
$$;
REVOKE ALL ON FUNCTION public._view_bump(text, uuid, bigint, bigint) FROM PUBLIC, anon, authenticated;

-- gatilho dos contadores que já existem: cada AUMENTO de view_count vira visitas do dia
CREATE OR REPLACE FUNCTION public._view_counter_delta() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_kind text := CASE TG_TABLE_NAME
        WHEN 'products' THEN 'product'
        WHEN 'stores' THEN 'store'
        WHEN 'profiles' THEN 'profile'
        WHEN 'service_requests' THEN 'service_request'
        WHEN 'rental_listings' THEN 'rental'
    END;
    v_delta bigint;
BEGIN
    v_delta := COALESCE(NEW.view_count, 0) - COALESCE(OLD.view_count, 0);
    IF v_delta > 0 THEN
        PERFORM public._view_bump(v_kind, NEW.id, v_delta, 0);
    END IF;
    RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public._view_counter_delta() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS view_daily_products ON public.products;
CREATE TRIGGER view_daily_products AFTER UPDATE OF view_count ON public.products
    FOR EACH ROW EXECUTE FUNCTION public._view_counter_delta();
DROP TRIGGER IF EXISTS view_daily_stores ON public.stores;
CREATE TRIGGER view_daily_stores AFTER UPDATE OF view_count ON public.stores
    FOR EACH ROW EXECUTE FUNCTION public._view_counter_delta();
DROP TRIGGER IF EXISTS view_daily_profiles ON public.profiles;
CREATE TRIGGER view_daily_profiles AFTER UPDATE OF view_count ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public._view_counter_delta();
DROP TRIGGER IF EXISTS view_daily_service_requests ON public.service_requests;
CREATE TRIGGER view_daily_service_requests AFTER UPDATE OF view_count ON public.service_requests
    FOR EACH ROW EXECUTE FUNCTION public._view_counter_delta();
DROP TRIGGER IF EXISTS view_daily_rental_listings ON public.rental_listings;
CREATE TRIGGER view_daily_rental_listings AFTER UPDATE OF view_count ON public.rental_listings
    FOR EACH ROW EXECUTE FUNCTION public._view_counter_delta();

-- record_views (migration 170) agora também grava no dia: impressão soma em impressions, o resto em visits
CREATE OR REPLACE FUNCTION public.record_views(p_kind text, p_refs uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_ref uuid;
    v_n int := 0;
    v_refs uuid[];
    v_hour timestamptz := date_trunc('hour', now());
    v_day date := public._view_today();
    v_ins int;
    v_anon int;
BEGIN
    IF NOT public.view_kind_ok(p_kind) THEN RETURN 0; END IF;
    IF p_refs IS NULL OR cardinality(p_refs) = 0 THEN RETURN 0; END IF;
    v_refs := (SELECT array_agg(DISTINCT r) FROM unnest(p_refs[1:60]) AS r WHERE r IS NOT NULL);
    IF v_refs IS NULL THEN RETURN 0; END IF;

    FOREACH v_ref IN ARRAY v_refs LOOP
        IF v_uid IS NOT NULL THEN
            INSERT INTO public.view_hits (kind, ref_id, actor, day) VALUES (p_kind, v_ref, v_uid, v_day)
            ON CONFLICT DO NOTHING;
            GET DIAGNOSTICS v_ins = ROW_COUNT;
            IF v_ins = 0 THEN CONTINUE; END IF;
        ELSE
            INSERT INTO public.view_anon_buckets (kind, ref_id, hour, n) VALUES (p_kind, v_ref, v_hour, 1)
            ON CONFLICT (kind, ref_id, hour) DO UPDATE SET n = view_anon_buckets.n + 1
            WHERE view_anon_buckets.n < 200
            RETURNING n INTO v_anon;
            IF v_anon IS NULL THEN CONTINUE; END IF;
        END IF;

        INSERT INTO public.view_totals (kind, ref_id, total, last_at) VALUES (p_kind, v_ref, 1, now())
        ON CONFLICT (kind, ref_id) DO UPDATE SET total = view_totals.total + 1, last_at = now();

        IF p_kind = 'impression' THEN
            PERFORM public._view_bump(p_kind, v_ref, 0, 1);
        ELSE
            PERFORM public._view_bump(p_kind, v_ref, 1, 0);
        END IF;
        v_n := v_n + 1;
    END LOOP;
    RETURN v_n;
END; $$;

-- O ranking: cada linha é um ITEM (já resolvido para o que ele é), com visitas, impressões e pontuação.
CREATE OR REPLACE FUNCTION public.get_most_viewed(p_day date DEFAULT NULL, p_limit int DEFAULT 6)
RETURNS TABLE (item_type text, item_id uuid, name text, image text, href text, visits bigint, impressions bigint, score numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
WITH d AS (SELECT COALESCE(p_day, public._view_today() - 1) AS day),
raw AS (
    SELECT vd.kind, vd.ref_id, vd.visits, vd.impressions
    FROM public.view_daily vd, d
    WHERE vd.day = d.day AND vd.ref_id <> '00000000-0000-0000-0000-000000000000'
),
mapped AS (
    -- visitas de cada tipo viram o item certo
    SELECT 'product'::text AS item_type, r.ref_id AS item_id, r.visits, 0::bigint AS impressions FROM raw r WHERE r.kind = 'product'
    UNION ALL
    SELECT 'product', r.ref_id, r.visits, 0 FROM raw r WHERE r.kind = 'publication'
    UNION ALL
    SELECT 'product', dc.product_id, r.visits, 0 FROM raw r JOIN public.digital_contents dc ON dc.id = r.ref_id WHERE r.kind = 'digital_play'
    UNION ALL
    SELECT 'store', r.ref_id, r.visits, 0 FROM raw r WHERE r.kind = 'store'
    UNION ALL
    SELECT 'profile', r.ref_id, r.visits, 0 FROM raw r WHERE r.kind = 'profile'
    UNION ALL
    SELECT 'service_request', r.ref_id, r.visits, 0 FROM raw r WHERE r.kind = 'service_request'
    UNION ALL
    SELECT 'rental', r.ref_id, r.visits, 0 FROM raw r WHERE r.kind = 'rental'
    UNION ALL
    SELECT 'flash', r.ref_id, r.visits, 0 FROM raw r WHERE r.kind = 'flash'
    UNION ALL
    SELECT 'community', r.ref_id, r.visits, 0 FROM raw r WHERE r.kind = 'community'
    UNION ALL
    -- impressões: o cartão mostra um item; descobrimos o que ele é pelo id
    SELECT CASE
             WHEN EXISTS (SELECT 1 FROM public.products p WHERE p.id = r.ref_id) THEN 'product'
             WHEN EXISTS (SELECT 1 FROM public.stores s WHERE s.id = r.ref_id) THEN 'store'
             WHEN EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = r.ref_id) THEN 'profile'
             WHEN EXISTS (SELECT 1 FROM public.rental_listings rl WHERE rl.id = r.ref_id) THEN 'rental'
             WHEN EXISTS (SELECT 1 FROM public.service_requests sr WHERE sr.id = r.ref_id) THEN 'service_request'
             WHEN EXISTS (SELECT 1 FROM public.flashes f WHERE f.id = r.ref_id) THEN 'flash'
             WHEN EXISTS (SELECT 1 FROM public.communities c WHERE c.id = r.ref_id AND c.is_listed) THEN 'community'
             ELSE NULL
           END, r.ref_id, 0, r.impressions
    FROM raw r WHERE r.kind = 'impression'
),
agg AS (
    SELECT m.item_type, m.item_id, SUM(m.visits)::bigint AS visits, SUM(m.impressions)::bigint AS impressions
    FROM mapped m
    WHERE m.item_type IS NOT NULL AND m.item_id IS NOT NULL
    GROUP BY m.item_type, m.item_id
),
shown AS (
    SELECT a.*,
        CASE a.item_type
            WHEN 'product' THEN (SELECT p.name FROM public.products p WHERE p.id = a.item_id AND p.is_active AND NOT public._is_hidden('product', p.id))
            WHEN 'store' THEN (SELECT s.name FROM public.stores s WHERE s.id = a.item_id AND s.is_active)
            WHEN 'profile' THEN (SELECT pr.name FROM public.profiles pr WHERE pr.id = a.item_id AND pr.is_active AND NOT pr.is_blocked)
            WHEN 'service_request' THEN (SELECT sr.service_type FROM public.service_requests sr WHERE sr.id = a.item_id)
            WHEN 'rental' THEN (SELECT rl.title FROM public.rental_listings rl WHERE rl.id = a.item_id)
            WHEN 'community' THEN (SELECT c.name FROM public.communities c WHERE c.id = a.item_id AND c.is_listed)
            WHEN 'flash' THEN (SELECT left(COALESCE(f.content, 'Flash'), 80) FROM public.flashes f WHERE f.id = a.item_id AND NOT public._is_hidden('flash', f.id))
        END AS name
    FROM agg a
)
SELECT s.item_type, s.item_id,
    s.name,
    CASE s.item_type
        WHEN 'product' THEN (SELECT p.image_url FROM public.products p WHERE p.id = s.item_id)
        WHEN 'store' THEN (SELECT st.logo_url FROM public.stores st WHERE st.id = s.item_id)
        WHEN 'profile' THEN (SELECT pr.avatar_url FROM public.profiles pr WHERE pr.id = s.item_id)
        WHEN 'rental' THEN (SELECT rl.photos[1] FROM public.rental_listings rl WHERE rl.id = s.item_id)
        WHEN 'community' THEN (SELECT c.image_url FROM public.communities c WHERE c.id = s.item_id)
        -- foto de flash só quando é um link direto (o resto é arquivo do armazenamento: o app resolve)
        WHEN 'flash' THEN (SELECT CASE WHEN f.media_url LIKE 'http%' THEN f.media_url END FROM public.flashes f WHERE f.id = s.item_id)
    END AS image,
    CASE s.item_type
        WHEN 'product' THEN (SELECT '/' || COALESCE(st."storeSlug", pr."profileSlug") || '/' || p.slug
                             FROM public.products p
                             LEFT JOIN public.stores st ON st.id = p.store_id
                             LEFT JOIN public.profiles pr ON pr.id = p.owner_id
                             WHERE p.id = s.item_id)
        WHEN 'store' THEN (SELECT '/' || st."storeSlug" FROM public.stores st WHERE st.id = s.item_id)
        WHEN 'profile' THEN (SELECT '/' || pr."profileSlug" FROM public.profiles pr WHERE pr.id = s.item_id)
        WHEN 'rental' THEN (SELECT '/imoveis/' || rl.slug FROM public.rental_listings rl WHERE rl.id = s.item_id)
        WHEN 'flash' THEN '/flash?de=' || s.item_id::text
        WHEN 'service_request' THEN '/procurar-servico?ver=' || s.item_id::text
        WHEN 'community' THEN (SELECT '/comunidade/' || c.slug FROM public.communities c WHERE c.id = s.item_id)
    END AS href,
    s.visits, s.impressions,
    (s.visits + s.impressions / 20.0)::numeric AS score
FROM shown s
WHERE s.name IS NOT NULL
ORDER BY score DESC, s.visits DESC, s.item_id
LIMIT LEAST(GREATEST(COALESCE(p_limit, 6), 1), 50)
$$;

REVOKE ALL ON FUNCTION public.get_most_viewed(date, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_most_viewed(date, int) TO anon, authenticated, service_role;
