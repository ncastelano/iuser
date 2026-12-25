-- 20261230000218_flash_cycle_coverage.sql
-- Flash: (1) o ciclo deixava de ver o conteúdo antigo: o corte dos candidatos (p_limit*8+40) acontecia ANTES de tirar
--            o que já foi mostrado, então depois de ~88 cards a posição dava "esgotada" e as pessoas/lojas mais antigas
--            nunca apareciam. Agora o corte é só de segurança (5000) e o "já mostrado" é tirado antes.
--        (2) três posições novas: Lojas criadas, Produtos adicionados, Agendas abertas.
--        (3) novidade 3.0.76 no Fórum.
-- Depende de: 20261230000201 (candidatos), 20261230000202 (config das posições).

create or replace function public._flash_cycle_candidates_v2(p_kind text, p_limit integer)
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
            select 'agenda:profile:' || pr.id::text, pr.id, pr.name, null::text, pr.scheduling_activated_at as at, null::numeric,
                   pr.name, pr."profileSlug", pr.avatar_url, 'avatars'::text,
                   null::uuid, null::text, null::text, null::text,
                   'avatars'::text, pr.avatar_url, '/' || pr."profileSlug", 'Agenda aberta para marcar'::text
            from profiles pr
            where pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
              and pr.allow_scheduling and pr.scheduling_activated_at is not null
            union all
            select 'agenda:store:' || s.id::text, s.id, s.name, null::text, s.scheduling_activated_at as at, null::numeric,
                   s.name, s."storeSlug", s.logo_url, 'store-logos'::text,
                   s.id, s.name, s."storeSlug", s.logo_url,
                   'store-logos'::text, s.logo_url, '/' || s."storeSlug", 'Agenda aberta para marcar'::text
            from stores s
            where s.is_active and s."storeSlug" is not null and s.allow_scheduling
              and s.scheduling_activated_at is not null and public._store_visible(s.id)
        ) x
        order by x.at desc
        limit p_limit;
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
    ) order by c.at desc nulls last), '[]'::jsonb)
    from (
        -- o "já mostrado" sai ANTES do corte: a próxima busca sempre devolve o que ainda não foi visto
        select * from (
            select * from public._flash_cycle_candidates(p_kind, 5000)
            union all
            select * from public._flash_cycle_candidates_v2(p_kind, 5000)
        ) u
        where not (u.key = any (coalesce(p_exclude, '{}')))
          and not (u.item_id::text = any (coalesce(p_exclude, '{}')))
          and (p_kind <> 'product_other_store' or p_exclude_store is null or u.store_id is distinct from p_exclude_store)
        order by u.at desc nulls last
        limit greatest(p_limit, 1)
    ) c;
$$;

alter table public.flash_cycle_slots drop constraint if exists flash_cycle_slots_kind_check;
alter table public.flash_cycle_slots add constraint flash_cycle_slots_kind_check check (kind = any (array[
    'followed_store_news', 'followed_person_news', 'promotion', 'joined',
    'flash', 'store_last_item', 'product_other_store', 'person_post', 'store_post',
    'new_store_first_product', 'desapegando', 'digital',
    'near_person', 'near_store', 'near_service', 'near_product',
    'new_store', 'new_product', 'new_agenda'
]::text[]));

insert into public.flash_cycle_slots (position, slot_key, title, reason, kind, enabled) values
    (17, 'new_store', 'Lojas criadas', 'Loja que acabou de chegar no iUser', 'new_store', true),
    (18, 'new_product', 'Produtos adicionados', 'Produto que acabou de ser adicionado', 'new_product', true),
    (19, 'new_agenda', 'Agendas abertas', 'Agenda aberta para marcar horário', 'new_agenda', true)
on conflict do nothing;

insert into public.forum_releases (version, title, summary, added, improved, removed, released_at)
select '3.0.76', 'O Flash mostra tudo do iUser',
       'Agora dá para ver todas as pessoas, lojas e produtos do iUser pelo Flash, um por vez, sem repetir até ver tudo.',
       ARRAY['Lojas criadas, produtos adicionados e agendas abertas entram no Flash',
             'A câmera de postar mostra o que a câmera está vendo'],
       ARRAY['Cada card não repete a mesma pessoa, loja ou publicação até ver todas',
             'O fundo de baixo do flash ficou branco'],
       ARRAY[]::text[],
       now() + interval '1 second'
where not exists (select 1 from public.forum_releases where version = '3.0.76');
