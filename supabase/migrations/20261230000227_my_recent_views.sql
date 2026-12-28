-- "Vistos recentemente" do painel do perfil: TUDO o que a PRÓPRIA pessoa abriu (loja, perfil, produto, publicação e flash),
-- do mais recente ao mais antigo, sem repetir o mesmo item. Só o que é dela (auth.uid()); ninguém vê o histórico de outra pessoa.
-- Fontes: item_visits (visitas registradas pelo app, qualquer tipo), product_views e store_views (históricos antigos de produto e loja).
-- Esconde o que está fora do ar: loja/produto inativos, perfil bloqueado, flash ou publicação ocultados pela moderação.
-- Rollback: supabase/rollbacks/my_recent_views_rollback.sql

create or replace function public.my_recent_views(p_limit int default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_lim int := least(greatest(coalesce(p_limit, 60), 1), 200);
  v_out jsonb;
begin
  if v_uid is null then
    raise exception 'login_required' using errcode = '42501';
  end if;

  with vistos as (
    select iv.target_type as tipo, iv.target_id as id, max(iv.created_at) as at
      from public.item_visits iv
     where iv.viewer_id = v_uid and iv.action = 'view'
     group by iv.target_type, iv.target_id
    union all
    select 'product', pv.product_id, max(pv.created_at)
      from public.product_views pv
     where pv.viewer_id = v_uid
     group by pv.product_id
    union all
    select 'store', sv.store_id, max(sv.created_at)
      from public.store_views sv
     where sv.viewer_id = v_uid
     group by sv.store_id
  ),
  por_item as (
    select tipo, id, max(at) as at from vistos group by tipo, id
  ),
  recentes as (
    select tipo, id, at from por_item order by at desc limit v_lim
  ),
  cards as (
    select r.at,
      case r.tipo
        when 'store' then (
          select jsonb_build_object('tipo', 'store', 'id', s.id, 'nome', s.name, 'slug', s."storeSlug", 'imagem', s.logo_url)
            from public.stores s
           where s.id = r.id and coalesce(s.is_active, true))
        when 'profile' then (
          select jsonb_build_object('tipo', 'profile', 'id', p.id, 'nome', p.name, 'slug', p."profileSlug", 'imagem', p.avatar_url)
            from public.profiles p
           where p.id = r.id and coalesce(p.is_active, true) and not coalesce(p.is_blocked, false))
        when 'product' then (
          select jsonb_build_object(
                   'tipo', case when pd.listing_type = 'publication' then 'publication' else 'product' end,
                   'id', pd.id, 'nome', pd.name, 'slug', pd.slug, 'preco', pd.price, 'imagem', pd.image_url,
                   'loja', s.name, 'donoSlug', coalesce(s."storeSlug", pp."profileSlug"))
            from public.products pd
            left join public.stores s on s.id = pd.store_id
            left join public.profiles pp on pp.id = pd.owner_id
           where pd.id = r.id and coalesce(pd.is_active, true)
             and (pd.listing_type <> 'publication' or not public._is_hidden('publication', pd.id)))
        when 'flash' then (
          select jsonb_build_object('tipo', 'flash', 'id', f.id,
                   'nome', left(coalesce(nullif(f.content, ''), 'Flash'), 80),
                   'dono', pr.name, 'donoSlug', pr."profileSlug")
            from public.flashes f
            join public.profiles pr on pr.id = f.author_id
           where f.id = r.id and coalesce(pr.is_active, true) and not coalesce(pr.is_blocked, false)
             and not public._is_hidden('flash', f.id))
        else null
      end as j
      from recentes r
  )
  select coalesce(jsonb_agg((c.j || jsonb_build_object('em', c.at)) order by c.at desc), '[]'::jsonb)
    into v_out
    from cards c
   where c.j is not null;

  return v_out;
end $$;

revoke all on function public.my_recent_views(int) from public, anon;
grant execute on function public.my_recent_views(int) to authenticated;
