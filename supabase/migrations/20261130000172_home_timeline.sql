-- Linha do tempo da home (30/11/2026): "o que está acontecendo" no iUser — quem entrou, loja nova, produto novo,
-- publicação e flash. Só colunas PÚBLICAS, só o que está no ar (ativo, não bloqueado, não oculto por denúncia,
-- loja privada fica de fora). Janela curta, para a linha do tempo ser de agora.
-- Leitura pública (visitante também vê). Não expõe telefone, e-mail, endereço nem nada privado.

CREATE OR REPLACE FUNCTION public.get_home_timeline(p_limit int DEFAULT 12)
RETURNS TABLE (
    kind text, id uuid, title text, body text, image text,
    author_name text, author_slug text, author_image text,
    href text, created_at timestamptz, likes int, comments int
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
WITH ev AS (
    -- quem entrou no iUser (perfil ativo, não bloqueado)
    SELECT 'entrou'::text AS kind, pr.id, NULL::text AS title, NULL::text AS body, NULL::text AS image,
           pr.name AS author_name, pr."profileSlug" AS author_slug, pr.avatar_url AS author_image,
           '/' || pr."profileSlug" AS href, pr.created_at, 0 AS likes, 0 AS comments
    FROM public.profiles pr
    WHERE pr.is_active AND NOT pr.is_blocked AND pr.created_at > now() - interval '7 days'
      AND pr."profileSlug" IS NOT NULL

    UNION ALL
    -- loja nova (no ar e pública)
    SELECT 'loja', st.id, st.name, st.meta_description, st.logo_url,
           st.name, st."storeSlug", st.logo_url,
           '/' || st."storeSlug", st.created_at, 0, 0
    FROM public.stores st
    WHERE st.is_active AND NOT COALESCE(st.is_private, false) AND st.created_at > now() - interval '14 days'
      AND st."storeSlug" IS NOT NULL AND NOT public._is_hidden('store', st.id)

    UNION ALL
    -- produto novo de loja (no ar, de loja ativa)
    SELECT 'produto', p.id, p.name, p.description, p.image_url,
           st.name, st."storeSlug", st.logo_url,
           '/' || st."storeSlug" || '/' || p.slug, p.created_at, 0, 0
    FROM public.products p
    JOIN public.stores st ON st.id = p.store_id
    WHERE p.is_active AND st.is_active AND COALESCE(p.listing_type, 'sale') = 'sale'
      AND COALESCE(p.type, 'product') <> 'service'
      AND p.created_at > now() - interval '14 days'
      AND NOT public._is_hidden('product', p.id)

    UNION ALL
    -- publicação (no ar), de loja ou de pessoa
    SELECT 'publicacao', p.id, p.name, p.description, p.image_url,
           COALESCE(st.name, pr.name), COALESCE(st."storeSlug", pr."profileSlug"),
           COALESCE(st.logo_url, pr.avatar_url),
           '/' || COALESCE(st."storeSlug", pr."profileSlug") || '/' || p.slug, p.created_at, 0, 0
    FROM public.products p
    LEFT JOIN public.stores st ON st.id = p.store_id
    LEFT JOIN public.profiles pr ON pr.id = p.owner_id
    WHERE p.is_active AND p.listing_type = 'publication' AND p.created_at > now() - interval '7 days'
      AND (st.id IS NULL OR st.is_active) AND NOT public._is_hidden('product', p.id)

    UNION ALL
    -- flash (no ar)
    SELECT 'flash', f.id, NULL, f.content,
           CASE WHEN f.media_url LIKE 'http%' THEN f.media_url END,
           pr.name, pr."profileSlug", pr.avatar_url,
           '/flash?de=' || f.id::text, f.created_at, f.like_count, f.comment_count
    FROM public.flashes f
    JOIN public.profiles pr ON pr.id = f.author_id
    WHERE pr.is_active AND NOT pr.is_blocked AND f.created_at > now() - interval '3 days'
      AND NOT public._is_hidden('flash', f.id)
),
-- no máximo 4 de cada tipo: a linha do tempo mistura as coisas (não vira só flash)
ranked AS (SELECT ev.*, row_number() OVER (PARTITION BY ev.kind ORDER BY ev.created_at DESC) AS rn FROM ev)
SELECT r.kind, r.id, r.title, r.body, r.image, r.author_name, r.author_slug, r.author_image,
       r.href, r.created_at, r.likes, r.comments
FROM ranked r
WHERE r.rn <= 4
ORDER BY r.created_at DESC
LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 40)
$$;

REVOKE ALL ON FUNCTION public.get_home_timeline(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_home_timeline(int) TO anon, authenticated, service_role;
