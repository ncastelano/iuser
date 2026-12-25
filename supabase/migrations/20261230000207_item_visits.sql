-- Mapa de visitas: quem viu uma loja, um perfil, um produto ou um flash, por onde chegou (flash, catálogo,
-- link direto, busca, radar, social) e quem colocou o produto na sacola. Só o dono vê (RPCs abaixo).
-- Rollback: supabase/rollbacks/item_visits_rollback.sql
begin;

create table if not exists public.item_visits (
  id bigserial primary key,
  target_type text not null check (target_type in ('store','profile','product','flash')),
  target_id uuid not null,
  owner_id uuid not null,
  store_id uuid,
  viewer_id uuid,
  anonymous_id text,
  session_id text,
  source text not null default 'link' check (source in ('flash','catalogo','link','busca','radar','social','outro')),
  action text not null default 'view' check (action in ('view','cart_add')),
  created_at timestamptz not null default now()
);
create index if not exists item_visits_owner_idx on public.item_visits (owner_id, created_at desc);
create index if not exists item_visits_store_idx on public.item_visits (store_id, created_at desc) where store_id is not null;
create index if not exists item_visits_target_idx on public.item_visits (target_type, target_id, created_at desc);
alter table public.item_visits enable row level security;
revoke all on public.item_visits from public, anon, authenticated;

-- Registra uma visita (ou uma sacola). Quem é o dono sai do próprio item; o dono não conta a si mesmo.
-- Uma vez a cada 30 min por pessoa (ou aparelho/sessão, sem conta) e item e ação; anônimos têm teto por item por hora.
create or replace function public.record_item_visit(p_target_type text, p_target_id uuid, p_source text, p_action text, p_session text, p_anon text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_store uuid;
  v_src text := coalesce(p_source, 'link');
  v_act text := coalesce(p_action, 'view');
  v_n int;
begin
  if p_target_id is null or p_target_type not in ('store','profile','product','flash') then return false; end if;
  if v_act not in ('view','cart_add') then return false; end if;
  if v_src not in ('flash','catalogo','link','busca','radar','social','outro') then v_src := 'outro'; end if;

  if p_target_type = 'store' then
    select s.owner_id, s.id into v_owner, v_store from public.stores s where s.id = p_target_id;
  elsif p_target_type = 'profile' then
    select pr.id into v_owner from public.profiles pr where pr.id = p_target_id;
  elsif p_target_type = 'product' then
    select coalesce(st.owner_id, pd.owner_id), pd.store_id into v_owner, v_store
      from public.products pd left join public.stores st on st.id = pd.store_id where pd.id = p_target_id;
  else
    select f.author_id into v_owner from public.flashes f where f.id = p_target_id;
  end if;
  if v_owner is null or v_owner = v_uid then return false; end if;

  select count(*) into v_n from public.item_visits
   where target_type = p_target_type and target_id = p_target_id and action = v_act
     and created_at > now() - interval '30 minutes'
     and ((v_uid is not null and viewer_id = v_uid)
       or (v_uid is null and p_anon is not null and anonymous_id = p_anon)
       or (v_uid is null and p_anon is null and session_id = p_session));
  if v_n > 0 then return false; end if;

  if v_uid is null then
    select count(*) into v_n from public.item_visits
     where target_type = p_target_type and target_id = p_target_id and viewer_id is null
       and created_at > now() - interval '1 hour';
    if v_n >= 300 then return false; end if;
  end if;

  insert into public.item_visits (target_type, target_id, owner_id, store_id, viewer_id, anonymous_id, session_id, source, action)
  values (p_target_type, p_target_id, v_owner, v_store, v_uid, p_anon, p_session, v_src, v_act);
  return true;
end $$;
revoke all on function public.record_item_visit(text, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_item_visit(text, uuid, text, text, text, text) to anon, authenticated;

-- Quem visitou (só o dono). Com p_store: as visitas daquela loja (loja, produtos e flash dela). Sem: tudo o que é do dono logado.
create or replace function public.my_item_visits(p_store uuid default null, p_limit int default 200)
returns table(
  id bigint, created_at timestamptz, target_type text, target_id uuid, target_name text, source text, action text,
  viewer_id uuid, viewer_name text, viewer_slug text, viewer_avatar text, anonymous boolean
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'login_required' using errcode = '42501'; end if;
  if p_store is not null and not exists (select 1 from public.stores s where s.id = p_store and s.owner_id = v_uid) then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  return query
    select v.id, v.created_at, v.target_type, v.target_id,
      case v.target_type
        when 'store' then (select s.name from public.stores s where s.id = v.target_id)
        when 'product' then (select pd.name from public.products pd where pd.id = v.target_id)
        when 'profile' then (select pf.name from public.profiles pf where pf.id = v.target_id)
        else (select left(coalesce(f.content, 'Flash'), 60) from public.flashes f where f.id = v.target_id)
      end,
      v.source, v.action, v.viewer_id,
      vp.name, vp."profileSlug", vp.avatar_url, (v.viewer_id is null)
    from public.item_visits v
    left join public.profiles vp on vp.id = v.viewer_id
    where (p_store is not null and v.store_id = p_store)
       or (p_store is null and v.owner_id = v_uid)
    order by v.created_at desc
    limit least(greatest(coalesce(p_limit, 200), 1), 500);
end $$;
revoke all on function public.my_item_visits(uuid, int) from public, anon;
grant execute on function public.my_item_visits(uuid, int) to authenticated;

-- Resumo por produto da loja: de onde chegaram as visitas e quantas vezes foi para a sacola (só o dono).
create or replace function public.my_product_visit_summary(p_store uuid)
returns table(
  product_id uuid, product_name text, views bigint, flash bigint, catalogo bigint, link bigint,
  busca bigint, radar bigint, social bigint, outro bigint, cart_adds bigint
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if auth.uid() is null then raise exception 'login_required' using errcode = '42501'; end if;
  if not exists (select 1 from public.stores s where s.id = p_store and s.owner_id = auth.uid()) then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  return query
    select pd.id, pd.name,
      count(*) filter (where v.action = 'view'),
      count(*) filter (where v.action = 'view' and v.source = 'flash'),
      count(*) filter (where v.action = 'view' and v.source = 'catalogo'),
      count(*) filter (where v.action = 'view' and v.source = 'link'),
      count(*) filter (where v.action = 'view' and v.source = 'busca'),
      count(*) filter (where v.action = 'view' and v.source = 'radar'),
      count(*) filter (where v.action = 'view' and v.source = 'social'),
      count(*) filter (where v.action = 'view' and v.source = 'outro'),
      count(*) filter (where v.action = 'cart_add')
    from public.item_visits v
    join public.products pd on pd.id = v.target_id
    where v.target_type = 'product' and v.store_id = p_store
    group by pd.id, pd.name
    order by count(*) desc
    limit 100;
end $$;
revoke all on function public.my_product_visit_summary(uuid) from public, anon;
grant execute on function public.my_product_visit_summary(uuid) to authenticated;

commit;
