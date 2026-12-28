-- Publicações (de pessoas e de lojas) saem das CÓPIAS em flashes (origin_publication_id), e não mais de products.
-- Versão reescrita (28/12/2026): a migração anterior trocava trechos de texto e falhava no staging. Agora as duas funções
-- são recriadas por inteiro (DROP + CREATE) com a definição final, que já inclui os ajustes da 234 (nome da loja nas cópias).
-- Rollback: supabase/rollbacks/publication_feeds_from_copies_rollback.sql
drop function if exists public.get_flash_feed(text, integer, timestamp with time zone, text);
CREATE OR REPLACE FUNCTION public.get_flash_feed(p_mode text DEFAULT 'all'::text, p_limit integer DEFAULT 20, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_kind text DEFAULT NULL::text)
 RETURNS TABLE(kind text, id uuid, created_at timestamp with time zone, author_id uuid, author_name text, author_slug text, author_avatar text, title text, content text, media_url text, media_type text, like_count integer, comment_count integer, share_count integer, liked boolean, following boolean, link text, place_label text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    -- DEFINER: confere is_active/is_blocked do autor (colunas privadas de profiles) mas só DEVOLVE o que é público (nome, @, foto)
    WITH items AS (
        SELECT 'flash'::text AS kind, f.id, f.created_at, f.author_id, NULL::text AS title, f.content, f.media_url, f.media_type,
               f.like_count, f.comment_count, f.share_count,
               EXISTS (SELECT 1 FROM public.flash_likes l WHERE l.flash_id = f.id AND l.profile_id = (SELECT auth.uid())) AS liked,
               NULL::text AS link, f.place_label
          FROM public.flashes f JOIN (SELECT 1) AS _sem_copia ON f.origin_publication_id IS NULL
         WHERE NOT public._is_hidden('flash', f.id)
        UNION ALL
        SELECT 'publication', f.id, f.created_at, f.author_id, NULL::text, f.content, f.media_url, f.media_type,
               f.like_count, f.comment_count, f.share_count,
               EXISTS (SELECT 1 FROM public.flash_likes l WHERE l.flash_id = f.id AND l.profile_id = (SELECT auth.uid())),
               NULL::text, f.place_label
          FROM public.flashes f
         WHERE f.origin_publication_id IS NOT NULL AND NOT public._is_hidden('flash', f.id)
    )
    SELECT i.kind, i.id, i.created_at, i.author_id,
           CASE WHEN fx.store_id IS NOT NULL THEN s.name ELSE p.name END,
           CASE WHEN fx.store_id IS NOT NULL THEN s."storeSlug" ELSE p."profileSlug" END,
           CASE WHEN fx.store_id IS NOT NULL THEN s.logo_url ELSE p.avatar_url END,
           i.title, i.content, i.media_url, i.media_type,
           i.like_count, i.comment_count, i.share_count, i.liked,
           EXISTS (SELECT 1 FROM public.follows fo WHERE fo.follower_id = (SELECT auth.uid()) AND fo.following_id = i.author_id) AS following,
           i.link, i.place_label
      FROM items i
      JOIN public.profiles p ON p.id = i.author_id
      LEFT JOIN public.flashes fx ON fx.id = i.id AND i.kind IN ('flash', 'publication')
      LEFT JOIN public.stores s ON s.id = fx.store_id
     WHERE COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)
       AND (fx.store_id IS NULL OR (s.is_active AND NOT COALESCE(s.is_private, false)))
       AND (p_before IS NULL OR i.created_at < p_before)
       AND (p_kind IS NULL OR i.kind = p_kind)   -- 'flash' | 'publication' | todos
       AND (p_mode <> 'following'
            OR i.author_id = (SELECT auth.uid())
            OR EXISTS (SELECT 1 FROM public.follows fo WHERE fo.follower_id = (SELECT auth.uid()) AND fo.following_id = i.author_id))
     ORDER BY i.created_at DESC
     LIMIT LEAST(GREATEST(p_limit, 1), 50);
