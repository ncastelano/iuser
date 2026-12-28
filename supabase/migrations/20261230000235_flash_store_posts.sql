-- Flash de LOJA: a loja posta com o nome dela (flashes.store_id). Dono da loja pode gravar store_id; o feed e o ciclo mostram a loja como autor.
-- Publicação nova não é mais criada como produto: tudo é flash.
-- Rollback: supabase/rollbacks/flash_store_posts_rollback.sql
-- Permissão de INSERT das colunas que o app envia ao postar: store_id (flash de loja) e private_chat (faltava desde a 20261230000225).
grant insert (store_id, private_chat) on public.flashes to authenticated;

drop policy if exists flashes_insert on public.flashes;
create policy flashes_insert on public.flashes for insert to authenticated
  with check (author_id = (select auth.uid()) and origin_publication_id is null
              and (store_id is null or exists (select 1 from public.stores s where s.id = store_id and s.owner_id = (select auth.uid()))));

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
        select 'product:' || p.id::text, p.id, p.name, p.description, p.created_at, p.price,
               s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               'product-images'::text, p.image_url, '/' || s."storeSlug" || '/' || p.slug, 'Loja que você segue'::text
        from products p join stores s on s.id = p.store_id
        where p.listing_type = 'publication' and p.is_active and s.is_active and public._store_visible(s.id)
          and uid is not null
          and s.id in (select sf.store_id from store_follows sf where sf.profile_id = uid)
          and not public._is_hidden('publication', p.id)
        order by p.created_at desc limit p_limit;

    elsif p_kind = 'followed_person_news' then
        return query
        select 'product:' || p.id::text, p.id, p.name, p.description, p.created_at, p.price,
               pr.name, pr."profileSlug", pr.avatar_url, 'avatars'::text,
               null::uuid, null::text, null::text, null::text,
               'product-images'::text, p.image_url, '/' || pr."profileSlug" || '/' || p.slug, 'Pessoa que você segue'::text
        from products p join profiles pr on pr.id = p.owner_id
        where p.listing_type = 'publication' and p.store_id is null and p.is_active
          and pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
          and uid is not null
          and pr.id in (select f.following_id from follows f where f.follower_id = uid and f.follow_type = 'follow')
          and not public._is_hidden('publication', p.id)
        order by p.created_at desc limit p_limit;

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
