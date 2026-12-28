-- Vistos: uma publicação vista aparece como o FLASH dela (cópia), com o link /flash?de=<id>. Sem cópia visível, some da lista.
-- Rollback: supabase/rollbacks/my_recent_views_flash_rollback.sql (versão anterior de my_recent_views).
drop function if exists public.my_recent_views(integer);
CREATE OR REPLACE FUNCTION public.my_recent_views(p_limit integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
          select case
            when pd.listing_type = 'publication' then (
              select jsonb_build_object('tipo', 'flash', 'id', f.id,
                       'nome', left(coalesce(nullif(split_part(f.content, E'\n', 1), ''), 'Publicação'), 80),
                       'dono', coalesce(s.name, pr.name), 'donoSlug', coalesce(s."storeSlug", pr."profileSlug"))
                from public.flashes f
                join public.profiles pr on pr.id = f.author_id
                left join public.stores s on s.id = f.store_id
               where f.origin_publication_id = pd.id
                 and coalesce(pr.is_active, true) and not coalesce(pr.is_blocked, false)
                 and (f.store_id is null or coalesce(s.is_active, false))
                 and not public._is_hidden('flash', f.id)
               limit 1)
            else jsonb_build_object(
                   'tipo', 'product',
                   'id', pd.id, 'nome', pd.name, 'slug', pd.slug, 'preco', pd.price, 'imagem', pd.image_url,
                   'loja', s.name, 'donoSlug', coalesce(s."storeSlug", pp."profileSlug"))
          end
            from public.products pd
            left join public.stores s on s.id = pd.store_id
            left join public.profiles pp on pp.id = pd.owner_id
           where pd.id = r.id and coalesce(pd.is_active, true))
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
end $function$;
