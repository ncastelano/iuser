-- Itens de cada posição do ciclo do Flash (ver docs/estudos/2026-12-23-flash-ciclo-regras.md e a migration 20261230000200).
-- Cada tipo (p_kind) devolve os itens mais recentes que ainda não foram mostrados (p_exclude), já respeitando
-- ocultação por denúncia, loja ativa e a visibilidade da loja (_store_visible). Só campos públicos; nenhum dado pessoal novo.
-- Os tipos "perto de mim" (pessoa, loja, serviço, produto) NÃO estão aqui: o app usa fetchNearest (lib/radarNearest).

-- a assinatura mudou (coluna item_id): derruba antes de recriar
drop function if exists public._flash_cycle_candidates(text, integer);

create or replace function public._flash_cycle_candidates(p_kind text, p_limit integer)
returns table (
    key text, item_id uuid, title text, descr text, at timestamptz, price numeric,
    who_name text, who_slug text, who_avatar text, who_bucket text,
    store_id uuid, store_name text, store_slug text, store_logo text,
    image_bucket text, image_path text, href text, reason text
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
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
          and s.owner_id in (select f.following_id from follows f where f.follower_id = uid and f.follow_type = 'follow')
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
        return query
        select 'product:' || p.id::text, p.id, p.name, p.description, p.created_at, p.price,
               pr.name, pr."profileSlug", pr.avatar_url, 'avatars'::text,
               null::uuid, null::text, null::text, null::text,
               'product-images'::text, p.image_url, '/' || pr."profileSlug" || '/' || p.slug, 'Publicação de pessoa'::text
        from products p join profiles pr on pr.id = p.owner_id
        where p.listing_type = 'publication' and p.store_id is null and p.is_active
          and pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
          and not public._is_hidden('publication', p.id)
        order by p.created_at desc limit p_limit;

    elsif p_kind = 'store_post' then
        return query
        select 'product:' || p.id::text, p.id, p.name, p.description, p.created_at, p.price,
               s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               'product-images'::text, p.image_url, '/' || s."storeSlug" || '/' || p.slug, 'Publicação de loja'::text
        from products p join stores s on s.id = p.store_id
        where p.listing_type = 'publication' and p.is_active and s.is_active and public._store_visible(s.id)
          and not public._is_hidden('publication', p.id)
        order by p.created_at desc limit p_limit;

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
$$;

create or replace function public.get_flash_cycle_items(
    p_kind text,
    p_limit integer default 6,
    p_exclude text[] default '{}',
    p_exclude_store uuid default null
)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'key', c.key, 'id', c.item_id, 'kind', p_kind, 'title', c.title, 'text', c.descr, 'at', c.at, 'price', c.price,
        'reason', c.reason, 'href', c.href,
        'who', jsonb_build_object('name', c.who_name, 'slug', c.who_slug, 'avatar', c.who_avatar, 'bucket', c.who_bucket),
        'store', case when c.store_id is null then null
                      else jsonb_build_object('id', c.store_id, 'name', c.store_name, 'slug', c.store_slug, 'logo', c.store_logo) end,
        'image', case when c.image_path is null then null
                      else jsonb_build_object('bucket', c.image_bucket, 'path', c.image_path) end
    ) order by c.at desc), '[]'::jsonb)
    from (
        select * from public._flash_cycle_candidates(p_kind, greatest(p_limit, 1) * 8 + 40) c
        where not (c.key = any (coalesce(p_exclude, '{}')))
          and not (c.item_id::text = any (coalesce(p_exclude, '{}')))
          and (p_kind <> 'product_other_store' or p_exclude_store is null or c.store_id is distinct from p_exclude_store)
        order by c.at desc
        limit greatest(p_limit, 1)
    ) c;
$$;

revoke all on function public._flash_cycle_candidates(text, integer) from public, anon, authenticated;
revoke all on function public.get_flash_cycle_items(text, integer, text[], uuid) from public, anon, authenticated;
grant execute on function public.get_flash_cycle_items(text, integer, text[], uuid) to anon, authenticated;
