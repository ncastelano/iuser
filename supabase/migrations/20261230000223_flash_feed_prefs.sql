-- Flash: a pessoa escolhe o que aparece no SEU Flash (categorias) e cada produto/serviço pode ficar fora do Flash.
-- Rollback: supabase/rollbacks/flash_feed_prefs_rollback.sql

-- 1) preferências por categoria (só a própria pessoa lê e grava; ausência de linha = ligado)
create table if not exists public.flash_feed_prefs (
    profile_id uuid not null references public.profiles(id) on delete cascade,
    kind text not null,
    enabled boolean not null default true,
    updated_at timestamptz not null default now(),
    primary key (profile_id, kind)
);
alter table public.flash_feed_prefs enable row level security;
drop policy if exists flash_feed_prefs_own on public.flash_feed_prefs;
create policy flash_feed_prefs_own on public.flash_feed_prefs
    for all to authenticated
    using (profile_id = auth.uid()) with check (profile_id = auth.uid());
grant select, insert, update, delete on public.flash_feed_prefs to authenticated;

-- 2) produto/serviço pode ficar fora do Flash (padrão: aparece)
alter table public.products add column if not exists flash_visible boolean not null default true;
grant update (flash_visible) on public.products to authenticated;

-- 3) a configuração do ciclo não traz as categorias que a pessoa desligou
create or replace function public.get_flash_cycle_config()
 returns jsonb language sql stable set search_path to 'public'
as $function$
    select jsonb_build_object(
        'slots', coalesce((
            select jsonb_agg(jsonb_build_object(
                'position', s.position, 'key', s.slot_key, 'title', s.title,
                'reason', s.reason, 'kind', s.kind) order by s.position)
            from public.flash_cycle_slots s
            where s.enabled
              and not exists (select 1 from public.flash_feed_prefs f
                              where f.profile_id = auth.uid() and f.kind = s.kind and not f.enabled)), '[]'::jsonb),
        'settings', (select jsonb_build_object(
                'author_window', c.author_window, 'item_window', c.item_window,
                'no_same_kind_in_row', c.no_same_kind_in_row,
                'skip_empty_silently', c.skip_empty_silently)
            from public.flash_cycle_settings c where c.id = 1)
    );
$function$;

-- 4) os itens: sem as categorias desligadas pela pessoa e sem os produtos que o dono tirou do Flash
create or replace function public.get_flash_cycle_items(p_kind text, p_limit integer default 6, p_exclude text[] default '{}'::text[], p_exclude_store uuid default null::uuid)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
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
          and not exists (select 1 from public.products pr
                          where pr.id = u.item_id and pr.flash_visible = false)
        order by u.at desc nulls last
        limit greatest(p_limit, 1)
    ) c;
$function$;
