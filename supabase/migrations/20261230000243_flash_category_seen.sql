-- 20261230000243: o que cada pessoa já viu em cada categoria do Flash fica guardado no banco (não só na tela).
-- Nada se repete na mesma categoria, nem depois de recarregar. Quando acaba, o feed mostra "você viu tudo".
-- Agendas abertas passam a incluir TODAS as lojas e pessoas com agenda ligada (antes exigia a data de ativação).
-- Rollback: supabase/rollbacks/flash_category_seen_rollback.sql
begin;
create table if not exists public.flash_category_seen (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  item_key text not null,
  seen_at timestamptz not null default now(),
  primary key (profile_id, kind, item_key)
);
alter table public.flash_category_seen enable row level security;
revoke all on public.flash_category_seen from anon, authenticated;
create index if not exists flash_category_seen_kind_idx on public.flash_category_seen (profile_id, kind);

drop function if exists public.mark_flash_category_seen(text, text[]);
create function public.mark_flash_category_seen(p_kind text, p_keys text[])
returns void language plpgsql security definer set search_path to 'public'
as $f$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return; end if;
  if p_kind is null or length(p_kind) > 60 then return; end if;
  insert into public.flash_category_seen (profile_id, kind, item_key)
  select v_uid, p_kind, left(k, 200) from unnest((coalesce(p_keys, '{}'::text[]))[1:200]) as k
  where k is not null and length(k) > 0
  on conflict do nothing;
end $f$;
revoke all on function public.mark_flash_category_seen(text, text[]) from public;
grant execute on function public.mark_flash_category_seen(text, text[]) to authenticated;

drop function if exists public.get_flash_category_seen(text);
create function public.get_flash_category_seen(p_kind text)
returns text[] language sql stable security definer set search_path to 'public'
as $f$
  select coalesce(array_agg(item_key), '{}'::text[]) from public.flash_category_seen
  where profile_id = auth.uid() and kind = p_kind
$f$;
revoke all on function public.get_flash_category_seen(text) from public;
grant execute on function public.get_flash_category_seen(text) to authenticated;

drop function if exists public.get_flash_cycle_items(text, integer, text[], uuid);
CREATE OR REPLACE FUNCTION public.get_flash_cycle_items(p_kind text, p_limit integer DEFAULT 6, p_exclude text[] DEFAULT '{}'::text[], p_exclude_store uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select coalesce(jsonb_agg(jsonb_build_object(
        'key', c.key, 'id', c.item_id, 'kind', p_kind, 'title', c.title, 'text', c.descr, 'at', c.at, 'price', c.price,
        'reason', c.reason, 'href', c.href,
        'who', jsonb_build_object('name', c.who_name, 'slug', c.who_slug, 'avatar', c.who_avatar, 'bucket', c.who_bucket),
        'store', case when c.store_id is null then null
                      else jsonb_build_object('id', c.store_id, 'name', c.store_name, 'slug', c.store_slug, 'logo', c.store_logo) end,
        'image', case when c.image_path is null then null
                      else jsonb_build_object('bucket', c.image_bucket, 'path', c.image_path) end
    ) order by c.at desc nulls last), '[]'::jsonb)
    from (
        select * from (
            select * from public._flash_cycle_candidates(p_kind, 5000)
            union all
            select * from public._flash_cycle_candidates_v2(p_kind, 5000)
        ) u
        where not (u.key = any (coalesce(p_exclude, '{}')))
          and not (u.item_id::text = any (coalesce(p_exclude, '{}')))
          and (p_kind <> 'product_other_store' or p_exclude_store is null or u.store_id is distinct from p_exclude_store)
          and not exists (select 1 from public.flash_feed_prefs f
                          where f.profile_id = auth.uid() and f.kind = p_kind and not f.enabled)
          and not exists (select 1 from public.flash_category_seen cs
                          where cs.profile_id = auth.uid() and cs.kind = p_kind and cs.item_key = u.key)
          and not exists (select 1 from public.products pr
                          where pr.id = u.item_id and pr.flash_visible = false)
        order by u.at desc nulls last
        limit greatest(p_limit, 1)
    ) c;
$function$;

drop function if exists public._flash_cycle_candidates_v2(text, integer);
CREATE OR REPLACE FUNCTION public._flash_cycle_candidates_v2(p_kind text, p_limit integer)
 RETURNS TABLE(key text, item_id uuid, title text, descr text, at timestamp with time zone, price numeric, who_name text, who_slug text, who_avatar text, who_bucket text, store_id uuid, store_name text, store_slug text, store_logo text, image_bucket text, image_path text, href text, reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
    if p_kind = 'new_store' then
        return query
        select 'store:' || s.id::text, s.id, s.name, s.description, s.created_at, null::numeric,
               s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               'store-logos'::text, s.logo_url, '/' || s."storeSlug", 'Loja criada no iUser'::text
        from stores s
        where s.is_active and s."storeSlug" is not null and public._store_visible(s.id)
        order by s.created_at desc
        limit p_limit;

    elsif p_kind = 'new_product' then
        return query
        select 'product:' || p.id::text, p.id, p.name, p.description, p.created_at, p.price,
               s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
               s.id, s.name, s."storeSlug", s.logo_url,
               'product-images'::text, p.image_url, '/' || s."storeSlug" || '/' || p.slug, 'Produto adicionado'::text
        from products p join stores s on s.id = p.store_id
        where p.is_active and p.listing_type = 'sale' and p.type in ('physical', 'digital')
          and s.is_active and public._store_visible(s.id)
        order by p.created_at desc
        limit p_limit;

    elsif p_kind = 'new_agenda' then
        return query
        select * from (
            select 'agenda:profile:' || pr.id::text, pr.id, pr.name, null::text, coalesce(pr.scheduling_activated_at, pr.created_at) as at, null::numeric,
                   pr.name, pr."profileSlug", pr.avatar_url, 'avatars'::text,
                   null::uuid, null::text, null::text, null::text,
                   'avatars'::text, pr.avatar_url, '/' || pr."profileSlug", 'Agenda aberta para marcar'::text
            from profiles pr
            where pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
              and pr.allow_scheduling
            union all
            select 'agenda:store:' || s.id::text, s.id, s.name, null::text, coalesce(s.scheduling_activated_at, s.created_at) as at, null::numeric,
                   s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
                   s.id, s.name, s."storeSlug", s.logo_url,
                   'store-logos'::text, s.logo_url, '/' || s."storeSlug", 'Agenda aberta para marcar'::text
            from stores s
            where s.is_active and s."storeSlug" is not null and s.allow_scheduling
              and public._store_visible(s.id)
        ) x
        order by x.at desc
        limit p_limit;
    end if;
end;
$function$;

commit;
