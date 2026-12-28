-- Publicações saem das CÓPIAS em flashes em: missão 'publicar' da loja, comentários do Radar, Movimento (linha do tempo)
-- e o ciclo (lojas e pessoas que você segue). Rollback: supabase/rollbacks/publication_consumers_from_flash_rollback.sql
drop function if exists public._store_mission_status(uuid);
drop function if exists public.get_radar_metrics();
drop function if exists public.get_timeline(integer, timestamp with time zone);
CREATE OR REPLACE FUNCTION public._store_mission_status(p_store uuid DEFAULT NULL::uuid)
 RETURNS TABLE(store_id uuid, code text, kind text, title text, hint text, points integer, dest text, sort_order integer, applies boolean, done boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    WITH d AS (SELECT public._mission_day() AS today)
    SELECT s.id, m.code, m.kind, m.title, m.hint, m.points, m.dest, m.sort_order,
           (m.scope = 'all'
            OR (m.scope = 'products' AND s.store_model <> 'services')
            OR (m.scope = 'services' AND s.store_model <> 'products')
            OR (m.scope = 'delivery' AND s.store_model <> 'services')),
           COALESCE(CASE m.code
               WHEN 'logo' THEN btrim(COALESCE(s.logo_url, '')) <> ''
               WHEN 'desc' THEN length(btrim(COALESCE(s.description, ''))) >= 20
               WHEN 'hor'  THEN CASE WHEN jsonb_typeof(s.business_hours::jsonb -> 'weekly') = 'object'
                                     THEN EXISTS (SELECT 1 FROM jsonb_each(s.business_hours::jsonb -> 'weekly') w WHERE w.value ->> 'isOpen' = 'true')
                                     ELSE false END
               WHEN 'age'  THEN COALESCE(s.allow_scheduling, false)
               WHEN 'prim' THEN EXISTS (SELECT 1 FROM public.products p WHERE p.store_id = s.id AND p.is_active AND p.listing_type = 'sale')
               WHEN 'pix'  THEN btrim(COALESCE(s.pix_key, '')) <> ''
               WHEN 'ent'  THEN COALESCE(s.accepts_delivery, false) OR COALESCE(s.accepts_pickup, false) OR COALESCE(s.iuser_delivery_enabled, false)
               WHEN 'pedido' THEN EXISTS (SELECT 1 FROM public.orders o
                                           WHERE o.store_id = s.id AND o.store_visible AND o.status <> 'pending'
                                             AND (o.updated_at AT TIME ZONE 'America/Porto_Velho')::date = d.today)
               WHEN 'conversa' THEN EXISTS (SELECT 1 FROM public.conversations c JOIN public.direct_messages dm ON dm.conversation_id = c.id
                                             WHERE c.store_id = s.id AND dm.sender_id <> c.customer_id
                                               AND (dm.created_at AT TIME ZONE 'America/Porto_Velho')::date = d.today)
               WHEN 'publicacao' THEN EXISTS (SELECT 1 FROM public.flashes p
                                               WHERE p.store_id = s.id
                                                 AND (p.created_at AT TIME ZONE 'America/Porto_Velho')::date = d.today)
               WHEN 'novidade' THEN EXISTS (SELECT 1 FROM public.products p
                                             WHERE p.store_id = s.id AND p.listing_type = 'sale'
                                               AND (p.created_at AT TIME ZONE 'America/Porto_Velho')::date = d.today)
               WHEN 'repasse' THEN EXISTS (SELECT 1 FROM public.store_dues sd
                                            WHERE sd.store_id = s.id AND sd.confirmed_at IS NOT NULL
                                              AND (sd.confirmed_at AT TIME ZONE 'America/Porto_Velho')::date = d.today)
               ELSE false END, false)
      FROM public.stores s
      CROSS JOIN d
      JOIN public.store_missions m ON m.is_active
     WHERE s.is_active AND (p_store IS NULL OR s.id = p_store)
$function$;

CREATE OR REPLACE FUNCTION public.get_radar_metrics()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    WITH
    store_sales AS (SELECT o.store_id AS id, count(*) AS n FROM public.orders o WHERE o.status = 'paid' GROUP BY o.store_id),
    store_pub_comments AS (SELECT f.store_id AS id, count(*) AS n FROM public.flash_comments c JOIN public.flashes f ON f.id = c.flash_id WHERE f.store_id IS NOT NULL AND f.origin_publication_id IS NOT NULL GROUP BY f.store_id),
    store_reviews AS (SELECT r.store_id AS id, count(*) AS n FROM public.product_reviews r WHERE r.store_id IS NOT NULL AND btrim(COALESCE(r.comment, '')) <> '' GROUP BY r.store_id),
    store_followers AS (SELECT f.following_id AS id, count(*) AS n FROM public.follows f GROUP BY f.following_id),
    prod_sales AS (SELECT oi.product_id AS id, sum(oi.quantity) AS n FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id WHERE o.status = 'paid' GROUP BY oi.product_id),
    prod_pub_comments AS (SELECT f.origin_publication_id AS id, count(*) AS n FROM public.flash_comments c JOIN public.flashes f ON f.id = c.flash_id WHERE f.origin_publication_id IS NOT NULL GROUP BY f.origin_publication_id),
    prod_reviews AS (SELECT r.product_id AS id, count(*) AS n FROM public.product_reviews r WHERE btrim(COALESCE(r.comment, '')) <> '' GROUP BY r.product_id)
    SELECT jsonb_build_object(
        'stores', COALESCE((
            SELECT jsonb_object_agg(st.id::text, jsonb_build_object(
                'sales', COALESCE(ss.n, 0),
                'comments', COALESCE(sc.n, 0) + COALESCE(sr.n, 0),
                'followers', COALESCE(sf.n, 0)))
            FROM public.stores st
            LEFT JOIN store_sales ss ON ss.id = st.id
            LEFT JOIN store_pub_comments sc ON sc.id = st.id
            LEFT JOIN store_reviews sr ON sr.id = st.id
            LEFT JOIN store_followers sf ON sf.id = st.id
        ), '{}'::jsonb),
        'products', COALESCE((
            SELECT jsonb_object_agg(p.id::text, jsonb_build_object(
                'sales', COALESCE(ps.n, 0),
                'comments', COALESCE(pc.n, 0) + COALESCE(pr.n, 0)))
            FROM public.products p
            LEFT JOIN prod_sales ps ON ps.id = p.id
            LEFT JOIN prod_pub_comments pc ON pc.id = p.id
            LEFT JOIN prod_reviews pr ON pr.id = p.id
            WHERE COALESCE(ps.n, 0) + COALESCE(pc.n, 0) + COALESCE(pr.n, 0) > 0
        ), '{}'::jsonb)
    );
$function$;

CREATE OR REPLACE FUNCTION public.get_timeline(p_limit integer DEFAULT 20, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    rec record;
    out_items jsonb := '[]'::jsonb;
    n int;
    last_item jsonb;
    cand jsonb;
    k text;
    recent_keys text[];
BEGIN
    IF p_limit IS NULL OR p_limit < 1 THEN p_limit := 20; END IF;
    IF p_limit > 60 THEN p_limit := 60; END IF;

    CREATE TEMP TABLE tl_raw ON COMMIT DROP AS
    SELECT * FROM (
        -- pessoas que entraram (cadastro, não status online)
        SELECT 'joined'::text AS kind, pr.id::text AS ref_id, pr.created_at AS at,
               pr.name AS owner_name, pr."profileSlug" AS owner_slug, pr.avatar_url AS owner_avatar,
               NULL::text AS store_slug, NULL::text AS store_name, NULL::text AS store_logo,
               NULL::text AS title, 'avatars'::text AS img_bucket, pr.avatar_url AS img_path,
               '/' || pr."profileSlug" AS href
        FROM profiles pr
        WHERE pr.is_active = true AND pr."profileSlug" IS NOT NULL AND coalesce(pr.is_blocked, false) = false
          AND (p_before IS NULL OR pr.created_at < p_before)
        ORDER BY pr.created_at DESC LIMIT 200
    ) j
    UNION ALL
    SELECT * FROM (
        SELECT CASE
                 WHEN p.listing_type = 'publication' AND p.store_id IS NULL THEN 'person_post'
                 WHEN p.listing_type = 'publication' THEN 'store_post'
                 WHEN p.type = 'service' AND p.store_id IS NOT NULL THEN 'store_service'
                 WHEN p.type = 'service' THEN 'person_service'
                 ELSE 'product'
               END AS kind,
               p.id::text AS ref_id, p.created_at AS at,
               coalesce(s.name, po.name) AS owner_name,
               coalesce(s."storeSlug", po."profileSlug") AS owner_slug,
               coalesce(s.logo_url, po.avatar_url) AS owner_avatar,
               s."storeSlug" AS store_slug, s.name AS store_name, s.logo_url AS store_logo,
               p.name AS title,
               'product-images'::text AS img_bucket, p.image_url AS img_path,
               '/' || coalesce(s."storeSlug", po."profileSlug") || '/' || p.slug AS href
        FROM products p
        LEFT JOIN stores s ON s.id = p.store_id
        LEFT JOIN profiles po ON po.id = p.owner_id
        WHERE p.is_active = true
          AND (p_before IS NULL OR p.created_at < p_before)
          AND (
                (p.listing_type IN ('sale', 'service_offer') AND p.type IN ('physical', 'digital', 'service') AND (
                    (p.store_id IS NOT NULL AND s.is_active = true)
                 OR (p.store_id IS NULL AND p.type = 'service' AND po.is_active = true AND coalesce(po.is_blocked, false) = false)))
          )
          AND NOT public._is_hidden('publication', p.id)
          AND NOT public._is_hidden('digital_product', p.id)
        ORDER BY p.created_at DESC LIMIT 400
    ) q
    UNION ALL
    SELECT * FROM (
        SELECT CASE WHEN f.store_id IS NULL THEN 'person_post' ELSE 'store_post' END AS kind,
               f.id::text AS ref_id, f.created_at AS at,
               coalesce(s.name, po.name) AS owner_name,
               coalesce(s."storeSlug", po."profileSlug") AS owner_slug,
               coalesce(s.logo_url, po.avatar_url) AS owner_avatar,
               s."storeSlug" AS store_slug, s.name AS store_name, s.logo_url AS store_logo,
               coalesce(nullif(split_part(f.content, E'
', 1), ''), 'Publicação')::text AS title,
               'product-images'::text AS img_bucket,
               (CASE WHEN f.media_url LIKE 'product-images:%' THEN substr(f.media_url, 16) END)::text AS img_path,
               ('/flash?de=' || f.id::text)::text AS href
        FROM flashes f
        LEFT JOIN stores s ON s.id = f.store_id
        LEFT JOIN profiles po ON po.id = f.author_id
        WHERE f.origin_publication_id IS NOT NULL
          AND (p_before IS NULL OR f.created_at < p_before)
          AND ((f.store_id IS NULL AND po.is_active = true AND coalesce(po.is_blocked, false) = false)
               OR (f.store_id IS NOT NULL AND s.is_active = true))
          AND NOT public._is_hidden('flash', f.id)
        ORDER BY f.created_at DESC LIMIT 400
    ) q2;

    FOR rec IN SELECT * FROM tl_raw ORDER BY at DESC LOOP
        EXIT WHEN jsonb_array_length(out_items) >= p_limit;
        k := rec.kind || ':' || rec.ref_id;

        -- chaves das últimas 10 coisas já mostradas: não pode repetir
        SELECT coalesce(array_agg(x), '{}') INTO recent_keys FROM (
            SELECT jsonb_array_elements_text(e -> 'keys') AS x
            FROM jsonb_array_elements(out_items) WITH ORDINALITY t(e, i)
            WHERE i > jsonb_array_length(out_items) - 10
        ) s;
        IF k = ANY (recent_keys) THEN CONTINUE; END IF;

        n := jsonb_array_length(out_items);
        last_item := CASE WHEN n > 0 THEN out_items -> (n - 1) ELSE NULL END;

        -- produtos/serviços seguidos da mesma loja viram um resumo
        IF rec.kind IN ('product', 'store_service') AND rec.store_slug IS NOT NULL
           AND last_item IS NOT NULL
           AND last_item #>> '{store,slug}' = rec.store_slug
           AND last_item ->> 'kind' IN ('product', 'store_service', 'store_items') THEN
            IF last_item ->> 'kind' = 'store_items' THEN
                last_item := jsonb_set(last_item, '{count}', to_jsonb((last_item ->> 'count')::int + 1));
                IF jsonb_array_length(last_item -> 'names') < 3 THEN
                    last_item := jsonb_set(last_item, '{names}', (last_item -> 'names') || to_jsonb(rec.title));
                END IF;
            ELSE
                last_item := jsonb_build_object(
                    'kind', 'store_items',
                    'at', last_item -> 'at',
                    'count', 2,
                    'names', jsonb_build_array(last_item ->> 'title', rec.title),
                    'keys', (last_item -> 'keys'),
                    'who', last_item -> 'who',
                    'store', last_item -> 'store',
                    'image', last_item -> 'image',
                    'href', '/' || rec.store_slug
                );
            END IF;
            -- a chave do item agrupado também entra na lista de chaves do resumo
            last_item := jsonb_set(last_item, '{keys}', (last_item -> 'keys') || jsonb_build_array(k));
            out_items := jsonb_set(out_items, ARRAY[(n - 1)::text], last_item);
            CONTINUE;
        END IF;

        cand := jsonb_build_object(
            'kind', rec.kind,
            'at', rec.at,
            'keys', jsonb_build_array(k),
            'title', rec.title,
            'count', 1,
            'who', jsonb_build_object('name', coalesce(rec.owner_name, ''), 'slug', rec.owner_slug, 'avatar', rec.owner_avatar),
            'store', CASE WHEN rec.store_slug IS NULL THEN NULL
                          ELSE jsonb_build_object('name', rec.store_name, 'slug', rec.store_slug, 'logo', rec.store_logo) END,
            'image', CASE WHEN rec.img_path IS NULL THEN NULL
                          ELSE jsonb_build_object('bucket', rec.img_bucket, 'path', rec.img_path) END,
            'href', rec.href
        );
        out_items := out_items || jsonb_build_array(cand);
    END LOOP;

    RETURN out_items;
END;
$function$;

drop function if exists public._flash_cycle_candidates(text, integer);
CREATE OR REPLACE FUNCTION public._flash_cycle_candidates(p_kind text, p_limit integer)
 RETURNS TABLE(key text, item_id uuid, title text, descr text, at timestamp with time zone, price numeric, who_name text, who_slug text, who_avatar text, who_bucket text, store_id uuid, store_name text, store_slug text, store_logo text, image_bucket text, image_path text, href text, reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
    uid uuid := auth.uid();
begin
    if p_kind = 'followed_store_news' then
        return query
        select 'publicacao:' || f.id::text, f.id, coalesce(nullif(split_part(f.content, E'
', 1), ''), 'Publicação')::text, f.content, f.created_at, null::numeric,
               s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               null::text, null::text, '/flash?de=' || f.id::text, 'Loja que você segue'::text
        from flashes f join stores s on s.id = f.store_id
        where f.origin_publication_id is not null and s.is_active and public._store_visible(s.id)
          and uid is not null
          and s.id in (select sf.store_id from store_follows sf where sf.profile_id = uid)
          and not public._is_hidden('flash', f.id)
        order by f.created_at desc limit p_limit;

    elsif p_kind = 'followed_person_news' then
        return query
        select 'publicacao:' || f.id::text, f.id, coalesce(nullif(split_part(f.content, E'
', 1), ''), 'Publicação')::text, f.content, f.created_at, null::numeric,
               pr.name, pr."profileSlug", pr.avatar_url, 'avatars'::text,
               null::uuid, null::text, null::text, null::text,
               null::text, null::text, '/flash?de=' || f.id::text, 'Pessoa que você segue'::text
        from flashes f join profiles pr on pr.id = f.author_id
        where f.origin_publication_id is not null and f.store_id is null
          and pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
          and uid is not null
          and pr.id in (select fo.following_id from follows fo where fo.follower_id = uid and fo.follow_type = 'follow')
          and not public._is_hidden('flash', f.id)
        order by f.created_at desc limit p_limit;

    elsif p_kind = 'promotion' then
        return query
        select 'product:' || x.id::text, x.id, x.name, x.description, x.created_at, x.price,
               x.store_name, x.store_slug, x.store_logo, 'store-logos'::text,
               x.store_id, x.store_name, x.store_slug, x.store_logo,
               'product-images'::text, x.image_url, '/' || x.store_slug || '/' || x.slug, 'Promoção de loja'::text
        from public._get_store_promotions_all(p_limit) x
        where public._store_visible(x.store_id);

    elsif p_kind = 'flash' then
        -- flash de quem está no iUser; o flash de LOJA mostra a loja (nome, endereço e logo) como autor
        return query
        select 'flash:' || f.id::text, f.id, coalesce(nullif(f.content, ''), 'Flash')::text, f.content, f.created_at, null::numeric,
               coalesce(s.name, pr.name), coalesce(s."storeSlug", pr."profileSlug"), coalesce(s.logo_url, pr.avatar_url),
               (case when s.id is not null then 'store-logos' else 'avatars' end)::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               null::text, null::text, '/' || coalesce(s."storeSlug", pr."profileSlug"), 'Flash'::text
        from flashes f join profiles pr on pr.id = f.author_id
        left join stores s on s.id = f.store_id
        join (select 1) as _sem_copia on f.origin_publication_id is null
        where pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
          and (f.store_id is null or (s.is_active and public._store_visible(s.id)))
          and not public._is_hidden('flash', f.id)
        order by f.created_at desc limit p_limit;

    elsif p_kind = 'joined' then
        return query
        select 'profile:' || pr.id::text, pr.id, pr.name, null::text, pr.created_at, null::numeric,
               pr.name, pr."profileSlug", pr.avatar_url, 'avatars'::text,
               null::uuid, null::text, null::text, null::text,
               'avatars'::text, pr.avatar_url, '/' || pr."profileSlug", 'Acabou de entrar no iUser'::text
        from profiles pr
        where pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
        order by pr.created_at desc limit p_limit;

    elsif p_kind = 'store_last_item' then
        -- uma linha por loja: o item mais recente de cada uma
        return query
        select 'store:' || t.sid::text, t.pid, t.pname, t.pdesc, t.pcreated, t.pprice,
               t.sname, t.sslug, t.slogo, 'store-logos'::text,
               t.sid, t.sname, t.sslug, t.slogo,
               'product-images'::text, t.pimg, '/' || t.sslug || '/' || t.pslug, 'Loja que acabou de adicionar um item'::text
        from (
            select distinct on (s.id)
                   p.id as pid, s.id as sid, s.name as sname, s."storeSlug" as sslug, s.logo_url as slogo,
                   p.name as pname, p.description as pdesc, p.created_at as pcreated, p.price as pprice,
                   p.image_url as pimg, p.slug as pslug
            from products p join stores s on s.id = p.store_id
            where p.listing_type = 'sale' and p.is_active and s.is_active and public._store_visible(s.id)
            order by s.id, p.created_at desc
        ) t
        order by t.pcreated desc limit p_limit;

    elsif p_kind = 'product_other_store' then
        -- o filtro "não é da loja da posição anterior" é aplicado em get_flash_cycle_items (p_exclude_store)
        return query
        select 'product:' || p.id::text, p.id, p.name, p.description, p.created_at, p.price,
               s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               'product-images'::text, p.image_url, '/' || s."storeSlug" || '/' || p.slug, 'Último produto adicionado'::text
        from products p join stores s on s.id = p.store_id
        where p.listing_type = 'sale' and p.is_active and s.is_active and public._store_visible(s.id)
        order by p.created_at desc limit p_limit;

    elsif p_kind = 'person_post' then
        -- publicações de pessoas: as CÓPIAS em flash (origin_publication_id); o item abre em /flash?de=<id>
        return query
        select 'publicacao:' || f.id::text, f.id, coalesce(nullif(split_part(f.content, E'\n', 1), ''), 'Publicação')::text, f.content, f.created_at, null::numeric,
               pr.name, pr."profileSlug", pr.avatar_url, 'avatars'::text,
               null::uuid, null::text, null::text, null::text,
               null::text, null::text, '/flash?de=' || f.id::text, 'Publicação de pessoa'::text
        from flashes f join profiles pr on pr.id = f.author_id
        where f.origin_publication_id is not null and f.store_id is null
          and pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
          and not public._is_hidden('flash', f.id)
        order by f.created_at desc limit p_limit;

    elsif p_kind = 'store_post' then
        -- publicações de lojas: as CÓPIAS em flash; o item abre em /flash?de=<id>
        return query
        select 'publicacao:' || f.id::text, f.id, coalesce(nullif(split_part(f.content, E'\n', 1), ''), 'Publicação')::text, f.content, f.created_at, null::numeric,
               s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               null::text, null::text, '/flash?de=' || f.id::text, 'Publicação de loja'::text
        from flashes f join stores s on s.id = f.store_id
        where f.origin_publication_id is not null and s.is_active and public._store_visible(s.id)
          and not public._is_hidden('flash', f.id)
        order by f.created_at desc limit p_limit;

    elsif p_kind = 'new_store_first_product' then
        -- loja criada nos últimos 30 dias, com o primeiro item que ela publicou
        return query
        select 'store:' || t.sid::text, t.pid, t.pname, t.pdesc, t.pcreated, t.pprice,
               t.sname, t.sslug, t.slogo, 'store-logos'::text,
               t.sid, t.sname, t.sslug, t.slogo,
               'product-images'::text, t.pimg, '/' || t.sslug || '/' || t.pslug, 'Loja nova com o primeiro produto'::text
        from (
            select distinct on (s.id)
                   p.id as pid, s.id as sid, s.name as sname, s."storeSlug" as sslug, s.logo_url as slogo, s.created_at as screated,
                   p.name as pname, p.description as pdesc, p.created_at as pcreated, p.price as pprice,
                   p.image_url as pimg, p.slug as pslug
            from stores s join products p on p.store_id = s.id
            where s.is_active and public._store_visible(s.id)
              and s.created_at > now() - interval '30 days'
              and p.is_active and p.listing_type = 'sale'
            order by s.id, p.created_at asc
        ) t
        order by t.screated desc limit p_limit;

    elsif p_kind = 'desapegando' then
        -- itens USADOS: de loja (produto marcado como usado) ou de pessoa (desapego sem loja)
        return query
        select 'product:' || p.id::text, p.id, p.name, p.description, p.created_at, p.price,
               coalesce(s.name, pr.name), coalesce(s."storeSlug", pr."profileSlug"), coalesce(s.logo_url, pr.avatar_url),
               case when s.id is null then 'avatars' else 'store-logos' end::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               'product-images'::text, p.image_url, '/' || coalesce(s."storeSlug", pr."profileSlug") || '/' || p.slug, 'Desapegando'::text
        from products p
        left join stores s on s.id = p.store_id
        left join profiles pr on pr.id = p.owner_id
        where (p.listing_type = 'desapego' or p.is_used = true) and p.is_active
          and ((p.store_id is not null and s.is_active and public._store_visible(s.id))
            or (p.store_id is null and pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null))
          and not public._is_hidden('publication', p.id)
        order by p.created_at desc limit p_limit;

    elsif p_kind = 'digital' then
        return query
        select 'product:' || p.id::text, p.id, p.name, p.description, p.created_at, p.price,
               s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               'product-images'::text, p.image_url, '/' || s."storeSlug" || '/' || p.slug, 'Conteúdo digital'::text
        from products p join stores s on s.id = p.store_id
        where p.type = 'digital' and p.is_active and s.is_active and public._store_visible(s.id)
          and exists (select 1 from digital_contents dc where dc.product_id = p.id)
          and not public._is_hidden('digital_product', p.id)
        order by p.created_at desc limit p_limit;
    end if;
end;
$function$;