$function$;
drop function if exists public.get_flash_filtered(text, integer, timestamp with time zone, double precision, double precision);
CREATE OR REPLACE FUNCTION public.get_flash_filtered(p_filter text DEFAULT 'all'::text, p_limit integer DEFAULT 12, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 RETURNS TABLE(kind text, id uuid, created_at timestamp with time zone, author_id uuid, author_name text, author_slug text, author_avatar text, title text, content text, media_url text, media_type text, like_count integer, comment_count integer, share_count integer, liked boolean, following boolean, link text, place_label text, author_kind text, store_slug text, store_name text, has_services boolean, has_vehicle boolean, distance_km numeric, stickers jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    WITH me AS (SELECT auth.uid() AS uid),
    items AS (
        -- flashes
        SELECT 'flash'::text AS kind, f.id, f.created_at, f.author_id, NULL::uuid AS store_id, NULL::text AS title, f.content, f.media_url, f.media_type,
               f.like_count, f.comment_count, f.share_count, f.stickers,
               EXISTS (SELECT 1 FROM public.flash_likes l, me WHERE l.flash_id = f.id AND l.profile_id = me.uid) AS liked,
               NULL::text AS link, f.place_label, f.place_lat, f.place_lng
          FROM public.flashes f JOIN (SELECT 1) AS _sem_copia ON f.origin_publication_id IS NULL
         WHERE NOT public._is_hidden('flash', f.id)
           AND p_filter NOT IN ('publications', 'stores')
        UNION ALL
        -- publicações das pessoas (e, no filtro Lojas, as das lojas)
        SELECT 'publication', f.id, f.created_at, f.author_id, f.store_id, NULL::text, f.content, f.media_url, f.media_type,
               f.like_count, f.comment_count, f.share_count, f.stickers,
               EXISTS (SELECT 1 FROM public.flash_likes l, me WHERE l.flash_id = f.id AND l.profile_id = me.uid),
               NULL::text, NULL::text, NULL::double precision, NULL::double precision
          FROM public.flashes f
         WHERE f.origin_publication_id IS NOT NULL
           AND NOT public._is_hidden('flash', f.id)
           AND p_filter <> 'nearby'
           AND (CASE WHEN p_filter = 'stores' THEN f.store_id IS NOT NULL ELSE f.store_id IS NULL END)
    ),
    shaped AS (
        SELECT i.*,
               p.name AS p_name, p."profileSlug" AS p_slug, p.avatar_url AS p_avatar, p.created_at AS p_since,
               s."storeSlug" AS s_slug, s.name AS s_name, s.logo_url AS s_logo,
               CASE WHEN p_lat IS NOT NULL AND p_lng IS NOT NULL AND i.place_lat IS NOT NULL AND i.place_lng IS NOT NULL THEN
                   round((6371 * 2 * asin(sqrt(
                       power(sin(radians(i.place_lat - p_lat) / 2), 2)
                       + cos(radians(p_lat)) * cos(radians(i.place_lat)) * power(sin(radians(i.place_lng - p_lng) / 2), 2)
                   )))::numeric, 1)
               END AS dist
          FROM items i
          JOIN public.profiles p ON p.id = i.author_id
          LEFT JOIN public.stores s ON s.id = i.store_id
         WHERE COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)
           AND (i.store_id IS NULL OR (s.is_active AND NOT COALESCE(s.is_private, false)))
    )
    SELECT sh.kind, sh.id, sh.created_at, sh.author_id,
           CASE WHEN sh.store_id IS NOT NULL THEN sh.s_name ELSE sh.p_name END,
           CASE WHEN sh.store_id IS NOT NULL THEN sh.s_slug ELSE sh.p_slug END,
           CASE WHEN sh.store_id IS NOT NULL THEN sh.s_logo ELSE sh.p_avatar END,
           sh.title, sh.content, sh.media_url, sh.media_type, sh.like_count, sh.comment_count, sh.share_count, sh.liked,
           EXISTS (SELECT 1 FROM public.follows fo, me WHERE fo.follower_id = me.uid AND fo.following_id = sh.author_id),
           sh.link, sh.place_label,
           CASE WHEN sh.store_id IS NOT NULL THEN 'store' ELSE 'profile' END,
           -- a loja do autor (a própria, na publicação de loja; senão a primeira loja ativa dele)
           COALESCE(sh.s_slug, (SELECT s2."storeSlug" FROM public.stores s2 WHERE s2.owner_id = sh.author_id AND s2.is_active AND NOT COALESCE(s2.is_private, false) ORDER BY s2.created_at LIMIT 1)),
           COALESCE(sh.s_name, (SELECT s2.name FROM public.stores s2 WHERE s2.owner_id = sh.author_id AND s2.is_active AND NOT COALESCE(s2.is_private, false) ORDER BY s2.created_at LIMIT 1)),
           sh.store_id IS NULL AND EXISTS (SELECT 1 FROM public.products sv WHERE sv.owner_id = sh.author_id AND sv.store_id IS NULL AND sv.listing_type = 'service_offer' AND sv.is_active),
           sh.store_id IS NULL AND EXISTS (SELECT 1 FROM public.driver_vehicles dv WHERE dv.driver_id = sh.author_id),
           sh.dist, sh.stickers
      FROM shaped sh, me
     WHERE (p_before IS NULL OR sh.created_at < p_before)
       AND CASE p_filter
             WHEN 'following' THEN sh.author_id = me.uid
                  OR EXISTS (SELECT 1 FROM public.follows fo WHERE fo.follower_id = me.uid AND fo.following_id = sh.author_id)
             WHEN 'followers' THEN EXISTS (SELECT 1 FROM public.follows fo WHERE fo.follower_id = sh.author_id AND fo.following_id = me.uid)
             WHEN 'nearby'    THEN sh.dist IS NOT NULL AND sh.dist <= 30
             WHEN 'new'       THEN sh.p_since > now() - interval '30 days'
             WHEN 'top'       THEN p_before IS NULL AND sh.created_at > now() - interval '72 hours'
             WHEN 'services'  THEN EXISTS (SELECT 1 FROM public.products sv WHERE sv.owner_id = sh.author_id AND sv.store_id IS NULL AND sv.listing_type = 'service_offer' AND sv.is_active)
             ELSE true
           END
     ORDER BY CASE WHEN p_filter = 'top' THEN sh.like_count + 2 * sh.comment_count END DESC NULLS LAST, sh.created_at DESC
     LIMIT LEAST(GREATEST(p_limit, 1), 50);
$function$;
