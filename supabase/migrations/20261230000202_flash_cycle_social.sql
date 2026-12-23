-- Flash na posição 2 do ciclo + social de loja (curtir, comentar, seguir) com tabelas e regras próprias.
-- Seguir loja é separado de seguir pessoa: store_follows (não usa a tabela follows).
-- Doc: docs/estudos/2026-12-23-flash-ciclo-regras.md

-- 1) tabelas (sem acesso direto do app: tudo por função)
create table if not exists public.store_follows (
    store_id uuid not null references public.stores(id) on delete cascade,
    profile_id uuid not null references public.profiles(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (store_id, profile_id)
);
create table if not exists public.store_likes (
    store_id uuid not null references public.stores(id) on delete cascade,
    profile_id uuid not null references public.profiles(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (store_id, profile_id)
);
create table if not exists public.store_comments (
    id uuid primary key default gen_random_uuid(),
    store_id uuid not null references public.stores(id) on delete cascade,
    profile_id uuid not null references public.profiles(id) on delete cascade,
    content text not null check (char_length(btrim(content)) between 1 and 300),
    created_at timestamptz not null default now()
);
create index if not exists store_comments_store_idx on public.store_comments (store_id, created_at);
alter table public.store_follows enable row level security;
alter table public.store_likes enable row level security;
alter table public.store_comments enable row level security;
revoke all on public.store_follows from public, anon, authenticated;
revoke all on public.store_likes from public, anon, authenticated;
revoke all on public.store_comments from public, anon, authenticated;

-- 2) regras: a loja não curte nem segue a si mesma; comentário 1 a 300 caracteres; loja precisa estar ativa e visível
create or replace function public.store_set_like(p_store uuid, p_liked boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); n integer;
begin
    if uid is null then raise exception 'login_required' using errcode = '42501'; end if;
    if not exists (select 1 from stores s where s.id = p_store and s.is_active and public._store_visible(s.id)) then
        raise exception 'store_unavailable' using errcode = 'P0002';
    end if;
    if exists (select 1 from stores s where s.id = p_store and s.owner_id = uid) then
        raise exception 'own_store' using errcode = '42501';
    end if;
    if p_liked then
        insert into store_likes (store_id, profile_id) values (p_store, uid) on conflict do nothing;
    else
        delete from store_likes where store_id = p_store and profile_id = uid;
    end if;
    select count(*) into n from store_likes where store_id = p_store;
    return jsonb_build_object('likes', n, 'liked', p_liked);
end $$;

create or replace function public.store_set_follow(p_store uuid, p_follow boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); n integer;
begin
    if uid is null then raise exception 'login_required' using errcode = '42501'; end if;
    if not exists (select 1 from stores s where s.id = p_store and s.is_active and public._store_visible(s.id)) then
        raise exception 'store_unavailable' using errcode = 'P0002';
    end if;
    if exists (select 1 from stores s where s.id = p_store and s.owner_id = uid) then
        raise exception 'own_store' using errcode = '42501';
    end if;
    if p_follow then
        insert into store_follows (store_id, profile_id) values (p_store, uid) on conflict do nothing;
    else
        delete from store_follows where store_id = p_store and profile_id = uid;
    end if;
    select count(*) into n from store_follows where store_id = p_store;
    return jsonb_build_object('followers', n, 'following', p_follow);
end $$;

create or replace function public.store_add_comment(p_store uuid, p_text text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); t text := btrim(coalesce(p_text, '')); new_id uuid;
begin
    if uid is null then raise exception 'login_required' using errcode = '42501'; end if;
    if char_length(t) < 1 or char_length(t) > 300 then raise exception 'comment_size' using errcode = '22001'; end if;
    if not exists (select 1 from stores s where s.id = p_store and s.is_active and public._store_visible(s.id)) then
        raise exception 'store_unavailable' using errcode = 'P0002';
    end if;
    insert into store_comments (store_id, profile_id, content) values (p_store, uid, t) returning id into new_id;
    return new_id;
end $$;

-- 3) leitura: contagens por loja (uma chamada para a tela inteira) e a lista de comentários
create or replace function public.get_store_social(p_stores uuid[])
returns table (store_id uuid, likes integer, comments integer, followers integer, liked boolean, following boolean)
language sql stable security definer set search_path to 'public' as $$
    select s.id,
           (select count(*)::int from store_likes l where l.store_id = s.id),
           (select count(*)::int from store_comments c where c.store_id = s.id),
           (select count(*)::int from store_follows f where f.store_id = s.id),
           exists (select 1 from store_likes l where l.store_id = s.id and l.profile_id = auth.uid()),
           exists (select 1 from store_follows f where f.store_id = s.id and f.profile_id = auth.uid())
    from stores s
    where s.id = any (p_stores) and s.is_active and public._store_visible(s.id);
