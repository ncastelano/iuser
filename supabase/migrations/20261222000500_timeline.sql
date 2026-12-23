-- 20261222000500_timeline.sql
-- Timeline do Flash ("Movimento"): pessoas que entraram, publicações de pessoas e de lojas, produtos e serviços novos,
-- em ordem do mais recente. Regras (no banco, não no app):
--   · nada repete nas últimas 10 coisas da lista (pessoa, loja, produto, serviço e publicação contam);
--   · vários produtos/serviços seguidos da MESMA loja viram um resumo ("Loja X adicionou 3 itens");
--   · só dados públicos (nome, @, foto); conteúdo oculto pela moderação e contas bloqueadas ficam de fora.
-- Só leitura. Não grava nada.

CREATE OR REPLACE FUNCTION public.get_timeline(p_limit int DEFAULT 20, p_before timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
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
                (p.listing_type = 'publication' AND (
                    (p.store_id IS NULL AND po.is_active = true AND coalesce(po.is_blocked, false) = false)
                 OR (p.store_id IS NOT NULL AND s.is_active = true)))
             OR (p.listing_type IN ('sale', 'service_offer') AND p.type IN ('physical', 'digital', 'service') AND (
                    (p.store_id IS NOT NULL AND s.is_active = true)
                 OR (p.store_id IS NULL AND p.type = 'service' AND po.is_active = true AND coalesce(po.is_blocked, false) = false)))
          )
          AND NOT public._is_hidden('publication', p.id)
          AND NOT public._is_hidden('digital_product', p.id)
        ORDER BY p.created_at DESC LIMIT 400
    ) q;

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
$$;

REVOKE ALL ON FUNCTION public.get_timeline(int, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_timeline(int, timestamptz) TO authenticated;
