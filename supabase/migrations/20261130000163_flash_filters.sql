-- 20261130000163 — FILTROS DO FLASH (29/11/2026, decisão do dono: "cada tipo do Social vira mais um filtro do Flash").
-- get_flash_filtered(filtro, limite, antes, lat, lng): o mesmo feed do Flash (flashes + publicações) com um FILTRO:
--   all          Para você: flashes e publicações das pessoas (como o get_flash_feed)
--   following    Seguindo: de quem eu sigo (e os meus)
--   followers    Me seguem: de quem me segue
--   nearby       Perto de mim: só FLASHES com lugar marcado a até 30 km de (lat, lng); devolve a distância. O lugar do flash já é
--                arredondado (~330 m, migration ...70) e só a distância sai daqui, nunca a posição
--   new          Novos por aqui: de quem entrou no iUser nos últimos 30 dias
--   top          Em alta: o que mais teve curtidas e comentários nas últimas 72 h (uma página só, sem "antes")
--   services     Serviços: de quem oferece serviço (um service_offer ativo)
--   stores       Lojas: as PUBLICAÇÕES DAS LOJAS (o "autor" é a loja: nome, @ e logo dela)
--   publications Publicações: só as publicações das pessoas
-- Para os botões do cartão, cada item diz o que o AUTOR tem: serviço (Contratar), loja (Ver loja) e veículo (Chamar).
-- DEFINER: confere is_active/is_blocked/is_private (colunas privadas) e só devolve o que é público. O get_flash_feed continua igual.
-- Rollback: supabase/rollbacks/flash_filters_rollback.sql

CREATE OR REPLACE FUNCTION public.get_flash_filtered(
    p_filter text DEFAULT 'all', p_limit integer DEFAULT 12, p_before timestamptz DEFAULT NULL,
    p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL
)
RETURNS TABLE(
    kind text, id uuid, created_at timestamptz, author_id uuid, author_name text, author_slug text, author_avatar text,
    title text, content text, media_url text, media_type text, like_count integer, comment_count integer, share_count integer,
    liked boolean, following boolean, link text, place_label text,
    author_kind text, store_slug text, store_name text, has_services boolean, has_vehicle boolean, distance_km numeric
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
    WITH me AS (SELECT auth.uid() AS uid),
    items AS (
        -- flashes
        SELECT 'flash'::text AS kind, f.id, f.created_at, f.author_id, NULL::uuid AS store_id, NULL::text AS title, f.content, f.media_url, f.media_type,
               f.like_count, f.comment_count, f.share_count,
               EXISTS (SELECT 1 FROM public.flash_likes l, me WHERE l.flash_id = f.id AND l.profile_id = me.uid) AS liked,
               NULL::text AS link, f.place_label, f.place_lat, f.place_lng
          FROM public.flashes f
         WHERE NOT public._is_hidden('flash', f.id)
           AND p_filter NOT IN ('publications', 'stores')
        UNION ALL
        -- publicações das pessoas (e, no filtro Lojas, as das lojas)
        SELECT 'publication', pr.id, pr.created_at, pr.owner_id, pr.store_id, pr.name, pr.description, pr.image_url,
               CASE WHEN pr.image_url IS NOT NULL THEN 'image' END,
               (SELECT count(*)::int FROM public.likes l WHERE l.publication_id = pr.id),
               (SELECT count(*)::int FROM public.comments c WHERE c.publication_id = pr.id), 0,
               EXISTS (SELECT 1 FROM public.likes l, me WHERE l.publication_id = pr.id AND l.profile_id = me.uid),
               pr.slug, NULL::text, NULL::double precision, NULL::double precision
          FROM public.products pr
         WHERE pr.listing_type = 'publication' AND pr.is_active
           AND NOT public._is_hidden('publication', pr.id)
           AND p_filter <> 'nearby'
           AND (CASE WHEN p_filter = 'stores' THEN pr.store_id IS NOT NULL ELSE pr.store_id IS NULL END)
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
           sh.dist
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
$$;

REVOKE ALL ON FUNCTION public.get_flash_filtered(text, integer, timestamptz, double precision, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_flash_filtered(text, integer, timestamptz, double precision, double precision) TO anon, authenticated;