$$;

create or replace function public.get_store_comments(p_store uuid, p_limit integer default 100)
returns table (id uuid, content text, created_at timestamptz, author_name text, author_slug text, author_avatar text)
language sql stable security definer set search_path to 'public' as $$
    select c.id, c.content, c.created_at, pr.name, pr."profileSlug", pr.avatar_url
    from store_comments c join profiles pr on pr.id = c.profile_id
    where c.store_id = p_store and pr.is_active and coalesce(pr.is_blocked, false) = false
    order by c.created_at asc
    limit greatest(least(p_limit, 200), 1);
$$;

revoke all on function public.store_set_like(uuid, boolean) from public, anon;
revoke all on function public.store_set_follow(uuid, boolean) from public, anon;
revoke all on function public.store_add_comment(uuid, text) from public, anon;
grant execute on function public.store_set_like(uuid, boolean) to authenticated;
grant execute on function public.store_set_follow(uuid, boolean) to authenticated;
grant execute on function public.store_add_comment(uuid, text) to authenticated;
revoke all on function public.get_store_social(uuid[]) from public;
revoke all on function public.get_store_comments(uuid, integer) from public;
grant execute on function public.get_store_social(uuid[]) to anon, authenticated;
grant execute on function public.get_store_comments(uuid, integer) to anon, authenticated;

-- 4) o Flash entra como a posição 2 do ciclo (as posições 2 em diante descem uma)
alter table public.flash_cycle_slots drop constraint if exists flash_cycle_slots_kind_check;
alter table public.flash_cycle_slots add constraint flash_cycle_slots_kind_check check (kind in (
    'followed_store_news', 'followed_person_news', 'promotion', 'joined', 'flash',
    'store_last_item', 'product_other_store', 'person_post', 'store_post',
    'new_store_first_product', 'desapegando', 'digital',
    'near_person', 'near_store', 'near_service', 'near_product'));
do $$
begin
    if not exists (select 1 from public.flash_cycle_slots where slot_key = 'flash') then
        update public.flash_cycle_slots set position = position + 50 where position >= 2;
        update public.flash_cycle_slots set position = position - 49 where position >= 52;
        insert into public.flash_cycle_slots (position, slot_key, title, reason, kind)
        values (2, 'flash', 'Flash', 'Flash de quem está no iUser', 'flash');
    end if;
end $$;

-- 5) itens: "novidades da loja que segui" passa a usar store_follows; o Flash ganha o seu tipo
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
        -- flash de quem está no iUser (sem mídia por enquanto: o card mostra o texto)
        return query
        select 'flash:' || f.id::text, f.id, coalesce(nullif(f.content, ''), 'Flash')::text, f.content, f.created_at, null::numeric,
               pr.name, pr."profileSlug", pr.avatar_url, 'avatars'::text,
               null::uuid, null::text, null::text, null::text,
               null::text, null::text, '/' || pr."profileSlug", 'Flash'::text
        from flashes f join profiles pr on pr.id = f.author_id
        where pr.is_active and coalesce(pr.is_blocked, false) = false and pr."profileSlug" is not null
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
